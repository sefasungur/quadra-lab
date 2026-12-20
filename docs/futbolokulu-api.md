# FutbolOkulu.org entegrasyonu: istenen uç noktalar

20 Aralık 2026 · Quadra Lab

Quadra Lab, FutbolOkulu.org’dan takım, sporcu ve antrenör sorumluluklarını kulüp anahtarıyla, yalnız okuma yetkisiyle çeker. Ölçüm sonuçları ters yönde akar: FutbolOkulu.org sonuçları Quadra Lab’den sayfalı olarak çeker (bölüm “Sonuçların FutbolOkulu’na aktarımı”).

## Yetkilendirme ve kapsam

- Kulüp yöneticisi FutbolOkulu panelinde “Quadra Lab bağlantısı” oluşturur ve tek seferlik gösterilen bir kulüp anahtarı alır. Anahtarı Quadra Lab’de Profil → Entegrasyonlar ekranına girer.
- Her istek `Authorization: Bearer <kulüp anahtarı>` başlığıyla gelir. Anahtar tek kulübe bağlıdır; dönen tüm kayıtlar o kulübe aittir.
- Kapsam yalnız okumadır: `teams:read`, `athletes:read`, `coaches:read`. Ödeme, iletişim ve sağlık bilgisi dönmez.
- Anahtar FutbolOkulu panelinden iptal edilebilir; iptal edilmiş anahtar `401` döner.
- Hız sınırı: kulüp başına dakikada 60 istek. Aşımda `429` ve `Retry-After` başlığı.
- Taban adres önerisi: `https://futbolokulu.org/api/quadra/v1`.

## Antrenör yetkisi kuralı

Quadra Lab’de bir antrenör yalnız sorumlu olduğu takımların güncel kadrosundaki sporcuları görür, onlar için test açar ve sonuçlarını düzenler. Bu sorumluluk FutbolOkulu’ndan gelir.

1. `GET /coaches` her antrenörün e-postasını ve sorumlu olduğu takım kimliklerini döner.
2. Quadra Lab antrenörü aynı e-postalı Quadra Lab kullanıcısıyla eşler. Yetkisi her çekimde FutbolOkulu’ndaki takımlarla değiştirilir.
3. FutbolOkulu’nda takımdan alınan antrenör, bir sonraki çekimde Quadra Lab’de de o takımı göremez.
4. Quadra Lab hesabı olmayan antrenör çekim özetinde “davet bekleyen” olarak listelenir; otomatik hesap açılmaz.
5. Kulüp yöneticisi tüm takımları görür.

Takım değiştiren sporcu eski takımın antrenörüne, değişiklik gününden itibaren görünmez. Geçmiş sonuçları sporcunun profilinde kalır.

## Uç noktalar

| Uç nokta | Döner | Zorunlu |
| --- | --- | --- |
| `GET /club` | Kulübün kimliği ve adı (anahtar doğrulama) | Evet |
| `GET /teams` | Kulübün takımları, yaş grubu, sezon, antrenör kimlikleri | Evet |
| `GET /teams/{teamId}/athletes` | Takımın güncel kadrosu | Evet |
| `GET /coaches` | Antrenörler, e-posta, sorumlu takımlar | Evet |
| `GET /teams/{teamId}/attendance?date=YYYY-MM-DD` | O günün yoklaması | Hayır |

### GET /club

```json
{ "id": "fo-club-83", "name": "Örnek Spor Kulübü" }
```

### GET /teams

Pasif (sezonu bitmiş) takımlar `active: false` ile dönebilir; Quadra Lab bunları atlar.

```json
{
  "teams": [
    { "id": "fo-team-83", "name": "U14 A", "age_group": "U14", "season": "2026-2027", "active": true,
      "coach_ids": ["fo-coach-12"] }
  ]
}
```

### GET /teams/{teamId}/athletes

Takımın güncel kadrosu. Kadrodan çıkan sporcu listede yer almaz; Quadra Lab onun takım üyeliğini kapatır, geçmiş sonuçlarını korur.

```json
{
  "athletes": [
    { "id": "fo-athlete-951", "first_name": "Ali", "last_name": "Yılmaz", "birth_year": 2012,
      "jersey_number": 7, "quadra_consent": true }
  ]
}
```

- `id` kalıcı olmalı: sporcu takım değiştirse de aynı kalır. Quadra Lab sporcuyu yalnız bu kimlikle eşler, ad benzerliğiyle birleştirme yapmaz.
- `quadra_consent`: velinin (18 yaş altı) veya sporcunun ölçüme onayı. `false` olan sporcu aktarılmaz. KVKK için bu alan zorunludur.
- Doğum tarihi yerine yalnız doğum yılı yeterlidir. TC kimlik, adres, telefon ve fotoğraf gönderilmemelidir.

### GET /coaches

```json
{
  "coaches": [
    { "id": "fo-coach-12", "name": "Mehmet Kaya", "email": "mehmet@kulup.org", "team_ids": ["fo-team-83"] }
  ]
}
```

### GET /teams/{teamId}/attendance (isteğe bağlı)

Test oturumu açılırken o günün yoklamasındaki sporcuları sıraya almak için. Yoksa Quadra Lab kadroyu kullanır.

```json
{ "date": "2026-12-20", "present": ["fo-athlete-951", "fo-athlete-952"] }
```

## Hata biçimi

Gövde: `{ "error": "kısa_kod", "message": "Açıklama" }`

