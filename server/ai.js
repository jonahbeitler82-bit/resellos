const fs = require('fs');
const path = require('path');
const { db, getSettings, UPLOADS_DIR, calcVintedFee } = require('./db');

const CONDITION_MULTIPLIERS = [
  { match: ['neu mit etikett', 'new with tags', 'nwt', 'bnwt'], label: 'Neu mit Etikett', mult: 1.24 },
  { match: ['neu ohne etikett', 'new without tags', 'nwot', 'neu', 'new'], label: 'Neu ohne Etikett', mult: 1.14 },
  { match: ['sehr gut', 'very good', '9/10', '9.5/10', 'mint'], label: 'Sehr gut', mult: 1.0 },
  { match: ['gut', 'good', '8/10', '7.5/10'], label: 'Gut', mult: 0.85 },
  { match: ['zufriedenstellend', 'satisfactory', 'fair', '6/10', 'mängel', 'fleck'], label: 'Zufriedenstellend', mult: 0.62 },
];

const KNOWN_COLORS = [
  'Schwarz', 'Weiß', 'Grau', 'Dunkelblau', 'Navy', 'Blau', 'Rot', 'Bordeaux',
  'Grün', 'Oliv', 'Khaki', 'Beige', 'Braun', 'Creme', 'Gelb', 'Orange',
  'Rosa', 'Pink', 'Lila', 'Violett', 'Türkis', 'Anthrazit', 'Bunt',
];

const CATEGORY_MAP = [
  { keywords: ['detroit', 'active jacket', 'bomber', 'lederjacke', 'harrington', 'parka', 'nuptse', 'daunenjacke', 'windbreaker', 'regenjacke', 'hardshell', 'wachsjacke', 'trainingsjacke', 'trackjacket', 'track jacket', 'jacke', 'jacket', 'mantel', 'coat', 'blouson', 'overshirt'], category: 'Jacke', vintedPath: 'Herren Kleidung / Mäntel & Jacken / Jacken' },
  { keywords: ['zip hoodie', 'zip-hoodie', 'zipper', 'kapuzenjacke', 'reißverschluss'], category: 'Zip Hoodie', vintedPath: 'Herren Kleidung / Pullover & Sweater / Kapuzenjacken' },
  { keywords: ['hoodie', 'kapuzenpullover'], category: 'Hoodie', vintedPath: 'Herren Kleidung / Pullover & Sweater / Hoodies' },
  { keywords: ['half-zip', 'half zip', 'quarter zip', 'quarter-zip', 'troyer'], category: 'Half-Zip / Quarter Zip', vintedPath: 'Herren Kleidung / Pullover & Sweater / Pullover' },
  { keywords: ['strick', 'knit', 'cable knit', 'cardigan', 'wollpullover'], category: 'Strickpullover', vintedPath: 'Herren Kleidung / Pullover & Sweater / Strickpullover' },
  { keywords: ['fleece', 'synchilla', 'denali'], category: 'Fleece Jacke', vintedPath: 'Herren Kleidung / Mäntel & Jacken / Fleecejacken' },
  { keywords: ['sweatshirt', 'crewneck', 'pullover', 'sweater'], category: 'Sweatshirt / Pullover', vintedPath: 'Herren Kleidung / Pullover & Sweater / Sweatshirts' },
  { keywords: ['poloshirt', 'polo'], category: 'Poloshirt', vintedPath: 'Herren Kleidung / Tops & T-Shirts / Poloshirts' },
  { keywords: ['hemd', 'oxford', 'flanell', 'shirt'], category: 'Hemd', vintedPath: 'Herren Kleidung / Tops & T-Shirts / Hemden' },
  { keywords: ['trikot', 'jersey'], category: 'Trikot / Vintage Jersey', vintedPath: 'Herren Kleidung / Sportkleidung / Trikots' },
  { keywords: ['t-shirt', 'tee', 'longsleeve', 'top', 'babydoll', 'henley'], category: 'T-Shirt / Top', vintedPath: 'Herren Kleidung / Tops & T-Shirts / T-Shirts' },
  { keywords: ['jeans', 'denim', '501', '505', '550', 'baggy'], category: 'Jeans', vintedPath: 'Herren Kleidung / Jeans / Straight Jeans' },
  { keywords: ['cargo', 'work pants', 'double knee', '874', 'trackpants', 'jogginghose', 'hose', 'pants', 'chino'], category: 'Hose', vintedPath: 'Herren Kleidung / Hosen / Cargohosen & Workwear' },
  { keywords: ['sneaker', 'boots', 'stiefel', 'schuhe', 'shoes', 'xt-6', '1460', 'jadon'], category: 'Schuhe / Sneaker', vintedPath: 'Herren Schuhe / Sneaker' },
  { keywords: ['schal', 'mütze', 'beanie', 'cap', 'tasche', 'bag', 'gürtel'], category: 'Accessoire', vintedPath: 'Herren Accessoires / Sonstiges' },
];

function extractAttributes(input = {}) {
  const text = `${input.title || ''} ${input.description || ''} ${input.category || ''} ${input.brand || ''}`.trim();
  const lower = text.toLowerCase();

  // Brand detection from DB benchmarks if not given
  let brand = (input.brand || '').trim();
  let brandSource = brand ? 'Parser' : 'Parser';
  let brandConf = brand ? 100 : 65;

  const allBenchmarks = db.prepare('SELECT DISTINCT brand FROM price_benchmarks').all();
  if (!brand) {
    for (const row of allBenchmarks) {
      if (lower.includes(row.brand.toLowerCase())) {
        brand = row.brand;
        brandConf = 95;
        break;
      }
    }
    if (!brand) {
      brand = lower.includes('vintage') || lower.includes('y2k') ? 'Vintage' : 'Unbekannt';
      brandConf = brand === 'Vintage' ? 75 : 40;
    }
  }

  // Category detection
  let category = (input.category || '').trim();
  let vintedPath = 'Herren Kleidung / Sonstiges';
  let catConf = category ? 100 : 75;
  for (const entry of CATEGORY_MAP) {
    if (entry.keywords.some((kw) => lower.includes(kw))) {
      if (!category) category = entry.category;
      vintedPath = entry.vintedPath;
      catConf = Math.max(catConf, 90);
      break;
    }
  }
  if (!category) {
    category = 'Kleidung';
    catConf = 55;
  }

  // Size detection
  let size = (input.size || '').trim();
  let sizeConf = size ? 100 : 70;
  if (!size) {
    const sizeMatch = text.match(/\b(?:gr\.?|größe|size|sz)?\s*(XXS|XS|S|M|L|XL|XXL|2XL|3XL|W\d{2}\s*L?\d{0,2}|EU\s*\d{2})\b/i);
    if (sizeMatch) {
      size = sizeMatch[1].toUpperCase();
      sizeConf = 92;
    } else {
      size = 'M / L (geschätzt)';
      sizeConf = 45;
    }
  }

  // Condition detection
  let condition = (input.condition || '').trim();
  let condObj = CONDITION_MULTIPLIERS[2]; // default Sehr gut
  const condSearch = `${condition} ${lower}`.toLowerCase();
  for (const c of CONDITION_MULTIPLIERS) {
    if (c.match.some((m) => condSearch.includes(m))) {
      condObj = c;
      if (!condition) condition = c.label;
      break;
    }
  }
  if (!condition) condition = 'Sehr gut';
  const condConf = input.condition ? 95 : 75;
  const condSource = input.condition ? 'Parser' : 'Bild';

  // Color detection
  let color = (input.color || '').trim();
  let colorConf = color ? 100 : 65;
  let colorSource = color ? 'Parser' : 'Bild';
  if (!color) {
    const foundColors = KNOWN_COLORS.filter((c) => lower.includes(c.toLowerCase()));
    if (foundColors.length > 0) {
      color = foundColors.slice(0, 2).join(', ');
      colorConf = 90;
      colorSource = 'Parser';
    } else {
      color = 'Schwarz / Neutral';
      colorConf = 55;
      colorSource = 'Bild';
    }
  }

  return {
    brand,
    category,
    vintedPath,
    size,
    condition,
    conditionMult: condObj.mult,
    color,
    attributes: [
      { field: 'Marke', value: brand, confidence: brandConf, source: brandSource },
      { field: 'Kategorie', value: category, confidence: catConf, source: 'Parser' },
      { field: 'Größe', value: size, confidence: sizeConf, source: 'Parser' },
      { field: 'Zustand', value: condition, confidence: condConf, source: condSource },
      { field: 'Farbe', value: color, confidence: colorConf, source: colorSource },
    ],
  };
}

