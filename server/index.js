const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const {
  db,
  UPLOADS_DIR,
  getSettings,
  getPublicSettings,
  updateSettings,
  saveImageToUploads,
  processImagesArray,
  recalcFinancials,
  seedDemoData,
  clearDemoData,
} = require('./db');
const {
  runBuyAdvisor,
  generateListing,
  generateStudioFlatlayPhoto,
  relistRewriteDescription,
  testAiConnection,
  testComfyUiConnection,
} = require('./ai');
const { generateCsv, generateExcelBuffer } = require('./exports');

const app = express();
const PORT = Number(process.env.PORT) || 3847;

app.use(
  cors({
    origin: true,
    credentials: true,
  })
);
app.use(express.json({ limit: '50mb' }));
app.use('/uploads', express.static(UPLOADS_DIR));

function parseItemRow(row) {
  if (!row) return null;
  return {
    ...row,
    images: safeJsonParse(row.images_json, []),
  };
}

function parseAnalysisRow(row) {
  if (!row) return null;
  return {
    ...row,
    reasons: safeJsonParse(row.reasons_json, []),
    risks: safeJsonParse(row.risks_json, []),
    attributes: safeJsonParse(row.attributes_json, []),
    market_data: safeJsonParse(row.market_data_json, {}),
    images: safeJsonParse(row.images_json, []),
  };
}

function parseListingRow(row) {
  if (!row) return null;
  return {
    ...row,
    hashtags: safeJsonParse(row.hashtags_json, []),
    attributes: safeJsonParse(row.attributes_json, []),
    images: safeJsonParse(row.images_json, []),
  };
}

function safeJsonParse(str, fallback) {
  try {
    return JSON.parse(str || '');
  } catch {
    return fallback;
  }
}

function extractVintedItemId(url) {
  if (!url) return null;
  const m = String(url).match(/\/items\/(\d+)/);
  return m ? m[1] : null;
}

// ==========================================
// IMAGE PROXY (for Chrome Extension Vinted Autofill — avoids CORS!)
// ==========================================
app.get('/api/proxy-image', async (req, res) => {
  const url = String(req.query.url || '').trim();
  if (!url) return res.status(400).json({ error: 'url missing' });
  try {
    if (url.startsWith('/uploads/')) {
      const localPath = path.join(UPLOADS_DIR, path.basename(url));
      if (!fs.existsSync(localPath)) return res.status(404).json({ error: 'not found' });
      return res.sendFile(localPath);
    }
    const parsed = new URL(url);
    if (!/(^|\.)vinted\.(net|de|com)$/i.test(parsed.hostname)) {
      return res.status(403).json({ error: 'only vinted image hosts allowed' });
    }
    const r = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Accept: 'image/avif,image/webp,image/apng,image/jpeg,image/*,*/*;q=0.8',
      },
    });
    if (!r.ok) return res.status(r.status).json({ error: `upstream ${r.status}` });
    const ct = r.headers.get('content-type') || 'image/jpeg';
    const buf = Buffer.from(await r.arrayBuffer());
    res.setHeader('Content-Type', ct);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(buf);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// VINTED URL PARSER (for iPhone / Arc Search / Safari / iOS Shortcut)
// ==========================================
function parsePriceNumber(raw) {
  if (raw === null || raw === undefined) return null;
  let s = String(raw).replace(/[€$£\s\u00a0]/g, '').trim();
  if (!s) return null;
  if (/^\d{1,3}(\.\d{3})+,\d{1,2}$/.test(s)) {
    s = s.replace(/\./g, '').replace(',', '.');
  } else if (/^\d{1,3}(,\d{3})+\.\d{1,2}$/.test(s)) {
    s = s.replace(/,/g, '');
  } else if (/^\d+,\d{1,2}$/.test(s)) {
    s = s.replace(',', '.');
  } else if (/^\d+\.\d{1,2}$/.test(s)) {
    // already decimal dot
  } else {
    s = s.replace(',', '.');
  }
  const n = Number(s);
  return Number.isFinite(n) && n > 0 && n < 20000 ? n : null;
}

function decodeHtmlEntities(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&euro;/g, '€')
    .trim();
}

function parseSlugFallback(vintedUrl) {
  const m = String(vintedUrl).match(/\/items\/\d+-([^/?#]+)/i);
  if (!m) return { title: 'Vinted Artikel', brand: '', size: '' };
  const words = decodeURIComponent(m[1]).replace(/[-_]+/g, ' ').trim();
  const title = words.replace(/\b\w/g, (c) => c.toUpperCase());
  const sizeMatch = title.match(/\b(XXS|XS|S|M|L|XL|XXL|3XL|W\d{2}|EU\s?\d{2})\b/i);
  return {
    title,
    brand: '',
    size: sizeMatch ? sizeMatch[1].toUpperCase() : '',
  };
}

app.post('/api/vinted/parse-url', async (req, res) => {
  const rawInput = String(req.body?.url || '').trim();
  const urlMatch = rawInput.match(/https?:\/\/(?:www\.)?vinted\.[a-z.]+\/[^\s"'<>]+/i);
  const targetUrl = urlMatch ? urlMatch[0] : rawInput;
  if (!targetUrl || !/^https?:\/\/([a-z0-9-]+\.)?vinted\.[a-z.]+/i.test(targetUrl)) {
    return res.status(400).json({ error: 'Bitte gib einen gültigen Vinted-Link ein (z. B. https://www.vinted.de/items/...).' });
  }

  const slug = parseSlugFallback(targetUrl);
  const result = {
    vinted_url: targetUrl,
    vinted_item_id: extractVintedItemId(targetUrl),
    title: slug.title,
    asking_price: null,
    brand: slug.brand,
    size: slug.size,
    condition: 'Sehr gut',
    color: '',
    description: '',
    images: [],
    fetched_live: false,
  };

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    const r = await fetch(targetUrl, {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'de-DE,de;q=0.9,en;q=0.8',
      },
    });
    clearTimeout(timer);

    if (r.ok) {
      const html = await r.text();
      const meta = (prop) => {
        const re1 = new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]+content=["']([^"']+)["']`, 'i');
        const re2 = new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${prop}["']`, 'i');
        const m = html.match(re1) || html.match(re2);
        return m ? decodeHtmlEntities(m[1]) : '';
      };

      const ogTitle = meta('og:title') || meta('twitter:title');
      const ogDesc = meta('og:description') || meta('description');
      const ogImg = meta('og:image') || meta('twitter:image');
      const metaPrice = meta('product:price:amount') || meta('og:price:amount');

      if (ogTitle && !/^vinted$/i.test(ogTitle)) {
        result.title = ogTitle.replace(/\s*[|\-–]\s*Vinted.*$/i, '').trim() || result.title;
        result.fetched_live = true;
      }
      if (ogDesc) result.description = ogDesc;
      if (ogImg && /^https?:\/\//i.test(ogImg)) result.images.push(ogImg);

      // Parse JSON-LD Product block if present
      const ldMatches = html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);
      for (const m of ldMatches) {
        try {
          const parsed = JSON.parse(m[1]);
          const nodes = Array.isArray(parsed) ? parsed : [parsed];
          for (const node of nodes) {
            if (node?.['@type'] === 'Product' || node?.offers) {
              if (node.name && !result.fetched_live) {
                result.title = decodeHtmlEntities(node.name);
                result.fetched_live = true;
              }
              if (node.description && !result.description) result.description = decodeHtmlEntities(node.description);
              if (node.brand?.name) result.brand = decodeHtmlEntities(node.brand.name);
              else if (typeof node.brand === 'string') result.brand = decodeHtmlEntities(node.brand);
              if (node.color) result.color = decodeHtmlEntities(node.color);
              const offer = Array.isArray(node.offers) ? node.offers[0] : node.offers;
              if (offer?.price) {
                const p = parsePriceNumber(offer.price);
                if (p) result.asking_price = p;
              }
              if (node.image) {
                const imgs = Array.isArray(node.image) ? node.image : [node.image];
                for (const im of imgs) {
                  if (typeof im === 'string' && /^https?:\/\//.test(im) && !result.images.includes(im)) {
                    result.images.push(im);
                  }
                }
              }
            }
          }
        } catch {
          // ignore invalid JSON-LD
        }
      }

      // Extract embedded Vinted JSON fields if still missing
      if (!result.asking_price && metaPrice) {
        result.asking_price = parsePriceNumber(metaPrice);
      }
      if (!result.asking_price) {
        const pm =
          html.match(/"price"\s*:\s*\{\s*"amount"\s*:\s*"([0-9.,]+)"/i) ||
          html.match(/"price_numeric"\s*:\s*"?([0-9.,]+)"?/i) ||
          html.match(/([0-9]+[.,][0-9]{2})\s*€/);
        if (pm) result.asking_price = parsePriceNumber(pm[1]);
      }
      if (!result.brand) {
        const bm = html.match(/"brand_title"\s*:\s*"([^"]+)"/i);
        if (bm) result.brand = decodeHtmlEntities(bm[1]);
      }
      if (!result.size) {
        const sm = html.match(/"size_title"\s*:\s*"([^"]+)"/i);
        if (sm) result.size = decodeHtmlEntities(sm[1]);
      }
      const condM = html.match(/"status"\s*:\s*"(Neu mit Etikett|Neu ohne Etikett|Sehr gut|Gut|Zufriedenstellend|New with tags|Very good|Good)"/i);
      if (condM) {
        const map = { 'New with tags': 'Neu mit Etikett', 'Very good': 'Sehr gut', Good: 'Gut' };
        result.condition = map[condM[1]] || condM[1];
      }

      // Collect additional Vinted photo URLs (max 4)
      const imgMatches = html.matchAll(/https:\/\/images\d*\.vinted\.net\/t\/[^\s"'\\<>]+/gi);
      for (const im of imgMatches) {
        const clean = im[0].replace(/\\u002F/g, '/');
        if (!result.images.includes(clean) && !/avatar|icon|logo/i.test(clean)) {
          result.images.push(clean);
          if (result.images.length >= 4) break;
        }
      }
      result.images = result.images.slice(0, 4);
    }
  } catch {
    // Graceful fallback to URL slug extraction
  }

  res.json(result);
});

// ==========================================
// HEALTH
// ==========================================
app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    service: 'resellos',
    version: '1.0.0',
    plan: 'pro_unlimited',
    timestamp: new Date().toISOString(),
  });
});

