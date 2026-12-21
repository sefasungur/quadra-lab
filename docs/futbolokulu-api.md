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
6. `GET /coaches` listesinden tamamen çıkan antrenörün FutbolOkulu takımlarındaki yetkisi de bir sonraki başarılı çekimde kapanır. Quadra Lab’de elle verilmiş, FutbolOkulu’na bağlı olmayan takım yetkileri korunur.
7. Bir kişi birden çok kulüpte çalışabilir: aynı e-posta tek Quadra Lab kullanıcısıdır, yetkiler kulüp başına ayrı tutulur ve her kulübün FutbolOkulu çekimi yalnız o kulübün yetkisini değiştirir.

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
| `GET /v1/integrations/futbolokulu/results?cursor=` | Sonuçların FutbolOkulu’na aktarımı, şema 2 |
| `GET /v1/integrations/futbolokulu/dictionary` | Sürümlü test ve ölçüm sözlüğü |
| `PUT /v1/integrations/futbolokulu/mappings` | FutbolOkulu tarafından sporcu veya takım eşleme |
| `POST /v1/integrations/futbolokulu/athlete-links` | Yöneticinin önceden açılmış profili FutbolOkulu sporcusuna bağlaması |
| `GET/POST /v1/integrations/futbolokulu/sandbox…` | Deneme kulübü bilgisi ve senaryolar |

Sahte bir FutbolOkulu sunucusuyla uçtan uca test repoda hazır: `backend/tests/test_futbolokulu_sync.py`.

## Sporcu eşleme, onay ve yarıda kalan çekim

### Kalıcı kimlik

- Quadra Lab, FutbolOkulu’nun kalıcı sporcu ve takım kimliklerini (`fo-athlete-…`, `fo-team-…`) esas alır. Eşleme sporcuya bağlıdır, takıma değil: sporcu takım değiştirince eşleme ve geçmiş sonuçlar korunur, sadece yeni takım üyeliği açılır.
- Her sonuç, ölçüm anındaki takımı `teamExternalId` alanında taşır. Sonradan takım değişse de eski sonucun takımı değişmez.

### Önceden açılmış profili bağlama

- Kadro çekiminde, eşlemesi olmayan bir FutbolOkulu sporcusu Quadra Lab’de eşlemesi olmayan bir profille ad ve doğum yılı olarak eşleşirse Quadra Lab yeni profil açmaz. Bu sporcu çekim özetinde `pending_matches` listesine düşer (dış kimlik, takım, ad, doğum yılı, aday profiller).
- Kulüp yöneticisi doğru profili seçer: `POST /v1/integrations/futbolokulu/athlete-links` gövdesi `{"athlete_id": "ath_…", "external_id": "fo-athlete-…"}`.
- Bağlantıdan sonra profilin tüm geçmiş sonuçları bir sonraki sonuç çekiminde yeni aktarım kaydı olarak gelir. Yanıt kaç sonucun kuyruğa girdiğini `results_queued` ile söyler.
- Çekim o dış kimlik için ölçümü olmayan bir profil açmışsa, onun üyelikleri seçilen profile taşınır ve boş profil silinir. Ölçümü olan iki profil hiçbir zaman birleştirilmez (`409 external_id_already_mapped`).
- Aynı iş FutbolOkulu tarafından da yapılabilir: `PUT /v1/integrations/futbolokulu/mappings` gövdesi `{"mappings":[{"type":"athlete","quadraId":"ath_…","externalId":"fo-athlete-…"}]}`. Bir satır bile reddedilirse hiçbiri kaydedilmez (`422 mapping_rejected`, satır satır `errors`).

### Yarıda kalan çekim

Quadra Lab önce kulüp, takımlar, kadrolar ve antrenörlerin hepsini okur, sonra tek bir işlemde uygular. Okuma sırasında herhangi bir istek hata verirse hiçbir şey değişmez: üyelikler kapanmaz, antrenör yetkileri silinmez, son başarılı çekim geçerli kalır. Bu durum testle doğrulandı.

### Onayın geri çekilmesi

FutbolOkulu sporcunun `quadra_consent` değerini `false` gönderdiğinde veya Quadra Lab’de onay geri çekildiğinde:

1. Yeni deneme başlatılamaz (`409 consent_withdrawn`).
2. Açık oturumlarda bekleyen katılım atlanır. Çekim, yükleme veya analiz aşamasındaki denemeler iptal edilir; videoları analiz edilmez.
3. Sporcunun yayımlanmış tüm sonuçları daha yüksek revizyonla `status: "revoked"`, `revokeReason: "consent_withdrawn"` olarak aktarılır. FutbolOkulu bunları profilden kaldırır.
4. Sporcu kadrodan çıkarılmaz, eşleme korunur.
5. Onay yeniden verilirse yalnız bu nedenle iptal edilmiş sonuçlar yine daha yüksek revizyonla `published` olarak gelir.

