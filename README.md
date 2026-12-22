# Kek Atölyesi 🎂

Tarayıcıda çalışan, hareketli bir kek yapma oyunu.

**▶ Oyna: https://aylin-akagndz.github.io/web-cake/**

Telefonda ve bilgisayarda çalışır, kurulum gerekmez.

## Kendi bilgisayarında çalıştırma
Kek Three.js ile 3D çiziliyor ve JavaScript modülleri kullanılıyor. Bu yüzden dosyayı çift tıklayarak değil, bir yerel sunucuyla açmak gerekiyor:
- VS Code'da **Live Server** ile `index.html` → "Open with Live Server", ya da
- terminalde klasörün içinde `python3 -m http.server` ve tarayıcıda `http://localhost:8000`

Three.js `vendor/three/` klasöründe hazır geliyor (MIT lisansı), internetten indirmeye gerek yok.

## Özellikler
- Hareketli pembe pötikare arka plan
- Başla butonu
- Yukarıdan altlığa düşen 3D kek (ışık, gölge, krema dokusu, tırtıklı metal altlık)
- Şekil seçimi: yuvarlak, kare, kalp
- Kaplama rengi seçimi
- Serbest süsleme: sıkma torbasıyla beze krema, sepetlerden sürükle bırak süsler
- Bitir ekranı ve konfeti
- Fırın adımı: malzemeleri kaseye dökme, karıştırma, pişirme (atlanabilir)
- 1, 2 veya 3 katlı kek
- Keki 360° çevirme: sürükleyerek, düğmelerle ya da ← → tuşlarıyla
- İç tat seçimi ve bitince dilimleme
- Biten keki PNG olarak indirme
- Galerim: biten kekler tarayıcıda (localStorage) saklanır, yeniden açılıp düzenlenebilir

## Yayın
Site GitHub Pages ile `main` dalından yayınlanıyor. Bu dala yüklenen değişiklikler birkaç dakika içinde siteye yansır.