// ==========================================
// DASHBOARD ANALYTICS
// ==========================================
app.get('/api/dashboard', (req, res) => {
  const settings = getSettings();
  const items = db.prepare('SELECT * FROM inventory_items').all();
  const receipts = db.prepare('SELECT * FROM receipts').all();

  const now = new Date();
  const periods = ['7', '30', '60', '90', 'all'];

  const computePeriod = (daysKey) => {
    let cutoffStr = null;
    if (daysKey !== 'all') {
      const d = new Date(now);
      d.setDate(d.getDate() - Number(daysKey));
      cutoffStr = d.toISOString().slice(0, 10);
    }

    const soldInPeriod = items.filter((i) => {
      if (i.status !== 'sold') return false;
      const dt = i.sale_date || i.updated_at?.slice(0, 10) || '';
      return !cutoffStr || dt >= cutoffStr;
    });

    const purchasedInPeriod = items.filter((i) => {
      const dt = i.purchase_date || i.created_at?.slice(0, 10) || '';
      const hasCost = Number(i.total_cost) > 0 || i.status !== 'sold' || Boolean(i.purchase_date);
      return hasCost && (!cutoffStr || dt >= cutoffStr);
    });

    const extraExpensesInPeriod = receipts.filter((r) => {
      if (r.type !== 'expense') return false;
      return !cutoffStr || r.date >= cutoffStr;
    });

    const income = soldInPeriod.reduce((s, i) => s + (Number(i.sale_price) || 0), 0);
    const purchaseExpenses = purchasedInPeriod.reduce((s, i) => s + (Number(i.total_cost) || 0), 0);
    const extraExpenses = extraExpensesInPeriod.reduce((s, r) => s + (Number(r.amount) || 0), 0);
    const expenses = purchaseExpenses + extraExpenses;
    const profit = income - expenses;

    return {
      income: Math.round(income * 100) / 100,
      sales_count: soldInPeriod.length,
      expenses: Math.round(expenses * 100) / 100,
      purchases_count: purchasedInPeriod.length,
      extra_expenses: Math.round(extraExpenses * 100) / 100,
      profit: Math.round(profit * 100) / 100,
    };
  };

  const kpis = {};
  for (const p of periods) {
    kpis[p] = computePeriod(p);
  }

  // Monthly goal & monthly overview series (current calendar month)
  const year = now.getFullYear();
  const month = now.getMonth();
  const monthPrefix = `${year}-${String(month + 1).padStart(2, '0')}`;
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const monthSold = items.filter((i) => i.status === 'sold' && (i.sale_date || '').startsWith(monthPrefix));
  const monthIncome = Math.round(monthSold.reduce((s, i) => s + (Number(i.sale_price) || 0), 0) * 100) / 100;
  const monthlyGoalTarget = Number(settings.monthly_goal) || 1200;
  const monthlyGoalPct = monthlyGoalTarget > 0 ? Math.min(100, Math.round((monthIncome / monthlyGoalTarget) * 100)) : 0;

  const monthlySeries = [];
  for (let day = 1; day <= daysInMonth; day++) {
    const dayStr = `${monthPrefix}-${String(day).padStart(2, '0')}`;
    const dayIncome = items
      .filter((i) => i.status === 'sold' && i.sale_date === dayStr)
      .reduce((s, i) => s + (Number(i.sale_price) || 0), 0);
    const dayPurchaseExp = items
      .filter((i) => i.purchase_date === dayStr)
      .reduce((s, i) => s + (Number(i.total_cost) || 0), 0);
    const dayExtraExp = receipts
      .filter((r) => r.type === 'expense' && r.date === dayStr)
      .reduce((s, r) => s + (Number(r.amount) || 0), 0);
    const dayExpenses = dayPurchaseExp + dayExtraExp;
    const dayProfit = Math.max(0, dayIncome - dayExpenses);

    monthlySeries.push({
      day,
      date: dayStr,
      einnahmen: Math.round(dayIncome * 100) / 100,
      ausgaben: Math.round(dayExpenses * 100) / 100,
      gewinn: Math.round(dayProfit * 100) / 100,
    });
  }

  // Margin & Profit summary (all sold items)
  const allSold = items.filter((i) => i.status === 'sold');
  const linkedSold = allSold.filter((i) => Number(i.total_cost) > 0);
  const avgMarginEur = linkedSold.length
    ? Math.round((linkedSold.reduce((s, i) => s + (Number(i.margin_eur) || 0), 0) / linkedSold.length) * 100) / 100
    : 0;
  const avgMarginPct = linkedSold.length
    ? Math.round(linkedSold.reduce((s, i) => s + (Number(i.margin_pct) || 0), 0) / linkedSold.length)
    : 0;
  const totalProfitAll = kpis['30'].profit;

  // Stock summary & top brands
  const stockItems = items.filter((i) => i.status !== 'sold');
  const stockCost = Math.round(stockItems.reduce((s, i) => s + (Number(i.total_cost) || 0), 0) * 100) / 100;
  const stockPotential = Math.round(
    stockItems.reduce((s, i) => s + (Number(i.listing_price || i.total_cost * 1.6) || 0), 0) * 100
  ) / 100;

  const brandMap = {};
  for (const s of allSold) {
    const b = s.brand || 'Unbekannt';
    if (!brandMap[b]) brandMap[b] = { brand: b, count: 0, revenue: 0, profit: 0 };
    brandMap[b].count += 1;
    brandMap[b].revenue += Number(s.sale_price) || 0;
    brandMap[b].profit += Number(s.margin_eur) || 0;
  }
  const topBrands = Object.values(brandMap)
    .sort((a, b) => b.profit - a.profit)
    .slice(0, 5)
    .map((b) => ({
      ...b,
      revenue: Math.round(b.revenue * 100) / 100,
      profit: Math.round(b.profit * 100) / 100,
    }));

  // EU DAC7 / German PStTG annual threshold tracker (30 sales OR 2,000 € revenue per calendar year)
  const currentYear = String(now.getFullYear());
  const nextYear = String(now.getFullYear() + 1);
  const yearSet = new Set([currentYear]);
  if (now.getMonth() === 11) yearSet.add(nextYear);
  for (const s of allSold) {
    const y = String(s.sale_date || s.updated_at || s.created_at || currentYear).slice(0, 4);
    if (/^\d{4}$/.test(y)) yearSet.add(y);
  }
  const dac7Years = Array.from(yearSet).sort((a, b) => b.localeCompare(a));
  const dac7ByYear = {};
  for (const y of dac7Years) {
    const ySold = allSold.filter((s) => String(s.sale_date || s.updated_at || s.created_at || '').startsWith(y));
    const salesCount = ySold.length;
    const revenue = Math.round(ySold.reduce((acc, s) => acc + (Number(s.sale_price) || 0), 0) * 100) / 100;
    const realizedProfit = Math.round(ySold.reduce((acc, s) => acc + (Number(s.margin_eur) || 0), 0) * 100) / 100;
    dac7ByYear[y] = {
      year: y,
      sales_count: salesCount,
      sales_limit: 30,
      sales_pct: Math.min(100, Math.round((salesCount / 30) * 100)),
      remaining_sales: Math.max(0, 30 - salesCount),
      revenue,
      revenue_limit: 2000,
      revenue_pct: Math.min(100, Math.round((revenue / 2000) * 100)),
      remaining_revenue: Math.max(0, Math.round((2000 - revenue) * 100) / 100),
      realized_profit: realizedProfit,
      profit_allowance: 1000,
      profit_pct: Math.min(100, Math.round((Math.max(0, realizedProfit) / 1000) * 100)),
      triggered: salesCount >= 30 || revenue >= 2000,
    };
  }

  // Profit Insights: by Category & by Sale Price Range
  const inferCategory = (it) => {
    const raw = (it.category || '').trim();
    if (raw) return raw;
    const t = (it.title || '').toLowerCase();
    if (/zip/.test(t) && /hoodie|jacke|sweater|pull/.test(t)) return 'Zip Hoodie';
    if (/hoodie|kapuzen/.test(t)) return 'Hoodie';
    if (/jacke|jacket|puffer|bomber|fleece|vest/.test(t)) return 'Jacke';
    if (/jeans|hose|pant|cargo|shorts/.test(t)) return 'Jeans & Hosen';
    if (/sweat|pullover|pulli|knit|strick|crewneck|sweater/.test(t)) return 'Pullover & Sweater';
    if (/shirt|tee|polo|top/.test(t)) return 'Shirts & Tops';
    return 'Sonstiges';
  };

  const catMap = {};
  const rangeDefs = [
    { key: 'under_20', label: 'Unter 20 €', min: 0, max: 20 },
    { key: '20_30', label: '20 – 30 €', min: 20, max: 30 },
    { key: '30_40', label: '30 – 40 €', min: 30, max: 40 },
    { key: '40_plus', label: '40 €+', min: 40, max: Infinity },
  ];
  const rangeMap = Object.fromEntries(
    rangeDefs.map((r) => [r.key, { key: r.key, label: r.label, count: 0, revenue: 0, profit: 0, marginSum: 0, marginCnt: 0 }])
  );

  for (const s of allSold) {
    const cat = inferCategory(s);
    const rev = Number(s.sale_price) || 0;
    const prof = Number(s.margin_eur) || 0;
    const hasMargin = s.margin_pct !== null && s.margin_pct !== undefined && Number(s.total_cost) > 0;
    let daysToSell = null;
    if (s.purchase_date && s.sale_date) {
      const diff = (new Date(s.sale_date).getTime() - new Date(s.purchase_date).getTime()) / 86400000;
      if (Number.isFinite(diff) && diff >= 0) daysToSell = diff;
    }

    if (!catMap[cat]) {
      catMap[cat] = { category: cat, count: 0, revenue: 0, profit: 0, marginSum: 0, marginCnt: 0, daysSum: 0, daysCnt: 0 };
    }
    catMap[cat].count += 1;
    catMap[cat].revenue += rev;
    catMap[cat].profit += prof;
    if (hasMargin) {
      catMap[cat].marginSum += Number(s.margin_pct) || 0;
      catMap[cat].marginCnt += 1;
    }
    if (daysToSell !== null) {
      catMap[cat].daysSum += daysToSell;
      catMap[cat].daysCnt += 1;
    }

    const bucket = rangeDefs.find((r) => rev >= r.min && rev < r.max) || rangeDefs[rangeDefs.length - 1];
    const rb = rangeMap[bucket.key];
    rb.count += 1;
    rb.revenue += rev;
    rb.profit += prof;
    if (hasMargin) {
      rb.marginSum += Number(s.margin_pct) || 0;
      rb.marginCnt += 1;
    }
  }

  const byCategory = Object.values(catMap)
    .map((c) => ({
      category: c.category,
      count: c.count,
      revenue: Math.round(c.revenue * 100) / 100,
      profit: Math.round(c.profit * 100) / 100,
      avg_profit: c.count ? Math.round((c.profit / c.count) * 100) / 100 : 0,
      avg_margin_pct: c.marginCnt ? Math.round(c.marginSum / c.marginCnt) : 0,
      avg_days_to_sell: c.daysCnt ? Math.round((c.daysSum / c.daysCnt) * 10) / 10 : null,
    }))
    .sort((a, b) => b.profit - a.profit);

  const byPriceRange = rangeDefs.map((def) => {
    const r = rangeMap[def.key];
    return {
      key: r.key,
      label: r.label,
      count: r.count,
      revenue: Math.round(r.revenue * 100) / 100,
      profit: Math.round(r.profit * 100) / 100,
      avg_profit: r.count ? Math.round((r.profit / r.count) * 100) / 100 : 0,
      avg_margin_pct: r.marginCnt ? Math.round(r.marginSum / r.marginCnt) : 0,
    };
  });

  const bestPriceRange = byPriceRange.filter((r) => r.count > 0).sort((a, b) => b.profit - a.profit)[0] || null;

  const recentItems = db
    .prepare('SELECT * FROM inventory_items ORDER BY updated_at DESC LIMIT 6')
    .all()
    .map(parseItemRow);

  res.json({
    kpis,
    monthly_goal: {
      current: monthIncome,
      target: monthlyGoalTarget,
      percentage: monthlyGoalPct,
      sales_count: monthSold.length,
    },
    monthly_series: monthlySeries,
    margin_summary: {
      avg_margin_eur: avgMarginEur,
      avg_margin_pct: avgMarginPct,
      total_profit_30d: totalProfitAll,
      total_profit_all: kpis.all.profit,
      linked_sales_count: linkedSold.length,
      total_sales_count: allSold.length,
    },
    stock_summary: {
      count: stockItems.length,
      invested_cost: stockCost,
      potential_revenue: stockPotential,
    },
    top_brands: topBrands,
    dac7: {
      current_year: currentYear,
      years: dac7Years,
      by_year: dac7ByYear,
    },
    profit_insights: {
      by_category: byCategory,
      by_price_range: byPriceRange,
      best_category: byCategory[0] || null,
      best_price_range: bestPriceRange,
    },
    recent_items: recentItems,
  });
});

