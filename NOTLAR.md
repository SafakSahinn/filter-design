# NOTLAR.md — Proje Devir ve Teknik Rehber

> **Son Güncelleme:** 2026-12-08  
> **Aktif Proje Dizini:** `C:\Projeler\Filter Design`  
> **Not:** Proje daha önce `C:\Users\safak\Desktop\Filter Design` adresindeydi; yeni konuma taşındı. Eski yol artık geçersizdir.

---

## 1. Proje Nedir, Amacı Ne, Kim İçin?

**FilterDesign Studio**, Elektrik-Elektronik Mühendisliği öğrencileri ve analog devre tasarımcıları için geliştirilmiş, tamamen tarayıcı üzerinde çalışan **interaktif analog filtre tasarım, analiz, op-amp devre sentez ve eğitim portalıdır**.

- **Temel Kaynak:** Les Thede, *Practical Analog and Digital Filter Design* (Bölüm 1 – 4).
- **Amaç:**
  - Öğrencilerin ders notlarını ve sınav sorularını adım adım nedenleriyle çalışabilmesi (Bölüm 1–4 konu anlatımı, formül açıklamaları, 25 kitap örneği ve sınav simülatörü).
  - Verilen filtre spesifikasyonlarından (`f_pass`, `f_stop`, `a_pass`, `a_stop`, yaklaşım ve tip) canlı olarak derece $N$, transfer fonksiyonu $H(s)$, Bode genlik/faz, $s$-düzlemi kutup-sıfır, birim basamak yanıtı, aktif op-amp devre şematiği (Sallen-Key / Twin-Tee), E12/E24 BOM, MATLAB (`.m`), SPICE (`.cir`) ve LTspice (`.asc`) çıktılarının üretilmesi.
  - İlk kez kullanan öğrenciler için sadeleştirilmiş bir giriş akışı sunarken, ileri düzey araçları (Normalize Prototip Modu, Monte Carlo & Tolerans, Switched-Capacitor, PDF Tasarım Raporu) düzenli şekilde erişilebilir tutmak.

---

## 2. Teknolojiler, Klasör Yapısı ve Önemli Dosyalar

### Teknolojiler
- **Ön Yüz:** Saf (Vanilla) **HTML5**, **CSS3**, **JavaScript (ES6+)** — derleyici, bundler (`webpack`/`vite`), `npm` paketi veya backend sunucusu **yoktur**.
- **Matematik Dizgisi:** **KaTeX `0.16.8`** (jsDelivr CDN üzerinden yüklenir).
- **Yazı Tipleri:** `Inter` ve `JetBrains Mono` (Google Fonts CDN).
- **Grafikler & Şemalar:**
  - Bode genlik/faz, Kutup-Sıfır, Birim Basamak, Karşılaştırma ve Monte Carlo grafikleri: **HTML5 Canvas 2D**.
  - Bölüm 1 şablonları, Bölüm 4 devre şematikleri ve pop-up diyagramları: **Vektörel SVG**.