## Sonuçların FutbolOkulu’na aktarımı

FutbolOkulu.org, eşleşmiş sporcuların test sonuçlarını Quadra Lab’deki tek bir uç noktadan, imleçle sayfa sayfa çeker. Quadra Lab sonuç göndermez; FutbolOkulu kendi zamanlamasıyla ister.

### Bağlantı ve anahtar

- Kulüp yöneticisi Quadra Lab’de bağlantıyı onaylar ve tek seferlik gösterilen bir sonuç anahtarı (`qli_…`) alır. Bu anahtarı FutbolOkulu panelindeki kulüp ayarına girer.
- FutbolOkulu her istekte `Authorization: Bearer <sonuç anahtarı>` başlığını gönderir. Anahtar tek kulübe bağlıdır; başka kulübün kadro, video veya sonuçlarına erişemez.
- Yeni anahtar üretilince eskisi hemen geçersiz olur (`401 invalid_key`).
- Taban adresi (canlı ve deneme ortamı aynı): `https://lab.quadrafutbol.com`. Deneme kulübünü ayıran şey anahtarıdır.

### Platform anahtarı (tüm kulüpler için tek anahtar)

Kulüp başına anahtar dağıtmak yerine FutbolOkulu tek bir **platform anahtarı** (`qlp_…`) kullanabilir. Bu belgedeki bütün Quadra Lab uç noktaları (sonuçlar, sözlük, eşlemeler, deneme kulübü, çekim) iki anahtar türüyle de çalışır.

- Platform anahtarını Quadra Lab ekibi sunucuda üretir ve güvenli kanaldan iletir. Anahtar **yalnız FutbolOkulu sunucusunda** durur; mobil uygulamaya, tarayıcıya veya kulüp paneline konmaz.
- Her istekte kulüp `X-Quadra-Club` başlığıyla seçilir. Değer FutbolOkulu’nun kendi kulüp kimliğidir (`GET /club` yanıtındaki `id`, ör. `fo-club-83`) veya Quadra Lab kulüp kimliğidir (`quadraClubId`).
- Anahtar yalnız **bağlantıyı onaylamış** kulüplerde çalışır: kulüp yöneticisi Quadra Lab’de FutbolOkulu bağlantısını açmış olmalıdır (FutbolOkulu kulüp anahtarını girmesi veya bağlantıyı onaylaması). Onay vermemiş, onayını geri çekmiş veya var olmayan kulüp aynı yanıtı alır: `403 club_not_connected`.
- `GET /v1/integrations/futbolokulu/clubs` (yalnız platform anahtarıyla, başlıksız) onaylı kulüpleri listeler:

```json
{ "clubs": [
  { "clubId": "fo-club-83", "quadraClubId": "org_…", "name": "Örnek Spor Kulübü",
    "sandbox": false, "plan": "pro", "connectedAt": "2026-12-20T18:02:11+00:00" },
  { "clubId": "fo-club-sandbox", "quadraClubId": "org_…", "name": "FutbolOkulu Test Kulübü",
    "sandbox": true, "plan": "pro", "connectedAt": "…" } ] }
```

- Sonuç imleci (`cursor`) kulübe özeldir; her kulüp için ayrı saklanır.
- İstek sınırı: kulüp başına dakikada 120, platform anahtarının toplamı dakikada 1.200.
- Kulüp yöneticisi onayı Quadra Lab’de istediği an geri çekebilir; o kulüpte platform anahtarı hemen `403 club_not_connected` döner. Yeniden onaylanınca eşlemeler ve geçmiş geri gelir.
- Platform anahtarı sızarsa onaylı bütün kulüpler etkilenir. Bu yüzden Quadra Lab ekibi anahtarı istendiği an iptal edip yenisini üretir; iptal edilen anahtar `401 invalid_key` döner. Kulüp anahtarları (`qli_…`) etkilenmez ve çalışmaya devam eder.

Örnek:

```
GET /v1/integrations/futbolokulu/results?cursor=
Authorization: Bearer qlp_…
X-Quadra-Club: fo-club-83
```

### GET /v1/integrations/futbolokulu/results?cursor=&limit=100

Son imleçten bu yana değişen sonuçları **aktarım sırasıyla** döner, ölçüm tarihine göre değil. Yeni ölçülen, düzeltilen, iptal edilen ve sonradan eşlenen sonuçların hepsi bu sırada sona eklenir; bu yüzden eski tarihli bir sonuç sonradan eşlense de kaçırılmaz. `limit` 1–500, varsayılan 100. İlk çekimde `cursor` boş gönderilir.

Örnek yanıt (deneme kulübünden alındı):

