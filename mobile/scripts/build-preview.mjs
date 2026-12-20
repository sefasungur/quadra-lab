// Web dışa aktarımını (dist-web) tek dosyalık, telefon çerçeveli bir önizleme sayfasına çevirir.
// Kullanım: EXPO_PUBLIC_DEMO=1 npx expo export --platform web --output-dir dist-web && node scripts/build-preview.mjs
import fs from 'node:fs';
import path from 'node:path';

const dist = path.resolve('dist-web');
const out = path.resolve(process.argv[2] || 'preview/index.html');
const html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
const src = html.match(/<script src="([^"]+)"/)[1];
let js = fs.readFileSync(path.join(dist, src), 'utf8');

// Görselleri data: URI olarak göm
js = js.replace(/"(\/assets\/[^"]+\.png)"/g, (m, p) => {
  const f = path.join(dist, p);
  if (!fs.existsSync(f)) return m;
  return JSON.stringify('data:image/png;base64,' + fs.readFileSync(f).toString('base64'));
});
js = js.replace(/<\/script/gi, '<\\/script');

const page = `<!DOCTYPE html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Quadra Lab uygulama önizlemesi</title>
<meta name="claude:search" content="Quadra Lab mobil uygulamasının tıklanabilir önizlemesi. Antrenör takım seçer, dikey sıçrama (CMJ) oturumu açar, sporcuları sırayla çeker ve sonuçları, yeniden çekim uyarılarını ve gelişim grafiğini görür. Koyu lacivert, neon yeşil vurgulu telefon ekranı.">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;800&display=swap" rel="stylesheet">
<style>
:root{color-scheme:dark}
*{box-sizing:border-box;min-width:0}
html,body{height:100%;margin:0}
body{background:#070B14;color:#F2F5FA;font:16px/1.55 Inter,system-ui,sans-serif;display:flex;gap:48px;align-items:center;justify-content:center;padding:24px;overflow:auto}
aside{max-width:340px}
aside h1{font-size:40px;line-height:1.05;margin:0 0 12px;font-weight:800}
aside h1 span{color:#C6FF3D}
aside p{color:#8B97AD;margin:0 0 14px}
aside ol{padding-left:20px;color:#C9D1DF;margin:0 0 14px}
aside li{margin-bottom:6px}
.note{font-size:13px;color:#8B97AD;border-left:3px solid #7A2B87;padding-left:10px}
.phone{flex:none;width:390px;height:844px;max-height:calc(100vh - 48px);border-radius:46px;border:10px solid #1B2740;background:#0B1220;overflow:hidden;position:relative;box-shadow:0 30px 80px rgba(0,0,0,.55)}
#root{display:flex;height:100%;flex:1}
@media(max-width:820px){body{padding:0;display:block}aside{display:none}.phone{width:100%;height:100vh;max-height:none;border:0;border-radius:0}}
</style>
</head>
<body>
<aside>
<h1>Quadra Lab <span>CMJ pilotu</span></h1>
<p>Android uygulamanın ekranları, demo verisiyle. Tıklayarak gezebilirsin.</p>
<ol>
<li>Testler ekranı: 12 test kutu kutu, aktif olan CMJ hareket ediyor, diğerleri pasif. Arama ve kategori filtresi.</li>
<li>Bir teste dokun: büyük hareket animasyonu, protokol, grup seçip “Oturumu başlat”.</li>
<li>Alt menü: Gruplar, Sporcular, Oturumlar; ortadaki şimşek hızlı CMJ testi. Listelerde arama, filtre ve sıralama.</li>
<li>Oturumda “Çekime başla”, kırmızı tuşla kaydı başlat: telefon inişi algılayıp kaydı kendisi bitirir, sonuç birkaç saniyede gelir.</li>
<li>Sol üstteki profil dairesi: profil, “Profili düzenle” ve kulüp logosu ekleme.</li>
<li>Sporcular → bir sporcu: tüm testler tek profilde, gelişim grafiği ve yaş grubuna göre karşılaştırma.</li>
<li>Sporcu profilinde “Yapay zeka gelişim raporu”: güçlü yönler, çalışma önerileri, sakatlık riskine dair dikkat noktaları. Önizlemede örnek rapor üretilir.</li>
</ol>
<p class="note">Önizlemede kamera canlandırmadır ve ölçümler örnektir. Telefonda gerçek kamera ve sunucu analizi çalışır.</p>
</aside>
<div class="phone"><div id="root"></div></div>
<script>try{history.replaceState(null,'','/')}catch(e){}</script>
<script>${js}</script>
</body>
</html>`;
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, page);
console.log('yazıldı', out, (page.length / 1024 / 1024).toFixed(2) + ' MB');
