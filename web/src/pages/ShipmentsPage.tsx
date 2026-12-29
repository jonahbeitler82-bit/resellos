import React, { useEffect, useMemo, useState } from 'react';
import {
  Truck,
  Plus,
  RefreshCw,
  ExternalLink,
  Check,
  RotateCcw,
  Trash2,
  Clock,
  Package,
  PackageCheck,
  Wallet,
  ShoppingBag,
  ArrowUpRight,
  X,
} from 'lucide-react';
import { api, formatEur } from '../api';
import type { ShipmentRecord } from '../types';

const CARRIERS = [
  { id: 'DHL', label: 'DHL (Live-Tracking)' },
  { id: '17TRACK', label: '17TRACK (Basetao / China Haul)' },
  { id: 'DPD', label: 'DPD' },
  { id: 'HERMES', label: 'Hermes' },
  { id: 'GLS', label: 'GLS' },
  { id: 'UPS', label: 'UPS' },
  { id: 'AMAZON', label: 'Amazon' },
] as const;

type VintedLiveData = Awaited<ReturnType<typeof api.getVintedLive>>;
type VintedOrder = VintedLiveData['orders'][number];
type TabFilter = 'all' | 'bought' | 'sold' | 'custom';

function statusRank(o: VintedOrder): number {
  if (o.pickup) return 0;
  if (o.status === 'to_ship') return 1;
  if (o.status === 'shipped') return 2;
  if (o.status === 'paid') return 3;
  if (o.status === 'delivered') return 4;
  return 5;
}

function statusMeta(o: VintedOrder): { label: string; cls: string } {
  if (o.pickup) return { label: `Abholbereit · ${o.pickup}`, cls: 'bg-amber-500/20 text-amber-300' };
  switch (o.status) {
    case 'to_ship':
      return { label: 'Versandschein bereit', cls: 'bg-amber-500/20 text-amber-300' };
    case 'shipped':
      return { label: 'Unterwegs', cls: 'bg-emerald-500/20 text-emerald-300' };
    case 'paid':
      return { label: 'Wartet auf Versand', cls: 'bg-blue-500/20 text-blue-300' };
    case 'delivered':
      return { label: 'Zugestellt', cls: 'bg-emerald-500/20 text-emerald-300' };
    default:
      return { label: o.status, cls: 'bg-slate-700/60 text-slate-300' };
  }
}