```json
{
  "items": [
    {
      "schemaVersion": 2,
      "externalResultId": "qlr_01abde20767842e988e1",
      "revision": 1,
      "status": "published",
      "athleteExternalId": "fo-athlete-951",
      "teamExternalId": "fo-team-83",
      "testCode": "cmj",
      "protocolVersion": 1,
      "protocolParams": {},
      "measuredAt": "2026-10-15T14:02:00Z",
      "validAttempts": 2,
      "totalAttempts": 2,
      "measurement": { "qualifier": "estimated", "algorithmVersion": "cmj-flight-0.1.0" },
      "metrics": [
        { "code": "jump_height", "value": 25.0, "unit": "cm", "method": "flight_time", "qualifier": "estimated" },
        { "code": "flight_time", "value": 451.5, "unit": "ms", "method": "video", "qualifier": "estimated" }
      ],
      "updatedAt": "2026-12-20T20:17:54Z"
    }
  ],
  "nextCursor": "djE6Mg",
  "hasMore": true
}
```

İki taraflı ve parametreli bir ölçüm (şut hızı, ileride) aynı kodla, taraf ve parametreyle ayrı satır olarak gelir:

```json
"protocolParams": { "ball_size": "4" },
"metrics": [
  { "code": "shot_speed", "value": 74, "unit": "km/h", "method": "video", "side": "right", "params": { "ball_size": "4" }, "qualifier": "estimated" },
  { "code": "shot_speed", "value": 61, "unit": "km/h", "method": "video", "side": "left",  "params": { "ball_size": "4" }, "qualifier": "estimated" }
]
```

| Alan | Anlamı |
| --- | --- |
| `schemaVersion` | Sonuç şeması sürümü; şu an 2. Yeni alanlar eklenebilir, var olanların anlamı değişmez |
| `externalResultId` | Quadra Lab sonuç kimliği; düzeltmelerde değişmez |
| `revision` | Her değişiklikte artar |
| `status` | `published` geçerli sonuç; `revoked` iptal edildi |
| `revokeReason` | Yalnız `revoked` iken: `insufficient_valid_attempts` (deneme geçersiz sayıldı veya başka sporcuya taşındı) ya da `consent_withdrawn` |
| `athleteExternalId`, `teamExternalId` | FutbolOkulu kimlikleri; takım, ölçüm anındaki takımdır |
| `testCode`, `protocolVersion` | Test ve protokol sürümü; anlamları sözlükte |
| `protocolParams` | Protokolün sabit parametreleri (mesafe, top boyu, çıkış tipi). CMJ’de boş |
| `measuredAt` | Ölçüm zamanı, UTC, `Z` ile |
| `validAttempts`, `totalAttempts` | Sonucu oluşturan geçerli deneme sayısı ve değerlendirilen toplam deneme |
| `measurement.qualifier` | `estimated` telefon videosundan otomatik, `manual` antrenör elle işaretledi veya girdi, `mixed` ikisi birden |
| `measurement.algorithmVersion` | Değeri üreten algoritma sürümü |
| `metrics[]` | `code`, `value`, `unit`, `method`, `qualifier`; gerekiyorsa `side` (`left`/`right`) ve `params` |
| `updatedAt` | Bu revizyonun oluştuğu zaman |

### GET /v1/integrations/futbolokulu/dictionary

Aynı anahtarla, sürümlü test ve ölçüm sözlüğünü JSON olarak döner (`dictionaryVersion`, şu an 1). Dosyanın kendisi bu belgeye ektir (`metric_dictionary.json`). İçeriği:

- Her test için kod, ad, açıklama, durum (`active` veya `planned`), protokol sürümü.
- Her ölçüm için kod, ad, birim, ondalık, karşılaştırma yönü (`higher_better` / `lower_better`), ana ölçüm mü, iki taraflı mı, hangi parametreleri taşıdığı.
- Oturum özeti kuralı (`sessionSummary`): örneğin CMJ için “geçerli iki denemeden en iyi değer”, şut hızı için “her ayak için en yüksek hız”.
- Karşılaştırma koşulları (`comparableWhen`): iki sonuç yalnız bu alanlar aynıysa karşılaştırılır. Örnek: şut hızında `testCode`, `protocolVersion`, `side`, `params.ball_size`.
- `qualifiers`, `revokeReasons` ve parametre değerlerinin Türkçe adları.

Şu an 12 test tanımlı; yalnız `cmj` aktif, diğerleri sözleşmesi sabit ama ölçümü henüz yapılmayan `planned` durumunda. Sözlük değişince `dictionaryVersion` artar; eski kodların anlamı değiştirilmez, yeni kod eklenir.

### FutbolOkulu tarafında işleme kuralları