function lookupMarketData(brand, category, title = '') {
  const bLower = (brand || '').toLowerCase();
  const cLower = `${category || ''} ${title || ''}`.toLowerCase();

  // Check user's own sold items first for real personal market experience
  const ownSold = db
    .prepare("SELECT sale_price FROM inventory_items WHERE status = 'sold' AND sale_price > 0 AND lower(brand) = ?")
    .all(bLower);

  const benchmarks = db.prepare('SELECT * FROM price_benchmarks').all();

  // Stage 1: Exact brand + category keyword match
  const brandMatches = benchmarks.filter(
    (b) => b.brand.toLowerCase() === bLower || (bLower && b.brand.toLowerCase().includes(bLower)) || (bLower && bLower.includes(b.brand.toLowerCase()))
  );

  let best = null;
  let stage = 'Stufe 3: Kategorie-Schätzung';
  let source = 'Interne Preisliste';

  if (brandMatches.length > 0) {
    let bestScore = -1;
    for (const row of brandMatches) {
      const catWords = row.category.toLowerCase().split(/[\s\/,&-]+/).filter((w) => w.length > 2);
      let score = 0;
      for (const w of catWords) {
        if (cLower.includes(w)) score += 2;
      }
      if (score > bestScore) {
        bestScore = score;
        best = row;
      }
    }
    if (best && bestScore >= 2) {
      stage = 'Stufe 1: Marke + Exakte Kategorie';
    } else if (brandMatches.length > 0) {
      // Average across brand benchmarks
      const avgMedian = Math.round(brandMatches.reduce((s, r) => s + r.median_price, 0) / brandMatches.length);
      const minP = Math.min(...brandMatches.map((r) => r.min_price));
      const maxP = Math.max(...brandMatches.map((r) => r.max_price));
      const samples = brandMatches.reduce((s, r) => s + r.sample_size, 0);
      best = {
        median_price: avgMedian,
        min_price: minP,
        max_price: maxP,
        sample_size: samples,
        demand: brandMatches[0].demand,
      };
      stage = 'Stufe 2: Marke + Kategorie';
    }
  }

  if (!best) {
    // Fallback by category across Vintage benchmarks
    const catMatches = benchmarks.filter((row) => {
      const words = row.category.toLowerCase().split(/[\s\/,&-]+/).filter((w) => w.length > 3);
      return words.some((w) => cLower.includes(w));
    });
    if (catMatches.length > 0) {
      const sorted = catMatches.map((r) => r.median_price).sort((a, b) => a - b);
      const med = sorted[Math.floor(sorted.length / 2)];
      best = {
        median_price: Math.round(med * 0.72),
        min_price: Math.round(med * 0.45),
        max_price: Math.round(med * 1.05),
        sample_size: catMatches.length * 4,
        demand: 'mittel',
      };
      stage = 'Stufe 3: Kategorie-Basis';
    } else {
      best = {
        median_price: 30,
        min_price: 18,
        max_price: 45,
        sample_size: 10,
        demand: 'moderat',
      };
    }
  }

  if (ownSold.length >= 2) {
    const ownAvg = ownSold.reduce((s, r) => s + r.sale_price, 0) / ownSold.length;
    best.median_price = Math.round((best.median_price * 0.65 + ownAvg * 0.35) * 100) / 100;
    best.sample_size += ownSold.length;
    source = 'Interne Preisliste + Eigene Verkäufe';
  }

  return {
    stage,
    source,
    median: Math.round(best.median_price * 100) / 100,
    min: Math.round(best.min_price * 100) / 100,
    max: Math.round(best.max_price * 100) / 100,
    sample_size: best.sample_size,
    demand: best.demand || 'mittel',
  };
}

async function loadImagesAsInlineData(images = []) {
  const parts = [];
  for (const img of (images || []).slice(0, 4)) {
    try {
      if (typeof img !== 'string') continue;
      if (img.startsWith('data:image/')) {
        const match = img.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
        if (match) parts.push({ mimeType: match[1], data: match[2] });
      } else if (img.startsWith('/uploads/')) {
        const filePath = path.join(UPLOADS_DIR, path.basename(img));
        if (fs.existsSync(filePath)) {
          const ext = path.extname(filePath).toLowerCase();
          const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
          const buf = fs.readFileSync(filePath);
          parts.push({ mimeType: mime, data: buf.toString('base64') });
        }
      } else if (img.startsWith('http://') || img.startsWith('https://')) {
        const res = await fetch(img, {
          headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36' },
        });
        if (res.ok) {
          const ct = (res.headers.get('content-type') || 'image/jpeg').split(';')[0].trim();
          if (ct.startsWith('image/')) {
            const buf = Buffer.from(await res.arrayBuffer());
            if (buf.length > 0 && buf.length < 8 * 1024 * 1024) {
              parts.push({ mimeType: ct, data: buf.toString('base64') });
            }
          }
        }
      }
    } catch {
      // skip unreadable image
    }
  }
  return parts;
}

function extractJsonObject(rawText) {
  const cleaned = String(rawText || '')
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/, '')
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1));
    }
    throw new Error('Antwort enthielt kein gültiges JSON');
  }
}

function hasActiveAiProvider(settings) {
  const provider = settings.ai_provider || 'offline';
  if (provider === 'offline') return false;
  if (provider === 'colab_ollama') {
    return Boolean((settings.colab_ollama_url || '').trim()) || Boolean(settings.ai_fallback_to_gemini !== false && settings.ai_api_key);
  }
  return Boolean(settings.ai_api_key);
}

