const XLSX = require('xlsx');
const { db, getSettings } = require('./db');

function escapeCsvCell(val, delimiter) {
  if (val === null || val === undefined) return '';
  const str = String(val);
  if (str.includes(delimiter) || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function formatDeNum(n) {
  if (n === null || n === undefined || n === '') return '';
  return Number(n).toFixed(2).replace('.', ',');
}

function filterByDays(items, days, dateField) {
  if (!days || days === 'all') return items;
  const numDays = Number(days);
  if (!numDays || Number.isNaN(numDays)) return items;
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - numDays);
  const cutoffStr = cutoff.toISOString().slice(0, 10);
  return items.filter((it) => {
    const d = it[dateField] || it.created_at?.slice(0, 10) || '';
    return d >= cutoffStr;
  });
}

function generateCsv({ status = 'all', days = 'all' } = {}) {
  const settings = getSettings();
  const delimiter = settings.csv_delimiter || ';';

  let items = db.prepare('SELECT * FROM inventory_items ORDER BY created_at DESC').all();
  if (status && status !== 'all') {
    items = items.filter((i) => i.status === status);
  }
  items = filterByDays(items, days, status === 'sold' ? 'sale_date' : 'purchase_date');

  const headers = [
    'ID', 'SKU', 'Titel', 'Marke', 'Kategorie', 'Größe', 'Zustand', 'Farbe',
    'Status', 'Einkaufsdatum', 'Verkaufsdatum', 'Artikelpreis EK (€)',
    'Vinted-Fee (€)', 'Versand EK (€)', 'Gesamtkosten EK (€)', 'Listenpreis (€)',
    'Verkaufspreis VK (€)', 'Marge (€)', 'Marge (%)', 'Vinted URL', 'Notizen',
  ];

  const lines = [headers.map((h) => escapeCsvCell(h, delimiter)).join(delimiter)];
  for (const it of items) {
    const row = [
      it.id,
      it.sku || '',
      it.title,
      it.brand,
      it.category,
      it.size,
      it.condition,
      it.color,
      it.status,
      it.purchase_date || '',
      it.sale_date || '',
      formatDeNum(it.purchase_price),
      formatDeNum(it.vinted_fee || 0),
      formatDeNum(it.shipping_cost),
      formatDeNum(it.total_cost),
      formatDeNum(it.listing_price),
      formatDeNum(it.sale_price),
      formatDeNum(it.margin_eur),
      it.margin_pct !== null && it.margin_pct !== undefined ? `${formatDeNum(it.margin_pct)}%` : '',
      it.vinted_url || '',
      it.notes || '',
    ];
    lines.push(row.map((cell) => escapeCsvCell(cell, delimiter)).join(delimiter));
  }

  return '\uFEFF' + lines.join('\r\n');
}

function generateExcelBuffer({ days = 'all' } = {}) {
  let items = db.prepare('SELECT * FROM inventory_items ORDER BY created_at DESC').all();
  let receipts = db.prepare('SELECT * FROM receipts ORDER BY date DESC').all();

  if (days && days !== 'all') {
    items = filterByDays(items, days, 'purchase_date');
    receipts = filterByDays(receipts, days, 'date');
  }

  const sold = items.filter((i) => i.status === 'sold');
  const stock = items.filter((i) => i.status !== 'sold');

  const totalRevenue = sold.reduce((s, i) => s + (Number(i.sale_price) || 0), 0);
  const totalPurchaseCost = items.reduce((s, i) => s + (Number(i.total_cost) || 0), 0);
  const totalExtraExpenses = receipts
    .filter((r) => r.type === 'expense')
    .reduce((s, r) => s + (Number(r.amount) || 0), 0);
  const totalProfit = totalRevenue - totalPurchaseCost - totalExtraExpenses;
  const stockValue = stock.reduce((s, i) => s + (Number(i.listing_price || i.total_cost) || 0), 0);
  const linkedSold = sold.filter((i) => Number(i.total_cost) > 0);
  const avgMargin = linkedSold.length
    ? linkedSold.reduce((s, i) => s + (Number(i.margin_eur) || 0), 0) / linkedSold.length
    : 0;

  const wb = XLSX.utils.book_new();

  // Sheet 1: Übersicht
  const summaryRows = [
    ['ResellOS — Buchhaltung & Reselling Übersicht'],
    ['Exportiert am', new Date().toLocaleString('de-DE')],
    ['Zeitraum', days === 'all' ? 'Gesamt' : `Letzte ${days} Tage`],
    [],
    ['Kennzahl', 'Wert'],
    ['Einnahmen (Verkäufe)', Number(totalRevenue.toFixed(2))],
    ['Ausgaben (Wareneinkauf + Versand)', Number(totalPurchaseCost.toFixed(2))],
    ['Sonstige Betriebsausgaben (Belege)', Number(totalExtraExpenses.toFixed(2))],
    ['Gewinn (Einnahmen - Ausgaben)', Number(totalProfit.toFixed(2))],
    ['Anzahl Verkäufe', sold.length],
    ['Anzahl Bestand / Einkäufe', stock.length],
    ['Geschätzter Lagerwert (Listenpreis)', Number(stockValue.toFixed(2))],
    ['Ø Marge pro verknüpftem Verkauf (€)', Number(avgMargin.toFixed(2))],
  ];
  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  wsSummary['!cols'] = [{ wch: 38 }, { wch: 22 }];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Übersicht');

  // Sheet 2: Verkäufe
  const salesRows = sold.map((i) => ({
    SKU: i.sku || '',
    Titel: i.title,
    Marke: i.brand,
    Kategorie: i.category,
    Größe: i.size,
    Einkaufsdatum: i.purchase_date || '',
    Verkaufsdatum: i.sale_date || '',
    'Artikelpreis EK (€)': Number(i.purchase_price || 0),
    'Vinted-Fee (€)': Number(i.vinted_fee || 0),
    'Versand EK (€)': Number(i.shipping_cost || 0),
    'EK Gesamt (€)': Number(i.total_cost || 0),
    'Verkaufspreis (€)': Number(i.sale_price || 0),
    'Marge (€)': Number(i.margin_eur || 0),
    'Marge (%)': Number(i.margin_pct || 0),
    'Vinted URL': i.vinted_sale_url || i.vinted_url || '',
    Notizen: i.notes || '',
  }));
  const wsSales = XLSX.utils.json_to_sheet(salesRows.length ? salesRows : [{ Hinweis: 'Noch keine Verkäufe im Zeitraum' }]);
  XLSX.utils.book_append_sheet(wb, wsSales, 'Verkäufe');

  // Sheet 3: Inventar & Einkäufe
  const stockRows = items.map((i) => ({
    SKU: i.sku || '',
    Status: i.status,
    Titel: i.title,
    Marke: i.brand,
    Kategorie: i.category,
    Größe: i.size,
    Zustand: i.condition,
    Farbe: i.color,
    Einkaufsdatum: i.purchase_date || '',
    'Artikelpreis EK (€)': Number(i.purchase_price || 0),
    'Vinted-Fee (€)': Number(i.vinted_fee || 0),
    'Versand EK (€)': Number(i.shipping_cost || 0),
    'Gesamtkosten (€)': Number(i.total_cost || 0),
    'Listenpreis (€)': i.listing_price !== null ? Number(i.listing_price) : '',
    'Vinted URL': i.vinted_url || '',
  }));
  const wsStock = XLSX.utils.json_to_sheet(stockRows.length ? stockRows : [{ Hinweis: 'Keine Inventar-Einträge' }]);
  XLSX.utils.book_append_sheet(wb, wsStock, 'Inventar');

  // Sheet 4: Belege & Ausgaben
  const receiptRows = receipts.map((r) => ({
    Datum: r.date,
    Typ: r.type,
    Titel: r.title,
    Anbieter: r.vendor,
    'Betrag (€)': Number(r.amount || 0),
    Datei: r.file_name || '',
    Notizen: r.notes || '',
  }));
  const wsReceipts = XLSX.utils.json_to_sheet(receiptRows.length ? receiptRows : [{ Hinweis: 'Keine Belege erfasst' }]);
  XLSX.utils.book_append_sheet(wb, wsReceipts, 'Belege');

  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

module.exports = {
  generateCsv,
  generateExcelBuffer,
};