1. Sonucu kaynak + `externalResultId` anahtarıyla ekler veya günceller; aynı sonuç iki kez yazılmaz.
2. Elindeki revizyondan düşük veya eşit bir kayıt gelirse yok sayar. Aynı sayfayı yeniden çekmek güvenlidir.
3. `status: "revoked"` gelen sonucu sporcunun profilinden kaldırır. Doğru sporcuya yeniden bağlanan sonuç, doğru profile ayrıca gelir.
4. Sayfadaki tüm kayıtları uyguladıktan sonra `nextCursor` değerini saklar; `hasMore` true ise hemen sonraki sayfayı ister. Kayıt uygulanmadan imleç ilerletilmez.
5. Önerilen sıklık: saatte bir ve kulüp panelinde elle “şimdi çek”.

Yanıtta video veya video adresi bulunmaz; videolar Quadra Lab’de kalır.

### Hata yanıtları

Bu uç noktalar hatayı düz biçimde döner: `{"error": "<kod>", "message": "<açıklama>"}`.

| HTTP | `error` | Anlamı ve yapılacak |
| --- | --- | --- |
| 401 | `missing_key` | `Authorization` başlığı yok |
| 401 | `invalid_key` | Anahtar geçersiz, iptal edilmiş veya yenilenmiş. Kulüp yeni anahtar üretmeli |
| 400 | `club_required` | Platform anahtarıyla `X-Quadra-Club` başlığı gönderilmedi |
| 403 | `club_not_connected` | Platform anahtarıyla seçilen kulüp bağlantıyı onaylamamış, onayını geri çekmiş veya yok |
| 403 | `platform_key_required` | `GET /clubs` kulüp anahtarıyla çağrıldı; yalnız platform anahtarıyla çalışır |
| 400 | `invalid_cursor` | İmleç çözülemedi. Son geçerli `nextCursor` ile devam edin; tam yeniden çekim için boş imleç gönderin |
| 429 | `rate_limited` | Anahtar başına dakikada 120 istek aşıldı. `Retry-After` başlığındaki saniye kadar bekleyin |
| 422 | `mapping_rejected` | Eşlemelerin bir kısmı geçersiz; `errors` satır satır neden verir, hiçbiri kaydedilmez |
| 403 | `not_sandbox` | Senaryo uç noktası canlı kulüp anahtarıyla çağrıldı |
| 404 | `not_found` | Senaryoda verilen sporcu deneme kulübünde yok |

Örnek:

```
GET /v1/integrations/futbolokulu/results?cursor=zzz
400 {"error": "invalid_cursor", "message": "İmleç geçersiz; son geçerli nextCursor ile devam edin"}
```

## Entegrasyon testi: deneme kulübü

### Ortam

- Taban adresi: `https://lab.quadrafutbol.com`
- Kulüp: **FutbolOkulu Test Kulübü** (Pro, yalnız test verisi).
- Anahtar: Quadra Lab ekibi bir kez üretir ve güvenli kanaldan iletir. Belgede veya e-postada düz metin olarak yer almaz.
- Platform anahtarıyla: `X-Quadra-Club: fo-club-sandbox`.
- Takımlar: `fo-team-83` (U14 A), `fo-team-84` (U15).

### Hazır veri

| Sporcu | Dış kimlik | Takım | CMJ sonuçları |
| --- | --- | --- | --- |
| Ali Yılmaz | `fo-athlete-951` | U14 A | 15.10.2026: 25 cm, 15.11.2026: 27 cm, 15.12.2026: 28 cm |
| Berk Demir | `fo-athlete-952` | U14 A | 15.12.2026: 31 cm |
| Can Öztürk | `fo-athlete-953` | U14 A | 15.12.2026: 24 cm |
| Deniz Kaya | `fo-athlete-954` | U14 A | 15.12.2026: 27,5 cm |
| Efe Şahin | `fo-athlete-955` | U15 | 15.12.2026: 30 cm |
| Geç Eşlenen | eşlemesiz | U14 A | 15.12.2026: 26 cm (eşlenince gelir) |

Her sonuç iki geçerli otomatik denemeden oluşur. `GET /v1/integrations/futbolokulu/sandbox` sporcuların güncel listesini ve Quadra Lab kimliklerini döner.

### Senaryo uç noktaları

`POST /v1/integrations/futbolokulu/sandbox/{senaryo}?athleteExternalId=fo-athlete-…` (yalnız deneme anahtarıyla). Her çağrı yeni bir aktarım kaydı üretir; sonucu `results` ile çekersiniz.

| Senaryo | Ne olur | Beklenen aktarım |
| --- | --- | --- |
| `new_result` | Sporcuya ertesi güne yeni CMJ ölçümü eklenir | Yeni `externalResultId`, `revision: 1` |
| `correct` | Son sonuca daha iyi bir geçerli deneme eklenir | Aynı kimlik, daha yüksek revizyon, yeni değer, aynı `measuredAt` |
| `revoke` | Son sonucun denemeleri geçersiz sayılır | Aynı kimlik, daha yüksek revizyon, `revoked`, `insufficient_valid_attempts` |
| `reassign` | Son sonucun denemeleri `toAthleteExternalId` sporcusuna taşınır (varsayılan Berk → Can) | Eski kimlik daha yüksek revizyonla `revoked`, hedef sporcuda yeni kimlikle `published` |
| `withdraw_consent` | Sporcunun onayı geri çekilir | Tüm sonuçları `revoked`, `consent_withdrawn` |
| `restore_consent` | Onay geri verilir | Aynı sonuçlar daha yüksek revizyonla `published` |