### Klasör Yapısı ve Dosya Görevleri
```text
Filter Design/
├── index.html                 # Ana SPA kabuğu, sol menü, üst çubuk, 5 sekme görünümü ve modal iskeletleri
├── style.css                  # Aydınlık minimalist tasarım sistemi, viewport kilidi, modal/kart/KaTeX stilleri
├── app.js                     # Ana denetleyici: state yönetimi, hash routing, canlı hesaplama akışı, sadeleştirilmiş UX, formül penceresi
├── filter-engine.js           # Filtre matematiği: derece hesabı, Butterworth/Chebyshev I/Ters Chebyshev/Eliptik/Bessel prototipleri, LP/HP/BP/BS dönüşümleri
├── circuit-engine.js          # Bölüm 4 aktif devre sentezi (Sallen-Key LP/HP/BP, Twin-Tee BS, 1. derece buffer, kazanç bölücü), SVG şematik ve E12/E24 BOM
├── matlab-engine.js           # MATLAB/Octave (.m), SPICE (.cir) ve LTspice (.asc) kod/şematik üreteci
├── plotter.js                 # Canvas 2D çizim motoru (Bode Genlik, Bode Faz, Kutup-Sıfır, Basamak, Karşılaştırma)
├── book-content.js            # Bölüm 1–4 Türkçe ders anlatımı, formüller, karşılaştırma tabloları ve adım adım sınav çözümleri
├── book-examples.js           # Les Thede kitabındaki 25 örneğin (Bölüm 2: 10, Bölüm 3: 9, Bölüm 4: 6) yapılandırılmış veri tabanı
├── filter-types-modal.js      # Filtre Türleri Rehberi pop-up modülü (LP, HP, BP, BS)
├── approx-modal.js            # Normalize Yaklaşımlar Rehberi pop-up modülü (Örnek 2.1–2.10)
├── transform-modal.js         # Frekans Dönüşümleri pop-up modülü (Örnek 3.1–3.9)
├── circuit-modal.js           # Op-Amp Aktif Devreler pop-up modülü (KCL türetimleri, Örnek 4.1–4.6)
├── quiz-modal.js              # Sınav Simülatörü & Quiz modülü
├── monte-carlo-modal.js       # Monte Carlo bileşen toleransı & Op-Amp GBWP simülasyon modülü
├── lab-report-modal.js        # Yazdırılabilir / PDF Tasarım & Donanım Raporu modülü
├── sc-modal.js                # Switched-Capacitor (CMOS) eşdeğer direnç hesaplayıcı modülü
├── favicon.svg / .png / .ico  # Klasik kraliyet mavisi (#3d5afe) zemin üzerine beyaz Ω marka logosu seti
├── favicon-16x16.png          # 16x16 PNG favicon
├── favicon-32x32.png          # 32x32 PNG favicon
├── apple-touch-icon.png       # 180x180 dokunmatik simge
├── README.md                  # Genel proje dokümantasyonu
├── .gitignore                 # OS/IDE dosyaları ve telifli PDF hariç tutma kuralları
└── Analog & Digital Filter Design.pdf  # Yalnızca yerel referans (telif nedeniyle .gitignore ile git dışındadır)
```

---

## 3. Kurulum, Çalıştırma, Test ve Derleme (Build)

### Kurulum / Build
- **Kurulum veya build adımı yoktur.** Saf statik HTML/CSS/JS projesidir (`package.json` yok).

### Yerel Çalıştırma Komutları
Proje kökünde (`C:\Projeler\Filter Design`) yerel bir HTTP sunucusu başlatın:

```powershell
# Python 3 kurulu sistemlerde:
cd "C:\Projeler\Filter Design"
python -m http.server 4173
```

Alternatif olarak Node.js ile (mevcut `SAFAK2` ortamında `node v24.20.0` ve `npx.cmd 11.19.0` doğrulandı):
```powershell
cd "C:\Projeler\Filter Design"
npx.cmd serve -l 4173 .
```

> **Ortam Notu (`SAFAK2` hesabı, 2026-12-08 doğrulaması):**
> - Bu Windows kullanıcısında sistem genelinde Python kurulu değildir; `where.exe python` yalnızca Microsoft Store uygulama takma adına (`WindowsApps\python.exe`) işaret ettiğinden `python -m http.server 4173` hata verir (`The file cannot be accessed by the system`).
> - PowerShell ExecutionPolicy `.ps1` betiklerini engellediği için `npx` komutu `npx.ps1` yükleme hatası verir; yerine `npx.cmd` veya doğrudan `node` kullanılmalıdır.
> - Doğrulama sırasında 15 `.js` dosyasının tamamı `node --check` ile sözdizimi hatasız geçti ve `index.html` içindeki 21 yerel varlık Node.js ile `127.0.0.1:4173` üzerinden HTTP `200` ile sunuldu.

