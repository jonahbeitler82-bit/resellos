import React, { useEffect, useMemo, useState } from 'react';
import {
  FileSpreadsheet,
  Download,
  Plus,
  Trash2,
  Receipt,
  Upload,
  ExternalLink,
  Database,
  Search,
  Package,
  ArrowRight,
} from 'lucide-react';
import { api, fileToBase64, formatDateDe, formatEur } from '../api';
import type { DashboardData, InventoryItem, ReceiptRecord } from '../types';

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  purchased: { label: 'Purchased', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
  arrived: { label: 'Arrived', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
  listed: { label: 'Listed', cls: 'bg-purple-500/15 text-purple-300 border-purple-500/30' },
  sold: { label: 'Sold', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
};

export const AccountingPage: React.FC = () => {
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [receipts, setReceipts] = useState<ReceiptRecord[]>([]);
  const [exportDays, setExportDays] = useState('all');
  const [exportStatus, setExportStatus] = useState('all');
  const [ledgerFilter, setLedgerFilter] = useState<'all' | 'sold' | 'open'>('all');
  const [ledgerSearch, setLedgerSearch] = useState('');

  const [form, setForm] = useState({
    title: '',
    type: 'expense' as 'expense' | 'purchase' | 'sale',
    amount: '',
    date: new Date().toISOString().slice(0, 10),
    vendor: '',
    notes: '',
    file_data: '',
    file_name: '',
  });

  const load = async () => {
    const [d, inv, r] = await Promise.all([api.dashboard(), api.getInventory(), api.getReceipts()]);
    setDashboard(d);
    setItems(inv);
    setReceipts(r);
  };

  useEffect(() => {
    load();
  }, []);

  const ledgerItems = useMemo(() => {
    const q = ledgerSearch.trim().toLowerCase();
    return items
      .filter((it) => {
        if (ledgerFilter === 'sold' && it.status !== 'sold') return false;
        if (ledgerFilter === 'open' && it.status === 'sold') return false;
        if (q) {
          return (
            it.title.toLowerCase().includes(q) ||
            (it.brand || '').toLowerCase().includes(q) ||
            (it.sku || '').toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => {
        const da = a.sale_date || a.purchase_date || a.created_at || '';
        const db = b.sale_date || b.purchase_date || b.created_at || '';
        return db.localeCompare(da);
      });
  }, [items, ledgerFilter, ledgerSearch]);

  const ledgerTotals = useMemo(() => {
    const totalEk = ledgerItems.reduce((s, i) => s + (Number(i.total_cost) || 0), 0);
    const soldOnly = ledgerItems.filter((i) => i.status === 'sold');
    const totalVk = soldOnly.reduce((s, i) => s + (Number(i.sale_price) || 0), 0);
    const realizedProfit = soldOnly.reduce((s, i) => s + (Number(i.margin_eur) || 0), 0);
    return { totalEk, totalVk, realizedProfit, soldCount: soldOnly.length };
  }, [ledgerItems]);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const data = await fileToBase64(file);
    setForm((p) => ({ ...p, file_data: data, file_name: file.name }));
  };

  const handleAddReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    await api.createReceipt({
      ...form,
      amount: Number(form.amount) || 0,
    });
    setForm({
      title: '',
      type: 'expense',
      amount: '',
      date: new Date().toISOString().slice(0, 10),
      vendor: '',
      notes: '',
      file_data: '',
      file_name: '',
    });
    await load();
  };

  const handleDelete = async (id: string) => {
    await api.deleteReceipt(id);
    await load();
  };

  const kpi = dashboard?.kpis.all;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Buchhaltung &amp; Exporte</h1>
        <p className="mt-1 text-sm" style={{ color: 'var(--vs-text-muted)' }}>
          Alle Ein- &amp; Verkäufe pro Artikel mit Vinted-Fee, Versand &amp; Gewinn, plus Excel-/CSV-Exporte und Belege.
        </p>
      </div>

      {/* Overview Stats */}
      {kpi && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="Gesamteinnahmen" value={formatEur(kpi.income)} sub={`${kpi.sales_count} Verkäufe`} accent="text-emerald-400" />
          <StatCard label="Wareneinkauf + Fee + Versand" value={formatEur(kpi.expenses - kpi.extra_expenses)} sub={`${kpi.purchases_count} Einkäufe`} accent="text-amber-400" />
          <StatCard label="Belege & Zusatzkosten" value={formatEur(kpi.extra_expenses)} sub={`${receipts.length} Belege`} accent="text-orange-400" />
          <StatCard
            label="Cashflow (Einnahmen − Ausgaben)"
            value={formatEur(kpi.profit)}
            sub={`Realisierter Gewinn (Sold): ${formatEur(dashboard?.margin_summary.total_profit_all ?? 0)}`}
            accent={kpi.profit >= 0 ? 'text-emerald-400' : 'text-red-400'}
          />
        </div>
      )}

      {/* Artikel-Buchhaltung: Gekauft für -> Verkauft für -> Gewinn */}
      <div className="vs-card p-4 sm:p-6 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold">
              <Package className="h-5 w-5 text-emerald-400" />
              <span>Artikel-Buchungsliste (Einkauf → Verkauf → Gewinn)</span>
            </h2>
            <p className="mt-0.5 text-xs" style={{ color: 'var(--vs-text-muted)' }}>
              {ledgerItems.length} Artikel · Gesamt-EK {formatEur(ledgerTotals.totalEk)} · Einnahmen (Sold) {formatEur(ledgerTotals.totalVk)} · Realisierter Gewinn{' '}
              <strong className={ledgerTotals.realizedProfit >= 0 ? 'text-emerald-400' : 'text-red-400'}>
                {formatEur(ledgerTotals.realizedProfit)}
              </strong>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                ['all', `Alle (${items.length})`],
                ['sold', `Verkauft (${items.filter((i) => i.status === 'sold').length})`],
                ['open', `Offen (${items.filter((i) => i.status !== 'sold').length})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setLedgerFilter(key)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  ledgerFilter === key
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                    : 'border border-transparent hover:bg-white/5'
                }`}
                style={ledgerFilter === key ? undefined : { color: 'var(--vs-text-muted)' }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={ledgerSearch}
            onChange={(e) => setLedgerSearch(e.target.value)}
            placeholder="Artikel, Marke oder SKU filtern..."
            className="vs-input pl-9"
          />
        </div>

        {ledgerItems.length === 0 ? (
          <div className="py-10 text-center text-sm" style={{ color: 'var(--vs-text-muted)' }}>
            Keine Artikel für diesen Filter gefunden.
          </div>
        ) : (
          <div className="space-y-2.5">
            {ledgerItems.map((it) => {
              const badge = STATUS_BADGE[it.status] || STATUS_BADGE.purchased;
              const fee = Number(it.vinted_fee || 0);
              const ship = Number(it.shipping_cost || 0);
              const isSold = it.status === 'sold';
              const profit = isSold ? Number(it.margin_eur ?? 0) : null;

              return (
                <div
                  key={it.id}
                  className="vs-card-muted flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  {/* Left: Photo + Title */}
                  <div className="flex min-w-0 items-center gap-3">
                    {it.images?.[0] ? (
                      <img
                        src={it.images[0]}
                        alt={it.title}
                        className="h-12 w-12 shrink-0 rounded-lg object-cover border border-white/10"
                      />
                    ) : (
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-slate-800/80 text-slate-500">
                        <Package className="h-5 w-5" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-sm font-semibold">{it.title}</span>
                        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}>
                          {badge.label}
                        </span>
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]" style={{ color: 'var(--vs-text-muted)' }}>
                        {it.brand && <span>{it.brand}</span>}
                        {it.size && <span>· Gr. {it.size}</span>}
                        {it.purchase_date && <span>· Kauf: {formatDateDe(it.purchase_date)}</span>}
                        {it.sale_date && <span>· Verkauf: {formatDateDe(it.sale_date)}</span>}
                      </div>
                    </div>
                  </div>

                  {/* Right: Purchase -> Sale -> Profit */}
                  <div className="flex flex-wrap items-center justify-between gap-3 sm:justify-end sm:gap-5 border-t border-white/5 pt-2.5 sm:border-t-0 sm:pt-0">
                    <div className="text-left sm:text-right">
                      <div className="text-[10px] font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>
                        Gekauft (Gesamt-EK)
                      </div>
                      <div className="text-sm font-bold text-amber-300">{formatEur(it.total_cost)}</div>
                      {(fee > 0 || ship > 0) && (
                        <div className="text-[10px]" style={{ color: 'var(--vs-text-muted)' }}>
                          {formatEur(it.purchase_price)}
                          {fee > 0 ? ` + ${formatEur(fee)} Fee` : ''}
                          {ship > 0 ? ` + ${formatEur(ship)} Vers.` : ''}
                        </div>
                      )}
                    </div>

                    <ArrowRight className="hidden h-4 w-4 shrink-0 text-slate-500 sm:block" />

                    <div className="text-left sm:text-right">
                      <div className="text-[10px] font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>
                        {isSold ? 'Verkauft für' : 'Listenpreis'}
                      </div>
                      {isSold ? (
                        <div className="text-sm font-bold text-emerald-400">{formatEur(it.sale_price ?? 0)}</div>
                      ) : (
                        <div className="text-sm font-semibold" style={{ color: 'var(--vs-text-muted)' }}>
                          {it.listing_price ? formatEur(it.listing_price) : 'Noch offen'}
                        </div>
                      )}
                    </div>

                    <div className="min-w-[82px] text-right">
                      <div className="text-[10px] font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>
                        Gewinn
                      </div>
                      {profit !== null ? (
                        <div className={`text-sm font-bold ${profit >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                          {profit >= 0 ? '+' : ''}
                          {formatEur(profit)}
                          {it.margin_pct !== null && (
                            <span className="ml-1 text-[10px] font-semibold opacity-80">({it.margin_pct}%)</span>
                          )}
                        </div>
                      ) : (
                        <div className="text-xs font-medium" style={{ color: 'var(--vs-text-muted)' }}>
                          im Bestand
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Pro Export Center */}
      <div className="vs-card p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="h-5 w-5 text-emerald-400" />
              <h2 className="text-base font-bold">Excel &amp; CSV Export-Center (Pro)</h2>
            </div>
            <p className="mt-1 text-xs" style={{ color: 'var(--vs-text-muted)' }}>
              Excel-Export enthält 4 fertige Tabellenblätter: Übersicht/GuV, Verkäufe &amp; Margen (inkl. Vinted-Fee), Inventar und Belege.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select value={exportDays} onChange={(e) => setExportDays(e.target.value)} className="vs-input w-auto">
              <option value="all">Zeitraum: Gesamt</option>
              <option value="30">Letzte 30 Tage</option>
              <option value="90">Letzte 90 Tage</option>
              <option value="365">Letzte 365 Tage</option>
            </select>
            <select value={exportStatus} onChange={(e) => setExportStatus(e.target.value)} className="vs-input w-auto">
              <option value="all">CSV Status: Alle</option>
              <option value="purchased">Nur Purchased</option>
              <option value="arrived">Nur Arrived</option>
              <option value="listed">Nur Listed</option>
              <option value="sold">Nur Sold</option>
            </select>
            <a
              href={`/api/exports/excel?days=${exportDays}`}
              className="vs-btn-primary inline-flex items-center gap-2 px-4 py-2.5 text-sm"
              style={{ textDecoration: 'none' }}
            >
              <Download className="h-4 w-4" />
              <span>Excel (.xlsx)</span>
            </a>
            <a
              href={`/api/exports/csv?status=${exportStatus}&days=${exportDays}`}
              className="vs-btn-secondary inline-flex items-center gap-2 px-4 py-2.5 text-sm"
              style={{ textDecoration: 'none' }}
            >
              <Download className="h-4 w-4 text-emerald-400" />
              <span>CSV-Export</span>
            </a>
            <a
              href="/api/exports/backup"
              className="vs-btn-secondary inline-flex items-center gap-2 px-3.5 py-2.5 text-sm"
              style={{ textDecoration: 'none' }}
            >
              <Database className="h-4 w-4 text-purple-400" />
              <span>Backup (.json)</span>
            </a>
          </div>
        </div>
      </div>

      {/* Receipts & Invoices Manager */}
      <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
        <form onSubmit={handleAddReceipt} className="vs-card h-fit space-y-3.5 p-5">
          <h2 className="flex items-center gap-2 text-base font-bold">
            <Plus className="h-4 w-4 text-emerald-400" /> Beleg / Ausgabe erfassen
          </h2>

          <div>
            <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>Bezeichnung *</label>
            <input
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="z. B. Versandtaschen, Klebeband, Flohmarkt-Quittung"
              className="vs-input"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>Typ</label>
              <select
                value={form.type}
                onChange={(e) => setForm({ ...form, type: e.target.value as 'expense' | 'purchase' | 'sale' })}
                className="vs-input"
              >
                <option value="expense">Betriebsausgabe</option>
                <option value="purchase">Einkaufsbeleg</option>
                <option value="sale">Verkaufsbeleg</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>Betrag (€) *</label>
              <input
                required
                type="number"
                step="0.01"
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
                placeholder="11,99"
                className="vs-input"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>Datum</label>
              <input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className="vs-input" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>Anbieter / Shop</label>
              <input value={form.vendor} onChange={(e) => setForm({ ...form, vendor: e.target.value })} placeholder="Amazon, DHL..." className="vs-input" />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>Beleg-Datei (Foto oder PDF)</label>
            <label className="vs-input flex cursor-pointer items-center justify-between text-xs">
              <span className="truncate">{form.file_name || 'Datei auswählen...'}</span>
              <Upload className="h-4 w-4 text-emerald-400" />
              <input type="file" accept="image/*,application/pdf" onChange={handleFile} className="hidden" />
            </label>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>Notiz</label>
            <textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="vs-input" />
          </div>

          <button type="submit" className="vs-btn-primary w-full py-2.5 text-sm">
            Beleg speichern
          </button>
        </form>

        {/* Receipts List */}
        <div className="vs-card p-5">
          <h2 className="mb-4 flex items-center gap-2 text-base font-bold">
            <Receipt className="h-4 w-4 text-emerald-400" /> Gespeicherte Belege &amp; Rechnungen ({receipts.length})
          </h2>
          {receipts.length === 0 ? (
            <div className="py-12 text-center text-sm" style={{ color: 'var(--vs-text-muted)' }}>
              Noch keine Belege erfasst.
            </div>
          ) : (
            <div className="space-y-2.5">
              {receipts.map((r) => (
                <div key={r.id} className="vs-card-muted flex items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-semibold">{r.title}</span>
                      <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                        {r.type === 'expense' ? 'Ausgabe' : r.type === 'purchase' ? 'Einkauf' : 'Verkauf'}
                      </span>
                    </div>
                    <div className="mt-0.5 text-xs" style={{ color: 'var(--vs-text-muted)' }}>
                      {formatDateDe(r.date)} {r.vendor ? `· ${r.vendor}` : ''} {r.notes ? `· ${r.notes}` : ''}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <span className="text-sm font-bold">{formatEur(r.amount)}</span>
                    {r.file_url && (
                      <a
                        href={r.file_url}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded p-1.5 text-emerald-400 hover:bg-emerald-500/10"
                        title="Beleg öffnen"
                      >
                        <ExternalLink className="h-4 w-4" />
                      </a>
                    )}
                    <button onClick={() => handleDelete(r.id)} className="rounded p-1.5 text-red-400 hover:bg-red-500/10">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const StatCard: React.FC<{ label: string; value: string; sub: string; accent: string }> = ({
  label,
  value,
  sub,
  accent,
}) => (
  <div className="vs-card p-5">
    <div className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--vs-text-muted)' }}>
      {label}
    </div>
    <div className={`mt-2 text-2xl font-bold ${accent}`}>{value}</div>
    <div className="mt-1 text-xs" style={{ color: 'var(--vs-text-muted)' }}>
      {sub}
    </div>
  </div>
);
