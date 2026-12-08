import { createClient, Client } from '@libsql/client';

/**
 * Veritabanı istemcisi — TEK kaynak: Turso.
 *
 * Yerel dosya yedeği (file:data/local.db) bilinçli olarak KALDIRILDI. Eskiden env yoksa
 * sessizce yerel bir kopyaya düşülüyordu; o kopya kimse tarafından güncellenmediği için
 * "güncel veriyle çalışıyorum" yanılsaması yaratıyor ve yanlış analize yol açıyordu.
 * Artık env yoksa açık hata verilir — hangi veriyi okuduğumuz her zaman belli.
 *
 * Gerekli env değişkenleri (Vercel projesinde ve yerelde .env.local'de):
 *   TURSO_DATABASE_URL, TURSO_AUTH_TOKEN
 */

let client: Client | null = null;
let readyPromise: Promise<void> | null = null;

function getClient(): Client {
  if (!client) {
    const url = process.env.TURSO_DATABASE_URL;
    if (!url) {
      throw new Error(
        'TURSO_DATABASE_URL tanımlı değil. Veritabanı yalnızca Turso üzerinden çalışır; ' +
          'yerel dosya yedeği kaldırıldı. .env.local (yerel) veya Vercel proje env ayarlarına ' +
          'TURSO_DATABASE_URL ve TURSO_AUTH_TOKEN ekleyin.',
      );
    }
    // `file:` ADRESLERİ REDDEDİLİR. Otomatik yerel-dosya düşüşü koddan kaldırılmıştı ama
    // TURSO_DATABASE_URL'e elle `file:data/local.db` yazmak aynı tuzağı geri getiriyordu:
    // libsql o dosyayı sorunsuz açıyor, uygulama çalışıyor, ekran veri gösteriyor — ama veri
    // haftalar önce donmuş bir kopya. (Gerçekten yaşandı: yerelde 24 Temmuz'da kalmış bir
    // yüzey canlı sanıldı.) Artık sessizce çalışmak yerine açık hata veriyor.
    if (/^file:/i.test(url.trim())) {
      throw new Error(
        'TURSO_DATABASE_URL bir yerel dosyayı (file:) gösteriyor. Yerel dosya kopyası ' +
          'DESTEKLENMİYOR — kimse güncellemediği için bayat veriyi canlı gibi gösteriyor. ' +
          'Gerçek Turso adresini (libsql://... veya https://...) ve TURSO_AUTH_TOKEN değerini ayarlayın.',
      );
    }
    client = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN });
  }
  return client;
}

/**
 * Şema sürümü. Kurulum/göç adımları başarıyla tamamlandığında `kv`'ye yazılır; sonraki
 * soğuk başlangıçlar tek SELECT ile bunu görüp tüm bloğu atlar. Şema değişince (yeni tablo,
 * yeni kolon, yeni göç) BU SAYI ARTIRILMALI — yoksa mevcut veritabanları göçü almaz.
 */
const SCHEMA_VERSION = '1';