| Kod | Anlamı |
| --- | --- |
| 401 | Anahtar yok, geçersiz veya iptal edilmiş |
| 403 | Anahtarın bu kayda yetkisi yok (başka kulüp) |
| 404 | Takım bulunamadı |
| 429 | Hız sınırı; `Retry-After` saniye |

## Quadra Lab tarafında hazır olanlar

| Uç nokta | Ne yapar |
| --- | --- |
| `PUT /v1/integrations/futbolokulu/source` | Yönetici kulüp anahtarını girer; `GET /club` ile doğrulanır |
| `POST /v1/integrations/futbolokulu/sync` | Takımları, sporcuları ve antrenör yetkilerini çeker; oluşturulan, güncellenen, kadrodan çıkan, onayı olmayan ve davet bekleyen sayılarını döner |
| `GET /v1/integrations/futbolokulu/status` | Son çekimin zamanı ve özeti |
| `GET /v1/integrations/futbolokulu/results?cursor=` | Sonuçların FutbolOkulu’na aktarımı (spesifikasyon bölüm 6) |

Sahte bir FutbolOkulu sunucusuyla uçtan uca test repoda hazır: `backend/tests/test_futbolokulu_sync.py`.

## Sonuçların FutbolOkulu’na aktarımı

FutbolOkulu.org, eşleşmiş sporcuların test sonuçlarını Quadra Lab’deki tek bir uç noktadan, imleçle sayfa sayfa çeker. Quadra Lab sonuç göndermez; FutbolOkulu kendi zamanlamasıyla ister.

### Bağlantı ve anahtar

- Kulüp yöneticisi Quadra Lab’de bağlantıyı onaylar ve tek seferlik gösterilen bir sonuç anahtarı (`qli_…`) alır. Bu anahtarı FutbolOkulu panelindeki kulüp ayarına girer.
- FutbolOkulu her istekte `Authorization: Bearer <sonuç anahtarı>` başlığını gönderir. Anahtar tek kulübe bağlıdır; başka kulübün kadro, video veya sonuçlarına erişemez.
- Yeni anahtar üretilince eskisi hemen geçersiz olur (`401`).
- Quadra Lab taban adresi: `https://lab.quadrafutbol.com`.

### GET /v1/integrations/futbolokulu/results?cursor=&limit=100

Son imleçten bu yana değişen sonuçları döner. `limit` 1–500, varsayılan 100. İlk çekimde `cursor` boş gönderilir.

```json
{
  "items": [
    {
      "schemaVersion": 1,
      "externalResultId": "ql-result-001",
      "revision": 2,
      "status": "published",
      "athleteExternalId": "fo-athlete-951",
      "teamExternalId": "fo-team-83",
      "testCode": "cmj",
      "protocolVersion": 1,
      "measuredAt": "2026-11-30T14:00:00Z",
      "validAttempts": 2,
      "metrics": [ { "code": "jump_height", "value": 28, "unit": "cm", "method": "flight_time" } ]
    }
  ],
  "nextCursor": "djE6NDI",
  "hasMore": false
}
```

| Alan | Anlamı |
| --- | --- |
| `externalResultId` | Quadra Lab sonuç kimliği; düzeltmelerde değişmez |
| `revision` | Her düzeltmede artar |
| `status` | `published` geçerli sonuç; `revoked` iptal edildi veya yanlış sporcuya bağlanmıştı |
| `athleteExternalId`, `teamExternalId` | FutbolOkulu kimlikleri; takım, ölçüm anındaki takımdır |
| `testCode`, `protocolVersion` | Test ve protokol sürümü; karşılaştırma yalnız aynı protokolde yapılır |
| `measuredAt` | Ölçüm zamanı (UTC) |
| `validAttempts` | Sonucu oluşturan geçerli deneme sayısı |
| `metrics` | Ölçülen değerler, birim ve yöntemle |

### FutbolOkulu tarafında işleme kuralları

1. Sonucu kaynak + `externalResultId` anahtarıyla ekler veya günceller; aynı sonuç iki kez yazılmaz.
2. Elindeki revizyondan düşük veya eşit bir kayıt gelirse yok sayar.
3. `status: "revoked"` gelen sonucu sporcunun profilinden kaldırır. Doğru sporcuya yeniden bağlanan sonuç, daha yüksek revizyonla doğru profile ayrıca gelir.
4. Sayfadaki tüm kayıtları uyguladıktan sonra `nextCursor` değerini saklar; `hasMore` true ise hemen sonraki sayfayı ister.
5. Önerilen sıklık: saatte bir ve kulüp panelinde elle “şimdi çek”.

Sporcu, kadro çekiminde eşleşmeden önce ölçülmüşse sonuçları eşleştiği anda yeni aktarım kaydı olarak gelir. Yanıtta video veya video adresi bulunmaz; videolar Quadra Lab’de kalır.

| Kod | Anlamı |
| --- | --- |
| 400 | Geçersiz imleç |
| 401 | Anahtar yok, geçersiz veya yenilenmiş |

## FutbolOkulu ekibine açık sorular

- [ ] Sporcu kimlikleri sezonlar arası kalıcı mı?
- [ ] Veli onayı FutbolOkulu’nda tutulabilir mi, yoksa Quadra Lab’de mi alınmalı?
- [ ] Bir antrenörün birden çok kulüpte görevi olabiliyor mu? Quadra Lab’de bir e-posta tek kullanıcıya karşılık gelir.
- [ ] Değişiklikleri itmek için webhook mümkün mü? Şimdilik Quadra Lab günde bir kez ve elle tetiklenince çeker.