export const ShipmentsPage: React.FC = () => {
  const [shipments, setShipments] = useState<ShipmentRecord[]>([]);
  const [vintedLive, setVintedLive] = useState<VintedLiveData | null>(null);
  const [tab, setTab] = useState<TabFilter>('all');
  const [addOpen, setAddOpen] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [trackingCode, setTrackingCode] = useState('');
  const [carrier, setCarrier] = useState<string>('DHL');
  const [direction, setDirection] = useState<'incoming' | 'outgoing' | 'haul'>('incoming');
  const [etaText, setEtaText] = useState('');
  const [note, setNote] = useState('');

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };

  const load = async () => {
    const [data, live] = await Promise.all([api.getShipments(), api.getVintedLive().catch(() => null)]);
    setShipments(data.shipments);
    if (live) setVintedLive(live);
  };

  useEffect(() => {
    load();
  }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !trackingCode.trim()) return;
    setSaving(true);
    try {
      await api.createShipment({
        title: title.trim(),
        carrier,
        tracking_code: trackingCode.trim(),
        direction,
        eta_text: etaText.trim() || undefined,
        note: note.trim() || undefined,
      });
      setTitle('');
      setTrackingCode('');
      setEtaText('');
      setNote('');
      setAddOpen(false);
      await load();
      showToast('Sendung hinzugefügt & DHL Live-Status geprüft!');
    } finally {
      setSaving(false);
    }
  };

  const handleSyncAll = async () => {
    setSyncing(true);
    try {
      const [dhl] = await Promise.all([api.syncShipments(), api.syncVintedLive().catch(() => null)]);
      await load();
      showToast(
        dhl.updated > 0
          ? `Vinted & ${dhl.updated} DHL-Sendung(en) aktualisiert!`
          : 'Sendungen & Status aktualisiert!'
      );
    } finally {
      setSyncing(false);
    }
  };

  const handleToggleDelivered = async (s: ShipmentRecord) => {
    await api.updateShipment(s.id, { delivered: !s.delivered });
    await load();
  };

  const handleDelete = async (id: string) => {
    await api.deleteShipment(id);
    await load();
  };

  const handleDismissOrder = async (o: VintedOrder, dismissed: boolean) => {
    await api.dismissVintedOrder({
      key: o.key,
      dismissed,
      inventory_item_id: o.inventory_item_id,
      direction: o.direction,
    });
    await load();
    showToast(
      dismissed
        ? o.direction === 'bought'
          ? `„${o.title}“ abgehakt (Inventar → Arrived)!`
          : `„${o.title}“ als erledigt abgehakt!`
        : `„${o.title}“ wieder eingeblendet.`
    );
  };

  const openShipments = shipments.filter((s) => !s.delivered);
  const doneShipments = shipments.filter((s) => s.delivered);

  const apiConnected = Boolean(!vintedLive?.api?.error && (vintedLive?.api?.lastSync || vintedLive?.api?.connected));
  const openOrders = useMemo(
    () => (vintedLive?.orders || []).filter((o) => o.status !== 'completed' && !o.dismissed),
    [vintedLive]
  );
  const dismissedOrders = useMemo(
    () => (vintedLive?.orders || []).filter((o) => o.status !== 'completed' && o.dismissed),
    [vintedLive]
  );

  const boughtOrders = useMemo(
    () =>
      openOrders
        .filter((o) => o.direction === 'bought')
        .sort((a, b) => statusRank(a) - statusRank(b) || b.lastUpdate.localeCompare(a.lastUpdate)),
    [openOrders]
  );

  const soldOrders = useMemo(
    () =>
      openOrders
        .filter((o) => o.direction === 'sold')
        .sort((a, b) => statusRank(a) - statusRank(b) || b.lastUpdate.localeCompare(a.lastUpdate)),
    [openOrders]
  );

  const availEur = apiConnected ? (vintedLive?.api?.balance?.availableCents ?? 0) / 100 : 0;
  const pendingEur = apiConnected
    ? (vintedLive?.api?.balance?.escrowCents ?? vintedLive?.summary?.pendingPayoutCents ?? 0) / 100
    : (vintedLive?.summary?.pendingPayoutCents ?? 0) / 100;

  const renderOrderCard = (o: VintedOrder) => {
    const cents = o.direction === 'bought' ? o.paidCents : o.walletCents ?? o.priceCents;
    const st = statusMeta(o);

    return (
      <div
        key={o.key}
        className="vs-card-muted flex items-center gap-3 p-3 transition hover:border-emerald-500/35"
      >
        {/* Artikelbild (bei Käufen das Verkäufer-Titelbild, bei Verkäufen dein Titelbild) */}
        {o.image ? (
          <img
            src={o.image}
            alt={o.title}
            className="h-14 w-14 shrink-0 rounded-xl border border-emerald-500/20 object-cover bg-slate-900"
          />
        ) : (
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-slate-800/80 text-slate-500">
            <Package className="h-6 w-6" />
          </div>
        )}

        {/* Info */}
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-start justify-between gap-2">
            <div className="line-clamp-1 text-sm font-semibold leading-snug">{o.title}</div>
            {cents != null && (
              <span
                className={`shrink-0 text-sm font-bold whitespace-nowrap ${
                  o.direction === 'sold' ? 'text-emerald-400' : 'text-slate-200'
                }`}
              >
                {o.direction === 'sold' ? '+' : '−'}
                {formatEur(cents / 100)}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${st.cls}`}>{st.label}</span>
            {(o.tracking?.eta || o.eta) && (
              <span className="inline-flex items-center gap-1 rounded-md bg-white/10 px-2 py-0.5 text-[11px] font-medium">
                <Clock className="h-3 w-3" />
                <span>{o.tracking?.eta || o.eta}</span>
              </span>
            )}
            {o.tracking?.code && (
              <a
                href={o.tracking.url || `https://t.17track.net/de#nums=${encodeURIComponent(o.tracking.code)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-400 hover:bg-emerald-500/25"
              >
                <span>
                  {o.tracking.carrier || 'Tracking'} {o.tracking.code}
                </span>
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <span className="truncate text-[11px]" style={{ color: 'var(--vs-text-muted)' }}>
              {o.tracking?.lastEvent?.text
                ? o.tracking.lastEvent.text
                : o.counterparty
                ? `${o.direction === 'sold' ? 'An' : 'Von'} ${o.counterparty}`
                : ''}
            </span>
            <button
              type="button"
              onClick={() => handleDismissOrder(o, true)}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/25"
              title="Sendung als erledigt/angekommen abhaken"
            >
              <PackageCheck className="h-3.5 w-3.5" />
              <span>Abhaken</span>
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Sendungen</h1>
          <p className="mt-1 text-sm" style={{ color: 'var(--vs-text-muted)' }}>
            Sauber getrennt nach Käufen (kommt zu dir), Verkäufen (geht raus) und deinen eigenen Paketen / Hauls.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setAddOpen((v) => !v)}
            className="vs-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm"
          >
            {addOpen ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4 text-emerald-400" />}
            <span>{addOpen ? 'Schließen' : 'Paket / Haul'}</span>
          </button>
          <button
            type="button"
            onClick={handleSyncAll}
            disabled={syncing}
            className="vs-btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm"
          >
            <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
            <span>{syncing ? 'Aktualisiere...' : 'Aktualisieren'}</span>
          </button>
        </div>
      </div>

      {toast && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-3 text-sm text-emerald-300">
          {toast}
        </div>
      )}

      {/* Compact KPI Row */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
        <div className="vs-card p-3.5 sm:p-4">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--vs-text-muted)' }}>
            <Wallet className="h-3.5 w-3.5 text-emerald-400" />
            <span>Ausstehend</span>
          </div>
          <div className="mt-1 text-xl sm:text-2xl font-bold text-emerald-400">{formatEur(pendingEur)}</div>
          <div className="mt-0.5 text-[11px]" style={{ color: 'var(--vs-text-muted)' }}>
            {apiConnected ? `Guthaben: ${formatEur(availEur)}` : 'Sync via Chrome'}
          </div>
        </div>
        <button type="button" onClick={() => setTab('bought')} className="vs-card p-3.5 sm:p-4 text-left transition hover:border-emerald-400/50">
          <div className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--vs-text-muted)' }}>
            Käufe unterwegs
          </div>
          <div className="mt-1 text-xl sm:text-2xl font-bold text-emerald-400">{boughtOrders.length}</div>
          <div className="mt-0.5 text-[11px]" style={{ color: 'var(--vs-text-muted)' }}>
            Kommt zu dir
          </div>
        </button>
        <button type="button" onClick={() => setTab('sold')} className="vs-card p-3.5 sm:p-4 text-left transition hover:border-emerald-400/50">
          <div className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--vs-text-muted)' }}>
            Verkäufe offen
          </div>
          <div className="mt-1 text-xl sm:text-2xl font-bold text-emerald-400">{soldOrders.length}</div>
          <div className="mt-0.5 text-[11px]" style={{ color: 'var(--vs-text-muted)' }}>
            Geht raus
          </div>
        </button>
        <button type="button" onClick={() => setTab('custom')} className="vs-card p-3.5 sm:p-4 text-left transition hover:border-amber-400/50">
          <div className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--vs-text-muted)' }}>
            Eigene Pakete
          </div>
          <div className="mt-1 text-xl sm:text-2xl font-bold text-amber-400">{openShipments.length}</div>
          <div className="mt-0.5 text-[11px]" style={{ color: 'var(--vs-text-muted)' }}>
            Hauls / DHL / GLS
          </div>
        </button>
      </div>

      {/* Collapsible Add Custom Shipment Form */}
      {addOpen && (
        <form onSubmit={handleAdd} className="vs-card space-y-3.5 p-4 sm:p-5">
          <div className="flex items-center gap-2 text-base font-semibold">
            <Plus className="h-4 w-4 text-emerald-400" />
            <span>Eigenes Paket / Basetao Haul verfolgen</span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Bezeichnung (z. B. Basetao Haul Winter)"
              className="vs-input"
            />
            <input
              required
              value={trackingCode}
              onChange={(e) => setTrackingCode(e.target.value)}
              placeholder="Tracking-Nummer (z. B. 00340434...)"
              className="vs-input font-mono"
            />
            <select value={carrier} onChange={(e) => setCarrier(e.target.value)} className="vs-input">
              {CARRIERS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
            <select
              value={direction}
              onChange={(e) => setDirection(e.target.value as 'incoming' | 'outgoing' | 'haul')}
              className="vs-input"
            >
              <option value="incoming">Eingehend (Kauf)</option>
              <option value="haul">Basetao / Haul</option>
              <option value="outgoing">Ausgehend (Verkauf)</option>
            </select>
            <input
              value={etaText}
              onChange={(e) => setEtaText(e.target.value)}
              placeholder="Ankunft optional (z. B. Morgen, 28.12.)"
              className="vs-input"
            />
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Notiz optional (z. B. DHL Tax Free)"
              className="vs-input"
            />
          </div>
          <button type="submit" disabled={saving} className="vs-btn-primary px-5 py-2 text-sm">
            {saving ? 'Speichere...' : 'Sendung speichern'}
          </button>
        </form>
      )}

      {/* Filter Pills */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            ['all', `Alle (${boughtOrders.length + soldOrders.length + openShipments.length})`],
            ['bought', `Käufe (${boughtOrders.length})`],
            ['sold', `Verkäufe (${soldOrders.length})`],
            ['custom', `Eigene Pakete (${openShipments.length})`],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`vs-period-pill ${tab === id ? 'vs-period-pill--active' : ''}`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Section 1: KÄUFE (Kommt zu dir) */}
      {(tab === 'all' || tab === 'bought') && (
        <section className="vs-card p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2 border-b pb-2.5" style={{ borderColor: 'var(--vs-border)' }}>
            <div className="flex items-center gap-2 font-bold">
              <ShoppingBag className="h-4 w-4 text-emerald-400" />
              <span>Käufe · Kommt zu dir ({boughtOrders.length})</span>
            </div>
            <span className="text-xs" style={{ color: 'var(--vs-text-muted)' }}>
              Sortiert nach Status
            </span>
          </div>
          {boughtOrders.length === 0 ? (
            <p className="text-sm" style={{ color: 'var(--vs-text-muted)' }}>
              Aktuell keine offenen Vinted-Käufe unterwegs.
            </p>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">{boughtOrders.map(renderOrderCard)}</div>
          )}
        </section>
      )}

      {/* Section 2: VERKÄUFE (Geht raus) */}
      {(tab === 'all' || tab === 'sold') && (
        <section className="vs-card p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2 border-b pb-2.5" style={{ borderColor: 'var(--vs-border)' }}>
            <div className="flex items-center gap-2 font-bold">
              <ArrowUpRight className="h-4 w-4 text-emerald-400" />
              <span>Verkäufe · Geht raus ({soldOrders.length})</span>
            </div>
            <span className="text-xs" style={{ color: 'var(--vs-text-muted)' }}>
              Sortiert nach Status
            </span>
          </div>
          {soldOrders.length === 0 ? (
            <p className="text-sm" style={{ color: 'var(--vs-text-muted)' }}>
              Aktuell keine offenen Vinted-Verkäufe im Versand.
            </p>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">{soldOrders.map(renderOrderCard)}</div>
          )}
        </section>
      )}

      {/* Section 3: EIGENE PAKETE & HAULS (DHL / GLS / 17TRACK) */}
      {(tab === 'all' || tab === 'custom') && (
        <section className="vs-card p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2 border-b pb-2.5" style={{ borderColor: 'var(--vs-border)' }}>
            <div className="flex items-center gap-2 font-bold">
              <Truck className="h-4 w-4 text-amber-400" />
              <span>Eigene Pakete &amp; Hauls ({openShipments.length})</span>
            </div>
          </div>
          {openShipments.length === 0 ? (
            <p className="text-sm" style={{ color: 'var(--vs-text-muted)' }}>
              Aktuell keine eigenen Tracking-Pakete offen.
            </p>
          ) : (
            <div className="space-y-2.5">
              {openShipments.map((s) => (
                <div key={s.id} className="vs-card-muted flex flex-col gap-2.5 p-3.5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-amber-500/20 px-2 py-0.5 text-[11px] font-bold text-amber-300">
                        {s.carrier}
                      </span>
                      <span className="font-semibold truncate">{s.title}</span>
                      {s.eta_text && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">
                          <Clock className="h-3 w-3" />
                          <span>{s.eta_text}</span>
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs" style={{ color: 'var(--vs-text-muted)' }}>
                      <a
                        href={s.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-mono text-emerald-400 hover:underline"
                      >
                        <span>{s.tracking_code}</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                      {s.status_text && <span>· {s.status_text}</span>}
                      {s.note && <span>· {s.note}</span>}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleToggleDelivered(s)}
                      className="vs-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-emerald-400"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>Da</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(s.id)}
                      className="vs-btn-secondary p-1.5 text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {doneShipments.length > 0 && (
            <details className="pt-2">
              <summary className="cursor-pointer text-xs font-semibold" style={{ color: 'var(--vs-text-muted)' }}>
                Zugestellte eigene Pakete ({doneShipments.length})
              </summary>
              <div className="mt-2.5 space-y-2 opacity-75">
                {doneShipments.map((s) => (
                  <div key={s.id} className="vs-card-muted flex items-center justify-between gap-3 p-2.5">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-medium">{s.title}</div>
                      <div className="truncate font-mono text-[11px]" style={{ color: 'var(--vs-text-muted)' }}>
                        {s.carrier} · {s.tracking_code}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button type="button" onClick={() => handleToggleDelivered(s)} className="vs-btn-secondary p-1.5">
                        <RotateCcw className="h-3.5 w-3.5" />
                      </button>
                      <button type="button" onClick={() => handleDelete(s.id)} className="vs-btn-secondary p-1.5 text-red-400">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </details>
          )}
        </section>
      )}

      {/* Abgehakte Vinted-Sendungen (jederzeit wieder einblendbar) */}
      {dismissedOrders.length > 0 && (
        <details className="vs-card p-4 sm:p-5">
          <summary className="cursor-pointer text-xs font-semibold" style={{ color: 'var(--vs-text-muted)' }}>
            Abgehakte Vinted-Sendungen ({dismissedOrders.length})
          </summary>
          <div className="mt-3 space-y-2 opacity-75">
            {dismissedOrders.map((o) => (
              <div key={o.key} className="vs-card-muted flex items-center justify-between gap-3 p-2.5">
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  {o.image && <img src={o.image} alt="" className="h-9 w-9 shrink-0 rounded-lg object-cover" />}
                  <div className="min-w-0">
                    <div className="truncate text-xs font-medium">{o.title}</div>
                    <div className="text-[11px]" style={{ color: 'var(--vs-text-muted)' }}>
                      {o.direction === 'sold' ? 'Verkauf' : 'Kauf'} · abgehakt
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleDismissOrder(o, false)}
                  className="vs-btn-secondary inline-flex shrink-0 items-center gap-1 px-2.5 py-1 text-[11px]"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Rückgängig</span>
                </button>
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  );
};
