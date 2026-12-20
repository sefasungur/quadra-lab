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

## FutbolOkulu ekibine açık sorular

- [x] Sporcu kimlikleri sezonlar arası kalıcı mı? Evet, FutbolOkulu ekibi kalıcı kimlik kullanılmasını istedi.
- [ ] Veli onayı FutbolOkulu’nda tutulabilir mi, yoksa Quadra Lab’de mi alınmalı?
- [ ] Bir antrenörün birden çok kulüpte görevi olabiliyor mu? Quadra Lab’de bir e-posta tek kullanıcıya karşılık gelir.
- [ ] Değişiklikleri itmek için webhook mümkün mü? Şimdilik Quadra Lab günde bir kez ve elle tetiklenince çeker.