Ardından tarayıcıda açın: `http://localhost:4173`  
*(Önbellek sorunlarından kaçınmak için sert yenileme `Ctrl + F5` veya `?nocache=1` parametresi kullanılabilir.)*

### Test / Doğrulama
- Otomatik birim test paketi (Jest/Vitest vb.) **yoktur**.
- Doğrulama şu şekilde yapılır:
  1. Tarayıcı konsolunda **0 konsol hatası** ve **0 başarısız ağ isteği** (`>= 400`) olduğunu kontrol etmek.
  2. Tüm sekmeler (`#/designer`, `#/circuit`, `#/matlab`, `#/compare`, `#/ch1`–`#/ch4`) ve modallarda `document.querySelectorAll('.katex-error').length === 0` olduğunu doğrulamak.
  3. Filtre tipi (LP/HP/BP/BS), yaklaşım (Butterworth/Chebyshev/Ters Chebyshev/Eliptik/Bessel), birim (`Hz`/`rad/s`), Normalize/Gerçek mod geçişleri ve modal arka plan/içerik kontrollerini yapmak.

---

## 4. Yayın / Dağıtım Bilgisi

- **GitHub Reposu:** `https://github.com/SafakSahinn/filter-design.git`
- **Ana Dal (Branch):** `main`
- **Canlı Yayın (GitHub Pages):** `https://safaksahinn.github.io/filter-design/`
- **Yayınlama Yöntemi:** `main` dalına `git push origin main` yapıldığında GitHub Pages statik dosyaları otomatik olarak yayınlar (ayrı bir CI/CD build workflow'u veya npm paketi yoktur). `gh api repos/SafakSahinn/filter-design/pages` ile **doğrulandı**: `build_type: legacy`, kaynak `main` dalı kök dizini (`/`), durum `built`, `https_enforced: true`.
- **Önbellek Kırma (Cache-Busting):** `index.html` içindeki `<link rel="stylesheet" href="style.css?v=...">` ve `<script src="...?v=...">` sorgu parametreleri önemli değişikliklerden sonra elle artırılır (şu an `style.css?v=14`, `book-content.js?v=20261210_v11`, `filter-engine.js?v=20261208_v6`, `monte-carlo-modal.js?v=20261208_v10`, `app.js?v=20261210_v13` vb.).

---

## 5. Şu Ana Kadar Yapılanlar ve Önemli Kararlar

Son işlevsel commit: `3a950fb` (`docs & fix: complete Chapters 1-4 worked examples, Bessel theory, chapter footer nav, and circuit modal tab wrapping`); ardından `1c1211f` ile `NOTLAR.md` eklendi.

### Öne Çıkan Tamamlanan İşler & Tasarım Kararları
1. **Viewport & Beyaz Sayfa Kaydırma Kilidi (`b575f19`, `f840bdf`):**
   - *Neden:* İç içerik kaydırılıp bittiğinde yan menüyle birlikte tüm sayfa kayıp beyaz boşluk oluşturuyordu.
   - *Çözüm:* `html`, `body` ve `.app-container` için `height: 100dvh`, `overflow: clip`, `overscroll-behavior: none`, `position: fixed; inset: 0` ve `app.js` içinde dış konteyner scroll kilidi uygulandı. **Bu kural bozulmamalıdır.**
2. **Klasik Kraliyet Mavisi $\Omega$ Marka Kimliği (`59dad95`, `700032f`):**
   - *Neden:* Kullanıcı özel eğri ikon yerine en baştaki sade kraliyet mavisi (`#3d5afe`) yuvarlatılmış kare üzerinde beyaz kalın **$\Omega$** logosunu kesin marka kimliği olarak benimsedi.
   - *Çözüm:* Sol menü (`.brand-title .brand-icon`), üst bar (`.breadcrumb-trail .brand-icon`) ve tarayıcı sekmesi faviconu için çoklu çözünürlüklü PNG/ICO/SVG üretildi; Chrome/Edge'in `localhost` favicon önbelleğini aşmak için `index.html` `<head>` içine ve `app.js` `init()` içine doğrudan **Base64 PNG Data-URI** gömüldü.
3. **İlk Kez Kullananlar İçin Arayüz Sadeleştirmesi (`e8d15a9`):**
   - *Neden:* Açılış ekranında formül penceresi açık geldiği için Bode grafikleri ~4500 px aşağıda kalıyor, üst bar taşıyor ve sol menüde çok fazla rozet/tekrar vardı.
   - *Çözüm:*
     - Grafikler **en üste** (özet kartının hemen altına) alındı; **Adım Adım Analitik Formül Penceresi** grafiklerin altına taşınıp **varsayılan kapalı** yapıldı.
     - Kapatılabilir 3 adımlı **Hızlı Başlangıç Rehberi** (`localStorage` destekli, üst bardaki `❓ Nasıl Kullanılır?` ile tekrar açılabilir) ve 4 tek tık şablon (*Ses LPF 1 kHz*, *HPF 500 Hz*, *BPF 1–3 kHz*, *50 Hz Çentik*) eklendi.
     - Normalize Mod, Manuel Derece `N`, Taban `C` ve `E24/E12` seçenekleri **🛠️ Gelişmiş Ayarlar** açılır çekmecesine alındı.
     - Sol menüde ileri araçlar açılır-kapanır **Gelişmiş Araçlar & Rehberler** (`<details>`) altında toplandı; üst bardaki tekrar eden butonlar kaldırıldı.
4. **Hata Düzeltmeleri (`e8d15a9`, `3a950fb`):**
   - `.modal-container` için eksik beyaz arka plan/gölge CSS kuralı eklendi (Quiz, Monte Carlo, SC, Lab Report şeffaflık hatası çözüldü).
   - `lab-report-modal.js` içindeki `N = undefined` hatası (`filterModel.N || config.order`) düzeltildi ve Bessel etiketi eklendi.
   - `app.js` içindeki LTspice `.asc` indirme hatası (`state.circuit` / `calculate()` → `state.circuitModel` / `recalculateAll()`) düzeltildi.
   - Filtre tipi değişiminde otomatik geçerli frekans sıralaması (örn. LP→HP geçerken `f_pass > f_stop` takası) ve geçersiz manuel girişler için satır içi uyarı bandı eklendi.
   - Normalize Prototip modunda Bode eksen alt başlıkları dinamik güncellenir hale getirildi.
   - Modal sekme çubuklarında (`#filterTypesModalOverlay`, `#circuitModalOverlay`) yatay taşma `flex-wrap: wrap !important` ile giderildi.
5. **Bölüm 1–4 Eğitim İçeriği Tamamlama (`c3ae173`, `9b8de4f`, `3a950fb`):**
   - Bölüm 4 KCL türetimleri, formül altı terim açıklamaları ve adım adım sınav çözümleriyle genişletildi.
   - Bölüm 1'e `1.4` (özet tablo + 2 çözümlü sınav örneği), Bölüm 2'ye `2.5.1 Bessel (Thomson)` + karşılaştırma tablosu satırı, Bölüm 3'e `3.7.1` (LP→HP ve LP→BP çözümlü dönüşüm örnekleri) ve tüm bölümlerin altına **Önceki / Sonraki Bölüm + Tasarımcı** gezinme çubuğu eklendi.
6. **Telifli PDF Yönetimi (`acd2457`):**
   - `Analog & Digital Filter Design.pdf` dosyası telif hakkı nedeniyle git takibinden çıkarıldı ve `.gitignore` dosyasına eklendi. Asla git'e eklenmemelidir.
7. **Tam Jacobi Eliptik (Cauer) Prototipi & Karşılaştırma Laboratuvarı Düzeltmesi (`2026-12-08`):**
   - *Neden:* `filter-engine.js` içindeki eski sezgisel Eliptik kutup/sıfır yaklaşımı geçirme bandında `+1.18 dB`'e varan `0 dB` üstü tepe yapıyordu; ayrıca HP dönüşümünde iletim sıfırları taşınmıyordu ve Karşılaştırma Laboratuvarı `drawComparePlot()` yalnızca LP/Hz varsayımıyla aralık belirliyordu.
   - *Çözüm:* `filter-engine.js` içinde Landen dönüşümü tabanlı tam Jacobi Eliptik (`cd`, `sn`, `asn`) prototip sentezi eklendi (tüm $N=1\dots 10$ için geçirme bandı kesin olarak $[-A_{\text{pass}}, 0]\text{ dB}$, durdurma bandı $\le -A_{\text{stop}}\text{ dB}$). Highpass dönüşümüne iletim sıfırları (`a0 = (wp/wz)^2`) ve `inv_chebyshev` için `fstop` ölçeklemesi eklendi. `app.js` içinde Eliptik biquad formül tablosu iletim sıfırlı payı gösterecek şekilde güncellendi ve `drawComparePlot()` LP/HP/BP/BS + `rad/s` + `0 dB` referans çizgisi desteğiyle sağlamlaştırıldı.
8. **Monte Carlo HPF & Çoklu Topoloji Yayılım Düzeltmesi (`b202fed`):**
   - *Neden:* `monte-carlo-modal.js` kesim frekansını yalnızca soldan sağa (`mags[0] - 3 dB`) taradığı için Highpass filtrelerde hiç eşik bulamayıp `1000 Hz — 1000 Hz` (`±0.0 Hz`) gösteriyordu; ayrıca 1. derece katlarda `b2` karesini alıyor ve `highpass_1st`, `notch_lowpass`, `bandpass_2nd`, `notch_bandstop` ile `overallGain` hesaplamıyordu.
   - *Çözüm:* Tüm 1. ve 2. derece katlar için doğru bileşen pertürbasyonu ve tam transfer fonksiyonu genlik hesabı (`overallGain` dahil) eklendi. Log-lineer interpolasyonla tip-duyarlı kesim/merkez frekansı ölçümü (LP soldan sağa, HP sağdan sola, BP geometrik merkez, BS çentik minimumu) ve `rad/s` birim desteği eklendi. Tarayıcıda LP ve HP modlarında canlı doğrulandı (`0` konsol hatası, `0` KaTeX hatası).
9. **Eğitim & Konu Anlatımı Okuma/Çalışma Deneyimi Yenilemesi (`059f41c`):**
   - *Neden:* Bölüm 1–4 içerikleri tam genişlikte uzun satırlarla ve içindekiler/ilerleme takibi olmadan listeleniyordu; `.theory-card p` soluk/küçük metin olarak görünüyordu ve uzun bölümlerde konu/örnek/formül ayrımı zordu.
   - *Çözüm:* `style.css` ve `app.js` içinde akademik çalışma okuyucusu kuruldu:
     - Üstte 4 bölümlük ilerleme rozetli hızlı geçiş sekmeleri, tahmini okuma süresi + ilerleme çubuklu Bölüm Hero kartı.
     - **Çalışma Çubuğu:** `📖 Tam Metin`, `📐 Formül & Özet` (formül kutularını öne çıkarır), `📝 Çözümlü Örnekler` (örnek/sınav bölümlerini odaklar), `A- / A / A+` yazı boyutu (`localStorage`), `Tümünü Daralt/Aç` ve doğrudan `🎓 Quiz` düğmesi.
     - Masaüstünde sağda sabit (`position: sticky`) **İçindekiler + Scrollspy** paneli (dar ekranlarda açılır `<details>`), sol kolonda ideal okuma genişliği (`max-width: 840px`), `15.5px / 1.78` satır aralığı, belirgin sol vurgulu `.math-block` formül kutuları, bölüm bazlı **`✓ Çalıştım`** ilerleme işaretleme (`localStorage`), daraltılabilir alt konu kartları, Türkçe rozetli kitap örneği kartları ve yüzen `↑ Yukarı` düğmesi.
     - Tüm 4 bölümde (`ch1`–`ch4`) canlı tarayıcı doğrulaması yapıldı (`0` konsol hatası, `0` başarısız ağ isteği, `0` `.katex-error`, viewport scroll kilidi korundu).
10. **Bölüm 4 Sınav Hazırlık & Kitap Örneklerinin Adım Adım Çözümleri (`2026-12-10`):**
    - *Neden:* Bölüm 4 içindeki Örnek 4.1–4.6 çözümleri yalnızca pop-up modal içinde yer alıyordu; kullanıcı sınav çalışmasını doğrudan Bölüm 4 sayfasından adım adım takip etmek istedi.
    - *Çözüm:* `book-content.js` içine **4.8 Sınav Hazırlık: Formül Özet Tablosu & Kitap Örneklerinin Adım Adım Çözümleri (Örnek 4.1 – 4.6)** bölümü eklendi:
      - Tüm Bölüm 4 topolojileri için tek bakışta **Sınav Formülleri Karşılaştırma Tablosu** (kararlılık şartları ve sınav tuzaklarıyla).
      - **5 Altın Adımlı Çözüm Planı** (`.exam-roadmap-grid`).
      - **Örnek 4.1 – 4.6** için motor değerleriyle tam tutarlı adım adım matematiksel çözümler (Örnek 4.1'de $a_p=1\\text{ dB}$ için $R_{\\text{çember}}=1.1447$, Örnek 4.2'de çift derece Chebyshev için $G_{\\text{hedef}}=10^{-0.5/20}=0.9441$, Örnek 4.3 MFB BP, Örnek 4.4 Twin-Tee BS, Örnek 4.5 Ters Chebyshev sonlu sıfırlar, Örnek 4.6 Eliptik BP yüksek-$Q$ kaskad sıralaması), her adımda **💡 Neden?** gerekçesi, **✅ Sınav Cevap Özeti** ve tek tıkla **`⚡ Tasarımcıda Aç`** düğmesi (`app.js` genel `[data-theory-load]` bağlaması).
      - Canlı tarayıcıda `#/ch4` üzerinde 617 KaTeX öğesi `0` `.katex-error`, `0` konsol hatası ve `📝 Çözümlü Örnekler` modu ile doğrulandı.

---

## 6. Yarım Kalan İş: Nerede Kaldık?

- **Yarım kalan kritik bir iş yoktur.** Kullanıcı son olarak tüm bölümlerin ve sadeleştirilmiş arayüzün kontrol edilip eksiksiz çalıştığını onayladı ("işlemler bitti tamam şu an").
- **Devir ve Git Çalışma Ağacı Durumu (`2026-12-08` doğrulandı):**
  - `C:\Projeler\Filter Design` dizininde `git status` temiz (`On branch main`, `origin/main` ile güncel, commitlenmemiş başka değişiklik yok).
  - Yerel repoda özel `user.email` tanımlı değil; genel git kimliği ve `origin` (`https://github.com/SafakSahinn/filter-design.git`) doğrulandı.
  - `NOTLAR.md` içindeki doğrulanmamış GitHub Pages ve git/ortam bilgileri kontrol edilip güncellendi.

---

## 7. Sıradaki Adımlar (Öncelik Sırasıyla)

Kullanıcı yeni bir özellik isterse ele alınabilecek, önceki tarayıcı denetiminde gözlemlenmiş **opsiyonel iyileştirme fırsatları**:

1. **Orta Öncelik — Devre Şematiği SVG İnce Ayarları (`circuit-engine.js`):**
   - Twin-T Aktif Çentik SVG'sinde `2C` ve `R/2` etiketlerinin sol dikey köprü teliyle hafif yakınlaşmasını iyileştirmek.
   - Sallen-Key BP ve Twin-T op-amp sembollerinde eviren (`-`) pin işaretini ve `R_A` yanındaki toprak sembolünün yönünü netleştirmek.
2. **Düşük Öncelik — `approx-modal.js` SVG & `README.md` Güncellemesi:**
   - `approx-modal.js` Butterworth $s$-düzlemi SVG'sinde `p1, p2, p3` etiket yerleşimini ayrıştırmak.
   - `README.md` içindeki dosya ağacına sonradan eklenen modülleri (`quiz-modal.js`, `monte-carlo-modal.js`, `lab-report-modal.js`, `sc-modal.js`) ve Bessel/sadeleştirilmiş arayüz özelliklerini yansıtmak.

---

## 8. Bilinen Hatalar, Tuzaklar ve İşe Yaramayan Yollar

- **KaTeX & JS Template Literal Kaçış Tuzağı:** `book-content.js` ve modal JS dosyalarında HTML şablonları backtick (`` `...` ``) içindedir. LaTeX komutları **mutlaka çift ters eğik çizgi** ile yazılmalıdır (`\\frac`, `\\omega`, `\\text{...}`). Tek ters eğik çizgi (`\f`, `\t`, `\n`, `\r`) JS tarafından kontrol karakteri olarak yutulur ve KaTeX hatasına yol açar.
- **`.modal-container` vs `.modal-card`:** Eski modallar `.modal-card`, yeni modallar (`quiz`, `monte-carlo`, `sc`, `lab-report`) `.modal-container` sınıfını kullanır. `style.css` içinde ikisi birlikte stillendirilmiştir; yeni modal eklerken `.modal-card` veya `.modal-container` kullanılmalıdır.
- **Tarayıcı Favicon Önbelleği (`localhost`):** Chrome/Edge yalnızca `<link rel="icon" href="favicon.svg">` verildiğinde `localhost` sekmesinde gri dünya ikonunu önbellekte tutabiliyor. Bu yüzden `index.html` `<head>` ve `app.js` içindeki **inline Base64 PNG Data-URI** korunmalıdır.
- **PowerShell 5.1 Sözdizimi:** Windows ortamında varsayılan kabuk PowerShell 5.1 ise komut zincirlemede `&&` çalışmaz; `;` kullanılmalıdır. Ayrıca satır içi `python -c "..."` içinde iç içe tırnaklar PowerShell tarafından bozulabildiği için karmaşık betikleri kısa geçici `.py` dosyası ile çalıştırıp silmek daha güvenlidir.
- **Bandpass/Bandstop Derece Gösterimi:** $N$. derece normalize alçak geçiren prototip, Bant Geçiren / Bant Söndüren dönüşümünde toplam $2N$. derece ($N$ adet 2. derece kat) üretir. Özet kartında kullanıcıyı şaşırtmamak için `N = X (Toplam 2X. Derece)` şeklinde gösterilmektedir.
- **Cache-Busting Unutma Tuzağı:** CSS veya JS dosyası güncellendiğinde `index.html` içindeki `?v=...` sorgu parametresi artırılmazsa kullanıcı `Ctrl + F5` yapmadan eski dosyayı görebilir.

---

## 9. Kullanıcının Çalışma Tercihleri ve Projeye Özel Kurallar

- **Dil:** Tüm kullanıcı iletişimi, arayüz metinleri, ders anlatımları, formül açıklamaları ve uyarılar **doğal, açık ve anlaşılır Türkçe** olmalıdır.
- **Pedagojik Stil:** Konu anlatımlarında ve çözümlü problemlerde sadece formül yazıp geçilmemeli; **adım adım çözüm**, **neden o formülün/adımın kullanıldığı** ve **formül altındaki değişken/terim açıklamaları** açıkça yer almalıdır (öğrenci buradan çalışıp sınava girebilmelidir).
- **Marka Kimliği:** Klasik **kraliyet mavisi (`#3d5afe`) yuvarlatılmış kare üzerinde beyaz $\Omega$** logosu değiştirilmemelidir.
- **Sadelik & Kullanılabilirlik:** İlk kez kullanan bir kişiyi boğacak ekran kalabalığından kaçınılmalı; gelişmiş seçenekler açılır çekmece / `<details>` içinde sunulmalı, grafikler hemen görünür olmalıdır.
- **Commit Kuralları:**
  - Conventional Commits biçimi kullanılmaktadır (`feat(...)`, `fix(...)`, `docs:`, `style:`, `refactor:`, `chore:` — İngilizce kısa ve açıklayıcı özet).
  - Commit mesajlarına **`Co-Authored-By:` satırı KESİNLİKLE eklenmemelidir.**
  - Kullanıcının açık onayı olmadan ilgisiz veya commitlenmemiş başka dosyalar commitlenmemelidir.
- **Doğrulama:** Önemli görsel/fonksiyonel değişikliklerden sonra tarayıcıda canlı kontrol yapılıp konsol/KaTeX hatasının **0** olduğu teyit edilmelidir.

---

## 10. 2026-12-17: Aktif Filtre Projesi Paneli

- **Yeni dosyalar:** `active-filter-engine.js` (MNA AC/transient çözücü), `active-filter-ltspice-data.js` (LTspice 26 referans eğrileri), `active-filter-apps.js` (3 sekmeli etkileşimli modal: Antoniou GIC BP, Bruton FDNR LP, LM13700 OTA-C Biquad; canlı SVG şemalar, Canvas 2D grafikler, kararlılık/GBW deneyleri ve LTspice ölçüm tabloları).
- **Entegrasyon:** `index.html` sol menüsüne "Aktif Filtre Projesi" bölümü (3 sekme bağlantısı) ve script etiketleri eklendi; `app.js` içinde `bindClick` ile `ActiveFilterApps.open('gic' | 'fdnr' | 'ota')` bağlandı.

### 10.1 2026-12-17: GIC Eleman Seçimi Laboratuvarı

- **GIC sekmesinin altına yeni kart:** Z1–Z5 her biri R/C + log kaydırıcı, hazır seçimler (Bobin Z2=C / Z4=C, FDNR Z1=Z3=C / Z3=Z5=C, Hepsi R), canlı `Z_in = K·s^n` sonucu (tür, eşdeğer L / D / C / R, eğim), şema, |Z_in| dBΩ + faz (ideal vs MNA) ve iki kutup düzeni için kararlılık rozetleri.
- **Motor:** `acZin(ckt, freqs)` (ilk V kaynağının kol akımından Z = V/I), `buildGicImpedance(elems, op, 'std'|'swap', {drive})`, `gicIdealZin`, `gicIdealZinAt`.
- **Kararlılık testi tuzağı:** FDNR'yi yalnız seri Rs ile sürmek idealde sönümsüz (`1/(1+s²RsD)`) → her iki düzen de "kararsız" görünür. FDNR için Bruton sürücü kullanılır: seri Cs + paralel CL, Cs = CL = D/(2·100 µs) → tek gerçek kutup. n = 2 (FDNC) ve n = −3 için basit sönümlü sürücü yok, rozet "test tanımsız". Test her zaman GBW 1 MHz ile ve h = 0.2 µs ile yapılır.
- **Doğrulanan sonuçlar:** bobin (Z2=C, Z4=C) ve hepsi-R → standart kararlı, ters kararsız; FDNR (Z1=Z3=C, Z3=Z5=C) ve Z1=C → ters kararlı, standart kararsız (sunumdaki bulguyla aynı).
