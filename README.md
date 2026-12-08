# Terminal X — Hazine Opsiyon Fiyatlama Terminali

Değerli metaller (XAU/XAG) üzerine yazılan opsiyonları fiyatlamak, kurumsal müşteri pozisyonlarını izlemek ve "şunu yaparsak ne olur?" sorusunu hızlı yanıtlamak için geliştirdiğim web tabanlı bir hazine terminali.

Canlı sürüm: https://terminal-eight-xi.vercel.app

> Bu repo, terminalin portföy amaçlı açık sürümüdür. Müşteri verisi içermez; müşteri tabloları boş başlar.

## Ne yapıyor?

**Veri hattı ve eğri kalibrasyonu**
- CME vadeli işlem ve opsiyon verisini (Databento), SOFR vadelilerinden kurulan USD iskonto eğrisini ve dakikalık spot fiyatları (Tiingo) toplar.
- Metal taşıma (kira) faktörlerini ve volatilite yüzeyini kalibre eder; sonucu sürümlenmiş bir paket olarak Turso (SQL) veritabanında yayınlar. Bir metal başarısız olursa etkin sürüm değişmez.
- Ücretli veri çekimleri için önbellek, sağlama toplamı ve harcama sınırı vardır; canlı sürümde GitHub Actions ile günlük yenilenir (iş akışları `docs/ci/` altında).

**Fiyatlama**
- Vanilla ve bariyerli (knock-out) opsiyonlar; volatilite yüzeyinden fiyat ve Greeks (delta, gamma, vega, theta).
- Hedef prime göre strike arama, pozisyon analizi, delta hedge ve senaryo ekranları.

**Yapay zeka asistanı**
- Gemini API ile çalışan bir terminal asistanı. Asistan fiyatı kendisi üretmez: her sayısal sonuç terminalin fiyatlama motorundan gelir, asistan bu motoru araç olarak çağırır.
- Spot, faiz veya volatilite için elle girilen varsayımları kabul etmez; veri eksikse fiyatlamayı durdurur ve nedenini söyler.
- Doğru çalıştığı değerlendirme senaryoları (`docs/ASSISTANT_EVAL_CASES.json`) ve otomatik testlerle kontrol edilir.

**Müşteri ve risk**
- Müşteri dosyaları, işlem yaşam döngüsü, teminat ve marj takibi.

## Teknoloji

TypeScript · Next.js · React · SQL (Turso / libSQL) · Gemini API · GitHub Actions · Vercel

```
src/
  app/            sayfalar ve API uçları (fiyatlama, piyasa, müşteri, asistan)
  lib/pricing/    fiyatlama motoru (vanilla, bariyer)
  lib/vol/        volatilite yüzeyi
  lib/assistant/  asistan araçları ve sınırları
  services/       piyasa, değerleme, portföy servisleri
scripts/          veri toplama, kalibrasyon ve doğrulama betikleri
tests/            otomatik testler
docs/             tasarım ve doğrulama notları
```

## Çalıştırma

```bash
npm install
cp .env.example .env.local   # TURSO_DATABASE_URL, TURSO_AUTH_TOKEN, GEMINI_API_KEY
npm run dev
npm test
```

## Sınırlar

Fiyatlar endikatiftir; bir bankanın OIS iskonto eğrisi veya kotasyonu değildir. Valör, karşı taraf ve teminat koşulları modellenmez. Ayrıntılar `docs/` altındadır.

---

Hasan Kılıçarslan · [LinkedIn](https://linkedin.com/in/hasan-kilicarslan-312hk)
