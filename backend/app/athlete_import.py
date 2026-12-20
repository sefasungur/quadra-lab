"""Excel (.xlsx) veya CSV ile toplu sporcu ekleme.

Akış: şablonu indir → doldur → önizleme (dry_run) → onayla. Önizleme her satır için durum döner:
  new        eklenecek
  duplicate  kulüpte aynı ad, soyad ve doğum yılıyla zaten var (ya da dosyada tekrar ediyor); atlanır
  error      eksik/hatalı alan; atlanır
"""
from __future__ import annotations

import csv
import io
from dataclasses import dataclass, field
from datetime import date
from typing import Optional

MAX_ROWS = 1000
HEADERS = ["Ad", "Soyad", "Doğum yılı", "Forma no", "Takım"]
_ALIASES = {
    "ad": "first_name", "isim": "first_name", "first_name": "first_name",
    "soyad": "last_name", "soyadı": "last_name", "soyadi": "last_name", "last_name": "last_name",
    "doğum yılı": "birth_year", "dogum yili": "birth_year", "doğum yili": "birth_year", "birth_year": "birth_year",
    "forma no": "jersey_number", "forma": "jersey_number", "forma numarası": "jersey_number", "jersey_number": "jersey_number",
    "takım": "team", "takim": "team", "team": "team",
}


def tr_fold(s: str) -> str:
    """Türkçe büyük/küçük harf duyarsız karşılaştırma anahtarı."""
    s = (s or "").strip().replace("I", "ı").replace("İ", "i")
    return " ".join(s.lower().split())


@dataclass
class Row:
    row: int
    first_name: str = ""
    last_name: str = ""
    birth_year: Optional[int] = None
    jersey_number: Optional[int] = None
    team_name: str = ""
    team_id: Optional[str] = None
    status: str = "new"
    errors: list = field(default_factory=list)

    def out(self):
        return {"row": self.row, "first_name": self.first_name, "last_name": self.last_name,
                "birth_year": self.birth_year, "jersey_number": self.jersey_number,
                "team_name": self.team_name, "team_id": self.team_id, "status": self.status, "errors": self.errors}


class ImportError_(ValueError):
    pass


def template_xlsx(team_names: list[str]) -> bytes:
    from openpyxl import Workbook
    from openpyxl.styles import Font, PatternFill
    from openpyxl.worksheet.datavalidation import DataValidation
    wb = Workbook()
    ws = wb.active
    ws.title = "Sporcular"
    ws.append(HEADERS)
    for c in ws[1]:
        c.font = Font(bold=True, color="FFFFFF")
        c.fill = PatternFill("solid", fgColor="0B1220")
    ws.append(["Ali", "Yılmaz", 2012, 7, team_names[0] if team_names else "U14 A"])
    for col, w in zip("ABCDE", (16, 18, 12, 10, 18)):
        ws.column_dimensions[col].width = w
    ws.freeze_panes = "A2"
    teams = wb.create_sheet("Takımlar")
    teams.append(["Takım adı (Takım sütununa bunlardan birini yazın)"])
    for n in team_names:
        teams.append([n])
    teams.column_dimensions["A"].width = 48
    if team_names:
        dv = DataValidation(type="list", formula1=f"=Takımlar!$A$2:$A${len(team_names) + 1}", allow_blank=True)
        ws.add_data_validation(dv)
        dv.add(f"E2:E{MAX_ROWS + 1}")
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def _table(content: bytes, filename: str) -> list[list]:
    name = (filename or "").lower()
    if content[:2] == b"PK":  # xlsx = zip
        from openpyxl import load_workbook
        try:
            wb = load_workbook(io.BytesIO(content), read_only=True, data_only=True)
        except Exception as e:
            raise ImportError_(f"Excel dosyası okunamadı: {type(e).__name__}")
        ws = wb["Sporcular"] if "Sporcular" in wb.sheetnames else wb.worksheets[0]
        rows = []
        for r in ws.iter_rows(values_only=True):
            rows.append(list(r))
            if len(rows) > MAX_ROWS + 1:
                break
        return rows
    if name.endswith(".xls"):
        raise ImportError_("Eski .xls biçimi desteklenmiyor; dosyayı .xlsx olarak kaydedin.")
    try:
        text = content.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = content.decode("cp1254", errors="replace")  # Türkçe Windows Excel CSV
    dialect = csv.Sniffer().sniff(text[:2000], delimiters=";,\t") if text.strip() else csv.excel
    return [r for r in csv.reader(io.StringIO(text), dialect)][: MAX_ROWS + 2]


def _int(v, lo, hi, label, errors) -> Optional[int]:
    if v is None or str(v).strip() == "":
        return None
    try:
        n = int(float(str(v).strip().replace(",", ".")))
    except ValueError:
        errors.append(f"{label} sayı olmalı")
        return None
    if not lo <= n <= hi:
        errors.append(f"{label} {lo}–{hi} arasında olmalı")
        return None
    return n


def parse(content: bytes, filename: str, teams: dict[str, str], existing: set[tuple], default_team_id=None) -> list[Row]:
    """teams: tr_fold(ad) → team_id (kullanıcının yetkili olduğu takımlar).
    existing: kulüpteki (tr_fold(ad), tr_fold(soyad), doğum yılı) üçlüleri."""
    table = _table(content, filename)
    if not table:
        raise ImportError_("Dosya boş.")
    header = [_ALIASES.get(tr_fold(str(h or "")).rstrip(" *")) for h in table[0]]
    if "first_name" not in header or "last_name" not in header:
        raise ImportError_("İlk satırda en az 'Ad' ve 'Soyad' başlıkları olmalı. Şablonu kullanın.")
    body = table[1:]
    if len(body) > MAX_ROWS:
        raise ImportError_(f"En fazla {MAX_ROWS} satır yüklenebilir.")
    year = date.today().year
    seen = set(existing)
    out = []
    for i, raw in enumerate(body, start=2):
        vals = {}
        for k, v in zip(header, raw):
            if k:
                vals[k] = v
        if all(v is None or str(v).strip() == "" for v in vals.values()):
            continue  # boş satır
        r = Row(row=i)
        r.first_name = " ".join(str(vals.get("first_name") or "").split())[:100]
        r.last_name = " ".join(str(vals.get("last_name") or "").split())[:100]
        if not r.first_name:
            r.errors.append("Ad boş")
        if not r.last_name:
            r.errors.append("Soyad boş")
        r.birth_year = _int(vals.get("birth_year"), year - 60, year - 3, "Doğum yılı", r.errors)
        r.jersey_number = _int(vals.get("jersey_number"), 0, 999, "Forma no", r.errors)
        r.team_name = " ".join(str(vals.get("team") or "").split())
        if r.team_name:
            r.team_id = teams.get(tr_fold(r.team_name))
            if not r.team_id:
                r.errors.append(f"'{r.team_name}' takımı yok veya yetkiniz yok")
        else:
            r.team_id = default_team_id
            if default_team_id is None:
                r.errors.append("Takım boş")
        if r.errors:
            r.status = "error"
        else:
            key = (tr_fold(r.first_name), tr_fold(r.last_name), r.birth_year)
            if key in seen:
                r.status = "duplicate"
            seen.add(key)
        out.append(r)
    return out


def summary(rows: list[Row]) -> dict:
    return {k: sum(1 for r in rows if r.status == k) for k in ("new", "duplicate", "error")} | {"total": len(rows)}