// ==========================================
// INVENTORY CRUD & VINTED IMPORT/SYNC
// ==========================================
app.get('/api/inventory/by-vinted', (req, res) => {
  const { url } = req.query;
  if (!url) return res.json({ found: false, item: null });
  const itemId = extractVintedItemId(url);
  let row = db
    .prepare('SELECT * FROM inventory_items WHERE vinted_url = ? OR vinted_sale_url = ? LIMIT 1')
    .get(String(url), String(url));
  if (!row && itemId) {
    row = db
      .prepare('SELECT * FROM inventory_items WHERE vinted_item_id = ? LIMIT 1')
      .get(itemId);
  }
  res.json({ found: Boolean(row), item: parseItemRow(row) });
});

app.get('/api/inventory', (req, res) => {
  const { status, search } = req.query;
  let rows = db.prepare('SELECT * FROM inventory_items ORDER BY updated_at DESC').all();
  if (status && status !== 'all') {
    if (status === 'stock') {
      rows = rows.filter((r) => r.status !== 'sold');
    } else {
      rows = rows.filter((r) => r.status === status);
    }
  }
  if (search) {
    const q = String(search).toLowerCase();
    rows = rows.filter(
      (r) =>
        (r.title || '').toLowerCase().includes(q) ||
        (r.brand || '').toLowerCase().includes(q) ||
        (r.category || '').toLowerCase().includes(q) ||
        (r.sku || '').toLowerCase().includes(q) ||
        (r.color || '').toLowerCase().includes(q)
    );
  }
  res.json(rows.map(parseItemRow));
});

app.get('/api/inventory/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Artikel nicht gefunden' });
  res.json(parseItemRow(row));
});