async function callGeminiJson({ prompt, inlineImages = [], settings }) {
  const apiKey = settings.ai_api_key || '';
  if (!apiKey) throw new Error('Kein Google Gemini API-Key hinterlegt.');
  const model =
    settings.ai_provider === 'gemini' && settings.ai_model
      ? settings.ai_model
      : 'gemini-2.5-flash';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const parts = [{ text: prompt }];
  for (const img of inlineImages) {
    parts.push({ inline_data: { mime_type: img.mimeType, data: img.data } });
  }
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts }],
      generationConfig: {
        temperature: 0.35,
        responseMimeType: 'application/json',
      },
    }),
    signal: AbortSignal.timeout(45000),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini API ${res.status}: ${errText.slice(0, 220)}`);
  }
  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error('Leere Gemini-Antwort');
  return extractJsonObject(text);
}

async function callColabOllamaJson({ prompt, inlineImages = [], settings }) {
  const baseUrl = String(settings.colab_ollama_url || '').trim().replace(/\/+$/, '');
  if (!baseUrl) throw new Error('Keine Colab-Ollama-URL in den Einstellungen hinterlegt.');
  const model = settings.ai_model || 'gemma3:12b';
  const content = [{ type: 'text', text: prompt }];
  for (const img of inlineImages) {
    content.push({
      type: 'image_url',
      image_url: { url: `data:${img.mimeType};base64,${img.data}` },
    });
  }
  const res = await fetch(`${baseUrl}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      temperature: 0.35,
      response_format: { type: 'json_object' },
      messages: [{ role: 'user', content }],
    }),
    signal: AbortSignal.timeout(90000),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Colab Ollama HTTP ${res.status}: ${errText.slice(0, 220)}`);
  }
  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content;
  if (!text) throw new Error('Leere Ollama-Antwort');
  return extractJsonObject(text);
}

async function callLLMJson({ prompt, images = [], settings }) {
  const provider = settings.ai_provider || 'offline';
  const apiKey = settings.ai_api_key || '';
  if (provider === 'offline') return null;

  const inlineImages = await loadImagesAsInlineData(images);

  if (provider === 'colab_ollama') {
    try {
      return await callColabOllamaJson({ prompt, inlineImages, settings });
    } catch (ollamaErr) {
      if (settings.ai_fallback_to_gemini !== false && apiKey && !apiKey.startsWith('sk-')) {
        return await callGeminiJson({ prompt, inlineImages, settings });
      }
      throw ollamaErr;
    }
  }

  if (!apiKey) return null;

  if (provider === 'gemini') {
    return await callGeminiJson({ prompt, inlineImages, settings });
  }

  if (provider === 'openai' || provider === 'openrouter') {
    const endpoint =
      provider === 'openrouter'
        ? 'https://openrouter.ai/api/v1/chat/completions'
        : 'https://api.openai.com/v1/chat/completions';
    const primaryModel = settings.ai_model || (provider === 'openrouter' ? 'google/gemini-2.5-flash-lite' : 'gpt-4o-mini');
    const modelsToTry =
      provider === 'openrouter'
        ? [...new Set([primaryModel, 'google/gemini-2.5-flash-lite', 'openai/gpt-4o-mini'])]
        : [primaryModel];
    const content = [{ type: 'text', text: prompt }];
    for (const img of inlineImages) {
      content.push({
        type: 'image_url',
        image_url: { url: `data:${img.mimeType};base64,${img.data}` },
      });
    }
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    };
    if (provider === 'openrouter') {
      headers['HTTP-Referer'] = 'http://localhost:3847';
      headers['X-Title'] = 'ResellOS';
    }
    let lastErr = null;
    for (const model of modelsToTry) {
      const payload = {
        model,
        temperature: 0.35,
        messages: [{ role: 'user', content }],
      };
      if (provider === 'openai') {
        payload.response_format = { type: 'json_object' };
      }
      const res = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const errText = await res.text();
        lastErr = new Error(`${provider} API ${res.status}: ${errText.slice(0, 220)}`);
        if (res.status === 429 || res.status === 404 || res.status === 503) continue;
        throw lastErr;
      }
      const data = await res.json();
      const text = data?.choices?.[0]?.message?.content;
      if (!text) {
        lastErr = new Error('Leere LLM-Antwort');
        continue;
      }
      return extractJsonObject(text);
    }
    throw lastErr || new Error('Kein OpenRouter-Modell verfügbar');
  }

  return null;
}

async function runBuyAdvisor(input) {
  const settings = getSettings();
  const minProfit = Number(settings.min_profit_eur) || 15;
  const shippingBuffer = Number(settings.default_shipping_buffer) || 0;
  let askingPrice = input.asking_price !== undefined && input.asking_price !== null && input.asking_price !== ''
    ? Number(input.asking_price)
    : null;

  const extracted = extractAttributes(input);
  const market = lookupMarketData(extracted.brand, extracted.category, input.title);

  // Safety net: catch cached extension decimal-dot bug (e.g. "12.00 €" sent as 1200 or "11.20 €" as 1120)
  if (
    askingPrice !== null &&
    String(input.context || '').includes('Extension') &&
    askingPrice >= 300 &&
    Number.isInteger(askingPrice) &&
    askingPrice / 100 <= Math.max(market.max * 2.5, 250)
  ) {
    askingPrice = Math.round((askingPrice / 100) * 100) / 100;
  }

  // Baseline calculations (inkl. Vinted Käuferschutzgebühr: 0,70 € + 5 % beim Einkauf)
  const sizeBoost = ['M', 'L', 'XL'].includes(extracted.size.toUpperCase()) ? 1.04 : 0.96;
  let estimatedResale = Math.round(market.median * extracted.conditionMult * sizeBoost);
  let fastSalePrice = Math.max(8, Math.round(estimatedResale * 0.82));
  let maxProfitPrice = Math.round(estimatedResale * 1.24);
  const vintedFee = askingPrice !== null && askingPrice > 0 ? calcVintedFee(askingPrice) : 0;
  const maxTotalBudget = estimatedResale - minProfit - shippingBuffer;
  let maxBuyPrice = maxTotalBudget > 0.7 ? Math.max(0, Math.round(((maxTotalBudget - 0.7) / 1.05) * 100) / 100) : 0;
  let estimatedProfit = askingPrice !== null
    ? Math.round((estimatedResale - askingPrice - vintedFee - shippingBuffer) * 100) / 100
    : Math.round((estimatedResale - maxBuyPrice - calcVintedFee(maxBuyPrice) - shippingBuffer) * 100) / 100;

  let recommendation = 'buy';
  if (askingPrice !== null) {
    if (estimatedProfit >= minProfit) recommendation = 'buy';
    else if (estimatedProfit >= Math.max(6, minProfit * 0.5)) recommendation = 'negotiate';
    else recommendation = 'skip';
  }

  let confidence = market.stage.startsWith('Stufe 1') ? 88 : market.stage.startsWith('Stufe 2') ? 82 : 70;
  if (extracted.brand === 'Unbekannt') confidence = Math.min(confidence, 58);

  let reasons = [];
  if (askingPrice !== null) {
    const feeNote = vintedFee > 0 ? ` inkl. ${vintedFee.toFixed(2).replace('.', ',')} € Vinted-Fee` : '';
    if (estimatedProfit >= minProfit) {
      reasons.push(`Geschätzter Gewinn ${estimatedProfit.toFixed(2).replace('.', ',')} €${feeNote} (≥ ${minProfit} € Mindestgewinn)`);
    } else if (recommendation === 'negotiate') {
      reasons.push(`Bei Verhandlung auf max. ${maxBuyPrice.toFixed(2).replace('.', ',')} € (+ Vinted-Fee) ist der Mindestgewinn (${minProfit} €) erreichbar.`);
    } else {
      reasons.push(`Aktueller Preis (${askingPrice.toFixed(2).replace('.', ',')} €${feeNote}) liegt zu nah am geschätzten Wiederverkaufswert (${estimatedResale.toFixed(2).replace('.', ',')} €).`);
    }
  } else {
    reasons.push(`Geschätzter Wiederverkaufswert bei ${estimatedResale.toFixed(2)} € (Fast Sale ${fastSalePrice} € / Max Profit ${maxProfitPrice} €).`);
  }
  if (market.demand === 'hoch') {
    reasons.push(`Hohe Nachfrage nach ${extracted.brand} auf Vinted DACH (Stichprobe: ${market.sample_size}).`);
  }
  if (['M', 'L', 'XL'].includes(extracted.size.toUpperCase())) {
    reasons.push(`Sehr gut verkäufliche Standardgröße (${extracted.size}).`);
  }

  let risks = [];
  if (extracted.conditionMult < 0.9) {
    risks.push('Zustand unter „Sehr gut“ — genaue Prüfung auf Flecken, Löcher oder Pilling nötig.');
  } else {
    risks.push('Zustand könnte auf Fotos besser wirken als in echt — Detailbilder & Etikett prüfen.');
  }
  if (market.demand === 'moderat') {
    risks.push(`Nachfrage nach Marke ${extracted.brand} ist moderat — längere Standzeit einplanen.`);
  }
  if (['Ralph Lauren', 'Stone Island', 'The North Face', 'Carhartt', 'Burberry', 'Stüssy', 'Arc\'teryx'].includes(extracted.brand)) {
    risks.push(`Achtung bei ${extracted.brand}: Fälschungen häufig auf Vinted — Waschetikett & Logo-Stick prüfen.`);
  }

  let attributes = extracted.attributes;
  let aiUsed = 'offline';
  let aiWarning = null;

  // Try real AI Vision/LLM enhancement if configured
  if (hasActiveAiProvider(settings)) {
    try {
      const prompt = `Du bist der ResellOS Buy Advisor für Vinted-Reseller im DACH-Raum (Deutschland/Europa).