Örnek:

```
POST /v1/integrations/futbolokulu/sandbox/correct?athleteExternalId=fo-athlete-951
200 {"scenario": "correct", "externalResultId": "qlr_d1b9…", "revision": 2, "status": "published"}
```

Geç eşleme: “Geç Eşlenen” profili için FutbolOkulu tarafında bir sporcu kimliği belirleyip `PUT /v1/integrations/futbolokulu/mappings` ile bağlayın; 26 cm’lik sonuç bir sonraki çekimde gelir.

### Ortak kabul testi

1. Boş imleçle tüm sonuçları çekin: 7 sonuç gelmeli, eşlemesiz sporcunun sonucu gelmemeli. Ali’nin üç sonucu farklı tarihlerle profiline düşmeli.
2. Aynı çekimi `nextCursor` ile tekrarlayın: kayıt gelmemeli. Boş imleçle tekrar edin: aynı kayıtlar gelmeli, FutbolOkulu’nda kopya oluşmamalı.
3. `correct` (Ali): Ali’nin 15.12 sonucu yerinde güncellenmeli, kopya olmamalı.
4. `revoke` (Can): Can’ın sonucu profilden kalkmalı.
5. Geç eşleme: “Geç Eşlenen” bağlandıktan sonra 15.12 tarihli sonucu gelmeli.
6. `withdraw_consent` (Deniz) ve ardından `restore_consent`: sonuç önce kalkmalı, sonra geri gelmeli.
7. Hatalar: yanlış anahtarla `401 invalid_key`, `cursor=zzz` ile `400 invalid_cursor`, dakikada 120’den fazla istekle `429 rate_limited` ve `Retry-After`.
8. Kontrol: iki taraf ekranda sporcu sayısını, sonuç sayısını ve Ali’nin son değerini (28,5 cm, revizyon 2) karşılaştırır.

Deneme kulübü gerektiğinde sıfırdan kurulup yeni anahtar üretilebilir.

## CMJ çekimini FutbolOkulu uygulamasından başlatma

Antrenör FutbolOkulu uygulamasında sporcuyu seçer, talimatları görür, videoyu çeker ve sonucu aynı ekranda alır. Analiz Quadra Lab sunucusunda yapılır.

### Yetki modeli

- **FutbolOkulu sunucusu** kulübün sonuç anahtarıyla (`qli_…`) veya platform anahtarı + `X-Quadra-Club` ile oturum açar, deneme oluşturur, durumu okur.
- Deneme oluşturulunca yanıtta **denemeye özel yükleme yetkisi** (`qlup_…`) gelir: yalnız o denemenin videosunu yükler ve durumunu okur, 60 dakika geçerlidir. FutbolOkulu sunucusu bu yetkiyi kendi mobil uygulamasına iletir. Kulüp anahtarı mobil uygulamaya hiç verilmez.
- Aynı `attemptId` ile deneme tekrar oluşturulursa ve video henüz yüklenmediyse yeni bir yükleme yetkisi verilir; öncekiler geçersiz olur.

### Çekim talimatları

`GET /v1/integrations/futbolokulu/protocols/cmj` (isteğe bağlı `?version=1`) sürümlü talimatı döner. Alanlar:

- `capture`: yatay çekim, yandan görünüm, telefon yerden 10–30 cm, 2–3 m uzakta, sabit; en az 50 fps (önerilen 120, tercih 240/120/60), en az 720p; MP4 veya MOV, en fazla 200 MB; kayıt inişten ~0,7 sn sonra biter, en fazla 8 sn. Kadrajda ayaklar, ayak bilekleri, dizler ve kalça her an görünür.
- `athlete`: başlangıç duruşu, eller belde (kol savurmak yok), kalkış, havada dizler gergin, iniş.
- `attempts`: 2 geçerli deneme gerekir, oturumda sporcu başına en fazla 5 deneme, 30–60 sn dinlenme; oturum sonucu geçerli denemelerin en yükseği; geçerlilik kuralları.
- `steps`: 7 Türkçe adım, her biri ilgili medyaya bağlı.
- `preflight`: uygulamanın çekimden önce kontrol edebileceği koşullar (sabitlik, yatay, fps, ışık, kadrajda sporcu, kayıt başında 1 sn bekleme) ve antrenöre gösterilecek mesajlar.
- `reasonCodes`: analiz sonrası neden kodları; her biri `action` (`retake`, `review`, `none`) ve antrenöre gösterilecek `coachMessage` ile.
- `media`: `cmj-kamera-yerlesimi.svg` (telefonun yeri, yüksekliği, mesafesi, kadraj) ve `cmj-hareket.svg` (eller belde hareket döngüsü, animasyonlu SVG). Adresler yanıttaki `url` alanında; görseller anahtarsız açıktır, resim bileşenine doğrudan verilebilir ve önbelleğe alınabilir.