app.post('/api/inventory', (req, res) => {
  const body = req.body || {};
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const today = now.slice(0, 10);
  const status = body.status || 'purchased';
  const itemType =
    status === 'sold' ? 'sale' : status === 'listed' ? 'listed' : status === 'arrived' ? 'arrived' : 'purchase';
  const fin = recalcFinancials(body);
  const images = processImagesArray(body.images || []);
  const vintedItemId = body.vinted_item_id || extractVintedItemId(body.vinted_url);
  const listedAt = body.listed_at || (status === 'listed' ? today : null);

  db.prepare(`
    INSERT INTO inventory_items (
      id, title, brand, category, size, condition, color, status, item_type,
      purchase_price, vinted_fee, shipping_cost, total_cost, listing_price, sale_price,
      margin_eur, margin_pct, purchase_date, sale_date, listed_at, vinted_item_id,
      vinted_url, vinted_sale_url, images_json, description, notes, sku, linked_purchase_id,
      last_sync_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    body.title || 'Neuer Artikel',
    body.brand || '',
    body.category || '',
    body.size || '',
    body.condition || '',
    body.color || '',
    status,
    itemType,
    fin.purchase_price,
    fin.vinted_fee,
    fin.shipping_cost,
    fin.total_cost,
    fin.listing_price,
    fin.sale_price,
    fin.margin_eur,
    fin.margin_pct,
    body.purchase_date || (status !== 'sold' ? today : null),
    body.sale_date || (status === 'sold' ? today : null),
    listedAt,
    vintedItemId,
    body.vinted_url || null,
    body.vinted_sale_url || null,
    JSON.stringify(images),
    body.description || '',
    body.notes || '',
    body.sku || '',
    body.linked_purchase_id || null,
    now,
    now,
    now
  );

  const created = db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(id);
  res.status(201).json(parseItemRow(created));
});

app.put('/api/inventory/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Artikel nicht gefunden' });

  const body = req.body || {};
  const merged = { ...existing, ...body };
  const status = merged.status || existing.status;
  const itemType =
    status === 'sold' ? 'sale' : status === 'listed' ? 'listed' : status === 'arrived' ? 'arrived' : 'purchase';
  const fin = recalcFinancials(merged);
  const images = body.images !== undefined ? processImagesArray(body.images) : safeJsonParse(existing.images_json, []);
  const now = new Date().toISOString();

  const listedAt =
    merged.listed_at || (status === 'listed' && !existing.listed_at ? now.slice(0, 10) : existing.listed_at);

  db.prepare(`
    UPDATE inventory_items SET
      title = ?, brand = ?, category = ?, size = ?, condition = ?, color = ?,
      status = ?, item_type = ?, purchase_price = ?, vinted_fee = ?, shipping_cost = ?, total_cost = ?,
      listing_price = ?, sale_price = ?, margin_eur = ?, margin_pct = ?,
      purchase_date = ?, sale_date = ?, listed_at = ?, vinted_item_id = ?, vinted_url = ?, vinted_sale_url = ?,
      images_json = ?, description = ?, views_count = ?, favorites_count = ?,
      notes = ?, sku = ?, last_sync_at = ?, updated_at = ?
    WHERE id = ?
  `).run(
    merged.title,
    merged.brand || '',
    merged.category || '',
    merged.size || '',
    merged.condition || '',
    merged.color || '',
    status,
    itemType,
    fin.purchase_price,
    fin.vinted_fee,
    fin.shipping_cost,
    fin.total_cost,
    fin.listing_price,
    fin.sale_price,
    fin.margin_eur,
    fin.margin_pct,
    merged.purchase_date || null,
    merged.sale_date || (status === 'sold' ? now.slice(0, 10) : null),
    listedAt,
    merged.vinted_item_id || extractVintedItemId(merged.vinted_url),
    merged.vinted_url || null,
    merged.vinted_sale_url || null,
    JSON.stringify(images),
    merged.description ?? existing.description ?? '',
    merged.views_count !== undefined ? merged.views_count : existing.views_count,
    merged.favorites_count !== undefined ? merged.favorites_count : existing.favorites_count,
    merged.notes || '',
    merged.sku || '',
    now,
    now,
    req.params.id
  );

  const updated = db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(req.params.id);
  res.json(parseItemRow(updated));
});

app.delete('/api/inventory/:id', (req, res) => {
  db.prepare('DELETE FROM inventory_items WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

// 1-Click Purchase Import (from Extension or Web)
app.post('/api/inventory/import-purchase', (req, res) => {
  const b = req.body || {};
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const fin = recalcFinancials({
    purchase_price: b.price ?? b.purchase_price ?? 0,
    vinted_fee: b.vinted_fee,
    auto_vinted_fee: b.vinted_fee === undefined ? (b.auto_vinted_fee !== false) : false,
    shipping_cost: b.shipping_cost ?? 0,
    listing_price: b.listing_price ?? null,
    sale_price: null,
  });
  const images = processImagesArray(b.images || []);
  const vintedItemId = extractVintedItemId(b.vinted_url);

  db.prepare(`
    INSERT INTO inventory_items (
      id, title, brand, category, size, condition, color, status, item_type,
      purchase_price, vinted_fee, shipping_cost, total_cost, listing_price, sale_price,
      margin_eur, margin_pct, purchase_date, vinted_item_id, vinted_url,
      images_json, notes, last_sync_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'purchased', 'purchase', ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    b.title || 'Vinted Einkauf',
    b.brand || '',
    b.category || '',
    b.size || '',
    b.condition || '',
    b.color || '',
    fin.purchase_price,
    fin.vinted_fee,
    fin.shipping_cost,
    fin.total_cost,
    fin.listing_price,
    fin.margin_eur,
    fin.margin_pct,
    b.purchase_date || now.slice(0, 10),
    vintedItemId,
    b.vinted_url || null,
    JSON.stringify(images),
    b.notes || 'Importiert via Vinted',
    now,
    now,
    now
  );

  const created = db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(id);
  res.status(201).json(parseItemRow(created));
});

// 1-Click Sale Import + Optional Linking to Stock/Purchase Item!
app.post('/api/inventory/import-sale', (req, res) => {
  const b = req.body || {};
  const now = new Date().toISOString();
  const saleDate = b.sale_date || now.slice(0, 10);
  const salePrice = Number(b.price ?? b.sale_price ?? 0);
  const images = processImagesArray(b.images || []);

  if (b.link_inventory_id) {
    const existing = db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(b.link_inventory_id);
    if (existing) {
      const fin = recalcFinancials({
        ...existing,
        sale_price: salePrice,
      });
      const existingImgs = safeJsonParse(existing.images_json, []);
      const finalImgs = images.length > 0 ? images : existingImgs;
      db.prepare(`
        UPDATE inventory_items SET
          title = ?, status = 'sold', item_type = 'sale',
          sale_price = ?, margin_eur = ?, margin_pct = ?, sale_date = ?,
          vinted_sale_url = ?, vinted_item_id = COALESCE(?, vinted_item_id),
          images_json = ?, last_sync_at = ?, updated_at = ?
        WHERE id = ?
      `).run(
        b.title || existing.title,
        fin.sale_price,
        fin.margin_eur,
        fin.margin_pct,
        saleDate,
        b.vinted_url || existing.vinted_sale_url,
        extractVintedItemId(b.vinted_url),
        JSON.stringify(finalImgs),
        now,
        now,
        existing.id
      );
      const updated = db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(existing.id);
      return res.json(parseItemRow(updated));
    }
  }

  // Unlinked sale import
  const id = crypto.randomUUID();
  const fin = recalcFinancials({ purchase_price: 0, shipping_cost: 0, sale_price: salePrice });
  db.prepare(`
    INSERT INTO inventory_items (
      id, title, brand, category, size, condition, color, status, item_type,
      purchase_price, shipping_cost, total_cost, sale_price, margin_eur, margin_pct,
      sale_date, vinted_item_id, vinted_url, vinted_sale_url, images_json, notes,
      last_sync_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'sold', 'sale', 0, 0, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    b.title || 'Vinted Verkauf',
    b.brand || '',
    b.category || '',
    b.size || '',
    b.condition || '',
    b.color || '',
    fin.sale_price,
    fin.margin_eur,
    fin.margin_pct,
    saleDate,
    extractVintedItemId(b.vinted_url),
    b.vinted_url || null,
    b.vinted_url || null,
    JSON.stringify(images),
    b.notes || 'Verkauf ohne Einkauf-Verknüpfung importiert',
    now,
    now,
    now
  );
  const created = db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(id);
  res.status(201).json(parseItemRow(created));
});

// ==========================================
// BUY ADVISOR
// ==========================================
app.get('/api/buy-advisor', (req, res) => {
  const rows = db.prepare('SELECT * FROM buy_advisor_analyses ORDER BY created_at DESC').all();
  res.json(rows.map(parseAnalysisRow));
});

app.get('/api/buy-advisor/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM buy_advisor_analyses WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Analyse nicht gefunden' });
  res.json(parseAnalysisRow(row));
});

app.post('/api/buy-advisor/analyze', async (req, res) => {
  try {
    const body = req.body || {};
    const savedImages = processImagesArray(body.images || []);
    const result = await runBuyAdvisor({ ...body, images: savedImages });
    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO buy_advisor_analyses (
        id, title, context, vinted_url, asking_price, recommendation, confidence,
        estimated_resale, fast_sale_price, max_profit_price, max_buy_price, estimated_profit,
        reasons_json, risks_json, attributes_json, market_data_json, images_json, ai_used, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      result.title,
      result.context,
      result.vinted_url,
      result.asking_price,
      result.recommendation,
      result.confidence,
      result.estimated_resale,
      result.fast_sale_price,
      result.max_profit_price,
      result.max_buy_price,
      result.estimated_profit,
      JSON.stringify(result.reasons),
      JSON.stringify(result.risks),
      JSON.stringify(result.attributes),
      JSON.stringify(result.market_data),
      JSON.stringify(savedImages),
      result.ai_used,
      now
    );

    const row = db.prepare('SELECT * FROM buy_advisor_analyses WHERE id = ?').get(id);
    res.status(201).json({ ...parseAnalysisRow(row), ai_warning: result.ai_warning });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/buy-advisor/:id', (req, res) => {
  db.prepare('DELETE FROM buy_advisor_analyses WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

// ==========================================
// LISTINGS GENERATOR & AUTOFILL QUEUE
// ==========================================
app.get('/api/listings', (req, res) => {
  const rows = db.prepare('SELECT * FROM listings ORDER BY created_at DESC').all();
  res.json(rows.map(parseListingRow));
});

app.get('/api/listings/autofill/pending', (req, res) => {
  const settings = getSettings();
  let row = null;
  if (settings.autofill_pending_listing_id) {
    row = db.prepare('SELECT * FROM listings WHERE id = ?').get(settings.autofill_pending_listing_id);
  }
  if (!row) {
    row = db.prepare('SELECT * FROM listings ORDER BY updated_at DESC LIMIT 1').get();
  }
  res.json({ listing: parseListingRow(row) });
});

app.get('/api/listings/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM listings WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Listing nicht gefunden' });
  res.json(parseListingRow(row));
});

app.post('/api/listings/generate', async (req, res) => {
  try {
    const body = req.body || {};
    let images = processImagesArray(body.images || []);
    let baseData = { ...body };

    if (body.inventory_item_id) {
      const inv = db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(body.inventory_item_id);
      if (inv) {
        // Niemals alte Verkäufer-/Inventarfotos automatisch ins Listing ziehen — nur eigene Listing-Fotos!
        baseData = {
          title: body.title || inv.title,
          brand: body.brand || inv.brand,
          category: body.category || inv.category,
          size: body.size || inv.size,
          condition: body.condition || inv.condition,
          color: body.color || inv.color,
          price: body.price || inv.listing_price,
          notes: body.notes || inv.notes,
          template: body.template,
        };
      }
    }

    const result = await generateListing({ ...baseData, images });
    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO listings (
        id, inventory_item_id, title, description, hashtags_json, price,
        fast_sale_price, max_profit_price, suggested_category, attributes_json,
        images_json, status, ai_used, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?, ?)
    `).run(
      id,
      body.inventory_item_id || null,
      result.title,
      result.description,
      JSON.stringify(result.hashtags),
      result.price,
      result.fast_sale_price,
      result.max_profit_price,
      result.suggested_category,
      JSON.stringify(result.attributes),
      JSON.stringify(images),
      result.ai_used,
      now,
      now
    );

    // Auto-increment SKU if y2k_archive template used
    const settings = getSettings();
    if ((body.template || settings.listing_template) === 'y2k_archive') {
      updateSettings({ listing_next_sku: (Number(settings.listing_next_sku) || 1) + 1 });
    }
    // Queue as latest pending autofill listing
    updateSettings({ autofill_pending_listing_id: id });

    const row = db.prepare('SELECT * FROM listings WHERE id = ?').get(id);
    res.status(201).json({ ...parseListingRow(row), ai_warning: result.ai_warning });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/listings/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM listings WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Listing nicht gefunden' });
  const b = req.body || {};
  const now = new Date().toISOString();
  const images = b.images !== undefined ? processImagesArray(b.images) : safeJsonParse(existing.images_json, []);

  db.prepare(`
    UPDATE listings SET
      title = ?, description = ?, hashtags_json = ?, price = ?,
      suggested_category = ?, images_json = ?, status = ?, updated_at = ?
    WHERE id = ?
  `).run(
    b.title ?? existing.title,
    b.description ?? existing.description,
    b.hashtags ? JSON.stringify(b.hashtags) : existing.hashtags_json,
    b.price !== undefined ? Number(b.price) : existing.price,
    b.suggested_category ?? existing.suggested_category,
    JSON.stringify(images),
    b.status ?? existing.status,
    now,
    req.params.id
  );
  const updated = db.prepare('SELECT * FROM listings WHERE id = ?').get(req.params.id);
  res.json(parseListingRow(updated));
});

app.post('/api/listings/:id/queue-autofill', (req, res) => {
  const existing = db.prepare('SELECT * FROM listings WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Listing nicht gefunden' });
  updateSettings({ autofill_pending_listing_id: existing.id });
  res.json({ ok: true, listing: parseListingRow(existing) });
});