async function init(c: Client): Promise<void> {
  // kv her koşulda gerekli: şema sürümü burada duruyor.
  await c.execute('CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT)');
  const ver = await c.execute("SELECT v FROM kv WHERE k = 'schema_version'");
  if (ver.rows.length && String(ver.rows[0].v) === SCHEMA_VERSION) return;

  await c.batch(
    [
      `CREATE TABLE IF NOT EXISTS customers (
      id TEXT PRIMARY KEY, companyName TEXT NOT NULL, customerNumber TEXT, taxNumber TEXT,
      branch TEXT, portfolioManager TEXT, relationshipManager TEXT, riskLimit REAL,
      customerSegment TEXT, notes TEXT, createdDate TEXT, updatedDate TEXT, status TEXT
    )`,
      `CREATE TABLE IF NOT EXISTS trades (
      id TEXT PRIMARY KEY, customerId TEXT NOT NULL, tradeDate TEXT, expiryDate TEXT,
      underlying TEXT, type TEXT, position TEXT, spot REAL, strike REAL, volatility REAL,
      contractSize REAL, premium REAL, currentPremium REAL, mtm REAL, pnl REAL,
      delta REAL, gamma REAL, vega REAL, theta REAL, marginRate REAL, status TEXT,
      barrierType TEXT, barrierLevel REAL, barrierStyle TEXT, barrierStartDate TEXT, barrierEndDate TEXT
    )`,
      `CREATE TABLE IF NOT EXISTS collaterals (
      id TEXT PRIMARY KEY, customerId TEXT NOT NULL, assetCode TEXT, currency TEXT,
      nominalQuantity REAL, marketValueUsd REAL, haircut REAL, addedAt TEXT
    )`,
      `CREATE TABLE IF NOT EXISTS activity_log (
      id TEXT PRIMARY KEY, customerId TEXT NOT NULL, date TEXT, type TEXT, description TEXT
    )`,
      `CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT)`,
      `CREATE TABLE IF NOT EXISTS stock_positions (
      symbol TEXT PRIMARY KEY, tradeType TEXT, basePrice REAL, quantity REAL, premium REAL, updatedAt TEXT
    )`,
    ],
    'write',
  );

  // Daha önce oluşturulmuş (eski şemalı) veritabanları için göç — kolon zaten varsa hata yutulur.
  for (const col of [
    'barrierType TEXT',
    'barrierLevel REAL',
    'barrierStyle TEXT',
    'barrierStartDate TEXT',
    'barrierEndDate TEXT',
  ]) {
    try {
      await c.execute(`ALTER TABLE trades ADD COLUMN ${col}`);
    } catch {
      /* kolon zaten var */
    }
  }

  // Not: gerçek müşteri/işlem tohumlaması kaldırıldı (2 Aralık 2026). Yeni kurulumda tablolar boş başlar.

  // Aktivite backfill — activity_log boşsa ama müşteri/işlem varsa (özellik eklenmeden önce kurulmuş
  // DB'ler için tek seferlik). Yeni kurulumda seed zaten doldurduğu için bu blok atlanır.
  const actCount = await c.execute('SELECT COUNT(*) AS n FROM activity_log');
  if (Number(actCount.rows[0].n) === 0) {
    const cust = await c.execute('SELECT id, createdDate FROM customers');
    if (cust.rows.length) {
      const trd = await c.execute('SELECT id, customerId, tradeDate, underlying, type, position, strike FROM trades');
      await c.batch(
        [
          ...cust.rows.map(r => ({
            sql: 'INSERT INTO activity_log VALUES (?,?,?,?,?)',
            args: [
              `act-bf-${String(r.id)}`,
              String(r.id),
              String(r.createdDate ?? new Date().toISOString()),
              'Customer Created',
              'Müşteri kaydı (geçmiş).',
            ],
          })),
          ...trd.rows.map(r => ({
            sql: 'INSERT INTO activity_log VALUES (?,?,?,?,?)',
            args: [
              `act-bf-${String(r.id)}`,
              String(r.customerId),
              String(r.tradeDate ?? ''),
              'Trade Added',
              `İşlem: ${String(r.underlying)} ${String(r.position)} ${String(r.type)} · strike ${Number(r.strike)}`,
            ],
          })),
        ],
        'write',
      );
    }
  }

  // Buraya gelindiyse şema + göçler + tohumlama tamamdır; sürüm işaretlenir.
  await c.execute({
    sql: "INSERT INTO kv (k, v) VALUES ('schema_version', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v",
    args: [SCHEMA_VERSION],
  });
}

/** Şeması hazır veritabanı istemcisi döndürür. */
export async function dbc(): Promise<Client> {
  const c = getClient();
  if (!readyPromise) {
    // Hata durumunda memo TEMİZLENİR. Aksi halde soğuk başlangıçta Turso'ya bir kez
    // ulaşılamadığında reddedilmiş promise sonsuza dek elde kalıyor ve o sunucu örneğindeki
    // HER dbc() çağrısı aynı hatayla düşüyordu (yeniden deneme yok) — örnek geri dönüşene
    // kadar site "veri okunamadı" gösteriyordu. Artık bir sonraki istek baştan dener.
    readyPromise = init(c).catch(e => {
      readyPromise = null;
      throw e;
    });
  }
  await readyPromise;
  return c;
}