Talimat oturumun protokol sürümüyle eşleşir: oturum yanıtındaki `protocolVersion` ile talimat istenir.

### Uç noktalar

| İşlem | Uç nokta | Yetki |
| --- | --- | --- |
| Talimat | `GET /v1/integrations/futbolokulu/protocols/cmj` | Kulüp anahtarı |
| Oturum aç | `POST /v1/integrations/futbolokulu/capture/sessions` | Kulüp anahtarı |
| Oturum durumu ve sonuç | `GET /v1/integrations/futbolokulu/capture/sessions/{sessionId}` | Kulüp anahtarı |
| Oturumu kapat | `POST /v1/integrations/futbolokulu/capture/sessions/{sessionId}/close` | Kulüp anahtarı |
| Deneme oluştur | `POST /v1/integrations/futbolokulu/capture/sessions/{sessionId}/attempts` | Kulüp anahtarı |
| Video yükle, analizi başlat | `PUT /v1/integrations/futbolokulu/capture/uploads/{attemptId}` (multipart, alan `file`) | Yükleme yetkisi |
| Deneme durumu | `GET /v1/integrations/futbolokulu/capture/attempts/{attemptId}` | Yükleme yetkisi veya kulüp anahtarı |

Analizi videonun yüklenmesi başlatır. CMJ analizi genelde birkaç saniye sürer; deneme durumu `analyzing` iken 2 sn arayla sorgulayın.

### Tekrar gönderim (bağlantı koparsa)

- Oturum: aynı `clientSessionId` ile tekrar gönderilirse yeni oturum açılmaz, aynı oturum `200` ile döner (ilk açılış `201`).
- Deneme: `attemptId` istemcide üretilir (UUID önerilir). Aynı kimlikle tekrar gönderilirse aynı deneme döner.
- Video: aynı dosya tekrar yüklenirse yeni analiz açılmaz, mevcut durum döner. Analizi bitmiş denemeye farklı video yüklenemez (`409 already_analyzed`); yeni çekim yeni `attemptId` ile yapılır.

### Örnek: oturum açma

```
POST /v1/integrations/futbolokulu/capture/sessions
Authorization: Bearer qli_…
{ "clientSessionId": "fo-ses-2026-12-21-u14a-1", "teamExternalId": "fo-team-83",
  "athleteExternalIds": ["fo-athlete-951"], "coachEmail": "antrenor@kulup.org" }

201
{ "sessionId": "ses_1c2e1e59f6c04ce9879d", "clientSessionId": "fo-ses-2026-12-21-u14a-1",
  "teamExternalId": "fo-team-83", "testCode": "cmj", "protocolVersion": 1, "sessionDate": "2026-12-21",
  "status": "open",
  "athletes": [ { "athleteExternalId": "fo-athlete-951", "requiredValidAttempts": 2, "validAttempts": 0,
                  "attemptsUsed": 0, "maxAttempts": 5, "remainingAttempts": 5, "complete": false,
                  "attempts": [], "result": null } ] }
```

`coachEmail` isteğe bağlıdır; Quadra Lab'de o takıma yetkili bir kullanıcıya karşılık gelirse oturum onun adına açılır, yoksa bağlantıyı onaylayan yöneticinin adına. `testCode` varsayılan `cmj`, `sessionDate` varsayılan bugün.

### Örnek: deneme ve yükleme

```
POST /v1/integrations/futbolokulu/capture/sessions/ses_1c2e…/attempts
Authorization: Bearer qli_…
{ "attemptId": "fo-att-7f3c2a91", "athleteExternalId": "fo-athlete-951",
  "capturedAt": "2026-12-21T15:04:10Z", "device": { "model": "Pixel 8", "fps": 120 } }

201
{ "attemptId": "fo-att-7f3c2a91", "sessionId": "ses_1c2e…", "athleteExternalId": "fo-athlete-951",
  "status": "uploading", "capturedAt": "2026-12-21T15:04:10Z", "measurement": null,
  "reasonCode": null, "action": null, "coachMessage": null,
  "upload": { "method": "PUT", "url": "/v1/integrations/futbolokulu/capture/uploads/fo-att-7f3c2a91",
              "field": "file", "token": "qlup_…", "expiresAt": "2026-12-21T16:04:10Z",
              "maxBytes": 209715200, "containers": ["mp4", "mov"] } }

PUT /v1/integrations/futbolokulu/capture/uploads/fo-att-7f3c2a91
Authorization: Bearer qlup_…
Content-Type: multipart/form-data  (file=@cmj.mp4)
```