app.post('/api/listings/:id/mark-listed', (req, res) => {
  const existing = db.prepare('SELECT * FROM listings WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Listing nicht gefunden' });

  const now = new Date().toISOString();
  const today = now.slice(0, 10);
  const vintedUrl = req.body?.vinted_url ? String(req.body.vinted_url).trim() : null;
  const vintedItemId = vintedUrl ? extractVintedItemId(vintedUrl) : null;

  db.prepare(
    "UPDATE listings SET status = 'published', vinted_url = COALESCE(?, vinted_url), updated_at = ? WHERE id = ?"
  ).run(vintedUrl, now, existing.id);

  let updatedItem = null;
  if (existing.inventory_item_id) {
    const inv = db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(existing.inventory_item_id);
    if (inv && inv.status !== 'sold') {
      const imgs = safeJsonParse(existing.images_json, []);
      const prevImgs = safeJsonParse(inv.images_json, []);
      const preservedPurchaseImg = inv.purchase_image || prevImgs[0] || null;
      db.prepare(`
        UPDATE inventory_items
        SET status = 'listed',
            item_type = 'listed',
            listing_price = COALESCE(?, listing_price),
            listed_at = COALESCE(?, listed_at),
            vinted_url = COALESCE(?, vinted_url),
            vinted_item_id = COALESCE(?, vinted_item_id),
            purchase_image = COALESCE(purchase_image, ?),
            description = CASE WHEN ? != '' THEN ? ELSE description END,
            images_json = CASE WHEN ? > 0 THEN ? ELSE images_json END,
            updated_at = ?
        WHERE id = ?
      `).run(
        existing.price,
        today,
        vintedUrl,
        vintedItemId,
        preservedPurchaseImg,
        existing.description || '',
        existing.description || '',
        imgs.length,
        existing.images_json || '[]',
        now,
        inv.id
      );
      updatedItem = parseItemRow(db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(inv.id));
    }
  }

  res.json({
    ok: true,
    listing: parseListingRow(db.prepare('SELECT * FROM listings WHERE id = ?').get(existing.id)),
    inventory_item: updatedItem,
  });
});