Du HAST Zugriff auf die angehängten Fotos des Artikels! Schau dir die Fotos genau an (Schnitt/Fit, Logo/Patch, Waschung/Farbe, sichtbare Mängel wie Flecken/Löcher/Pilling, Etikett, Echtheitsmerkmale) und beziehe konkrete visuelle Beobachtungen in deine Gründe und Risiken ein. Schreibe KEINE generischen Platzhalter wie "Zustand könnte auf Fotos besser wirken".

Metadaten:
- Titel: ${input.title || 'Unbekannt'}
- Marke (Parser): ${extracted.brand}
- Kategorie (Parser): ${extracted.category}
- Größe (Parser): ${extracted.size}
- Zustand (Parser): ${extracted.condition}
- Farbe (Parser): ${extracted.color}
- Kaufpreis/Angebotspreis: ${askingPrice !== null ? `${askingPrice} € (+ ${vintedFee.toFixed(2)} € Vinted-Käuferschutzgebühr = ${(askingPrice + vintedFee).toFixed(2)} €)` : 'nicht angegeben'}
- Beschreibung: ${input.description || 'keine'}

Interne Preisliste (${market.stage}):
- Median: ${market.median} €
- Spanne: ${market.min} € – ${market.max} €
- Nachfrage: ${market.demand}
- Nutzer-Mindestgewinn: ${minProfit} €

Antworte ausschließlich als JSON mit exakt dieser Struktur:
{
  "recommendation": "buy" | "negotiate" | "skip",
  "confidence": 0-100,
  "estimated_resale": Zahl in EUR,
  "fast_sale_price": Zahl in EUR,
  "max_profit_price": Zahl in EUR,
  "max_buy_price": Zahl in EUR,
  "reasons": ["konkreter deutscher Grund inkl. Foto-Beobachtung", "Grund 2"],
  "risks": ["konkretes deutsches Risiko (z. B. Fit, Nachfrage, sichtbare Gebrauchsspuren)", "Risiko 2"],
  "attributes": [
    {"field": "Marke", "value": "...", "confidence": 0-100, "source": "Parser"|"Bild"},
    {"field": "Kategorie", "value": "...", "confidence": 0-100, "source": "Parser"|"Bild"},
    {"field": "Größe", "value": "...", "confidence": 0-100, "source": "Parser"|"Bild"},
    {"field": "Zustand", "value": "...", "confidence": 0-100, "source": "Bild"},
    {"field": "Farbe", "value": "...", "confidence": 0-100, "source": "Bild"}
  ]
}`;
      const llm = await callLLMJson({ prompt, images: input.images, settings });
      if (llm && typeof llm.estimated_resale === 'number') {
        recommendation = ['buy', 'negotiate', 'skip'].includes(llm.recommendation) ? llm.recommendation : recommendation;
        confidence = Math.min(99, Math.max(10, Math.round(Number(llm.confidence) || confidence)));
        estimatedResale = Math.round(Number(llm.estimated_resale) * 100) / 100;
        fastSalePrice = Math.round((Number(llm.fast_sale_price) || estimatedResale * 0.82) * 100) / 100;
        maxProfitPrice = Math.round((Number(llm.max_profit_price) || estimatedResale * 1.24) * 100) / 100;
        const llmBudget = estimatedResale - minProfit - shippingBuffer;
        const computedMaxBuy = llmBudget > 0.7 ? Math.max(0, Math.round(((llmBudget - 0.7) / 1.05) * 100) / 100) : 0;
        maxBuyPrice = Math.max(0, Math.round((Number(llm.max_buy_price) ? Math.min(Number(llm.max_buy_price), computedMaxBuy || Number(llm.max_buy_price)) : computedMaxBuy) * 100) / 100);
        estimatedProfit = askingPrice !== null
          ? Math.round((estimatedResale - askingPrice - vintedFee - shippingBuffer) * 100) / 100
          : Math.round((estimatedResale - maxBuyPrice - calcVintedFee(maxBuyPrice) - shippingBuffer) * 100) / 100;
        if (Array.isArray(llm.reasons) && llm.reasons.length) reasons = llm.reasons;
        if (Array.isArray(llm.risks) && llm.risks.length) risks = llm.risks;
        if (Array.isArray(llm.attributes) && llm.attributes.length) attributes = llm.attributes;
        aiUsed = `${settings.ai_provider}:${settings.ai_model}`;
      }
    } catch (err) {
      aiWarning = err.message;
    }
  }

  return {
    title: input.title || `${extracted.brand} ${extracted.category} (${extracted.size})`,
    context: input.context || 'Web · Manuell',
    vinted_url: input.vinted_url || null,
    asking_price: askingPrice,
    recommendation,
    confidence,
    estimated_resale: estimatedResale,
    fast_sale_price: fastSalePrice,
    max_profit_price: maxProfitPrice,
    max_buy_price: maxBuyPrice,
    estimated_profit: estimatedProfit,
    reasons,
    risks,
    attributes,
    market_data: market,
    ai_used: aiUsed,
    ai_warning: aiWarning,
  };
}

function buildHashtags(brand, category, color, count = 22) {
  const clean = (s) => (s || '').toLowerCase().replace(/[^a-z0-9äöüß]+/g, '');
  const b = clean(brand);
  const c = clean(category);
  const col = clean(color.split(',')[0]);
  const pool = [
    b && `#${b}`,
    b && c && `#${b}${c}`,
    b && `#${b}vintage`,
    c && `#${c}`,
    col && `#${col}`,
    '#vintage', '#y2k', '#streetwear', '#retro', '#90s', '#2000s', '#archive',
    '#secondhand', '#thrift', '#vintagefashion', '#y2kstyle', '#vintagestyle',
    '#classicstyle', '#menswear', '#unisex', '#oversized', '#boxyfit',
    '#preppy', '#oldmoney', '#skate', '#grunge', '#berlinstyle', '#vinteddeutschland',
    '#vintedfinds', '#rare', '#deadstock',
  ].filter(Boolean);
  return [...new Set(pool)].slice(0, Math.min(30, Math.max(8, count)));
}

