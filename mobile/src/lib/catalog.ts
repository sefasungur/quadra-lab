/* Test kataloğu (spesifikasyon bölüm 4). Pilotta yalnız CMJ aktif; diğerleri pasif görünür. */
export type Category = 'Sıçrama' | 'Sürat' | 'Çeviklik' | 'Hareketlilik' | 'Denge' | 'Reaksiyon' | 'Teknik';

export interface CatalogTest {
  no: string;
  code: string;
  name: string;
  short: string;
  category: Category;
  output: string;
  motion: string; // MotionFigure hareket kodu
  active: boolean;
  desc?: string;
}

export const CATALOG: CatalogTest[] = [
  { no: '01', code: 'sprint', name: '10/20 m hızlanma', short: 'Sprint', category: 'Sürat', output: '10/20 m süre, ortalama hız', motion: 'sprint', active: false, desc: 'Ölçülmüş parkur, başlangıç ve bitiş dikmeleri. İlk hareket ve gövdenin geçiş anları videodan zamanlanır.' },
  { no: '02', code: '505', name: '505 yön değiştirme', short: '505', category: 'Çeviklik', output: 'Taraf başına süre ve fark', motion: 'cod', active: false, desc: 'Gidiş ve dönüşte zamanlama çizgisi geçişleri alınır. Dönüş ayağı deneme başında seçilir.' },
  { no: '03', code: 'cmj', name: 'Dikey sıçrama (CMJ)', short: 'CMJ', category: 'Sıçrama', output: 'Uçuş süresi (ms), yükseklik (cm)', motion: 'cmj', active: true, desc: 'Sabit yan çekimde iki ayak görünür. Kalkış ve ilk iniş anlarından uçuş süresi, oradan h = g·t²/8 ile yükseklik hesaplanır.' },
  { no: '04', code: 'slhj', name: 'Tek ayak yatay sıçrama', short: 'Yatay sıçrama', category: 'Sıçrama', output: 'Sağ/sol mesafe (cm), fark', motion: 'hop', active: false, desc: 'Başlangıç çizgisi ve iniş noktası görünür. Zemindeki ölçülü referanslarla perspektif kalibrasyonu yapılır.' },
  { no: '05', code: 'ankle', name: 'Ayak bileği hareket açıklığı', short: 'Diz-duvar', category: 'Hareketlilik', output: 'Sağ/sol kaval eğimi (°)', motion: 'knee_wall', active: false, desc: 'Diz-duvar hareketinde topuk yerdeyken kavalın dikeye göre eğimi ölçülür.' },
  { no: '06', code: 'balance', name: 'Tek ayak denge', short: 'Denge', category: 'Denge', output: 'Süre ve temas sayısı', motion: 'balance', active: false, desc: 'Tanımlı duruş başladıktan sonra süre ve serbest ayağın zemin temasları izlenir.' },
  { no: '07', code: 'reaction', name: 'Yön seçmeli reaksiyon', short: 'Reaksiyon', category: 'Reaksiyon', output: 'Medyan süre (ms), doğru yön oranı', motion: 'reaction', active: false, desc: 'Rastgele sağ/sol komutu verilir; uyaran ile ilk hareket arasındaki süre ölçülür.' },
  { no: '08', code: 'shot_speed', name: 'Sağ–sol şut hızı', short: 'Şut hızı', category: 'Teknik', output: 'Tahmini hız (km/sa)', motion: 'kick', active: false, desc: 'Yüksek kare hızında topun merkezi ve çapı izlenir; yörüngeden hız tahmin edilir.' },
  { no: '09', code: 'shot_target', name: 'Hedefe şut', short: 'Hedefe şut', category: 'Teknik', output: 'Bölge başına isabet', motion: 'kick_target', active: false, desc: 'Kale ve hedef bölgeler aynı kadrajda; topun kale düzlemini geçtiği bölge yazılır.' },
  { no: '10', code: 'course', name: 'Toplu–topsuz parkur', short: 'Parkur', category: 'Çeviklik', output: 'İki süre ve topla eklenen süre', motion: 'dribble', active: false, desc: 'Aynı parkur topsuz ve toplu tamamlanır; başlangıç ve bitiş geçişleri zamanlanır.' },
  { no: '11', code: 'first_touch', name: 'İlk dokunuş ve pas', short: 'İlk dokunuş', category: 'Teknik', output: 'Temastan pasa süre, isabet', motion: 'first_touch', active: false, desc: 'Başlangıç pası, ilk temas, sonraki pasın çıkışı ve hedefe ulaşması izlenir.' },
  { no: '12', code: 'pass_cmd', name: 'Komuta göre pas', short: 'Komutla pas', category: 'Reaksiyon', output: 'Doğru hedef oranı, süre', motion: 'pass_cmd', active: false, desc: 'Uygulama belirlenen anda iki hedeften biri için komut verir; komut, pas ve hedef olayları birleştirilir.' },
];

export const CATEGORIES: ('Tümü' | Category)[] = ['Tümü', 'Sıçrama', 'Sürat', 'Çeviklik', 'Teknik', 'Denge', 'Reaksiyon', 'Hareketlilik'];