app.delete('/api/listings/:id', (req, res) => {
  db.prepare('DELETE FROM listings WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

// ==========================================
// RECEIPTS / BELEGE (BUCHHALTUNG)
// ==========================================
app.get('/api/receipts', (req, res) => {
  const rows = db.prepare('SELECT * FROM receipts ORDER BY date DESC, created_at DESC').all();
  res.json(rows);
});

app.post('/api/receipts', (req, res) => {
  const b = req.body || {};
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const fileUrl = b.file_data ? saveImageToUploads(b.file_data) : b.file_url || null;

  db.prepare(`
    INSERT INTO receipts (id, inventory_item_id, title, type, amount, date, vendor, file_url, file_name, notes, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    b.inventory_item_id || null,
    b.title || 'Beleg',
    b.type || 'expense',
    Number(b.amount) || 0,
    b.date || now.slice(0, 10),
    b.vendor || '',
    fileUrl,
    b.file_name || '',
    b.notes || '',
    now
  );
  const created = db.prepare('SELECT * FROM receipts WHERE id = ?').get(id);
  res.status(201).json(created);
});

app.delete('/api/receipts/:id', (req, res) => {
  db.prepare('DELETE FROM receipts WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

// ==========================================
// INTERNAL PRICE LIST (BENCHMARKS)
// ==========================================
app.get('/api/benchmarks', (req, res) => {
  const { search } = req.query;
  let rows = db.prepare('SELECT * FROM price_benchmarks ORDER BY brand ASC, category ASC').all();
  if (search) {
    const q = String(search).toLowerCase();
    rows = rows.filter(
      (r) => r.brand.toLowerCase().includes(q) || r.category.toLowerCase().includes(q)
    );
  }
  res.json(rows);
});

app.post('/api/benchmarks', (req, res) => {
  const b = req.body || {};
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO price_benchmarks (id, brand, category, median_price, min_price, max_price, sample_size, demand, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    b.brand || 'Marke',
    b.category || 'Kategorie',
    Number(b.median_price) || 30,
    Number(b.min_price) || 20,
    Number(b.max_price) || 45,
    Number(b.sample_size) || 10,
    b.demand || 'mittel',
    now
  );
  res.status(201).json(db.prepare('SELECT * FROM price_benchmarks WHERE id = ?').get(id));
});

app.put('/api/benchmarks/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM price_benchmarks WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Eintrag nicht gefunden' });
  const b = req.body || {};
  const now = new Date().toISOString();
  db.prepare(`
    UPDATE price_benchmarks SET
      brand = ?, category = ?, median_price = ?, min_price = ?, max_price = ?, sample_size = ?, demand = ?, updated_at = ?
    WHERE id = ?
  `).run(
    b.brand ?? existing.brand,
    b.category ?? existing.category,
    Number(b.median_price ?? existing.median_price),
    Number(b.min_price ?? existing.min_price),
    Number(b.max_price ?? existing.max_price),
    Number(b.sample_size ?? existing.sample_size),
    b.demand ?? existing.demand,
    now,
    req.params.id
  );
  res.json(db.prepare('SELECT * FROM price_benchmarks WHERE id = ?').get(req.params.id));
});

app.delete('/api/benchmarks/:id', (req, res) => {
  db.prepare('DELETE FROM price_benchmarks WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

// ==========================================
// PRO EXPORTS (CSV, EXCEL, JSON BACKUP)
// ==========================================
app.get('/api/exports/csv', (req, res) => {
  const { status = 'all', days = 'all' } = req.query;
  const csv = generateCsv({ status, days });
  const filename = `resellos-inventar-${new Date().toISOString().slice(0, 10)}.csv`;
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(csv);
});

app.get('/api/exports/excel', (req, res) => {
  const { days = 'all' } = req.query;
  const buf = generateExcelBuffer({ days });
  const filename = `resellos-buchhaltung-${new Date().toISOString().slice(0, 10)}.xlsx`;
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(buf);
});

app.get('/api/exports/backup', (req, res) => {
  const payload = {
    exported_at: new Date().toISOString(),
    version: '1.0.0',
    settings: getPublicSettings(),
    inventory_items: db.prepare('SELECT * FROM inventory_items').all(),
    buy_advisor_analyses: db.prepare('SELECT * FROM buy_advisor_analyses').all(),
    listings: db.prepare('SELECT * FROM listings').all(),
    receipts: db.prepare('SELECT * FROM receipts').all(),
    price_benchmarks: db.prepare('SELECT * FROM price_benchmarks').all(),
  };
  const filename = `resellos-backup-${new Date().toISOString().slice(0, 10)}.json`;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(JSON.stringify(payload, null, 2));
});

// ==========================================
// VINTED RELISTER (DRY RUN + SAFE 3-STEP FLOW)
// ==========================================
function calcAgeDays(dateStr) {
  if (!dateStr) return 0;
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return 0;
  const diffMs = Date.now() - d.getTime();
  return Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
}

function buildRelistSnapshot(item, priceAdjust = 0) {
  const settings = getSettings();
  const imgs = safeJsonParse(item.images_json, []);
  const basePrice = Number(item.listing_price || item.total_cost * 1.8 || 25);
  const newPrice = Math.max(1, Math.round((basePrice + Number(priceAdjust || 0)) * 100) / 100);
  const savedListing = db
    .prepare('SELECT * FROM listings WHERE inventory_item_id = ? ORDER BY updated_at DESC LIMIT 1')
    .get(item.id);
  const cleanFooter = String(
    settings.listing_footer ||
      'Zuverlässiger Versand innerhalb von 24 Stunden. Gerne beantworte ich deine Fragen zu Produkt oder Maßen.'
  )
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}✨▫️✅🫶🚀👕]/gu, '')
    .trim();
  const details = [
    item.brand ? `- Marke: ${item.brand}` : null,
    item.size ? `- Größe: ${item.size}` : null,
    item.color ? `- Farbe: ${item.color}` : null,
    item.condition ? `- Zustand: ${item.condition}` : null,
  ].filter(Boolean);
  const rawDesc =
    (item.description && item.description.trim()) ||
    (savedListing?.description && savedListing.description.trim()) ||
    `${item.title}.\n\nDetails:\n${details.join('\n')}\n\n${cleanFooter}`;

  return {
    title: savedListing?.title || item.title,
    description: rawDesc.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}✨▫️✅🫶🚀👕]/gu, '').trim(),
    price: newPrice,
    brand: item.brand || '',
    category: savedListing?.suggested_category || item.category || '',
    size: item.size || '',
    condition: item.condition || 'Sehr gut',
    color: item.color || '',
    images: imgs,
  };
}

function parseRelistJob(row) {
  if (!row) return null;
  return {
    ...row,
    snapshot: safeJsonParse(row.snapshot_json, {}),
  };
}

app.get('/api/relist/items', (req, res) => {
  const rows = db
    .prepare("SELECT * FROM inventory_items WHERE status = 'listed' ORDER BY COALESCE(listed_at, purchase_date, created_at) ASC")
    .all();
  const activeJobs = db
    .prepare("SELECT * FROM relist_jobs WHERE status IN ('queued','step1_creating','step2_verifying','step3_ready_delete') ORDER BY created_at ASC")
    .all()
    .map(parseRelistJob);

  const items = rows.map((row) => {
    const parsed = parseItemRow(row);
    const listedDate = row.listed_at || row.purchase_date || row.created_at?.slice(0, 10);
    const ageDays = calcAgeDays(listedDate);
    const ageStatus = ageDays >= 28 ? 'stale' : ageDays >= 14 ? 'aging' : 'fresh';
    const activeJob = activeJobs.find((j) => j.inventory_item_id === row.id) || null;
    return {
      ...parsed,
      listed_at: listedDate,
      age_days: ageDays,
      age_status: ageStatus,
      relist_count: Number(row.relist_count || 0),
      active_job: activeJob,
      has_description: Boolean(row.description && row.description.trim().length > 10),
    };
  });

  res.json({
    items,
    active_jobs: activeJobs,
    current_job: activeJobs[0] || null,
  });
});

app.get('/api/relist/active-job', (req, res) => {
  const job = db
    .prepare("SELECT * FROM relist_jobs WHERE status IN ('queued','step1_creating','step2_verifying','step3_ready_delete') ORDER BY created_at ASC LIMIT 1")
    .get();
  if (!job) return res.json({ job: null });
  const item = db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(job.inventory_item_id);
  res.json({
    job: parseRelistJob(job),
    item: parseItemRow(item),
  });
});

app.post('/api/relist/dry-run', (req, res) => {
  const { item_ids = [], price_adjust_eur = 0 } = req.body || {};
  if (!Array.isArray(item_ids) || item_ids.length === 0) {
    return res.status(400).json({ error: 'Bitte mindestens einen Artikel auswählen.' });
  }
  const preview = [];
  for (const id of item_ids) {
    const item = db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(id);
    if (!item) continue;
    const listedDate = item.listed_at || item.purchase_date || item.created_at?.slice(0, 10);
    const ageDays = calcAgeDays(listedDate);
    const snap = buildRelistSnapshot(item, price_adjust_eur);
    const warnings = [];
    if (!snap.images.length) warnings.push('Keine Fotos im Inventar hinterlegt — Fotos vor dem Upload ergänzen.');
    if (!item.vinted_url) warnings.push('Keine alte Vinted-URL gespeichert — altes Inserat muss manuell gefunden werden.');
    if (Number(item.favorites_count || 0) > 0) {
      warnings.push(`${item.favorites_count} alte Favoriten gehen verloren (neues Listing startet bei 0).`);
    } else {
      warnings.push('Alte Favoriten auf dem bisherigen Inserat werden zurückgesetzt.');
    }
    preview.push({
      inventory_item_id: item.id,
      title: item.title,
      image: snap.images[0] || null,
      age_days: ageDays,
      old_price: Number(item.listing_price || snap.price),
      new_price: snap.price,
      photo_count: snap.images.length,
      old_vinted_url: item.vinted_url,
      ready: snap.images.length > 0 && Boolean(snap.title),
      warnings,
      steps: [
        '1. Neue Anzeige mit Fotos, Titel, Beschreibung & Preis auf Vinted erstellen',
        '2. Prüfen & bestätigen, dass die neue Anzeige wirklich live online ist',
        '3. Erst danach die alte Anzeige sicher löschen & Alter auf 0 Tage zurücksetzen',
      ],
    });
  }
  res.json({
    dry_run: true,
    changes_made: false,
    count: preview.length,
    estimated_minutes: Math.max(1, preview.length),
    saved_bump_eur: Math.round(preview.length * 1.33 * 100) / 100,
    items: preview,
  });
});

app.post('/api/relist/start', async (req, res) => {
  const { item_ids = [], price_adjust_eur = 0, ai_rewrite = true } = req.body || {};
  if (!Array.isArray(item_ids) || item_ids.length === 0) {
    return res.status(400).json({ error: 'Bitte mindestens einen Artikel auswählen.' });
  }
  const now = new Date().toISOString();
  const created = [];
  for (let idx = 0; idx < item_ids.length; idx++) {
    const item = db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(item_ids[idx]);
    if (!item) continue;
    // Cancel any stale unfinished job for same item
    db.prepare(
      "UPDATE relist_jobs SET status = 'cancelled', updated_at = ? WHERE inventory_item_id = ? AND status IN ('queued','step1_creating','step2_verifying','step3_ready_delete')"
    ).run(now, item.id);

    const listedDate = item.listed_at || item.purchase_date || item.created_at?.slice(0, 10);
    const ageDays = calcAgeDays(listedDate);
    const snapshot = buildRelistSnapshot(item, price_adjust_eur);

    // Automatically generate a clean, zero-emoji, minimally varied description for the first active job
    if (ai_rewrite && idx === 0) {
      try {
        const rewritten = await relistRewriteDescription({
          title: snapshot.title,
          brand: snapshot.brand,
          category: snapshot.category,
          size: snapshot.size,
          condition: snapshot.condition,
          color: snapshot.color,
          originalDescription: item.description || '',
          images: snapshot.images,
        });
        snapshot.description = rewritten.description;
      } catch {
        // keep clean zero-emoji snapshot
      }
    }

    const jobId = crypto.randomUUID();
    const initialStatus = idx === 0 ? 'step1_creating' : 'queued';

    db.prepare(`
      INSERT INTO relist_jobs (
        id, inventory_item_id, status, old_vinted_url, new_vinted_url,
        old_age_days, new_price, snapshot_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, ?)
    `).run(
      jobId,
      item.id,
      initialStatus,
      item.vinted_url || null,
      ageDays,
      snapshot.price,
      JSON.stringify(snapshot),
      now,
      now
    );
    created.push(parseRelistJob(db.prepare('SELECT * FROM relist_jobs WHERE id = ?').get(jobId)));
  }
  res.status(201).json({ jobs: created, current_job: created[0] || null });
});

app.post('/api/relist/jobs/:id/rewrite', async (req, res) => {
  const job = db.prepare('SELECT * FROM relist_jobs WHERE id = ?').get(req.params.id);
  if (!job) return res.status(404).json({ error: 'Relist-Job nicht gefunden' });
  const item = db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(job.inventory_item_id);
  const currentSnap = safeJsonParse(job.snapshot_json, {});
  try {
    const rewritten = await relistRewriteDescription({
      title: req.body?.title || currentSnap.title,
      brand: currentSnap.brand || item?.brand,
      category: currentSnap.category || item?.category,
      size: currentSnap.size || item?.size,
      condition: currentSnap.condition || item?.condition,
      color: currentSnap.color || item?.color,
      originalDescription: req.body?.description ?? item?.description ?? currentSnap.description,
      images: currentSnap.images || [],
    });
    const mergedSnap = {
      ...currentSnap,
      title: rewritten.title || currentSnap.title,
      description: rewritten.description,
    };
    const now = new Date().toISOString();
    db.prepare('UPDATE relist_jobs SET snapshot_json = ?, updated_at = ? WHERE id = ?').run(
      JSON.stringify(mergedSnap),
      now,
      job.id
    );
    res.json({
      ok: true,
      ai_used: rewritten.ai_used,
      job: parseRelistJob(db.prepare('SELECT * FROM relist_jobs WHERE id = ?').get(job.id)),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/relist/jobs/:id/snapshot', (req, res) => {
  const job = db.prepare('SELECT * FROM relist_jobs WHERE id = ?').get(req.params.id);
  if (!job) return res.status(404).json({ error: 'Relist-Job nicht gefunden' });
  const currentSnap = safeJsonParse(job.snapshot_json, {});
  const body = req.body || {};
  if (Array.isArray(body.images)) {
    body.images = processImagesArray(body.images);
  }
  const mergedSnap = { ...currentSnap, ...body };
  const now = new Date().toISOString();
  db.prepare('UPDATE relist_jobs SET snapshot_json = ?, new_price = ?, updated_at = ? WHERE id = ?').run(
    JSON.stringify(mergedSnap),
    Number(mergedSnap.price ?? job.new_price),
    now,
    job.id
  );
  res.json(parseRelistJob(db.prepare('SELECT * FROM relist_jobs WHERE id = ?').get(job.id)));
});

// Step 2: Verify new listing is live online BEFORE unlocking Step 3 (delete old)
app.post('/api/relist/jobs/:id/verify', async (req, res) => {
  const job = db.prepare('SELECT * FROM relist_jobs WHERE id = ?').get(req.params.id);
  if (!job) return res.status(404).json({ error: 'Relist-Job nicht gefunden' });

  const newUrl = String(req.body?.new_vinted_url || '').trim();
  if (!newUrl || !/vinted\.[a-z.]+\/items\/\d+/i.test(newUrl)) {
    return res.status(400).json({ error: 'Bitte eine gültige neue Vinted-Anzeigen-URL angeben (z. B. https://www.vinted.de/items/...).' });
  }
  if (job.old_vinted_url && extractVintedItemId(job.old_vinted_url) === extractVintedItemId(newUrl)) {
    return res.status(400).json({ error: 'Das ist noch die alte Anzeige — bitte erst die NEUE Vinted-URL angeben!' });
  }

  // Optional live HTTP reachability check (non-blocking if Vinted returns 403/429 to server fetch)
  let httpStatus = null;
  try {
    const check = await fetch(newUrl, {
      method: 'GET',
      headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36' },
    });
    httpStatus = check.status;
    if (check.status === 404) {
      return res.status(400).json({ error: 'Die neue Anzeige gibt HTTP 404 zurück und ist noch nicht online — alte Anzeige bleibt geschützt!' });
    }
  } catch {
    // Allow browser-verified URL if server fetch is network-restricted
  }

  const now = new Date().toISOString();
  const today = now.slice(0, 10);
  const snap = safeJsonParse(job.snapshot_json, {});

  db.prepare(`
    UPDATE relist_jobs SET
      status = 'step3_ready_delete', new_vinted_url = ?, verified_online_at = ?, updated_at = ?
    WHERE id = ?
  `).run(newUrl, now, now, job.id);

  // Immediately update inventory item to point to the verified new listing + reset age to 0 days!
  const item = db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(job.inventory_item_id);
  if (item) {
    const fin = recalcFinancials({ ...item, listing_price: Number(snap.price ?? item.listing_price) });
    db.prepare(`
      UPDATE inventory_items SET
        title = ?, description = ?, listing_price = ?, margin_eur = ?, margin_pct = ?,
        vinted_url = ?, vinted_item_id = ?, listed_at = ?,
        relist_count = COALESCE(relist_count, 0) + 1, last_sync_at = ?, updated_at = ?
      WHERE id = ?
    `).run(
      snap.title || item.title,
      snap.description || item.description || '',
      fin.listing_price,
      fin.margin_eur,
      fin.margin_pct,
      newUrl,
      extractVintedItemId(newUrl),
      today,
      now,
      now,
      item.id
    );
  }

  res.json({
    ok: true,
    http_status: httpStatus,
    job: parseRelistJob(db.prepare('SELECT * FROM relist_jobs WHERE id = ?').get(job.id)),
  });
});

// Step 3: Mark old listing deleted (ONLY allowed after Step 2 verified!)
app.post('/api/relist/jobs/:id/complete', (req, res) => {
  const job = db.prepare('SELECT * FROM relist_jobs WHERE id = ?').get(req.params.id);
  if (!job) return res.status(404).json({ error: 'Relist-Job nicht gefunden' });
  if (!job.verified_online_at) {
    return res.status(400).json({ error: 'Sicherheits-Sperre: Erst Schritt 2 (neue Anzeige online prüfen) abschließen, bevor die alte gelöscht wird!' });
  }
  const now = new Date().toISOString();
  db.prepare("UPDATE relist_jobs SET status = 'completed', deleted_old_at = ?, updated_at = ? WHERE id = ?").run(
    now,
    now,
    job.id
  );
  // Advance next queued job automatically
  const nextQueued = db
    .prepare("SELECT * FROM relist_jobs WHERE status = 'queued' ORDER BY created_at ASC LIMIT 1")
    .get();
  if (nextQueued) {
    db.prepare("UPDATE relist_jobs SET status = 'step1_creating', updated_at = ? WHERE id = ?").run(now, nextQueued.id);
  }
  res.json({
    ok: true,
    completed_job: parseRelistJob(db.prepare('SELECT * FROM relist_jobs WHERE id = ?').get(job.id)),
    next_job: parseRelistJob(
      nextQueued ? db.prepare('SELECT * FROM relist_jobs WHERE id = ?').get(nextQueued.id) : null
    ),
  });
});

app.post('/api/relist/jobs/:id/cancel', (req, res) => {
  const now = new Date().toISOString();
  db.prepare("UPDATE relist_jobs SET status = 'cancelled', updated_at = ? WHERE id = ?").run(now, req.params.id);
  const nextQueued = db
    .prepare("SELECT * FROM relist_jobs WHERE status = 'queued' ORDER BY created_at ASC LIMIT 1")
    .get();
  if (nextQueued) {
    db.prepare("UPDATE relist_jobs SET status = 'step1_creating', updated_at = ? WHERE id = ?").run(now, nextQueued.id);
  }
  res.json({ ok: true });
});

app.get('/api/relist/history', (req, res) => {
  const rows = db
    .prepare("SELECT * FROM relist_jobs WHERE status IN ('completed','cancelled') ORDER BY updated_at DESC LIMIT 30")
    .all()
    .map(parseRelistJob);
  res.json(rows);
});

// ==========================================
// SHIPMENTS & LIVE DHL TRACKING
// ==========================================
function buildCarrierTrackingUrl(carrier, code) {
  const c = String(carrier || 'DHL').toUpperCase();
  const q = encodeURIComponent(String(code || '').trim());
  switch (c) {
    case 'DHL':
      return `https://www.dhl.de/de/privatkunden/pakete-empfangen/verfolgen.html?piececode=${q}`;
    case 'DPD':
      return `https://tracking.dpd.de/status/de_DE/parcel/${q}`;
    case 'HERMES':
      return `https://www.myhermes.de/empfangen/sendungsverfolgung/sendungsinformation/#${q}`;
    case 'GLS':
      return `https://www.gls-pakete.de/sendungsverfolgung?match=${q}`;
    case 'UPS':
      return `https://www.ups.com/track?loc=de_DE&tracknum=${q}`;
    case 'AMAZON':
      return `https://www.amazon.de/gp/your-account/order-details?orderID=${q}`;
    case '17TRACK':
    default:
      return `https://t.17track.net/de#nums=${q}`;
  }
}

function isDhlTrackable(carrier, code) {
  const c = String(carrier || '').toUpperCase();
  const clean = String(code || '').trim();
  if (c === 'DHL' && /^\d{10,24}$/.test(clean)) return true;
  if (c === '17TRACK' && /^0034\d{14,18}$/.test(clean)) return true;
  return false;
}

async function fetchDhlLiveStatus(piececode) {
  const url = `https://www.dhl.de/int-verfolgen/data/search?piececode=${encodeURIComponent(String(piececode).trim())}&language=de&domain=de`;
  const r = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(6000),
  });
  if (!r.ok) return null;
  const json = await r.json();
  const s = json?.sendungen?.[0];
  const d = s?.sendungsdetails;
  if (!s?.hasCompleteDetails || !d) return null;

  const sv = d.sendungsverlauf || {};
  const z = d.zustellung || {};
  const rawStatus = (sv.status || '').trim();
  const delivered = Boolean(
    d.istZugestellt ||
      z.zugestelltAnEmpfaenger ||
      (sv.fortschritt === 5 && /zugestellt|zustellung erfolgreich/i.test(rawStatus))
  );
  let statusText = rawStatus || null;
  if (z.benachrichtigtInFiliale && !delivered) {
    statusText = 'Abholbereit in Filiale/Packstation';
  }
  let etaText = null;
  if (!delivered && z.zustellzeitfensterVon) {
    const dStr = new Date(z.zustellzeitfensterVon).toLocaleDateString('de-DE', {
      weekday: 'short',
      day: '2-digit',
      month: '2-digit',
    });
    const tw = z.uhrzeitVon && z.uhrzeitBis ? ` · ${z.uhrzeitVon}–${z.uhrzeitBis}` : '';
    etaText = `${dStr}${tw}`;
  } else if (!delivered && /in zustellung|zustellfahrzeug/i.test(rawStatus)) {
    etaText = 'Heute';
  }
  return { delivered, statusText, etaText };
}

function formatShipmentRow(row) {
  return {
    ...row,
    delivered: Boolean(row.delivered),
    url: buildCarrierTrackingUrl(row.carrier, row.tracking_code),
  };
}

app.get('/api/shipments', (req, res) => {
  const rows = db.prepare('SELECT * FROM shipments ORDER BY delivered ASC, updated_at DESC').all();
  const purchasedItems = db
    .prepare("SELECT * FROM inventory_items WHERE status = 'purchased' ORDER BY purchase_date DESC, created_at DESC")
    .all()
    .map(parseItemRow);
  res.json({
    shipments: rows.map(formatShipmentRow),
    purchased_items: purchasedItems,
  });
});

app.post('/api/shipments', async (req, res) => {
  const b = req.body || {};
  const title = String(b.title || '').trim();
  const tracking_code = String(b.tracking_code || '').trim();
  if (!title || !tracking_code) {
    return res.status(400).json({ error: 'Titel und Tracking-Nummer sind erforderlich.' });
  }
  const carrier = String(b.carrier || 'DHL').toUpperCase();
  const direction = ['incoming', 'outgoing', 'haul'].includes(b.direction) ? b.direction : 'incoming';
  const note = String(b.note || '').trim();
  let eta_text = b.eta_text ? String(b.eta_text).trim() : null;
  let status_text = b.status_text ? String(b.status_text).trim() : null;
  let delivered = b.delivered ? 1 : 0;
  let tracking_synced_at = null;

  if (!delivered && isDhlTrackable(carrier, tracking_code)) {
    const live = await fetchDhlLiveStatus(tracking_code).catch(() => null);
    if (live) {
      delivered = live.delivered ? 1 : 0;
      if (live.statusText) status_text = live.statusText;
      if (!eta_text && live.etaText) eta_text = live.etaText;
      tracking_synced_at = new Date().toISOString();
    }
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO shipments (id, title, carrier, tracking_code, direction, status_text, eta_text, note, delivered, tracking_synced_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, title, carrier, tracking_code, direction, status_text, eta_text, note, delivered, tracking_synced_at, now, now);

  const row = db.prepare('SELECT * FROM shipments WHERE id = ?').get(id);
  res.status(201).json(formatShipmentRow(row));
});

app.patch('/api/shipments/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM shipments WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Sendung nicht gefunden' });
  const b = req.body || {};
  const now = new Date().toISOString();
  const title = b.title !== undefined ? String(b.title).trim() : existing.title;
  const eta_text = b.eta_text !== undefined ? (String(b.eta_text).trim() || null) : existing.eta_text;
  const note = b.note !== undefined ? String(b.note).trim() : existing.note;
  const delivered = b.delivered !== undefined ? (b.delivered ? 1 : 0) : existing.delivered;
  db.prepare('UPDATE shipments SET title = ?, eta_text = ?, note = ?, delivered = ?, updated_at = ? WHERE id = ?').run(
    title,
    eta_text,
    note,
    delivered,
    now,
    req.params.id
  );
  const row = db.prepare('SELECT * FROM shipments WHERE id = ?').get(req.params.id);
  res.json(formatShipmentRow(row));
});

