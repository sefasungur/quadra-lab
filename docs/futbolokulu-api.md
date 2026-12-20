# FutbolOkulu.org ↔ Quadra Lab entegrasyonu: FutbolOkulu tarafından istenen uç noktalar

Sürüm 0.1 · 20 Aralık 2026

Bu belge, Quadra Lab'in FutbolOkulu.org'dan **takım, sporcu ve antrenör sorumluluklarını** çekebilmesi için FutbolOkulu tarafında açılması gereken API'yi tanımlar. Sonuçların ters yönde (Quadra Lab → FutbolOkulu) aktarımı ayrı bir sözleşmedir ve Quadra Lab'de hazırdır (`GET /v1/integrations/futbolokulu/results`).

## 1. Yetkilendirme ve kapsam

- Kulüp yöneticisi FutbolOkulu panelinde **"Quadra Lab bağlantısı"** oluşturur ve tek seferlik gösterilen bir **kulüp anahtarı** alır. Bu anahtarı Quadra Lab'de Profil → Entegrasyonlar ekranına girer.
- Her istek `Authorization: Bearer <kulüp anahtarı>` başlığıyla gelir. Anahtar **tek kulübe** bağlıdır; dönen tüm kayıtlar o kulübe aittir.
- Anahtarın kapsamı yalnız okumadır: `teams:read`, `athletes:read`, `coaches:read`. Ödeme, iletişim ve sağlık bilgileri dönmez.
- Anahtar FutbolOkulu panelinden iptal edilebilmelidir. İptal edilmiş anahtar `401` döner.
- Hız sınırı: kulüp başına dakikada 60 istek yeterlidir. Aşımda `429` ve `Retry-After` başlığı.
- Taban adres önerisi: `https://futbolokulu.org/api/quadra/v1` (Quadra Lab'de `QL_FO_BASE_URL` ile değiştirilebilir).

## 2. Antrenör yetkisi kuralı

Quadra Lab'de bir antrenör **yalnız sorumlu olduğu takımların güncel kadrosundaki sporcuları** görür ve onlar için test açar. Bu sorumluluk FutbolOkulu'ndan gelir:

- `GET /coaches` her antrenörün e-postasını ve sorumlu olduğu takım kimliklerini döner.
- Quadra Lab, antrenörü **aynı e-postalı** Quadra Lab kullanıcısıyla eşler ve yetkisini her çekimde FutbolOkulu'ndaki takımlarla değiştirir. FutbolOkulu'nda takımdan alınan antrenör, bir sonraki çekimde Quadra Lab'de de o takımı göremez.
- Quadra Lab hesabı olmayan antrenörler çekim özetinde "davet bekleyen" olarak listelenir; otomatik hesap açılmaz.
- Kulüp yöneticisi tüm takımları görür.

## 3. Uç noktalar

### 3.1 `GET /club`

```json
{ "id": "fo-club-83", "name": "Örnek Spor Kulübü" }
```

### 3.2 `GET /teams`

Kulübün takımları. Pasif (sezonu bitmiş) takımlar `active: false` ile dönebilir; Quadra Lab bunları atlar.

```json
{
  "teams": [
    { "id": "fo-team-83", "name": "U14 A", "age_group": "U14", "season": "2026-2027", "active": true,
      "coach_ids": ["fo-coach-12"] }
  ]
}
```

### 3.3 `GET /teams/{teamId}/athletes`

Takımın **güncel** kadrosu. Kadrodan çıkan sporcu listede yer almaz; Quadra Lab onun takım üyeliğini kapatır, geçmiş sonuçlarını korur.

```json
{
  "athletes": [
    { "id": "fo-athlete-951", "first_name": "Ali", "last_name": "Yılmaz", "birth_year": 2012,
      "jersey_number": 7, "quadra_consent": true }
  ]
}
```

- `id` kalıcı olmalı: sporcu takım değiştirse de aynı kalır. Quadra Lab sporcuyu yalnız bu kimlikle eşler; ad benzerliğiyle otomatik birleştirme yapmaz.
- `quadra_consent`: velinin (18 yaş altı) veya sporcunun Quadra Lab'de ölçüm yapılmasına onay verip vermediği. `false` olan sporcu Quadra Lab'e aktarılmaz. KVKK açısından bu alan zorunludur.
- Doğum tarihi yerine yalnız **doğum yılı** yeterlidir (yaş grubu karşılaştırması için). TC kimlik, adres, telefon ve fotoğraf gönderilmemelidir.

### 3.4 `GET /coaches`

```json
{
  "coaches": [
    { "id": "fo-coach-12", "name": "Mehmet Kaya", "email": "mehmet@kulup.org", "team_ids": ["fo-team-83"] }
  ]
}
```

### 3.5 (İsteğe bağlı) `GET /teams/{teamId}/attendance?date=YYYY-MM-DD`

Test oturumu açılırken o günün yoklamasındaki sporcuları sıraya almak için. Yoksa Quadra Lab kadroyu kullanır.

```json
{ "date": "2026-12-20", "present": ["fo-athlete-951", "fo-athlete-952"] }
```

## 4. Hata biçimi

| Kod | Anlamı |
| --- | --- |
| 401 | Anahtar yok, geçersiz veya iptal edilmiş |
| 403 | Anahtarın bu kayda yetkisi yok (başka kulüp) |
| 404 | Takım bulunamadı |
| 429 | Hız sınırı; `Retry-After` saniye |

Gövde: `{ "error": "kısa_kod", "message": "Açıklama" }`

## 5. Quadra Lab tarafında hazır olanlar

- `PUT /v1/integrations/futbolokulu/source` — yönetici kulüp anahtarını girer; `GET /club` ile doğrulanır.
- `POST /v1/integrations/futbolokulu/sync` — takımlar, sporcular ve antrenör yetkileri çekilir; özet döner (oluşturulan, güncellenen, kadrodan çıkan, onayı olmayan, davet bekleyen antrenörler).
- `GET /v1/integrations/futbolokulu/status` — son çekimin zamanı ve özeti.
- Sonuçların FutbolOkulu'na aktarımı: `GET /v1/integrations/futbolokulu/results?cursor=` (spesifikasyon bölüm 6).
- Sahte bir FutbolOkulu sunucusuyla uçtan uca test: `backend/tests/test_futbolokulu_sync.py`.

## 6. FutbolOkulu ekibine açık sorular

1. Sporcu kimlikleri sezonlar arası kalıcı mı?
2. Veli onayı FutbolOkulu'nda tutulabilir mi, yoksa Quadra Lab'de mi alınmalı?
3. Bir antrenörün birden çok kulüpte görevi olabiliyor mu? (Quadra Lab'de e-posta tek kullanıcıya karşılık gelir.)
4. Değişiklikleri itmek için webhook mümkün mü? (Şimdilik Quadra Lab günde bir ve elle tetiklenince çeker.)