async function generateListing(input) {
  const settings = getSettings();
  const extracted = extractAttributes(input);
  const market = lookupMarketData(extracted.brand, extracted.category, input.title);

  const suggestedPrice = input.price && Number(input.price) > 0
    ? Number(input.price)
    : Math.round(market.median * extracted.conditionMult);
  const fastSalePrice = Math.max(8, Math.round(suggestedPrice * 0.84));
  const maxProfitPrice = Math.round(suggestedPrice * 1.2);

  const hashtagCount = Number(settings.listing_hashtag_count) || 22;
  let hashtags = buildHashtags(extracted.brand, extracted.category, extracted.color, hashtagCount);

  const template = input.template || settings.listing_template || 'resellos_default';
  const skuNum = String(Number(settings.listing_next_sku) || 1).padStart(3, '0');
  const footer = settings.listing_footer || 'Feel free to message me with any questions! 🫶\nShipping possible within 24 hours 🚀';

  let title = `${extracted.brand} ${extracted.category} | Classic Style | Size ${extracted.size} | ${extracted.color} | Vintage y2k`;
  let description = '';

  if (template === 'y2k_archive') {
    title = `Rare ${extracted.brand} ${extracted.category} ${extracted.color} ${extracted.size} Early 2000s Vintage Y2K #${skuNum}`;
    description = `Originales ${extracted.brand} ${extracted.category} im authentischen Early-2000s / Y2K Archive Stil.\n\n` +
      `- Marke: ${extracted.brand}\n` +
      `- Größe: ${extracted.size}\n` +
      `- Farbe: ${extracted.color}\n` +
      `- Zustand: ${extracted.condition}\n\n` +
      `${stripEmojis(footer)}\n\n` +
      hashtags.join(' ');
  } else if (template === 'minimal_clean') {
    title = `${extracted.brand} ${extracted.category} ${extracted.color} Größe ${extracted.size}`;
    description = `${extracted.brand} ${extracted.category} in ${extracted.color}.\n\n` +
      `• Größe: ${extracted.size}\n` +
      `• Zustand: ${extracted.condition}\n` +
      `• Schneller Versand innerhalb von 24h\n\n` +
      `Bei Fragen oder Maßen gerne schreiben!\n\n` +
      hashtags.slice(0, 14).join(' ');
  } else {
    // Exact ResellOS default format
    description = `✨ ${extracted.brand} ${extracted.category}\n` +
      `▫️ Size: ${extracted.size} 👕\n` +
      `▫️ Color: ${extracted.color}\n` +
      `▫️ Condition: ${extracted.condition} ✅\n\n` +
      `${footer}\n\n` +
      hashtags.join(' ');
  }

  let suggestedCategory = extracted.vintedPath;
  let attributes = extracted.attributes;
  let price = suggestedPrice;
  let aiUsed = 'offline';
  let aiWarning = null;

  if (hasActiveAiProvider(settings)) {
    try {
      const styleInstructions =
        template === 'y2k_archive'
          ? `Nutze Minimalist Archive / Y2K Stil: Titel im Stil "Rare <Marke> <Modell/Typ> <Farbe> <Größe> Early 2000s Vintage Y2K #${skuNum}". KEINE Emojis in Titel oder Beschreibung! Kurzer natürlicher Einstiegssatz auf Deutsch, dann schlichte Bindestrich-Details (- Marke, - Größe, - Farbe, - Zustand), dann exakt der Footer "${stripEmojis(footer)}".`
          : template === 'minimal_clean'
          ? 'Nutze einen sehr cleanen, minimalistischen Stil ohne viele Emojis auf Deutsch.'
          : template === 'custom' && settings.listing_custom_prompt
          ? settings.listing_custom_prompt
          : 'Nutze den ResellOS Standard-Stil: SEO-Titel mit "|" Trennern, Beschreibung mit ✨ Header, ▫️ Bulletpoints (Size, Color, Condition), englische/internationale CTA-Zeilen und starke SEO-Hashtags am Ende.';

      const prompt = `Du bist der ResellOS SEO Listing-Generator für Vinted (DACH & Europa).
Erstelle ein verkaufsstarkes, algorithmus-optimiertes Vinted-Listing aus diesen Angaben und (falls vorhanden) den Bildern.

Eingaben:
- Roh-Titel: ${input.title || 'Unbekannt'}
- Marke: ${extracted.brand}
- Kategorie: ${extracted.category}
- Größe: ${extracted.size}
- Zustand: ${extracted.condition}
- Farbe: ${extracted.color}
- Extra-Notizen: ${input.notes || input.description || 'keine'}
- Richtpreis (Marktdaten): ${suggestedPrice} € (Fast Sale: ${fastSalePrice} €, Max Profit: ${maxProfitPrice} €)
- Ziel-Hashtag-Anzahl: ${hashtagCount}
- Sprachmodus: ${settings.listing_language || 'mixed'}
- Stil-Vorgabe: ${styleInstructions}
- Footer-Hinweis: ${footer}

Antworte ausschließlich als JSON mit exakt dieser Struktur:
{
  "title": "SEO-optimierter Vinted Titel (max 80 Zeichen)",
  "description": "Komplette Vinted Beschreibung OHNE Hashtags am Ende (die kommen separat in hashtags)",
  "hashtags": ["#tag1", "#tag2", ...],
  "price": Zahl in EUR,
  "fast_sale_price": Zahl in EUR,
  "max_profit_price": Zahl in EUR,
  "suggested_category": "Herren Kleidung / ... oder Damen Kleidung / ...",
  "attributes": [
    {"field": "Marke", "value": "...", "confidence": 0-100, "source": "Parser"|"Bild"},
    {"field": "Kategorie", "value": "...", "confidence": 0-100, "source": "Parser"|"Bild"},
    {"field": "Größe", "value": "...", "confidence": 0-100, "source": "Parser"|"Bild"},
    {"field": "Zustand", "value": "...", "confidence": 0-100, "source": "Parser"|"Bild"},
    {"field": "Farbe", "value": "...", "confidence": 0-100, "source": "Parser"|"Bild"}
  ]
}`;
      const llm = await callLLMJson({ prompt, images: input.images, settings });
      if (llm && llm.title && llm.description) {
        title = String(llm.title).slice(0, 100);
        if (Array.isArray(llm.hashtags) && llm.hashtags.length) {
          hashtags = llm.hashtags.map((h) => (String(h).startsWith('#') ? String(h).toLowerCase() : `#${String(h).toLowerCase()}`));
        }
        const descClean = String(llm.description).trim();
        description = descClean.includes('#') ? descClean : `${descClean}\n\n${hashtags.join(' ')}`;
        price = Number(llm.price) > 0 ? Math.round(Number(llm.price) * 100) / 100 : suggestedPrice;
        suggestedCategory = llm.suggested_category || suggestedCategory;
        if (Array.isArray(llm.attributes) && llm.attributes.length) attributes = llm.attributes;
        aiUsed = `${settings.ai_provider}:${settings.ai_model}`;
      }
    } catch (err) {
      aiWarning = err.message;
    }
  }

  return {
    title,
    description,
    hashtags,
    price,
    fast_sale_price: fastSalePrice,
    max_profit_price: maxProfitPrice,
    suggested_category: suggestedCategory,
    attributes,
    ai_used: aiUsed,
    ai_warning: aiWarning,
  };
}