app.delete('/api/shipments/:id', (req, res) => {
  db.prepare('DELETE FROM shipments WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

app.post('/api/shipments/sync', async (req, res) => {
  const openRows = db.prepare('SELECT * FROM shipments WHERE delivered = 0').all();
  let updated = 0;
  for (const row of openRows) {
    if (!isDhlTrackable(row.carrier, row.tracking_code)) continue;
    const live = await fetchDhlLiveStatus(row.tracking_code).catch(() => null);
    if (!live) continue;
    const now = new Date().toISOString();
    db.prepare(
      'UPDATE shipments SET delivered = ?, status_text = COALESCE(?, status_text), eta_text = COALESCE(?, eta_text), tracking_synced_at = ?, updated_at = ? WHERE id = ?'
    ).run(live.delivered ? 1 : 0, live.statusText, live.etaText, now, now, row.id);
    updated++;
  }
  res.json({ ok: true, updated });
});

// ==========================================
// AI STUDIO FLATLAY PHOTO GENERATOR (Early 2000s Archive)
// ==========================================
app.post('/api/listings/generate-photo', async (req, res) => {
  try {
    const b = req.body || {};
    if (!b.image) return res.status(400).json({ error: 'Bitte lade zuerst ein Artikelfoto hoch.' });
    const settings = getSettings();
    const out = await generateStudioFlatlayPhoto({
      image: b.image,
      title: b.title || '',
      style: b.style || 'early_2000s_concrete',
      settings,
    });
    const savedUrl = saveImageToUploads(out.dataUrl);
    res.json({ ok: true, image_url: savedUrl, model_used: out.model_used });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Studio-Foto-Generierung fehlgeschlagen' });
  }
});

// ==========================================
// SHARED VINTED LIVE-API BRIDGE (via local Companion Bridge on 127.0.0.1:4100)
// Single token owner prevents refresh-token rotation conflicts across both apps!
// ==========================================
const LIVE_DASHBOARD_URL = process.env.COMPANION_BRIDGE_URL || process.env.LIVE_DASHBOARD_URL || '';

app.get('/api/vinted-live', async (req, res) => {
  if (!LIVE_DASHBOARD_URL) return res.json({ connected: false, api: { connected: false, error: 'Optional companion bridge not configured', balance: null }, summary: null, orders: [] });
  try {
    const r = await fetch(`${LIVE_DASHBOARD_URL}/api/vinted`, { signal: AbortSignal.timeout(5000) });
    if (!r.ok) return res.status(r.status).json({ connected: false, error: `Bridge HTTP ${r.status}` });
    const data = await r.json();

    // Ordne jeder Vinted-Sendung automatisch das passende Artikelfoto & Inventar-Item zu
    // Bei Käufen: immer das Original-Verkäufer-Titelbild (purchase_image); bei Verkäufen: eigenes Listing-Bild!
    const invItems = db
      .prepare('SELECT id, title, status, images_json, purchase_image, vinted_url FROM inventory_items')
      .all()
      .map(parseItemRow);

    const STOPWORDS = new Set([
      'y2k', 'rare', 'mega', 'vintage', 'style', 'early', '2000s', '2000er',
      'hoodie', 'pulli', 'pullover', 'jacke', 'jacket', 'navy', 'blue', 'blau',
      'dunkelblau', 'dark', 'size', 'groesse', 'größe', 'herren', 'damen', 'men', 'women', 'mit', 'von', 'und',
    ]);
    const norm = (s) =>
      String(s || '')
        .toLowerCase()
        .replace(/[^a-z0-9äöüß]+/g, ' ')
        .trim();

    const dismissedRow = db.prepare("SELECT value FROM settings WHERE key = 'dismissed_vinted_orders'").get();
    const dismissedKeys = safeJsonParse(dismissedRow?.value, []);
    const TWO_DAYS_MS = 2 * 24 * 60 * 60 * 1000;
    const nowMs = Date.now();

    if (Array.isArray(data.orders)) {
      data.orders = data.orders.map((o) => {
        const oNorm = norm(o.title);
        const oWords = oNorm.split(' ').filter((w) => w.length >= 3);
        const oSigWords = oWords.filter((w) => !STOPWORDS.has(w));
        let best = null;
        let bestScore = 0;
        for (const it of invItems) {
          const iNorm = norm(it.title);
          if (!iNorm) continue;
          if (iNorm === oNorm || (oNorm.length >= 10 && (iNorm.includes(oNorm) || oNorm.includes(iNorm)))) {
            best = it;
            bestScore = 100;
            break;
          }
          const iWords = iNorm.split(' ').filter((w) => w.length >= 3);
          const iSigWords = iWords.filter((w) => !STOPWORDS.has(w));
          const sigHits = oSigWords.filter((w) => iSigWords.includes(w)).length;
          const allHits = oWords.filter((w) => iWords.includes(w)).length;
          const union = new Set([...oWords, ...iWords]).size || 1;
          const jaccard = allHits / union;
          if (sigHits >= 1 && jaccard >= 0.4 && jaccard > bestScore) {
            bestScore = jaccard;
            best = it;
          }
        }
        const lastMs = Date.parse(o.lastUpdate || '');
        const expiredDelivered = o.status === 'delivered' && Number.isFinite(lastMs) && nowMs - lastMs > TWO_DAYS_MS;
        const chosenImage =
          o.direction === 'bought'
            ? best?.purchase_image || o.image || best?.images?.[0] || null
            : best?.images?.[0] || o.image || best?.purchase_image || null;
        return {
          ...o,
          dismissed: dismissedKeys.includes(o.key) || expiredDelivered,
          image: chosenImage,
          inventory_item_id: best?.id || null,
          inventory_status: best?.status || null,
        };
      });
    }

    res.json(data);
  } catch (err) {
    res.json({
      connected: false,
      api: { connected: false, error: 'Companion Sync Bridge nicht erreichbar', balance: null },
      summary: null,
      orders: [],
    });
  }
});

app.post('/api/vinted-live/token', async (req, res) => {
  const token = String(req.body?.token || '').trim();
  if (!token) return res.status(400).json({ error: 'Bitte füge deinen Vinted refresh_token_web ein.' });
  try {
    const putRes = await fetch(`${LIVE_DASHBOARD_URL}/api/secrets/vinted-refresh`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ value: token }),
      signal: AbortSignal.timeout(6000),
    });
    if (!putRes.ok) {
      const errData = await putRes.json().catch(() => ({}));
      return res.status(putRes.status).json({ error: errData.error || `Token speichern fehlgeschlagen (${putRes.status})` });
    }
    const syncRes = await fetch(`${LIVE_DASHBOARD_URL}/api/vinted/sync`, {
      method: 'POST',
      signal: AbortSignal.timeout(25000),
    });
    const syncData = await syncRes.json().catch(() => ({}));
    const vintedRes = await fetch(`${LIVE_DASHBOARD_URL}/api/vinted`, { signal: AbortSignal.timeout(5000) });
    const vintedData = await vintedRes.json().catch(() => ({}));
    res.json({ ok: true, sync: syncData, vinted: vintedData });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Vinted-Token Sync fehlgeschlagen' });
  }
});

