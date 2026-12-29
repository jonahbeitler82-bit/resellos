const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const DB_PATH = path.join(DATA_DIR, 'reseller.db');

fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS inventory_items (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    brand TEXT DEFAULT '',
    category TEXT DEFAULT '',
    size TEXT DEFAULT '',
    condition TEXT DEFAULT '',
    color TEXT DEFAULT '',
    status TEXT NOT NULL DEFAULT 'purchased',
    item_type TEXT NOT NULL DEFAULT 'purchase',
    purchase_price REAL DEFAULT 0,
    shipping_cost REAL DEFAULT 0,
    total_cost REAL DEFAULT 0,
    listing_price REAL DEFAULT NULL,
    sale_price REAL DEFAULT NULL,
    margin_eur REAL DEFAULT NULL,
    margin_pct REAL DEFAULT NULL,
    purchase_date TEXT DEFAULT NULL,
    sale_date TEXT DEFAULT NULL,
    vinted_item_id TEXT DEFAULT NULL,
    vinted_url TEXT DEFAULT NULL,
    vinted_sale_url TEXT DEFAULT NULL,
    images_json TEXT DEFAULT '[]',
    notes TEXT DEFAULT '',
    sku TEXT DEFAULT '',
    linked_purchase_id TEXT DEFAULT NULL,
    is_demo INTEGER DEFAULT 0,
    last_sync_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS buy_advisor_analyses (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    context TEXT DEFAULT 'Web · Manuell',
    vinted_url TEXT DEFAULT NULL,
    asking_price REAL DEFAULT NULL,
    recommendation TEXT NOT NULL,
    confidence INTEGER NOT NULL,
    estimated_resale REAL NOT NULL,
    fast_sale_price REAL NOT NULL,
    max_profit_price REAL NOT NULL,
    max_buy_price REAL NOT NULL,
    estimated_profit REAL NOT NULL,
    reasons_json TEXT DEFAULT '[]',
    risks_json TEXT DEFAULT '[]',
    attributes_json TEXT DEFAULT '[]',
    market_data_json TEXT DEFAULT '{}',
    images_json TEXT DEFAULT '[]',
    ai_used TEXT DEFAULT 'offline',
    is_demo INTEGER DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS listings (
    id TEXT PRIMARY KEY,
    inventory_item_id TEXT DEFAULT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    hashtags_json TEXT DEFAULT '[]',
    price REAL NOT NULL,
    fast_sale_price REAL DEFAULT NULL,
    max_profit_price REAL DEFAULT NULL,
    suggested_category TEXT DEFAULT '',
    attributes_json TEXT DEFAULT '[]',
    images_json TEXT DEFAULT '[]',
    vinted_url TEXT DEFAULT NULL,
    status TEXT DEFAULT 'draft',
    ai_used TEXT DEFAULT 'offline',
    is_demo INTEGER DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS receipts (
    id TEXT PRIMARY KEY,
    inventory_item_id TEXT DEFAULT NULL,
    title TEXT NOT NULL,
    type TEXT NOT NULL DEFAULT 'expense',
    amount REAL NOT NULL DEFAULT 0,
    date TEXT NOT NULL,
    vendor TEXT DEFAULT '',
    file_url TEXT DEFAULT NULL,
    file_name TEXT DEFAULT '',
    notes TEXT DEFAULT '',
    is_demo INTEGER DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS price_benchmarks (
    id TEXT PRIMARY KEY,
    brand TEXT NOT NULL,
    category TEXT NOT NULL,
    median_price REAL NOT NULL,
    min_price REAL NOT NULL,
    max_price REAL NOT NULL,
    sample_size INTEGER NOT NULL DEFAULT 10,
    demand TEXT NOT NULL DEFAULT 'mittel',
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS relist_jobs (
    id TEXT PRIMARY KEY,
    inventory_item_id TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'queued',
    old_vinted_url TEXT DEFAULT NULL,
    new_vinted_url TEXT DEFAULT NULL,
    old_age_days INTEGER DEFAULT 0,
    new_price REAL DEFAULT NULL,
    snapshot_json TEXT DEFAULT '{}',
    verified_online_at TEXT DEFAULT NULL,
    deleted_old_at TEXT DEFAULT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS shipments (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    carrier TEXT NOT NULL DEFAULT 'DHL',
    tracking_code TEXT NOT NULL,
    direction TEXT NOT NULL DEFAULT 'incoming',
    status_text TEXT DEFAULT NULL,
    eta_text TEXT DEFAULT NULL,
    note TEXT DEFAULT '',
    delivered INTEGER NOT NULL DEFAULT 0,
    tracking_synced_at TEXT DEFAULT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
`);

// Safe additive migrations for relister metadata on inventory_items
const existingCols = db.prepare('PRAGMA table_info(inventory_items)').all().map((c) => c.name);
const addColIfMissing = (name, def) => {
  if (!existingCols.includes(name)) {
    db.exec(`ALTER TABLE inventory_items ADD COLUMN ${name} ${def}`);
  }
};
addColIfMissing('listed_at', 'TEXT DEFAULT NULL');
addColIfMissing('relist_count', 'INTEGER DEFAULT 0');
addColIfMissing('description', "TEXT DEFAULT ''");
addColIfMissing('views_count', 'INTEGER DEFAULT NULL');
addColIfMissing('favorites_count', 'INTEGER DEFAULT NULL');
addColIfMissing('purchase_image', 'TEXT DEFAULT NULL');
addColIfMissing('vinted_fee', 'REAL DEFAULT 0');

// Preserve original seller/purchase cover photo for existing items
db.exec(`
  UPDATE inventory_items
  SET purchase_image = json_extract(images_json, '$[0]')
  WHERE purchase_image IS NULL AND json_array_length(images_json) > 0
`);

// Backfill listed_at for existing listed items from purchase_date / created_at
db.exec(`
  UPDATE inventory_items
  SET listed_at = COALESCE(listed_at, purchase_date, substr(created_at, 1, 10))
  WHERE status = 'listed' AND listed_at IS NULL
`);

const DEFAULT_SETTINGS = {
  profile_name: 'Reseller',
  profile_initials: 'RS',
  theme: 'dark',
  language: 'en',
  currency: 'EUR',
  monthly_goal: 1200,
  min_profit_eur: 15,
  target_margin_pct: 40,
  default_shipping_buffer: 0,
  ai_provider: 'gemini',
  ai_api_key: '',
  ai_model: 'gemini-2.5-flash',
  colab_ollama_url: '',
  ai_fallback_to_gemini: true,
  image_provider: 'comfyui',
  comfyui_url: '',
  comfyui_checkpoint: '',
  comfyui_denoise: 0.62,
  listing_template: 'resellos_default',
  listing_language: 'mixed',
  listing_hashtag_count: 22,
  listing_footer: 'Feel free to message me with any questions! 🫶\nShipping possible within 24 hours 🚀',
  listing_custom_prompt: '',
  listing_next_sku: 1,
  csv_delimiter: ';',
  autofill_pending_listing_id: null,
};

function initDefaultSettings() {
  const stmt = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
    stmt.run(k, JSON.stringify(v));
  }
}

const DEFAULT_BENCHMARKS = [
  // Streetwear / Workwear / Archive
  ['Carhartt', 'Detroit Jacket', 145, 95, 220, 42, 'hoch'],
  ['Carhartt', 'Active Jacket', 110, 75, 165, 38, 'hoch'],
  ['Carhartt', 'Work Pants / Double Knee', 55, 35, 85, 51, 'hoch'],
  ['Carhartt', 'Hoodie / Zip Hoodie', 52, 32, 78, 44, 'hoch'],
  ['Carhartt', 'T-Shirt', 24, 15, 36, 35, 'hoch'],
  ['Carhartt WIP', 'Jacke', 95, 65, 145, 29, 'hoch'],
  ['Carhartt WIP', 'Pullover / Hoodie', 55, 38, 82, 33, 'hoch'],
  ['Ralph Lauren', 'Half-Zip / Quarter Zip', 45, 30, 68, 64, 'hoch'],
  ['Ralph Lauren', 'Strickpullover / Cable Knit', 48, 30, 75, 58, 'hoch'],
  ['Ralph Lauren', 'Poloshirt', 28, 18, 45, 72, 'hoch'],
  ['Ralph Lauren', 'Hemd / Oxford Shirt', 32, 20, 50, 61, 'hoch'],
  ['Ralph Lauren', 'Harrington Jacke', 78, 50, 120, 27, 'hoch'],
  ['Ralph Lauren', 'Zip Hoodie', 44, 28, 65, 39, 'hoch'],
  ['Abercrombie & Fitch', 'Zip Hoodie', 42, 26, 65, 48, 'hoch'],
  ['Abercrombie & Fitch', 'Fellkapuzenjacke / Parka', 68, 45, 110, 31, 'hoch'],
  ['Abercrombie & Fitch', 'Hoodie / Pullover', 35, 22, 55, 45, 'hoch'],
  ['Abercrombie & Fitch', 'Poloshirt / Henley', 28, 18, 42, 37, 'hoch'],
  ['Hollister', 'Zip Hoodie', 34, 20, 52, 41, 'hoch'],
  ['Hollister', 'Felljacke / Winterjacke', 58, 38, 90, 26, 'hoch'],
  ['Hollister', 'Babydoll Top / Henley', 30, 18, 48, 34, 'hoch'],
  ['Lonsdale', 'Zip Jacke/Hoodie', 30, 18, 45, 18, 'moderat'],
  ['Lonsdale', 'Trainingsjacke / Trackjacket', 34, 22, 50, 16, 'moderat'],
  ['Lonsdale', 'Pullover / Sweatshirt', 26, 16, 40, 14, 'moderat'],
  ['Nike', 'Vintage Sweatshirt / Spellout', 45, 28, 75, 54, 'hoch'],
  ['Nike', 'Tech Fleece', 52, 35, 80, 46, 'hoch'],
  ['Nike', 'Windbreaker / Trainingsjacke', 38, 24, 62, 49, 'hoch'],
  ['Nike', 'Hoodie', 34, 20, 55, 62, 'hoch'],
  ['Nike', 'ACG Jacke / Fleece', 85, 55, 140, 24, 'hoch'],
  ['Adidas', 'Firebird / Trainingsjacke', 38, 24, 60, 56, 'hoch'],
  ['Adidas', 'Vintage Sweatshirt', 36, 22, 58, 40, 'mittel'],
  ['Adidas', 'Trackpants / Jogginghose', 28, 18, 45, 44, 'mittel'],
  ['Lacoste', 'Strickpullover / Pullover', 44, 28, 68, 45, 'hoch'],
  ['Lacoste', 'Poloshirt', 28, 18, 45, 58, 'mittel'],
  ['Lacoste', 'Trainingsjacke / Jacke', 58, 38, 95, 29, 'hoch'],
  ['Tommy Hilfiger', 'Vintage Jacke / Sailing', 65, 40, 105, 31, 'mittel'],
  ['Tommy Hilfiger', 'Pullover / Strick', 35, 22, 55, 48, 'mittel'],
  ['Tommy Hilfiger', 'Hemd / Polo', 24, 15, 38, 52, 'moderat'],
  ['The North Face', 'Nuptse Daunenjacke', 165, 115, 240, 47, 'hoch'],
  ['The North Face', 'Fleece / Denali', 62, 40, 95, 38, 'hoch'],
  ['The North Face', 'Hardshell / Regenjacke', 75, 48, 120, 41, 'hoch'],
  ['Patagonia', 'Synchilla Fleece', 78, 52, 120, 34, 'hoch'],
  ['Patagonia', 'Better Sweater', 62, 42, 92, 29, 'hoch'],
  ['Patagonia', 'Jacke / Torrentshell', 85, 55, 130, 25, 'hoch'],
  ['Arc\'teryx', 'Beta / Hardshell Jacke', 260, 180, 390, 22, 'hoch'],
  ['Arc\'teryx', 'Fleece / Midlayer', 120, 85, 175, 19, 'hoch'],
  ['Stüssy', 'Hoodie', 85, 55, 130, 33, 'hoch'],
  ['Stüssy', 'T-Shirt', 42, 26, 65, 39, 'hoch'],
  ['Stüssy', 'Jacke / Fleece', 135, 90, 210, 21, 'hoch'],
  ['Stone Island', 'Sweatshirt / Pullover', 145, 100, 215, 36, 'hoch'],
  ['Stone Island', 'Overshirt / Jacke', 210, 145, 320, 28, 'hoch'],
  ['Diesel', 'Y2K Jeans / Bootcut', 55, 32, 90, 37, 'hoch'],
  ['Diesel', 'Jacke / Lederjacke', 88, 55, 145, 23, 'mittel'],
  ['True Religion', 'Jeans', 65, 40, 105, 31, 'hoch'],
  ['True Religion', 'Zip Hoodie', 60, 38, 95, 24, 'hoch'],
  ['Fred Perry', 'Harrington Jacke', 72, 48, 110, 28, 'hoch'],
  ['Fred Perry', 'Poloshirt', 32, 20, 48, 43, 'mittel'],
  ['Fred Perry', 'Trainingsjacke', 46, 30, 72, 32, 'hoch'],
  ['Kappa', 'Trainingsjacke / Banda', 34, 20, 52, 27, 'mittel'],
  ['Umbro', 'Trikot / Vintage Jersey', 45, 28, 78, 35, 'hoch'],
  ['Umbro', 'Trainingsjacke / Windbreaker', 36, 22, 56, 26, 'mittel'],
  ['Dickies', '874 Work Pants', 34, 22, 50, 46, 'hoch'],
  ['Dickies', 'Eisenhower Jacke', 55, 35, 82, 30, 'hoch'],
  ['Levi\'s', '501 / 505 / 550 Vintage Jeans', 42, 26, 68, 65, 'hoch'],
  ['Levi\'s', 'Trucker Jeansjacke', 48, 30, 75, 42, 'mittel'],
  ['Burberry', 'Trenchcoat / Jacke', 195, 130, 320, 24, 'hoch'],
  ['Burberry', 'Hemd / Check Shirt', 75, 48, 115, 31, 'hoch'],
  ['Burberry', 'Schal / Kaschmir', 110, 75, 165, 27, 'hoch'],
  ['Ed Hardy', 'Zip Hoodie / Hoodie', 58, 35, 95, 29, 'hoch'],
  ['Ed Hardy', 'T-Shirt / Longsleeve', 34, 20, 55, 33, 'hoch'],
  ['Juicy Couture', 'Velour Tracksuit / Zip Hoodie', 52, 32, 85, 34, 'hoch'],
  ['Miss Sixty', 'Y2K Jeans / Top', 48, 28, 80, 25, 'hoch'],
  ['Sergio Tacchini', 'Trainingsjacke', 42, 26, 65, 22, 'mittel'],
  ['Ellesse', 'Trainingsjacke / Pullover', 26, 16, 40, 24, 'moderat'],
  ['Fila', 'Vintage Jacke / Pullover', 28, 16, 44, 26, 'moderat'],
  ['Gant', 'Strickpullover / Hemd', 30, 18, 48, 30, 'mittel'],
  ['Barbour', 'Wachsjacke / Beaufort / Bedale', 135, 90, 200, 33, 'hoch'],
  ['Timberland', 'Boots / 6-Inch', 75, 48, 115, 36, 'hoch'],
  ['Dr. Martens', '1460 / Jadon Boots', 85, 55, 130, 44, 'hoch'],
  ['Salomon', 'XT-6 / Trail Sneaker', 95, 65, 145, 29, 'hoch'],
  ['New Balance', '530 / 990 / 2002R Sneaker', 68, 45, 110, 42, 'hoch'],
  ['Vintage', 'Lederjacke / Bomberjacke', 65, 40, 110, 50, 'hoch'],
  ['Vintage', 'Fleece Jacke', 38, 24, 60, 45, 'mittel'],
  ['Vintage', 'Zip Hoodie', 35, 22, 55, 48, 'hoch'],
  ['Vintage', 'Baggy Jeans', 38, 24, 62, 52, 'hoch'],
];

function initDefaultBenchmarks() {
  const countRow = db.prepare('SELECT COUNT(*) as c FROM price_benchmarks').get();
  if (countRow.c > 0) return;
  const now = new Date().toISOString();
  const stmt = db.prepare(`
    INSERT INTO price_benchmarks (id, brand, category, median_price, min_price, max_price, sample_size, demand, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const [brand, category, median, min, max, sample, demand] of DEFAULT_BENCHMARKS) {
    stmt.run(crypto.randomUUID(), brand, category, median, min, max, sample, demand, now);
  }
}

function getSettings() {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const result = { ...DEFAULT_SETTINGS };
  for (const row of rows) {
    try {
      result[row.key] = JSON.parse(row.value);
    } catch {
      result[row.key] = row.value;
    }
  }
  return result;
}

function getPublicSettings() {
  const s = getSettings();
  const rawKey = s.ai_api_key || '';
  const masked =
    rawKey.length > 8
      ? `${rawKey.slice(0, 4)}••••••••${rawKey.slice(-4)}`
      : rawKey
      ? '••••••••'
      : '';
  return {
    ...s,
    ai_api_key: masked,
    has_ai_api_key: Boolean(rawKey),
  };
}

function updateSettings(partial) {
  const stmt = db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)');
  for (const [k, v] of Object.entries(partial)) {
    if (k === 'has_ai_api_key') continue;
    // Ignore masked API key echoed back unchanged
    if (k === 'ai_api_key' && typeof v === 'string' && v.includes('••••')) continue;
    stmt.run(k, JSON.stringify(v));
  }
  return getPublicSettings();
}

function saveImageToUploads(input) {
  if (!input || typeof input !== 'string') return null;
  if (input.startsWith('/uploads/')) return input;
  if (input.startsWith('http://') || input.startsWith('https://')) {
    return input;
  }
  const match = input.match(/^data:(image\/[a-zA-Z0-9.+-]+|application\/pdf);base64,(.+)$/);
  if (!match) return null;
  const mime = match[1];
  const base64Data = match[2];
  let ext = 'jpg';
  if (mime.includes('png')) ext = 'png';
  else if (mime.includes('webp')) ext = 'webp';
  else if (mime.includes('gif')) ext = 'gif';
  else if (mime.includes('pdf')) ext = 'pdf';
  const filename = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
  const fullPath = path.join(UPLOADS_DIR, filename);
  fs.writeFileSync(fullPath, Buffer.from(base64Data, 'base64'));
  return `/uploads/${filename}`;
}

function processImagesArray(images) {
  if (!Array.isArray(images)) return [];
  const out = [];
  for (const img of images) {
    const saved = saveImageToUploads(img);
    if (saved) out.push(saved);
  }
  return out;
}

function calcVintedFee(price) {
  const p = Number(price) || 0;
  if (p <= 0) return 0;
  return Math.round((0.7 + p * 0.05) * 100) / 100;
}

function recalcFinancials(item) {
  const purchasePrice = Number(item.purchase_price) || 0;
  const shippingCost = Number(item.shipping_cost) || 0;
  let vintedFee = 0;
  if (item.vinted_fee !== undefined && item.vinted_fee !== null && item.vinted_fee !== '') {
    vintedFee = Math.round((Number(item.vinted_fee) || 0) * 100) / 100;
  } else if (item.auto_vinted_fee) {
    vintedFee = calcVintedFee(purchasePrice);
  }
  const totalCost = Math.round((purchasePrice + vintedFee + shippingCost) * 100) / 100;
  const salePrice = item.sale_price !== null && item.sale_price !== undefined && item.sale_price !== ''
    ? Number(item.sale_price)
    : null;
  const listingPrice = item.listing_price !== null && item.listing_price !== undefined && item.listing_price !== ''
    ? Number(item.listing_price)
    : null;

  let marginEur = null;
  let marginPct = null;
  const comparePrice = salePrice !== null ? salePrice : listingPrice;
  if (comparePrice !== null && totalCost > 0) {
    marginEur = Math.round((comparePrice - totalCost) * 100) / 100;
    marginPct = Math.round((marginEur / comparePrice) * 1000) / 10;
  } else if (salePrice !== null && totalCost === 0) {
    marginEur = salePrice;
    marginPct = 100;
  }

  return {
    purchase_price: purchasePrice,
    vinted_fee: vintedFee,
    shipping_cost: shippingCost,
    total_cost: totalCost,
    listing_price: listingPrice,
    sale_price: salePrice,
    margin_eur: marginEur,
    margin_pct: marginPct,
  };
}

function seedDemoData() {
  const existingDemo = db.prepare('SELECT COUNT(*) as c FROM inventory_items WHERE is_demo = 1').get();
  if (existingDemo.c > 0) return { seeded: false, message: 'Demo-Daten sind bereits vorhanden.' };

  const now = new Date();
  const isoDay = (daysAgo) => {
    const d = new Date(now);
    d.setDate(d.getDate() - daysAgo);
    return d.toISOString().slice(0, 10);
  };
  const isoTs = (daysAgo) => {
    const d = new Date(now);
    d.setDate(d.getDate() - daysAgo);
    return d.toISOString();
  };

  const items = [
    {
      id: crypto.randomUUID(),
      title: 'Vintage Lonsdale Trainingsjacke / Trackjacket GR.L',
      brand: 'Lonsdale',
      category: 'Kapuzenjacken',
      size: 'L',
      condition: 'Sehr gut',
      color: 'Schwarz, Rot',
      status: 'sold',
      item_type: 'sale',
      purchase_price: 15,
      shipping_cost: 0,
      listing_price: 35,
      sale_price: 35,
      purchase_date: isoDay(10),
      sale_date: isoDay(2),
      vinted_url: 'https://www.vinted.de/items/demo-lonsdale-trackjacket',
      notes: 'Verknüpft mit Einkauf — schneller Flip in 8 Tagen.',
      sku: '#001',
      daysAgo: 2,
    },
    {
      id: crypto.randomUUID(),
      title: 'Abercrombie & Fitch Y2K Zip Hoodie Navy Fur Lined',
      brand: 'Abercrombie & Fitch',
      category: 'Zip Hoodie',
      size: 'M',
      condition: 'Sehr gut',
      color: 'Dunkelblau',
      status: 'sold',
      item_type: 'sale',
      purchase_price: 22,
      shipping_cost: 4,
      listing_price: 62,
      sale_price: 58,
      purchase_date: isoDay(14),
      sale_date: isoDay(5),
      vinted_url: 'https://www.vinted.de/items/demo-abercrombie-zip',
      notes: 'Early-2000s Archive Style — top Marge!',
      sku: '#002',
      daysAgo: 5,
    },
    {
      id: crypto.randomUUID(),
      title: 'Ralph Lauren Half-Zip Strickpullover Beige Pony',
      brand: 'Ralph Lauren',
      category: 'Half-Zip / Quarter Zip',
      size: 'L',
      condition: 'Gut',
      color: 'Beige',
      status: 'sold',
      item_type: 'sale',
      purchase_price: 18,
      shipping_cost: 3,
      listing_price: 46,
      sale_price: 42,
      purchase_date: isoDay(18),
      sale_date: isoDay(8),
      vinted_url: 'https://www.vinted.de/items/demo-ralph-halfzip',
      notes: 'Käufer hat Preisvorschlag 42 € akzeptiert.',
      sku: '#003',
      daysAgo: 8,
    },
    {
      id: crypto.randomUUID(),
      title: 'Carhartt WIP Active Jacket Washed Black',
      brand: 'Carhartt',
      category: 'Active Jacket',
      size: 'L',
      condition: 'Sehr gut',
      color: 'Schwarz',
      status: 'listed',
      item_type: 'listed',
      purchase_price: 48,
      shipping_cost: 5,
      listing_price: 115,
      sale_price: null,
      purchase_date: isoDay(6),
      sale_date: null,
      vinted_url: 'https://www.vinted.de/items/demo-carhartt-active',
      notes: 'Bereits gelistet, 19 Favoriten.',
      sku: '#004',
      daysAgo: 6,
    },
    {
      id: crypto.randomUUID(),
      title: 'Hollister Vintage Zip Hoodie Grau Y2K',
      brand: 'Hollister',
      category: 'Zip Hoodie',
      size: 'M',
      condition: 'Sehr gut',
      color: 'Grau',
      status: 'purchased',
      item_type: 'purchase',
      purchase_price: 12,
      shipping_cost: 2.5,
      listing_price: 38,
      sale_price: null,
      purchase_date: isoDay(1),
      sale_date: null,
      vinted_url: 'https://www.vinted.de/items/demo-hollister-zip',
      notes: 'Unterwegs im Versand, danach direkt fotografieren & listen.',
      sku: '#005',
      daysAgo: 1,
    },
  ];

  const insertItem = db.prepare(`
    INSERT INTO inventory_items (
      id, title, brand, category, size, condition, color, status, item_type,
      purchase_price, shipping_cost, total_cost, listing_price, sale_price,
      margin_eur, margin_pct, purchase_date, sale_date, vinted_url, images_json,
      notes, sku, is_demo, last_sync_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
  `);

  for (const it of items) {
    const fin = recalcFinancials(it);
    const ts = isoTs(it.daysAgo);
    insertItem.run(
      it.id, it.title, it.brand, it.category, it.size, it.condition, it.color,
      it.status, it.item_type, fin.purchase_price, fin.shipping_cost, fin.total_cost,
      fin.listing_price, fin.sale_price, fin.margin_eur, fin.margin_pct,
      it.purchase_date, it.sale_date, it.vinted_url, '[]', it.notes, it.sku,
      ts, ts, ts
    );
  }

  // Demo Buy Advisor Analysis
  const baStmt = db.prepare(`
    INSERT INTO buy_advisor_analyses (
      id, title, context, vinted_url, asking_price, recommendation, confidence,
      estimated_resale, fast_sale_price, max_profit_price, max_buy_price, estimated_profit,
      reasons_json, risks_json, attributes_json, market_data_json, images_json, ai_used, is_demo, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
  `);
  baStmt.run(
    crypto.randomUUID(),
    'Lonsdale Zip Jacke/Hoodie | Grösse L',
    'Extension · Vinted',
    'https://www.vinted.de/items/demo-lonsdale-trackjacket',
    15,
    'buy',
    85,
    30,
    25,
    38,
    15,
    15,
    JSON.stringify(['Geschätzter Gewinn 15,00 € (≥ 15,00 € Mindestgewinn)', 'Stabile Nachfrage nach klassischen Trackjackets in Größe L']),
    JSON.stringify(['Zustand könnte schlechter sein als bewertet.', 'Nachfrage nach Marke Lonsdale ist moderat.']),
    JSON.stringify([
      { field: 'Marke', value: 'Lonsdale', confidence: 100, source: 'Parser' },
      { field: 'Kategorie', value: 'Zip Jacke/Hoodie', confidence: 100, source: 'Parser' },
      { field: 'Größe', value: 'L', confidence: 100, source: 'Parser' },
      { field: 'Zustand', value: 'very good', confidence: 80, source: 'Bild' },
      { field: 'Farbe', value: 'Schwarz', confidence: 100, source: 'Bild' },
    ]),
    JSON.stringify({
      stage: 'Stufe 2: Marke + Kategorie',
      source: 'Interne Preisliste',
      median: 30,
      min: 18,
      max: 45,
      sample_size: 18,
      demand: 'moderat',
    }),
    '[]',
    'offline',
    isoTs(2)
  );

  // Demo Listing
  const listStmt = db.prepare(`
    INSERT INTO listings (
      id, inventory_item_id, title, description, hashtags_json, price,
      fast_sale_price, max_profit_price, suggested_category, attributes_json,
      images_json, status, ai_used, is_demo, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
  `);
  const hashtags = [
    '#lonsdalejacke', '#lonsdaletrack', '#trackjacket', '#vintage', '#y2k',
    '#streetwear', '#retro', '#zipjacket', '#kapuzenjacke', '#90s',
    '#menswear', '#classicstyle', '#secondhand', '#archive', '#lonsdalelondon'
  ];
  listStmt.run(
    crypto.randomUUID(),
    items[0].id,
    'Lonsdale Zip Jacke | Classic Style | Size L | Schwarz | Vintage y2k',
    `✨ Lonsdale Kapuzenjacken\n▫️ Size: L 👕\n▫️ Color: Schwarz\n▫️ Condition: 8.5/10 ✅\n\nFeel free to message me with any questions! 🫶\nShipping possible within 24 hours 🚀\n\n${hashtags.join(' ')}`,
    JSON.stringify(hashtags),
    35,
    28,
    42,
    'Herren Kleidung / Mäntel & Jacken / Jacken',
    JSON.stringify([
      { field: 'Marke', value: 'Lonsdale', confidence: 100, source: 'Parser' },
      { field: 'Kategorie', value: 'Zip Jacke', confidence: 100, source: 'Parser' },
      { field: 'Größe', value: 'L', confidence: 100, source: 'Parser' },
      { field: 'Zustand', value: 'good', confidence: 80, source: 'Bild' },
      { field: 'Farbe', value: 'Schwarz', confidence: 100, source: 'Bild' },
    ]),
    '[]',
    'published',
    'offline',
    isoTs(2),
    isoTs(2)
  );

  // Demo Receipt
  const recStmt = db.prepare(`
    INSERT INTO receipts (id, title, type, amount, date, vendor, notes, is_demo, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)
  `);
  recStmt.run(
    crypto.randomUUID(),
    'Versandtaschen 50er Pack (Poly Mailer)',
    'expense',
    11.99,
    isoDay(9),
    'Amazon',
    'Verpackungsmaterial für Vinted-Versand',
    isoTs(9)
  );

  return { seeded: true, count: items.length };
}

function clearDemoData() {
  db.prepare('DELETE FROM inventory_items WHERE is_demo = 1').run();
  db.prepare('DELETE FROM buy_advisor_analyses WHERE is_demo = 1').run();
  db.prepare('DELETE FROM listings WHERE is_demo = 1').run();
  db.prepare('DELETE FROM receipts WHERE is_demo = 1').run();
  return { cleared: true };
}

initDefaultSettings();
initDefaultBenchmarks();

// Seed demo data automatically on brand-new empty DB so the user immediately sees the full experience
const totalRows = db.prepare('SELECT COUNT(*) as c FROM inventory_items').get();
if (totalRows.c === 0) {
  seedDemoData();
}

module.exports = {
  db,
  DATA_DIR,
  UPLOADS_DIR,
  getSettings,
  getPublicSettings,
  updateSettings,
  saveImageToUploads,
  processImagesArray,
  calcVintedFee,
  recalcFinancials,
  seedDemoData,
  clearDemoData,
};