async function testAiConnection(overrideSettings = {}) {
  const current = getSettings();
  const merged = { ...current, ...overrideSettings };
  if (overrideSettings.ai_api_key && overrideSettings.ai_api_key.includes('••••')) {
    merged.ai_api_key = current.ai_api_key;
  }
  if (merged.ai_provider === 'offline') {
    return { ok: true, provider: 'offline', message: 'Offline-Modus (Parser + Interne Preisliste) ist bereit.' };
  }
  if (merged.ai_provider === 'colab_ollama') {
    const baseUrl = String(merged.colab_ollama_url || '').trim().replace(/\/+$/, '');
    if (!baseUrl) {
      return { ok: false, provider: 'colab_ollama', message: 'Keine Colab-Ollama-URL eingetragen (z. B. https://....trycloudflare.com).' };
    }
    const tagsRes = await fetch(`${baseUrl}/api/tags`, { signal: AbortSignal.timeout(10000) }).catch(() => null);
    let availableModels = [];
    if (tagsRes && tagsRes.ok) {
      const tagsData = await tagsRes.json().catch(() => ({}));
      availableModels = (tagsData.models || []).map((m) => m.name);
    }
    const res = await callColabOllamaJson({
      prompt: 'Antworte nur mit {"status":"ok","message":"Verbindung erfolgreich"}',
      settings: merged,
    });
    return {
      ok: true,
      provider: 'colab_ollama',
      model: merged.ai_model || 'gemma3:12b',
      models: availableModels,
      message: `Colab Ollama verbunden (${merged.ai_model || 'gemma3:12b'})${availableModels.length ? ` · Modelle: ${availableModels.slice(0, 3).join(', ')}` : ''}`,
      response: res,
    };
  }
  if (!merged.ai_api_key) {
    return { ok: false, provider: merged.ai_provider, message: 'Kein API-Key hinterlegt.' };
  }
  const res = await callLLMJson({
    prompt: 'Antworte nur mit {"status":"ok","message":"Verbindung erfolgreich"}',
    settings: merged,
  });
  return { ok: true, provider: merged.ai_provider, model: merged.ai_model, response: res };
}