Hatalı kadraj:

```json
{ "attemptId": "fo-att-7f3c2a91", "status": "retake_required", "measurement": null,
  "reasonCode": "feet_out_of_frame", "action": "retake",
  "coachMessage": "Ayaklar kadraj dışında kaldı. Telefonu biraz uzaklaştırın veya ayak hizasına indirin, tekrar çekin." }
```

Geçerli deneme:

```json
{ "attemptId": "fo-att-7f3c2a92", "status": "valid",
  "measurement": { "metrics": [ { "code": "jump_height", "value": 31.0, "unit": "cm", "method": "flight_time" },
                                { "code": "flight_time", "value": 503.0, "unit": "ms", "method": "video" } ],
                   "qualifier": "estimated", "algorithmVersion": "cmj-flight-0.1.0" },
  "reasonCode": null, "action": null, "coachMessage": null }
```

Deneme durumları: `uploading` (video bekleniyor), `analyzing`, `valid`, `retake_required` (neden koduna göre tekrar çekin), `review_required` (otomatik ölçüm emin olamadı, Quadra Lab'de antrenör incelemesi bekler), `cancelled` (ör. onay geri çekildi).

### Örnek: oturumun nihai sonucu

`GET /v1/integrations/futbolokulu/capture/sessions/{sessionId}` her sporcu için geçerli deneme sayısını, kalan denemeyi ve yayımlanan sonucu verir. `result`, sonuç akışındaki kaydın aynısıdır (aynı `externalResultId`):

```json
{ "athleteExternalId": "fo-athlete-951", "requiredValidAttempts": 2, "validAttempts": 2,
  "attemptsUsed": 3, "maxAttempts": 5, "remainingAttempts": 2, "complete": true,
  "attempts": [ … ],
  "result": { "schemaVersion": 2, "externalResultId": "qlr_c19bf390274e4c888c64", "revision": 1,
              "status": "published", "testCode": "cmj", "protocolVersion": 1,
              "measuredAt": "2026-12-21T15:05:02Z", "validAttempts": 2, "totalAttempts": 3,
              "metrics": [ { "code": "jump_height", "value": 31.0, "unit": "cm", … } ], … } }
```

İki geçerli denemeden sonra sonuç yayımlanır ve sonuç akışına (`GET …/results`) da düşer; FutbolOkulu aynı `externalResultId` ile ikinci kez yazmaz. Sonradan daha iyi bir geçerli deneme eklenirse aynı kimlik, daha yüksek revizyonla güncellenir.

### Hata kodları (çekim)

| HTTP | `error` | Anlamı |
| --- | --- | --- |
| 422 | `team_not_mapped` | Takım Quadra Lab'de eşlenmemiş; önce kadro çekimi |
| 422 | `athletes_rejected` | `errors[]` içinde sporcu başına `athlete_not_mapped`, `athlete_not_in_team` veya `consent_withdrawn`; oturum açılmaz |
| 422 | `athlete_not_in_session` | Sporcu bu oturumda değil |
| 409 | `session_closed` | Oturum kapalı |
| 409 | `attempt_limit_reached` | Sporcu için 5 deneme doldu |
| 409 | `attempt_id_conflict` | `attemptId` başka oturum veya sporcu için kullanılmış |
| 409 | `consent_withdrawn` | Sporcunun ölçüm onayı geri çekilmiş |
| 409 | `already_analyzed` | Analizi bitmiş denemeye farklı video |
| 413 | `video_too_large` | 200 MB üstü |
| 415 | `unsupported_video` | MP4 veya MOV değil |
| 401 | `invalid_upload_token` | Yükleme yetkisi yanlış veya yenilenmiş |
| 401 | `upload_token_expired` | Süresi doldu; denemeyi aynı `attemptId` ile yeniden oluşturun |
| 402 | `pro_required` | Kulüp Pro değil |

### Deneme ortamında benzetim

Deneme kulübünde gerçek CMJ videosu çekmeden ekranları denemek için yükleme isteğine `X-Quadra-Simulate` başlığı eklenebilir. `valid:31.5` geçerli bir deneme (cm) üretir; bir neden kodu (ör. `feet_out_of_frame`, `landing_not_in_frame`, `camera_moved`) o hatayı üretir. Başlık yoksa gerçek analiz çalışır. Canlı kulüplerde bu başlık reddedilir (`403 not_sandbox`).

### Ortak kabul testi: CMJ çekimi

1. FutbolOkulu uygulaması `protocols/cmj` talimatını ve iki görseli gösterir.
2. Oturum `clientSessionId` ile açılır; aynı istek tekrar gönderilince aynı `sessionId` döner.
3. Deneme oluşturulur, `X-Quadra-Simulate: feet_out_of_frame` ile yüklenir: ekranda tekrar çekim uyarısı ve `coachMessage` görünür.
4. Bağlantı kopması: aynı `attemptId` ile deneme tekrar oluşturulur, aynı video iki kez yüklenir; tek deneme ve tek analiz kalır.
5. İki geçerli deneme (gerçek video veya `valid:<cm>`): ölçüm aynı ekranda görünür, oturum `complete: true` olur, `result.externalResultId` sonuç akışındaki kayıtla aynıdır.
6. Gerçek bir CMJ videosuyla (benzetimsiz) en az bir deneme yapılır ve ölçüm ile `coachMessage` akışı doğrulanır.

## FutbolOkulu ekibine açık sorular

- [x] Sporcu kimlikleri sezonlar arası kalıcı mı? Evet, FutbolOkulu ekibi kalıcı kimlik kullanılmasını istedi.
- [x] Mevcut kulüp kayıt sürecinde alınan ölçüm izni FutbolOkulu tarafından esas alınır; ikinci mobil teyit istenmez.
- [ ] Bir antrenörün birden çok kulüpte görevi olabiliyor mu? Quadra Lab’de bir e-posta tek kullanıcıya karşılık gelir.
- [ ] Değişiklikleri itmek için webhook mümkün mü? Quadra Lab saatte bir otomatik ve elle tetiklenince çeker.


## FutbolOkulu tarafından yönetilen aktif kulüpler (21 Aralık 2026)

Kulüp başına Quadra Lab hesabı/onayı gerektiren manuel bağlantı korunur. FutbolOkulu sunucusunun kendi abonelikleri için otomatik bağlantı hazırlaması ayrıca yetkilendirilir: mevcut platform anahtarına yalnız sistem yöneticisi `python -m app.admin_cli platform-key enable-managed --id pk_...` ile bu yetkiyi verir. Varsayılan kapalıdır. Bu, Quadra Pro planını veya insan kullanıcı erişimini açmaz; aktif FutbolOkulu kulüplerine uygulamadan CMJ ölçümü sağlar.

- `PUT /v1/integrations/futbolokulu/managed-clubs/{fo-club-ID}`: `{name, active, expiresAt}`. HTTPS ve platform anahtarı gerekir. `expiresAt` en fazla 35 dakika ileri olabilir; FutbolOkulu 30 dakikalık yetkiyi 15 dakikada bir ve gerektiğinde uygulamadan yeniler. Pasif/silinmiş/süresi bitmiş kulüp kapatılır. Aynı kimlik tekrar gönderilince yeni kulüp açılmaz. Başka platforma ait veya eski manuel bağlantı sessizce sahiplenilmez.
- `PUT .../{fo-club-ID}/roster`: `{teamId, teamName, athletes:[{id,firstName,lastName,birthYear,jerseyNumber}], measurementConsentConfirmed:true, consentSource:club_registration, confirmedBy:fo-user-ID}`. Yalnız seçili test sporcuları; telefon, e-posta, adres, kimlik veya sağlık bilgisi alınmaz. Ölçüm izni kulüp kayıt sürecinden esas alınır; geri çekilmiş onay bu uç noktada yeniden açılmaz.
- Kulüp hazırlama arka planda sporcu aktarmaz. Takım/sporcu eşlemesi kalıcı dış kimlikle yapılır; aynı isimler otomatik birleştirilmez. Farklı platform anahtarları arasında yönetilen kulüp erişimi paylaşılmaz.
- Kısa ömürlü aktiflik doğrulaması sona ererse yeni oturum ve var olan video yükleme yetkisi kapanır. Kaynak askıya alınırsa mevcut ölçümler silinmez; yeni test/video engellenir.
- Her yönetilen kulübün ayrı, giriş yapamayan bir ölçüm servis kimliği vardır. Bu kimliğe parola, giriş tokeni veya yönetici üyeliği verilmez; ölçüm oturumundaki teknik sahiplik için kullanılır.

FutbolOkulu mobil istemcisinden ek `measurement_consent` alanı istenmez. Kamera arka kamerada, sessiz ve yatay kayıt yapar; desteklenen en az 50 fps doğrulanmadan kayıt başlatmaz. Analiz hizmeti dosyanın gerçek kare hızını ve protokol geçerliliğini ayrıca denetler. Native kamera için yeni uygulama paketi gerekir; OTA ile eksik native modül eklenmez.

Ölçüm izni FutbolOkulu kulüp kayıt sürecinde alınır; mobil istemciden ikinci bir teyit istenmez. Güvenilir sunucu roster çağrısında `measurementConsentConfirmed: true` ve `consentSource: "club_registration"` ile mevcut izin dayanağını belirtir. Geri çekilmiş sporcu izni otomatik yeniden açılmaz.