app.post('/api/vinted-live/sync', async (req, res) => {
  try {
    const syncRes = await fetch(`${LIVE_DASHBOARD_URL}/api/vinted/sync`, {
      method: 'POST',
      signal: AbortSignal.timeout(25000),
    });
    const syncData = await syncRes.json().catch(() => ({}));
    res.json({ ok: true, sync: syncData });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Vinted-Sync fehlgeschlagen' });
  }
});

app.post('/api/vinted-live/push-snapshot', async (req, res) => {
  try {
    const pushRes = await fetch(`${LIVE_DASHBOARD_URL}/api/vinted/push-snapshot`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req.body || {}),
      signal: AbortSignal.timeout(8000),
    });
    const data = await pushRes.json().catch(() => ({}));
    res.status(pushRes.status).json(data);
  } catch (err) {
    res.status(500).json({ error: err.message || 'Push-Snapshot fehlgeschlagen' });
  }
});

app.post('/api/vinted-live/dismiss', (req, res) => {
  const { key, dismissed = true, inventory_item_id = null, direction = null } = req.body || {};
  if (!key) return res.status(400).json({ error: 'key fehlt' });
  const row = db.prepare("SELECT value FROM settings WHERE key = 'dismissed_vinted_orders'").get();
  let keys = safeJsonParse(row?.value, []);
  if (dismissed) {
    if (!keys.includes(key)) keys.push(key);
    // Wenn ein Kauf abgehakt wird, zugehörigen Inventar-Artikel automatisch von purchased -> arrived setzen
    if (direction === 'bought' && inventory_item_id) {
      db.prepare("UPDATE inventory_items SET status = 'arrived', item_type = 'arrived', updated_at = ? WHERE id = ? AND status = 'purchased'").run(
        new Date().toISOString(),
        inventory_item_id
      );
    }
  } else {
    keys = keys.filter((k) => k !== key);
  }
  db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('dismissed_vinted_orders', ?)").run(
    JSON.stringify(keys)
  );
  res.json({ ok: true, dismissed_keys: keys });
});

// ==========================================
// SETTINGS
// ==========================================
app.get('/api/settings', (req, res) => {
  res.json(getPublicSettings());
});

app.put('/api/settings', (req, res) => {
  const updated = updateSettings(req.body || {});
  res.json(updated);
});

app.post('/api/settings/test-ai', async (req, res) => {
  try {
    const result = await testAiConnection(req.body || {});
    res.json(result);
  } catch (err) {
    res.status(400).json({ ok: false, message: err.message });
  }
});

app.post('/api/settings/test-comfyui', async (req, res) => {
  try {
    const result = await testComfyUiConnection(req.body || {});
    res.json(result);
  } catch (err) {
    res.status(400).json({ ok: false, message: err.message });
  }
});

app.post('/api/settings/demo-data', (req, res) => {
  res.json(seedDemoData());
});

app.post('/api/settings/clear-demo', (req, res) => {
  res.json(clearDemoData());
});

// ==========================================
// SERVE BUILT REACT WEB APP
// ==========================================
const webDist = path.join(__dirname, '..', 'web', 'dist');
if (fs.existsSync(webDist)) {
  app.use(
    express.static(webDist, {
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('index.html')) {
          res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        }
      },
    })
  );
  app.use((req, res, next) => {
    if (req.method === 'GET' && !req.path.startsWith('/api/') && !req.path.startsWith('/uploads/')) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      return res.sendFile('index.html', { root: webDist });
    }
    next();
  });
}

app.listen(PORT, () => {
  console.log(`ResellOS running on http://localhost:${PORT}`);
});