function stripEmojis(text) {
  return String(text || '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}✨▫️✅🫶🚀👕]/gu, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function relistRewriteDescription({ title, brand, category, size, condition, color, originalDescription, images = [] }) {
  const settings = getSettings();
  const cleanOrig = stripEmojis(originalDescription || '');
  const hashtags = buildHashtags(brand || 'vintage', category || 'kleidung', color || '', 14);
  const footer = stripEmojis(
    settings.listing_footer ||
      'Zuverlässiger Versand innerhalb von 24 Stunden. Gerne beantworte ich deine Fragen zu Produkt oder Maßen.'
  );

  // Clean zero-emoji fallback
  let fallbackDesc = cleanOrig;
  if (!fallbackDesc) {
    const details = [
      brand ? `- Marke: ${brand}` : null,
      size ? `- Größe: ${size}` : null,
      color ? `- Farbe: ${color}` : null,
      condition ? `- Zustand: ${condition}` : null,
    ].filter(Boolean);
    fallbackDesc = `${title || `${brand} ${category}`}.\n\nDetails:\n${details.join('\n')}\n\n${footer}\n\n${hashtags.join(' ')}`;
  }

  if (hasActiveAiProvider(settings)) {
    try {
      const prompt = cleanOrig
        ? `Du hilfst beim Vinted-Relisting. Formuliere diese bestehende Artikelbeschreibung NUR MINIMAL um, damit Vinted sie als neues Inserat erkennt.

STRENGE REGELN:
- ABSOLUT KEINE EMOJIS (kein einziges Emoji, keine Sternchen-Symbole, keine bunten Bulletpoints).
- Bleibe so nah wie möglich am Originaltext — ändere nur einzelne Formulierungen oder die Reihenfolge leicht.
- Es muss 100% natürlich und menschlich klingen, NICHT nach KI oder Werbung.
- Behalte alle Fakten (Marke, Größe, Farbe, Zustand, Maße) und passende Hashtags am Ende bei.

Original-Titel: ${title || ''}
Original-Beschreibung:
${cleanOrig}

Antworte ausschließlich als JSON:
{"title": "leicht variierter oder gleicher sauberer Titel ohne Emojis", "description": "minimal umformulierte Beschreibung ohne Emojis inkl. Hashtags"}`
        : `Du schreibst eine natürliche, schlichte Vinted-Artikelbeschreibung für ein Relisting im Stil eines Early-2000s / Vintage-Shops.

STRENGE REGELN:
- ABSOLUT KEINE EMOJIS (kein einziges Emoji, keine Sonder-Symbole).
- Klingt 100% menschlich und sachlich — kein KI-Marketing-Geschwafel.
- Kurz & sauber aufgebaut: 1–2 natürliche Sätze zum Artikel, dann schlichte Details (- Marke, - Größe, - Farbe, - Zustand), dann kurzer Versand-/Fragen-Satz ("${footer}"), dann am Ende 12–15 passende klein geschriebene Hashtags.

Artikeldaten:
- Titel: ${title || ''}
- Marke: ${brand || 'Unbekannt'}
- Kategorie: ${category || 'Kleidung'}
- Größe: ${size || '—'}
- Farbe: ${color || '—'}
- Zustand: ${condition || 'Sehr gut'}

Antworte ausschließlich als JSON:
{"title": "sauberer natürlicher Titel ohne Emojis", "description": "natürliche Beschreibung ohne Emojis inkl. Hashtags"}`;

      const llm = await callLLMJson({ prompt, images: images.slice(0, 2), settings });
      if (llm && llm.description) {
        return {
          title: stripEmojis(llm.title || title || ''),
          description: stripEmojis(llm.description),
          ai_used: `${settings.ai_provider}:${settings.ai_model}`,
        };
      }
    } catch {
      // fall through cleanly to zero-emoji fallback
    }
  }

  return {
    title: stripEmojis(title || ''),
    description: fallbackDesc,
    ai_used: 'offline',
  };
}

async function inspectComfyUi(comfyUrl) {
  const baseUrl = String(comfyUrl || '').trim().replace(/\/+$/, '');
  if (!baseUrl) {
    throw new Error('Keine ComfyUI-URL hinterlegt (z. B. deine Colab-Tunnel-URL https://....trycloudflare.com).');
  }
  const [statsRes, ckptRes] = await Promise.all([
    fetch(`${baseUrl}/system_stats`, { signal: AbortSignal.timeout(10000) }),
    fetch(`${baseUrl}/object_info/CheckpointLoaderSimple`, { signal: AbortSignal.timeout(10000) }).catch(() => null),
  ]);
  if (!statsRes.ok) {
    throw new Error(`ComfyUI nicht erreichbar (HTTP ${statsRes.status}). Läuft deine Colab-Session noch?`);
  }
  const stats = await statsRes.json().catch(() => ({}));
  let checkpoints = [];
  if (ckptRes && ckptRes.ok) {
    const ckptInfo = await ckptRes.json().catch(() => ({}));
    checkpoints = ckptInfo?.CheckpointLoaderSimple?.input?.required?.ckpt_name?.[0] || [];
  }
  const device = stats?.devices?.[0] || {};
  const gpuName = device.name || 'GPU';
  const vramGb = device.vram_total ? `${(device.vram_total / 1024 ** 3).toFixed(1)} GB VRAM` : '';
  return { baseUrl, gpuName, vramGb, checkpoints };
}

async function testComfyUiConnection(overrideSettings = {}) {
  const current = getSettings();
  const merged = { ...current, ...overrideSettings };
  const info = await inspectComfyUi(merged.comfyui_url);
  return {
    ok: true,
    gpu: info.gpuName,
    vram: info.vramGb,
    checkpoints: info.checkpoints,
    message: `ComfyUI live verbunden (${info.gpuName}${info.vramGb ? `, ${info.vramGb}` : ''})${
      info.checkpoints.length ? ` · Modell: ${info.checkpoints[0]}` : ' · Warnung: kein Checkpoint gefunden'
    }`,
  };
}

async function generateWithComfyUi({ srcImg, prompt, settings }) {
  const info = await inspectComfyUi(settings.comfyui_url);
  const ckptName =
    (settings.comfyui_checkpoint && info.checkpoints.includes(settings.comfyui_checkpoint)
      ? settings.comfyui_checkpoint
      : info.checkpoints.find((c) => /flux/i.test(c)) || info.checkpoints[0]) || '';
  if (!ckptName) {
    throw new Error('In ComfyUI auf Colab ist kein Checkpoint geladen (z. B. flux1-schnell-fp8.safetensors).');
  }

  // 1. Upload source garment photo to ComfyUI
  const ext = srcImg.mimeType.includes('png') ? 'png' : srcImg.mimeType.includes('webp') ? 'webp' : 'jpg';
  const uploadName = `resellos_${Date.now()}.${ext}`;
  const imgBuf = Buffer.from(srcImg.data, 'base64');
  const form = new FormData();
  form.append('image', new Blob([imgBuf], { type: srcImg.mimeType }), uploadName);
  form.append('type', 'input');
  form.append('overwrite', 'true');

  const upRes = await fetch(`${info.baseUrl}/upload/image`, {
    method: 'POST',
    body: form,
    signal: AbortSignal.timeout(30000),
  });
  if (!upRes.ok) {
    const errText = await upRes.text().catch(() => '');
    throw new Error(`ComfyUI Bild-Upload fehlgeschlagen (${upRes.status}): ${errText.slice(0, 180)}`);
  }
  const upData = await upRes.json();
  const inputFilename = upData.name || uploadName;

  // 2. Build API workflow automatically (FLUX.1 Schnell FP8 or SDXL/SD checkpoint)
  const isFlux = /flux/i.test(ckptName);
  const denoise = Math.min(0.95, Math.max(0.25, Number(settings.comfyui_denoise) || 0.62));
  const seed = Math.floor(Math.random() * 2_000_000_000);
  const workflow = {
    '1': {
      class_type: 'CheckpointLoaderSimple',
      inputs: { ckpt_name: ckptName },
    },
    '2': {
      class_type: 'CLIPTextEncode',
      inputs: { text: prompt, clip: ['1', 1] },
    },
    '3': {
      class_type: 'CLIPTextEncode',
      inputs: {
        text: isFlux
          ? ''
          : 'blurry, low quality, distorted logo, watermark, text overlay, mannequin, person wearing, bad anatomy',
        clip: ['1', 1],
      },
    },
    '4': {
      class_type: 'LoadImage',
      inputs: { image: inputFilename },
    },
    '5': {
      class_type: 'ImageScale',
      inputs: {
        image: ['4', 0],
        upscale_method: 'lanczos',
        width: 768,
        height: 1024,
        crop: 'center',
      },
    },
    '6': {
      class_type: 'VAEEncode',
      inputs: { pixels: ['5', 0], vae: ['1', 2] },
    },
    '7': {
      class_type: 'KSampler',
      inputs: {
        seed,
        steps: isFlux ? 4 : 24,
        cfg: isFlux ? 1.0 : 6.5,
        sampler_name: isFlux ? 'euler' : 'dpmpp_2m',
        scheduler: isFlux ? 'simple' : 'karras',
        denoise,
        model: ['1', 0],
        positive: ['2', 0],
        negative: ['3', 0],
        latent_image: ['6', 0],
      },
    },
    '8': {
      class_type: 'VAEDecode',
      inputs: { samples: ['7', 0], vae: ['1', 2] },
    },
    '9': {
      class_type: 'SaveImage',
      inputs: { filename_prefix: 'resellos_studio', images: ['8', 0] },
    },
  };

  // 3. Queue prompt
  const queueRes = await fetch(`${info.baseUrl}/prompt`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: workflow, client_id: `resellos-${Date.now()}` }),
    signal: AbortSignal.timeout(20000),
  });
  if (!queueRes.ok) {
    const errText = await queueRes.text().catch(() => '');
    throw new Error(`ComfyUI Prompt abgelehnt (${queueRes.status}): ${errText.slice(0, 220)}`);
  }
  const queueData = await queueRes.json();
  const promptId = queueData.prompt_id;
  if (!promptId) throw new Error('ComfyUI hat keine prompt_id zurückgegeben.');

  // 4. Poll history until image is rendered (max ~150s)
  const deadline = Date.now() + 150_000;
  let outputImage = null;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 1200));
    const histRes = await fetch(`${info.baseUrl}/history/${encodeURIComponent(promptId)}`, {
      signal: AbortSignal.timeout(10000),
    }).catch(() => null);
    if (!histRes || !histRes.ok) continue;
    const hist = await histRes.json().catch(() => ({}));
    const entry = hist[promptId];
    if (!entry) continue;
    if (entry.status?.status_str === 'error') {
      throw new Error('ComfyUI-Ausführung fehlgeschlagen (prüfe die Colab-Logs).');
    }
    const outputs = entry.outputs || {};
    for (const nodeOut of Object.values(outputs)) {
      if (Array.isArray(nodeOut?.images) && nodeOut.images.length > 0) {
        outputImage = nodeOut.images[0];
        break;
      }
    }
    if (outputImage) break;
  }

  if (!outputImage) {
    throw new Error('ComfyUI Timeout (150 Sek.) – prüfe, ob die Colab-GPU noch verbunden ist.');
  }

  // 5. Download rendered PNG from ComfyUI /view
  const viewUrl = `${info.baseUrl}/view?filename=${encodeURIComponent(outputImage.filename)}&subfolder=${encodeURIComponent(
    outputImage.subfolder || ''
  )}&type=${encodeURIComponent(outputImage.type || 'output')}`;
  const imgRes = await fetch(viewUrl, { signal: AbortSignal.timeout(30000) });
  if (!imgRes.ok) throw new Error(`ComfyUI Bild-Download fehlgeschlagen (HTTP ${imgRes.status}).`);
  const outBuf = Buffer.from(await imgRes.arrayBuffer());
  const mime = (imgRes.headers.get('content-type') || 'image/png').split(';')[0].trim();
  return {
    dataUrl: `data:${mime};base64,${outBuf.toString('base64')}`,
    model_used: `comfyui:${ckptName}`,
  };
}

