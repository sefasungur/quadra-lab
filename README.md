# Quadra Lab — CMJ pilotu

Spesifikasyon 0.1, bölüm 8: tek telefon (Android), tek test (dikey sıçrama / CMJ), uçtan uca saha demosu.

```
mobile/   Expo (React Native) Android uygulaması
backend/  Python API + CMJ video analizi (FastAPI, SQLite, MediaPipe Pose)
```

Akış: mobil istemci → API → analiz kuyruğu → Python ölçüm işçisi → veritabanı → oturum özeti, sporcu profili, FutbolOkulu uç noktası.

## 1. Sunucu

Gereken: Python 3.11+, Linux/macOS (Windows'ta Docker önerilir).

```bash
cd backend
python -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt
mkdir -p models && curl -L -o models/pose_landmarker_full.task \
  https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task
python -m app.seed                     # demo kulüp, takım, 8 sporcu
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

Docker ile: `docker build -t quadra-api backend && docker run -p 8000:8000 -v quadra-data:/data quadra-api`

Demo giriş: `antrenor@quadra.lab` / `quadra123` (yönetici: `yonetici@quadra.lab`). Pilotta bu şifreyi değiştirin.

Saha pilotu için en kolayı: dizüstünde sunucuyu çalıştır, telefon aynı Wi-Fi'da olsun, uygulamada sunucu adresi olarak `http://<dizüstü-IP>:8000` gir. Analiz işçisi API süreci içinde çalışır (`QL_INLINE_WORKER=1`). Ayrı süreç için `QL_INLINE_WORKER=0` ile API'yi, `python -m app.worker` ile işçiyi başlat.

Testler: `pytest -q` (20 test: CMJ algılama + bölüm 8 teknik kabul kriterleri).

## 2. Mobil uygulama: Android ve iOS (Expo / EAS)

Kamera için `react-native-vision-camera` kullanıldığı için uygulama Expo Go'da değil, kendi build'inde çalışır.

```bash
cd mobile
npm install
npx eas-cli@latest login
npx eas-cli@latest init                       # projeyi Expo hesabına bağlar (app.json'a projectId yazar)
npx eas-cli@latest build -p android --profile pilot        # kurulabilir APK
# geliştirme için: --profile development, sonra `npx expo start --dev-client`
```

Sunucu adresi giriş ekranında yazılır; sabitlemek için `eas.json` → `pilot.env.EXPO_PUBLIC_API_URL`.
Ekran önizlemesi (tarayıcı, demo verisi): `npm run export:web && node scripts/build-preview.mjs`.

## 3. Pilot günleri

**Gün 1 — algılama doğrulaması.** 10–20 klip çek (yan, sabit, 2–3 m, ayak hizası, en az 120 fps). Sonra:

```bash
cd backend
python -m tools.cmj_check klipler/ --frames kareler/          # otomatik olaylar + numaralı kareler
# kareler/ içinden kalkış (iki ayak ucu havada ilk kare) ve iniş (ilk temas) karelerini yaz:
#   manual.csv →  dosya.mp4,182,241
python -m tools.cmj_check klipler/ --manual-csv manual.csv --out-csv sonuc.csv
```

Çıktı: otomatik geçerli oranı, uçuş süresi farkı (ortalama / mutlak / en büyük). 240 fps'te 1 kare = 4,2 ms, 120 fps'te 8,3 ms.

**Gün 2 — uygulama akışı.** Takım → CMJ oturumu → kurulum → sıradaki sporcu → çekim → sonuç / yeniden çekim. Denemeye dokunup “başka sporcuya taşı” ile yanlış sporcu düzeltmesini, uçak modunda çekip sonra açarak yeniden yüklemeyi dene.

**Gün 3 — gerçek takım oturumu + entegrasyon sözleşmesi.** Yönetici `POST /v1/integrations/futbolokulu/connect` ile anahtar alır; FutbolOkulu tarafı `PUT .../mappings` ve `GET .../results?cursor=` kullanır (örnek: `backend/tests/test_api.py`).

## 4. Ölçüm yöntemi (algoritma `cmj-flight-0.1.0`)

1. Video kare zaman damgalarıyla (PTS, değişken kare hızına dayanıklı) çözülür; her karede MediaPipe Pose ile ayak ucu, topuk, ayak bileği ve kalça noktaları bulunur.
2. Yer seviyesi: ayak uçlarının klip boyu medyan yüksekliği. Eşik bacak uzunluğuna göre ölçeklenir (kameraya uzaklıktan bağımsız).
3. Kalkış: iki ayak ucu da yerden ayrılır. İniş: bir ayak ucu yere döner. Kaba eşikle bulunan olaylar, yer gürültüsüne göre seçilen düşük eşiğe kadar genişletilir ve ayak ucu hızından alt-kare doğrulukla sıfır yüksekliğe uzatılır.
4. h = g·t²/8. Oturum sonucu: geçerli denemelerin en yükseği (protokolde ayarlı, varsayılan 2 geçerli deneme).
5. Yeniden çekim nedenleri: sporcu yok, ayak kadraj dışı, kalkış yok, iniş kadrajda değil, birden çok sıçrama, uçuş süresi aralık dışı (150–1000 ms), kare hızı < 50, telefon hareket etti.

Sentetik veride (60/120/240 fps) hata yarım kare içinde. Gerçek klip doğruluğu Gün 1'de ölçülecek.

## 5. Sporcu profili, yaş grubu ve gelişim raporu

- `GET /v1/athletes/{id}/profile`: 12 testin hepsi tek profilde; ölçülmeyenler boş döner. Son değer, değişim, kişisel en iyi, takım medyanı (dönem ve n ile) ve yaş grubu karşılaştırması.
- `GET /v1/norms`: kulüp içi yaş grubu dağılımı (son 12 ay, sporcu başına son sonuç, aynı protokol). Yüzdelik en az 5 sporcuyla verilir.
- `POST /v1/athletes/{id}/reports`: gelişim raporu. Uygulama karşılaştırmaları hesaplar, DeepSeek (`deepseek-v4-pro`) bunları Türkçe rapora çevirir: özet, güçlü yönler, gelişim alanları, çalışma önerileri, sakatlık riskine dair dikkat noktaları ve eksik testler. Sakatlık bölümü tıbbi tanı değildir.
- Yapay zekayı açmak için sunucuda `DEEPSEEK_API_KEY` tanımlayın. Model `QL_AI_MODEL` ile değişir (ör. daha ucuz `deepseek-flash`). Anahtar yoksa veya yanıt geçersizse rapor kural tabanlı üretilir; `QL_AI=off` yapay zekayı kapatır. Yapay zekaya sporcunun yalnız adı, yaşı ve hesaplanmış değerleri gider, soyadı ve video gitmez.
- Profil: `PATCH /v1/me`, `PATCH /v1/organization`, `PUT|DELETE /v1/organization/logo` (PNG/JPEG/WEBP, en fazla 2 MB, yalnız kulüp yöneticisi).

## 6. Sürümler, toplu ekleme, entegrasyon ve OTA

**Ücretsiz / Pro.** Ücretsiz: 1 takım, 25 sporcu, yalnız CMJ, reklamlı. Pro: sınırsız, yapay zeka raporu, Excel ile ekleme, FutbolOkulu bağlantısı, reklamsız. Kurallar `backend/app/plans.py`; plan `GET /v1/plan`.
- Abonelik RevenueCat ile (Google Play ve App Store). RevenueCat'te `pro` yetkisi (entitlement) ve aylık/yıllık paketli bir "current" offering tanımlayın. Uygulamada `EXPO_PUBLIC_RC_ANDROID_KEY` / `EXPO_PUBLIC_RC_IOS_KEY`. RevenueCat kullanıcı kimliği kulüp kimliğidir.
- RevenueCat web kancası: `POST /v1/billing/revenuecat`, yetkilendirme başlığı `QL_RC_WEBHOOK_SECRET`. Plan yalnız sunucuda değişir.

**Reklam (AdMob).** Yalnız ücretsiz sürümde ve yalnız Testler, Gruplar, Oturumlar listelerinde; sporcu, rapor ve çekim ekranlarında reklam yok. İstekler çocuklara yönelik, kişiselleştirilmemiş ve G içerik sınırıyla gönderilir. `app.json` içindeki AdMob uygulama kimlikleri Google'ın test kimlikleridir; yayından önce gerçekleriyle değiştirin. Afiş birimi: `EXPO_PUBLIC_ADMOB_ANDROID_BANNER` / `EXPO_PUBLIC_ADMOB_IOS_BANNER` (yoksa test reklamı).

**Excel ile toplu ekleme.** `GET /v1/athletes/import/template` şablonu, `POST /v1/athletes/import?dry_run=true|false` önizleme ve kayıt. .xlsx veya .csv (Türkçe Excel'in noktalı virgüllü CSV'si dahil), en fazla 1000 satır, 2 MB. Aynı ad, soyad ve doğum yılı tekrar eklenmez. Antrenör yalnız kendi takımlarına ekleyebilir.

**FutbolOkulu.org.** FutbolOkulu'ndan istenen uç noktalar: `docs/futbolokulu-api.md`. Uygulamada Profil → Entegrasyonlar. Antrenör yetkisi FutbolOkulu'ndaki takım sorumluluğundan gelir.

**OTA.** Uygulama kodu EAS Update ile güncellenir (`runtimeVersion: appVersion`, kanallar `eas.json`'da). İlk kez `npx eas-cli update:configure` çalıştırın, sonra `npx eas-cli update --channel pilot`. Test listesi, açıklamalar ve hangi testlerin açık olduğu sunucudan gelir (`GET /v1/catalog`, dosya `backend/app/catalog_default.json` veya `QL_CATALOG_PATH`); çekim kuralları oturumla birlikte protokolden gelir. Bunlar için uygulama güncellemesi gerekmez. Yeni bir *ölçüm türü* (yeni analiz kodu) ise sunucu güncellemesi ister.

**iOS.** Paket kimliği `lab.quadra.pilot`. `npx eas-cli build -p ios --profile pilot` (Apple Developer hesabı gerekir).

## 7. Kapsam dışı (pilot sonrası)

Sporcu/veli ekranları, web kulüp paneli, video saklama süresi ve silme akışı, Postgres + nesne deposu, cihaz içi analiz, diğer 11 test.