async function generateWithGeminiImage({ srcImg, prompt, apiKey }) {
  if (!apiKey) {
    throw new Error('Für Google Gemini Bildgenerierung wird dein kostenloser Google AI Studio API-Key benötigt.');
  }
  const models = [
    'gemini-3.1-flash-image-preview',
    'gemini-3-pro-image-preview',
    'gemini-2.5-flash-image',
    'gemini-2.0-flash-exp-image-generation',
  ];
  let lastErr = null;
  for (const model of models) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: prompt },
                { inline_data: { mime_type: srcImg.mimeType, data: srcImg.data } },
              ],
            },
          ],
          generationConfig: {
            responseModalities: ['IMAGE', 'TEXT'],
          },
        }),
        signal: AbortSignal.timeout(60000),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error?.message || `Gemini Image HTTP ${res.status}`);
      }
      const parts = data?.candidates?.[0]?.content?.parts || [];
      const imgPart = parts.find((p) => p?.inlineData?.data || p?.inline_data?.data);
      const inline = imgPart?.inlineData || imgPart?.inline_data;
      if (inline?.data) {
        const mime = inline.mimeType || inline.mime_type || 'image/png';
        return { dataUrl: `data:${mime};base64,${inline.data}`, model_used: `gemini:${model}` };
      }
      throw new Error(`Modell ${model} hat kein Bild zurückgegeben`);
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error('Google Gemini Studio-Foto konnte nicht generiert werden');
}

async function generateStudioFlatlayPhoto({ image, title = '', style = 'early_2000s_concrete', settings }) {
  const apiKey = settings.ai_api_key || '';
  const imageProvider = settings.image_provider || (settings.comfyui_url ? 'comfyui' : settings.ai_provider || 'comfyui');
  const inlineImages = await loadImagesAsInlineData([image]);
  if (inlineImages.length === 0) {
    throw new Error('Kein gültiges Ausgangsfoto gefunden — lade zuerst ein Foto deines Artikels hoch.');
  }
  const srcImg = inlineImages[0];

  const stylePrompts = {
    early_2000s_concrete:
      'Create a photorealistic 3:4 vertical top-down overhead flatlay product photograph of THIS EXACT garment laid out naturally and relaxed on a consistent raw medium-grey weathered concrete floor (exact same textured grey concrete surface and soft overcast natural daylight across a cohesive vintage archive grid). Keep the garment 100% identical to the input photo: exact same fabric color, fading, stitching, logo/embroidery/print, zipper/drawstrings, cuffs, and proportions. Arrange the garment with a super natural, authentic relaxed flatlay drape, soft organic folds, and slightly curved relaxed sleeves (never stiff or artificially rigid). IMPORTANT COMPOSITION RULE: Along the bottom edge directly BELOW the garment bottom hem, place the top waistband portion of vintage medium-dark faded blue denim jeans — leave a small 1 to 2 cm strip of concrete visible between the garment hem and the jeans waistband, and NEVER let the jeans overlap or cover ANY part of the garment! Keep the exact same signature early-2000s accessories consistently positioned: a brown leather wallet tucked slightly into the left jeans pocket, a vintage silver wristwatch on the right jeans pocket, and tangled white wired Apple EarPods resting loosely across the jeans waistband with the two white earbuds and thin white cord draped slightly UP onto the very bottom hem/pocket area of the sweater/hoodie. Crisp natural iPhone overhead daylight photo, authentic Vinted Early-2000s Archive look. No text overlays, no watermarks, no borders.',
    clean_concrete:
      'Create a photorealistic 3:4 vertical top-down overhead flatlay product photograph of THIS EXACT garment laid neatly centered on a raw weathered grey concrete floor. Keep the garment 100% identical to the input photo: exact same fabric color, fading, stitching, logo/embroidery/print, details, and proportions. Lay the sleeves neatly relaxed with natural folds and soft overcast daylight shadows. Clean minimalist flatlay with NO props, NO jeans, NO text overlays, NO watermarks.',
    bright_studio:
      'Create a photorealistic 3:4 vertical top-down overhead flatlay product photograph of THIS EXACT garment laid neatly centered on a clean warm off-white matte studio background. Keep the garment 100% identical to the input photo: exact same color, logo/print, stitching, fabric texture, and proportions. Soft even studio lighting with gentle natural shadows. No props, no text overlays, no watermarks.',
  };

  const prompt = `${stylePrompts[style] || stylePrompts.early_2000s_concrete}${
    title ? ` Garment reference: ${title}.` : ''
  }`;

  let effectiveProvider = imageProvider;

  if (effectiveProvider === 'comfyui') {
    const hasComfyUrl = Boolean(String(settings.comfyui_url || '').trim());
    if (hasComfyUrl) {
      try {
        return await generateWithComfyUi({ srcImg, prompt, settings });
      } catch (comfyErr) {
        // Wenn Colab gerade aus / nicht erreichbar ist, sauber auf bestehenden API-Provider zurückfallen
        const canFallback =
          Boolean(apiKey) && (settings.ai_provider === 'openrouter' || settings.ai_provider === 'gemini');
        if (!canFallback) throw comfyErr;
        effectiveProvider = settings.ai_provider;
      }
    } else if (apiKey && (settings.ai_provider === 'openrouter' || settings.ai_provider === 'gemini')) {
      effectiveProvider = settings.ai_provider;
    } else {
      throw new Error('Keine ComfyUI-URL hinterlegt — starte erst deine Colab-GPU oder wähle einen anderen Bild-Provider.');
    }
  }

  if (effectiveProvider === 'gemini') {
    return await generateWithGeminiImage({ srcImg, prompt, apiKey });
  }

  if (effectiveProvider === 'openrouter') {
    if (!apiKey) throw new Error('Bitte hinterlege zuerst deinen OpenRouter-API-Key in den Einstellungen.');
    const models = ['google/gemini-nano-banana-3', 'google/gemini-3-pro-image', 'google/gemini-3.1-flash-image'];
    let lastErr = null;
    for (const model of models) {
      try {
        const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
            'HTTP-Referer': process.env.APP_ORIGIN || 'http://localhost:3847',
            'X-Title': 'ResellOS Studio Photo',
          },
          body: JSON.stringify({
            model,
            modalities: ['image', 'text'],
            messages: [
              {
                role: 'user',
                content: [
                  { type: 'text', text: prompt },
                  { type: 'image_url', image_url: { url: `data:${srcImg.mimeType};base64,${srcImg.data}` } },
                ],
              },
            ],
          }),
          signal: AbortSignal.timeout(60000),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error?.message || `OpenRouter HTTP ${res.status}`);
        }
        const msg = data?.choices?.[0]?.message || {};
        // OpenRouter returns generated images in message.images[0].image_url.url (data URI) or multipart content
        let dataUrl = msg?.images?.[0]?.image_url?.url || msg?.images?.[0]?.url || null;
        if (!dataUrl && Array.isArray(msg.content)) {
          const imgPart = msg.content.find((p) => p?.type === 'image_url' && p?.image_url?.url);
          if (imgPart) dataUrl = imgPart.image_url.url;
        }
        if (dataUrl && dataUrl.startsWith('data:image/')) {
          return { dataUrl, model_used: model };
        }
        throw new Error(`Modell ${model} hat kein Bild zurückgegeben`);
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr || new Error('Studio-Foto konnte nicht generiert werden');
  }

  throw new Error('Bitte wähle in den Einstellungen einen Bild-Provider (ComfyUI auf Colab GPU oder Google Gemini).');
}

module.exports = {
  extractAttributes,
  lookupMarketData,
  runBuyAdvisor,
  generateListing,
  generateStudioFlatlayPhoto,
  relistRewriteDescription,
  testAiConnection,
  testComfyUiConnection,
};
