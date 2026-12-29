import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Search,
  Plus,
  Package,
  ExternalLink,
  Pencil,
  Trash2,
  Tag,
  X,
  Upload,
  CheckCircle2,
  Link2,
  Download,
  ArrowLeft,
  LayoutGrid,
  List,
} from 'lucide-react';
import { api, fileToBase64, formatDateDe, formatDateTimeDe, formatEur } from '../api';
import type { AppSettings, InventoryItem } from '../types';

interface InventoryPageProps {
  settings: AppSettings;
  compact?: boolean;
}

type InventoryStatus = 'purchased' | 'arrived' | 'listed' | 'sold';

const STATUS_META: Record<InventoryStatus, { label: string; badgeSolid: string; badgeSoft: string; shortDesc: string }> = {
  purchased: {
    label: 'Purchased',
    badgeSolid: 'bg-blue-500/90 text-white',
    badgeSoft: 'bg-blue-500/15 text-blue-400',
    shortDesc: 'Gekauft / unterwegs',
  },
  arrived: {
    label: 'Arrived',
    badgeSolid: 'bg-amber-400/95 text-slate-950',
    badgeSoft: 'bg-amber-500/15 text-amber-300',
    shortDesc: 'Angekommen / im Storage',
  },
  listed: {
    label: 'Listed',
    badgeSolid: 'bg-emerald-400/95 text-slate-950',
    badgeSoft: 'bg-emerald-500/15 text-emerald-400',
    shortDesc: 'Online auf Vinted',
  },
  sold: {
    label: 'Sold',
    badgeSolid: 'bg-emerald-500/95 text-slate-950',
    badgeSoft: 'bg-emerald-500/15 text-emerald-400',
    shortDesc: 'Verkauft',
  },
};

export const InventoryPage: React.FC<InventoryPageProps> = ({ settings, compact = false }) => {
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'all' | InventoryStatus>('all');
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>(compact ? 'grid' : 'grid');
  const [selectedItem, setSelectedItem] = useState<InventoryItem | null>(null);
  const [activePhotoIdx, setActivePhotoIdx] = useState(0);

const calcVintedFee = (price: number) => (price > 0 ? Math.round((0.7 + price * 0.05) * 100) / 100 : 0);

  // Add/Edit Modal
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({
    title: '',
    brand: '',
    category: '',
    size: '',
    condition: 'Sehr gut',
    color: '',
    status: 'purchased' as InventoryStatus,
    purchase_price: '',
    vinted_fee: '0',
    auto_vinted_fee: true,
    shipping_cost: '0',
    listing_price: '',
    sale_price: '',
    purchase_date: new Date().toISOString().slice(0, 10),
    sale_date: '',
    vinted_url: '',
    sku: '',
    notes: '',
    images: [] as string[],
  });

  // Sale Import & Link Modal (exact ResellOS workflow)
  const [saleModalOpen, setSaleModalOpen] = useState(false);
  const [saleForm, setSaleForm] = useState({
    title: '',
    price: '',
    sale_date: new Date().toISOString().slice(0, 10),
    vinted_url: '',
    link_inventory_id: '' as string,
  });
  const [linkSearch, setLinkSearch] = useState('');

  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const handledUrlRef = useRef<string | null>(null);
  const isEn = settings.language === 'en';

  const load = async () => {
    setLoading(true);
    try {
      const list = await api.getInventory();
      setItems(list);
      if (selectedItem) {
        const refreshed = list.find((i) => i.id === selectedItem.id) || null;
        setSelectedItem(refreshed);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  // iPhone Deep-Link Support: resellos://inventory?action=purchase|sale&vintedUrl=...
  useEffect(() => {
    const action = searchParams.get('action');
    const incomingUrl = searchParams.get('vintedUrl') || searchParams.get('url');
    const sig = `${action || ''}:${incomingUrl || ''}`;
    if (!incomingUrl || handledUrlRef.current === sig) return;
    handledUrlRef.current = sig;
    setSearchParams({}, { replace: true });

    api
      .parseVintedUrl(incomingUrl)
      .then((parsed) => {
        if (action === 'sale') {
          setSaleForm({
            title: parsed.title || '',
            price: parsed.asking_price != null ? String(parsed.asking_price) : '',
            sale_date: new Date().toISOString().slice(0, 10),
            vinted_url: parsed.vinted_url || incomingUrl,
            link_inventory_id: '',
          });
          setLinkSearch(parsed.brand || parsed.title?.split(' ')[0] || '');
          setSaleModalOpen(true);
        } else {
          setEditingId(null);
          const pPrice = parsed.asking_price != null ? Number(parsed.asking_price) : 0;
          setForm({
            title: parsed.title || '',
            brand: parsed.brand || '',
            category: '',
            size: parsed.size || '',
            condition: parsed.condition || 'Sehr gut',
            color: parsed.color || '',
            status: 'purchased',
            purchase_price: parsed.asking_price != null ? String(parsed.asking_price) : '',
            vinted_fee: pPrice > 0 ? String(calcVintedFee(pPrice)) : '0',
            auto_vinted_fee: true,
            shipping_cost: '0',
            listing_price: '',
            sale_price: '',
            purchase_date: new Date().toISOString().slice(0, 10),
            sale_date: '',
            vinted_url: parsed.vinted_url || incomingUrl,
            sku: '',
            notes: '',
            images: parsed.images || [],
          });
          setEditModalOpen(true);
        }
      })
      .catch(() => {});
  }, [searchParams]);

  const filtered = useMemo(() => {
    return items.filter((it) => {
      if (statusFilter !== 'all' && it.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          it.title.toLowerCase().includes(q) ||
          it.brand.toLowerCase().includes(q) ||
          it.category.toLowerCase().includes(q) ||
          (it.sku || '').toLowerCase().includes(q) ||
          (it.color || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [items, statusFilter, search]);

  const linkableStock = useMemo(() => {
    return items.filter((it) => {
      if (it.status === 'sold') return false;
      if (!linkSearch.trim()) return true;
      const q = linkSearch.toLowerCase();
      return it.title.toLowerCase().includes(q) || it.brand.toLowerCase().includes(q);
    });
  }, [items, linkSearch]);

  const openCreateModal = () => {
    setEditingId(null);
    setForm({
      title: '',
      brand: '',
      category: '',
      size: '',
      condition: 'Sehr gut',
      color: '',
      status: 'purchased',
      purchase_price: '',
      vinted_fee: '0',
      auto_vinted_fee: true,
      shipping_cost: '0',
      listing_price: '',
      sale_price: '',
      purchase_date: new Date().toISOString().slice(0, 10),
      sale_date: '',
      vinted_url: '',
      sku: '',
      notes: '',
      images: [],
    });
    setEditModalOpen(true);
  };

  const openEditModal = (it: InventoryItem) => {
    setEditingId(it.id);
    const feeVal = Number(it.vinted_fee ?? 0);
    setForm({
      title: it.title,
      brand: it.brand,
      category: it.category,
      size: it.size,
      condition: it.condition || 'Sehr gut',
      color: it.color,
      status: it.status,
      purchase_price: String(it.purchase_price ?? ''),
      vinted_fee: String(feeVal),
      auto_vinted_fee: feeVal > 0,
      shipping_cost: String(it.shipping_cost ?? '0'),
      listing_price: it.listing_price !== null ? String(it.listing_price) : '',
      sale_price: it.sale_price !== null ? String(it.sale_price) : '',
      purchase_date: it.purchase_date || '',
      sale_date: it.sale_date || '',
      vinted_url: it.vinted_url || '',
      sku: it.sku || '',
      notes: it.notes || '',
      images: it.images || [],
    });
    setEditModalOpen(true);
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    const converted = await Promise.all(files.map(fileToBase64));
    setForm((prev) => ({ ...prev, images: [...prev.images, ...converted] }));
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    const { auto_vinted_fee: _auto, ...rest } = form;
    const payload = {
      ...rest,
      purchase_price: Number(form.purchase_price) || 0,
      vinted_fee: Number(form.vinted_fee) || 0,
      shipping_cost: Number(form.shipping_cost) || 0,
      listing_price: form.listing_price !== '' ? Number(form.listing_price) : null,
      sale_price: form.sale_price !== '' ? Number(form.sale_price) : null,
    };
    if (editingId) {
      await api.updateInventoryItem(editingId, payload);
    } else {
      await api.createInventoryItem(payload);
    }
    setEditModalOpen(false);
    await load();
  };

  const handleImportSale = async (unlinked: boolean) => {
    await api.importSale({
      title: saleForm.title || undefined,
      price: Number(saleForm.price) || 0,
      sale_date: saleForm.sale_date,
      vinted_url: saleForm.vinted_url || undefined,
      link_inventory_id: unlinked ? undefined : saleForm.link_inventory_id || undefined,
    });
    setSaleModalOpen(false);
    await load();
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Diesen Artikel wirklich aus dem Inventar löschen?')) return;
    await api.deleteInventoryItem(id);
    if (selectedItem?.id === id) setSelectedItem(null);
    await load();
  };

  const handleQuickStatus = async (item: InventoryItem, nextStatus: InventoryStatus) => {
    if (nextStatus === 'sold') {
      openSaleModalFor(item);
      return;
    }
    await api.updateInventoryItem(item.id, { status: nextStatus });
    await load();
  };

  const openSaleModalFor = (it?: InventoryItem) => {
    setSaleForm({
      title: it?.title || '',
      price: it?.listing_price ? String(it.listing_price) : '',
      sale_date: new Date().toISOString().slice(0, 10),
      vinted_url: it?.vinted_url || '',
      link_inventory_id: it?.id || '',
    });
    setLinkSearch('');
    setSaleModalOpen(true);
  };

  // Detail View (exact ResellOS Side-Panel / Drawer Detail Layout)
  if (selectedItem && compact) {
    const imgs = selectedItem.images || [];
    const activeImg = imgs[activePhotoIdx] || imgs[0];
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <button
            onClick={() => {
              setSelectedItem(null);
              setActivePhotoIdx(0);
            }}
            className="inline-flex items-center gap-1.5 text-sm font-medium"
            style={{ color: 'var(--vs-text-muted)' }}
          >
            <ArrowLeft className="h-4 w-4" /> Inventar
          </button>
          <div className="flex items-center gap-1.5">
            {selectedItem.vinted_url && (
              <a
                href={selectedItem.vinted_url}
                target="_blank"
                rel="noreferrer"
                className="rounded-lg p-2 hover:bg-emerald-500/10"
                style={{ color: 'var(--vs-text-muted)' }}
              >
                <ExternalLink className="h-4 w-4" />
              </a>
            )}
            <button onClick={() => openEditModal(selectedItem)} className="rounded-lg p-2 hover:bg-emerald-500/10">
              <Pencil className="h-4 w-4" />
            </button>
            <button onClick={() => handleDelete(selectedItem.id)} className="rounded-lg p-2 text-red-400 hover:bg-red-500/10">
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </div>

        <ItemDetailCard
          item={selectedItem}
          activeImg={activeImg}
          activePhotoIdx={activePhotoIdx}
          setActivePhotoIdx={setActivePhotoIdx}
          onCreateListing={() => navigate(`/listings?itemId=${selectedItem.id}`)}
          onChangeStatus={(next) => handleQuickStatus(selectedItem, next)}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            {isEn ? 'Inventory' : 'Inventar'}
          </h1>
          <p className="mt-1 text-sm" style={{ color: 'var(--vs-text-muted)' }}>
            {items.length} Artikel gesamt · Unbegrenztes Pro-Inventar mit automatischer Margen-Verknüpfung.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button onClick={openCreateModal} className="vs-btn-primary inline-flex items-center gap-2 px-4 py-2 text-sm">
            <Plus className="h-4 w-4" />
            <span>{isEn ? 'Add Purchase' : 'Einkauf erfassen'}</span>
          </button>
          <button
            onClick={() => openSaleModalFor()}
            className="vs-btn-secondary inline-flex items-center gap-2 px-3.5 py-2 text-sm"
          >
            <Link2 className="h-4 w-4 text-emerald-400" />
            <span>{isEn ? 'Link Sale' : 'Verkauf verknüpfen'}</span>
          </button>
          {!compact && (
            <a
              href={`/api/exports/csv?status=${statusFilter}`}
              className="vs-btn-secondary inline-flex items-center gap-2 px-3.5 py-2 text-sm"
              style={{ textDecoration: 'none' }}
            >
              <Download className="h-4 w-4 text-emerald-400" />
              <span>CSV</span>
            </a>
          )}
        </div>
      </div>

      {/* Toolbar: Search + Status Pills + View Mode */}
      <div className="vs-card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2"
            style={{ color: 'var(--vs-text-muted)' }}
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={isEn ? 'Search inventory...' : 'Inventar durchsuchen (Titel, Marke, SKU)...'}
            className="vs-input pl-9"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(['all', 'purchased', 'arrived', 'listed', 'sold'] as const).map((st) => {
            const labels = {
              all: `Alle (${items.length})`,
              purchased: `Purchased (${items.filter((i) => i.status === 'purchased').length})`,
              arrived: `Arrived (${items.filter((i) => i.status === 'arrived').length})`,
              listed: `Listed (${items.filter((i) => i.status === 'listed').length})`,
              sold: `Sold (${items.filter((i) => i.status === 'sold').length})`,
            };
            return (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={`vs-period-pill ${statusFilter === st ? 'vs-period-pill--active' : ''}`}
              >
                {labels[st]}
              </button>
            );
          })}
          {!compact && (
            <div className="ml-1 flex rounded-lg p-0.5" style={{ border: '1px solid var(--vs-border)' }}>
              <button
                onClick={() => setViewMode('grid')}
                className={`rounded-md p-1.5 ${viewMode === 'grid' ? 'bg-emerald-500/20 text-emerald-400' : ''}`}
                title="Kachelansicht"
              >
                <LayoutGrid className="h-4 w-4" />
              </button>
              <button
                onClick={() => setViewMode('table')}
                className={`rounded-md p-1.5 ${viewMode === 'table' ? 'bg-emerald-500/20 text-emerald-400' : ''}`}
                title="Tabellenansicht"
              >
                <List className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Content + Side Detail Split */}
      <div className={`grid gap-6 ${selectedItem && !compact ? 'lg:grid-cols-[1fr_400px]' : 'grid-cols-1'}`}>
        <div>
          {loading ? (
            <div className="py-12 text-center text-sm" style={{ color: 'var(--vs-text-muted)' }}>
              Lade Inventar...
            </div>
          ) : filtered.length === 0 ? (
            <div className="vs-card flex flex-col items-center justify-center py-14 text-center">
              <Package className="h-10 w-10 text-emerald-400/60" />
              <div className="mt-3 text-base font-semibold">Keine Artikel gefunden</div>
              <p className="mt-1 text-sm" style={{ color: 'var(--vs-text-muted)' }}>
                Erfasse einen Einkauf oder importiere direkt per Chrome-Erweiterung auf Vinted.
              </p>
              <button onClick={openCreateModal} className="vs-btn-primary mt-4 px-4 py-2 text-sm">
                + Einkauf erfassen
              </button>
            </div>
          ) : viewMode === 'grid' ? (
            statusFilter === 'all' ? (
              <div className="space-y-6">
                {(['purchased', 'arrived', 'listed', 'sold'] as const).map((stage) => {
                  const stageItems = filtered.filter((i) => i.status === stage);
                  if (stageItems.length === 0) return null;
                  const meta = STATUS_META[stage];
                  return (
                    <section key={stage} className="space-y-3">
                      <div className="flex items-center justify-between gap-2 border-b pb-2" style={{ borderColor: 'var(--vs-border)' }}>
                        <div className="flex items-center gap-2">
                          <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${meta.badgeSoft}`}>
                            {meta.label}
                          </span>
                          <span className="text-xs font-medium" style={{ color: 'var(--vs-text-muted)' }}>
                            {meta.shortDesc}
                          </span>
                        </div>
                        <span className="text-xs font-semibold" style={{ color: 'var(--vs-text-muted)' }}>
                          {stageItems.length} {stageItems.length === 1 ? 'Artikel' : 'Artikel'}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
                        {stageItems.map((item) => {
                          const isSelected = selectedItem?.id === item.id;
                          return (
                            <div
                              key={item.id}
                              onClick={() => {
                                setSelectedItem(item);
                                setActivePhotoIdx(0);
                              }}
                              className={`vs-card cursor-pointer overflow-hidden transition hover:-translate-y-0.5 ${
                                isSelected ? 'ring-2 ring-emerald-400' : ''
                              }`}
                            >
                              <div className="relative aspect-square w-full bg-slate-900/60">
                                {item.images[0] ? (
                                  <img src={item.images[0]} alt={item.title} className="h-full w-full object-cover" />
                                ) : (
                                  <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-slate-500">
                                    <Package className="h-8 w-8 opacity-60" />
                                    <span className="text-[11px]">{item.brand || 'Vinted Item'}</span>
                                  </div>
                                )}
                                <div className="absolute left-2 top-2 flex gap-1.5">
                                  <span
                                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold backdrop-blur-md ${meta.badgeSolid}`}
                                  >
                                    {meta.label}
                                  </span>
                                </div>
                                {item.sku && (
                                  <span className="absolute right-2 top-2 rounded-md bg-slate-950/75 px-1.5 py-0.5 text-[10px] font-mono text-slate-200">
                                    {item.sku}
                                  </span>
                                )}
                              </div>
                              <div className="p-3">
                                <div className="line-clamp-2 min-h-[2.4rem] text-xs sm:text-sm font-semibold leading-snug">
                                  {item.title}
                                </div>
                                <div className="mt-1 truncate text-[11px]" style={{ color: 'var(--vs-text-muted)' }}>
                                  {item.brand || '—'} · Gr. {item.size || '—'}
                                </div>
                                <div className="mt-2.5 flex items-baseline justify-between border-t pt-2" style={{ borderColor: 'var(--vs-border)' }}>
                                  <div>
                                    <div className="text-[10px] uppercase tracking-wider" style={{ color: 'var(--vs-text-muted)' }}>
                                      {item.status === 'sold' ? 'Verkauft' : item.listing_price ? 'Liste' : 'EK'}
                                    </div>
                                    <div className="text-sm sm:text-base font-bold">
                                      {formatEur(item.sale_price ?? item.listing_price ?? item.total_cost)}
                                    </div>
                                  </div>
                                  {item.margin_eur !== null && (
                                    <div className="text-right">
                                      <div className="text-[10px] uppercase tracking-wider" style={{ color: 'var(--vs-text-muted)' }}>
                                        Marge
                                      </div>
                                      <div
                                        className={`text-xs sm:text-sm font-bold ${
                                          item.margin_eur >= 0 ? 'text-emerald-400' : 'text-red-400'
                                        }`}
                                      >
                                        {item.margin_eur >= 0 ? '+' : ''}
                                        {formatEur(item.margin_eur)}
                                      </div>
                                    </div>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </section>
                  );
                })}
              </div>
            ) : (
            <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
              {filtered.map((item) => {
                const isSelected = selectedItem?.id === item.id;
                return (
                  <div
                    key={item.id}
                    onClick={() => {
                      setSelectedItem(item);
                      setActivePhotoIdx(0);
                    }}
                    className={`vs-card cursor-pointer overflow-hidden transition hover:-translate-y-0.5 ${
                      isSelected ? 'ring-2 ring-emerald-400' : ''
                    }`}
                  >
                    <div className="relative aspect-square w-full bg-slate-900/60">
                      {item.images[0] ? (
                        <img src={item.images[0]} alt={item.title} className="h-full w-full object-cover" />
                      ) : (
                        <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-slate-500">
                          <Package className="h-8 w-8 opacity-60" />
                          <span className="text-[11px]">{item.brand || 'Vinted Item'}</span>
                        </div>
                      )}
                      <div className="absolute left-2.5 top-2.5 flex gap-1.5">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold backdrop-blur-md ${
                            (STATUS_META[item.status] || STATUS_META.arrived).badgeSolid
                          }`}
                        >
                          {(STATUS_META[item.status] || STATUS_META.arrived).label}
                        </span>
                      </div>
                      {item.sku && (
                        <span className="absolute right-2.5 top-2.5 rounded-md bg-slate-950/75 px-2 py-0.5 text-[10px] font-mono text-slate-200">
                          {item.sku}
                        </span>
                      )}
                    </div>
                    <div className="p-3.5">
                      <div className="line-clamp-2 min-h-[2.5rem] text-sm font-semibold leading-snug">
                        {item.title}
                      </div>
                      <div className="mt-1 text-xs" style={{ color: 'var(--vs-text-muted)' }}>
                        {item.brand || '—'} · Gr. {item.size || '—'}
                      </div>
                      <div className="mt-3 flex items-baseline justify-between border-t pt-2.5" style={{ borderColor: 'var(--vs-border)' }}>
                        <div>
                          <div className="text-[10px] uppercase tracking-wider" style={{ color: 'var(--vs-text-muted)' }}>
                            {item.status === 'sold' ? 'Verkauft' : item.listing_price ? 'Listenpreis' : 'EK Gesamt'}
                          </div>
                          <div className="text-base font-bold">
                            {formatEur(item.sale_price ?? item.listing_price ?? item.total_cost)}
                          </div>
                        </div>
                        {item.margin_eur !== null && (
                          <div className="text-right">
                            <div className="text-[10px] uppercase tracking-wider" style={{ color: 'var(--vs-text-muted)' }}>
                              Marge
                            </div>
                            <div
                              className={`text-sm font-bold ${
                                item.margin_eur >= 0 ? 'text-emerald-400' : 'text-red-400'
                              }`}
                            >
                              {item.margin_eur >= 0 ? '+' : ''}
                              {formatEur(item.margin_eur)}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
            )
          ) : (
            <div className="vs-card overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b text-xs uppercase tracking-wider" style={{ borderColor: 'var(--vs-border)', color: 'var(--vs-text-muted)' }}>
                    <th className="px-4 py-3">Artikel</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">EK Gesamt</th>
                    <th className="px-4 py-3">VK / Liste</th>
                    <th className="px-4 py-3">Marge</th>
                    <th className="px-4 py-3 text-right">Aktionen</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((item) => (
                    <tr
                      key={item.id}
                      onClick={() => setSelectedItem(item)}
                      className="cursor-pointer border-b transition hover:bg-emerald-500/5"
                      style={{ borderColor: 'var(--vs-border)' }}
                    >
                      <td className="px-4 py-3">
                        <div className="font-semibold">{item.title}</div>
                        <div className="text-xs" style={{ color: 'var(--vs-text-muted)' }}>
                          {item.brand} · {item.size} · {item.sku}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            (STATUS_META[item.status] || STATUS_META.arrived).badgeSoft
                          }`}
                        >
                          {(STATUS_META[item.status] || STATUS_META.arrived).label}
                        </span>
                      </td>
                      <td className="px-4 py-3">{formatEur(item.total_cost)}</td>
                      <td className="px-4 py-3">{formatEur(item.sale_price ?? item.listing_price)}</td>
                      <td className="px-4 py-3 font-semibold text-emerald-400">
                        {item.margin_eur !== null ? `${formatEur(item.margin_eur)} (${item.margin_pct ?? 0}%)` : '—'}
                      </td>
                      <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                        <button onClick={() => openEditModal(item)} className="rounded p-1.5 hover:bg-emerald-500/15">
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button onClick={() => handleDelete(item.id)} className="rounded p-1.5 text-red-400 hover:bg-red-500/15">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Detail Panel: Bottom-Sheet Overlay on iPhone/Mobile, Sticky Sidebar on Desktop */}
        {selectedItem && !compact && (
          <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm lg:static lg:z-auto lg:block lg:bg-transparent lg:backdrop-blur-none">
            <div
              className="fixed inset-0 lg:hidden"
              onClick={() => setSelectedItem(null)}
            />
            <div className="vs-card relative z-10 max-h-[88vh] w-full overflow-y-auto rounded-b-none p-4 sm:p-5 lg:sticky lg:top-20 lg:max-h-none lg:h-fit lg:rounded-2xl">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-emerald-400">Artikel-Details</span>
                <div className="flex items-center gap-1">
                  {selectedItem.vinted_url && (
                    <a
                      href={selectedItem.vinted_url}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-lg p-1.5 hover:bg-emerald-500/10"
                      title="Auf Vinted ansehen"
                    >
                      <ExternalLink className="h-4 w-4" />
                    </a>
                  )}
                  <button
                    onClick={() => openEditModal(selectedItem)}
                    className="rounded-lg p-1.5 hover:bg-emerald-500/10"
                    title="Bearbeiten"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => handleDelete(selectedItem.id)}
                    className="rounded-lg p-1.5 text-red-400 hover:bg-red-500/10"
                    title="Löschen"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => setSelectedItem(null)}
                    className="rounded-lg p-1.5 hover:bg-emerald-500/10"
                    title="Schließen"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <ItemDetailCard
                item={selectedItem}
                activeImg={selectedItem.images[activePhotoIdx] || selectedItem.images[0]}
                activePhotoIdx={activePhotoIdx}
                setActivePhotoIdx={setActivePhotoIdx}
                onCreateListing={() => navigate(`/listings?itemId=${selectedItem.id}`)}
                onChangeStatus={(next) => handleQuickStatus(selectedItem, next)}
              />
            </div>
          </div>
        )}
      </div>

      {/* Add / Edit Item Modal */}
      {editModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="vs-card max-h-[90vh] w-full max-w-2xl overflow-y-auto p-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold">{editingId ? 'Artikel bearbeiten' : 'Neuen Einkauf / Artikel erfassen'}</h2>
              <button onClick={() => setEditModalOpen(false)} className="rounded-lg p-1.5 hover:bg-emerald-500/10">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaveItem} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--vs-text-muted)' }}>
                  Titel *
                </label>
                <input
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="z. B. Vintage Carhartt Detroit Jacket Schwarz L"
                  className="vs-input"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>Marke</label>
                  <input value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} placeholder="Carhartt" className="vs-input" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>Kategorie</label>
                  <input value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} placeholder="Zip Hoodie" className="vs-input" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>Größe</label>
                  <input value={form.size} onChange={(e) => setForm({ ...form, size: e.target.value })} placeholder="L" className="vs-input" />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>Zustand</label>
                  <select value={form.condition} onChange={(e) => setForm({ ...form, condition: e.target.value })} className="vs-input">
                    <option value="Neu mit Etikett">Neu mit Etikett</option>
                    <option value="Neu ohne Etikett">Neu ohne Etikett</option>
                    <option value="Sehr gut">Sehr gut</option>
                    <option value="Gut">Gut</option>
                    <option value="Zufriedenstellend">Zufriedenstellend</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>Farbe</label>
                  <input value={form.color} onChange={(e) => setForm({ ...form, color: e.target.value })} placeholder="Schwarz" className="vs-input" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>Status</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value as InventoryStatus })}
                    className="vs-input"
                  >
                    <option value="purchased">Purchased (Gekauft / Unterwegs)</option>
                    <option value="arrived">Arrived (Angekommen / Storage)</option>
                    <option value="listed">Listed (Online auf Vinted)</option>
                    <option value="sold">Sold (Verkauft)</option>
                  </select>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>EK Preis (€)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={form.purchase_price}
                    onChange={(e) => {
                      const val = e.target.value;
                      const num = Number(val) || 0;
                      setForm((prev) => ({
                        ...prev,
                        purchase_price: val,
                        vinted_fee: prev.auto_vinted_fee ? String(calcVintedFee(num)) : prev.vinted_fee,
                      }));
                    }}
                    className="vs-input"
                  />
                </div>
                <div>
                  <div className="mb-1 flex items-center justify-between gap-1">
                    <label className="text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>Vinted-Fee (€)</label>
                    <label className="inline-flex cursor-pointer items-center gap-1 text-[10px] font-medium text-emerald-400">
                      <input
                        type="checkbox"
                        checked={form.auto_vinted_fee}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          const num = Number(form.purchase_price) || 0;
                          setForm((prev) => ({
                            ...prev,
                            auto_vinted_fee: checked,
                            vinted_fee: checked ? String(calcVintedFee(num)) : '0',
                          }));
                        }}
                        className="h-3 w-3 accent-emerald-400"
                      />
                      <span>Auto (0,70€+5%)</span>
                    </label>
                  </div>
                  <input
                    type="number"
                    step="0.01"
                    value={form.vinted_fee}
                    onChange={(e) => setForm({ ...form, vinted_fee: e.target.value, auto_vinted_fee: false })}
                    className="vs-input"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>Versand (€)</label>
                  <input type="number" step="0.01" value={form.shipping_cost} onChange={(e) => setForm({ ...form, shipping_cost: e.target.value })} className="vs-input" />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/5 px-3.5 py-2 text-xs">
                <span style={{ color: 'var(--vs-text-muted)' }}>
                  Gesamtkosten EK ({formatEur(Number(form.purchase_price) || 0)} + {formatEur(Number(form.vinted_fee) || 0)} Fee + {formatEur(Number(form.shipping_cost) || 0)} Versand)
                </span>
                <strong className="text-sm text-emerald-400">
                  {formatEur((Number(form.purchase_price) || 0) + (Number(form.vinted_fee) || 0) + (Number(form.shipping_cost) || 0))}
                </strong>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>Listenpreis (€)</label>
                  <input type="number" step="0.01" value={form.listing_price} onChange={(e) => setForm({ ...form, listing_price: e.target.value })} className="vs-input" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>Verkaufspreis (€)</label>
                  <input type="number" step="0.01" value={form.sale_price} onChange={(e) => setForm({ ...form, sale_price: e.target.value })} className="vs-input" />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>Kaufdatum</label>
                  <input type="date" value={form.purchase_date} onChange={(e) => setForm({ ...form, purchase_date: e.target.value })} className="vs-input" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>Verkaufsdatum</label>
                  <input type="date" value={form.sale_date} onChange={(e) => setForm({ ...form, sale_date: e.target.value })} className="vs-input" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>SKU / Nummer</label>
                  <input value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} placeholder="#006" className="vs-input" />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>Vinted URL</label>
                <input value={form.vinted_url} onChange={(e) => setForm({ ...form, vinted_url: e.target.value })} placeholder="https://www.vinted.de/items/..." className="vs-input" />
              </div>

              {/* Photos */}
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>Fotos</label>
                <div className="flex flex-wrap items-center gap-2">
                  {form.images.map((img, i) => (
                    <div key={i} className="relative h-16 w-16 overflow-hidden rounded-lg border border-emerald-500/30">
                      <img src={img} alt="" className="h-full w-full object-cover" />
                      <button
                        type="button"
                        onClick={() => setForm((p) => ({ ...p, images: p.images.filter((_, idx) => idx !== i) }))}
                        className="absolute right-0.5 top-0.5 rounded-full bg-black/70 p-0.5 text-white"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                  <label className="flex h-16 w-16 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-emerald-500/40 text-xs text-emerald-400 hover:bg-emerald-500/10">
                    <Upload className="h-4 w-4" />
                    <span className="mt-0.5 text-[10px]">Foto</span>
                    <input type="file" accept="image/*" multiple onChange={handlePhotoUpload} className="hidden" />
                  </label>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>Notizen</label>
                <textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="vs-input" />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setEditModalOpen(false)} className="vs-btn-secondary px-4 py-2 text-sm">
                  Abbrechen
                </button>
                <button type="submit" className="vs-btn-primary px-5 py-2 text-sm">
                  Speichern
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Sale Import & Stock Linking Modal (exact ResellOS design!) */}
      {saleModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="vs-card w-full max-w-3xl p-6">
            <div className="mb-1 flex items-center justify-between">
              <h2 className="text-lg font-bold">Verkauf importieren</h2>
              <button onClick={() => setSaleModalOpen(false)} className="rounded-lg p-1.5 hover:bg-emerald-500/10">
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mb-5 text-xs" style={{ color: 'var(--vs-text-muted)' }}>
              Optional ein Stock- oder Einkauf-Item wählen, um den neuen Verkauf damit zu verknüpfen und automatisch die Marge zu berechnen.
            </p>

            <div className="grid gap-5 md:grid-cols-2">
              {/* Left Column */}
              <div className="space-y-3.5">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--vs-text-muted)' }}>
                    Vinted-Listing Titel
                  </label>
                  <input
                    value={saleForm.title}
                    onChange={(e) => setSaleForm({ ...saleForm, title: e.target.value })}
                    placeholder="z. B. Vintage Lonsdale Trackjacket L"
                    className="vs-input"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--vs-text-muted)' }}>
                    Preis (EUR)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={saleForm.price}
                    onChange={(e) => setSaleForm({ ...saleForm, price: e.target.value })}
                    placeholder="35,00"
                    className="vs-input"
                  />
                  <div className="mt-1 text-[11px]" style={{ color: 'var(--vs-text-muted)' }}>
                    Optional — z. B. bei verhandeltem Preis
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--vs-text-muted)' }}>
                    Verkaufsdatum
                  </label>
                  <input
                    type="date"
                    value={saleForm.sale_date}
                    onChange={(e) => setSaleForm({ ...saleForm, sale_date: e.target.value })}
                    className="vs-input"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--vs-text-muted)' }}>
                    Vinted Verkaufs-URL (optional)
                  </label>
                  <input
                    value={saleForm.vinted_url}
                    onChange={(e) => setSaleForm({ ...saleForm, vinted_url: e.target.value })}
                    placeholder="https://www.vinted.de/items/..."
                    className="vs-input"
                  />
                </div>
              </div>

              {/* Right Column: Verknüpfen mit */}
              <div className="flex flex-col">
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--vs-text-muted)' }}>
                  Verknüpfen mit (Stock / Einkauf)
                </label>
                <input
                  value={linkSearch}
                  onChange={(e) => setLinkSearch(e.target.value)}
                  placeholder="Inventar durchsuchen..."
                  className="vs-input mb-2.5"
                />
                <div className="max-h-56 flex-1 space-y-2 overflow-y-auto pr-1">
                  {linkableStock.map((it) => {
                    const checked = saleForm.link_inventory_id === it.id;
                    return (
                      <div
                        key={it.id}
                        onClick={() =>
                          setSaleForm((p) => ({
                            ...p,
                            link_inventory_id: it.id,
                            title: p.title || it.title,
                          }))
                        }
                        className={`flex cursor-pointer items-center gap-3 rounded-xl border p-2.5 transition ${
                          checked ? 'border-emerald-400 bg-emerald-500/10' : 'border-slate-700/40 hover:border-emerald-500/30'
                        }`}
                      >
                        <input type="radio" checked={checked} readOnly className="accent-emerald-400" />
                        {it.images[0] ? (
                          <img src={it.images[0]} alt="" className="h-10 w-10 rounded-lg object-cover" />
                        ) : (
                          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-400">
                            <Package className="h-4 w-4" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-semibold">{it.title}</div>
                          <div className="text-[11px]" style={{ color: 'var(--vs-text-muted)' }}>
                            Stock · EK {formatEur(it.total_cost)}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  {linkableStock.length === 0 && (
                    <div className="py-8 text-center text-xs" style={{ color: 'var(--vs-text-muted)' }}>
                      Keine offenen Stock-Artikel zum Verknüpfen gefunden.
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap justify-end gap-2 border-t pt-4" style={{ borderColor: 'var(--vs-border)' }}>
              <button onClick={() => setSaleModalOpen(false)} className="vs-btn-secondary px-4 py-2 text-sm">
                Abbrechen
              </button>
              <button
                onClick={() => handleImportSale(true)}
                className="vs-btn-secondary px-4 py-2 text-sm"
              >
                Ohne Verknüpfung importieren
              </button>
              <button
                onClick={() => handleImportSale(false)}
                disabled={!saleForm.link_inventory_id}
                className="vs-btn-primary px-5 py-2 text-sm"
              >
                Verknüpft importieren
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const ItemDetailCard: React.FC<{
  item: InventoryItem;
  activeImg?: string;
  activePhotoIdx: number;
  setActivePhotoIdx: (i: number) => void;
  onCreateListing: () => void;
  onChangeStatus: (next: InventoryStatus) => void;
}> = ({ item, activeImg, activePhotoIdx, setActivePhotoIdx, onCreateListing, onChangeStatus }) => {
  const meta = STATUS_META[item.status] || STATUS_META.arrived;
  return (
    <div className="space-y-4">
      {/* Main Hero Photo */}
      <div className="aspect-square w-full overflow-hidden rounded-xl bg-slate-900/60">
        {activeImg ? (
          <img src={activeImg} alt={item.title} className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center text-slate-500">
            <Package className="h-12 w-12 opacity-40" />
            <span className="mt-2 text-xs">Keine Fotos hinterlegt</span>
          </div>
        )}
      </div>

      {/* Thumbnail Strip */}
      {item.images.length > 1 && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {item.images.map((img, idx) => (
            <button
              key={idx}
              onClick={() => setActivePhotoIdx(idx)}
              className={`h-14 w-14 shrink-0 overflow-hidden rounded-lg border-2 ${
                idx === activePhotoIdx ? 'border-emerald-400' : 'border-transparent opacity-70'
              }`}
            >
              <img src={img} alt="" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}

      {/* Title & Status Pills */}
      <div>
        <h3 className="text-base font-bold leading-snug">{item.title}</h3>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span className="text-2xl font-bold">
            {formatEur(item.sale_price ?? item.listing_price ?? item.total_cost)}
          </span>
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${meta.badgeSolid}`}>
            {meta.label}
          </span>
          <span
            className="rounded-full px-2.5 py-0.5 text-xs font-medium"
            style={{ border: '1px solid var(--vs-border-strong)', color: 'var(--vs-text-muted)' }}
          >
            {meta.shortDesc}
          </span>
        </div>
      </div>

      {/* 1-Click 4-Stage Pipeline Switcher */}
      <div className="vs-card-muted p-3">
        <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider" style={{ color: 'var(--vs-text-muted)' }}>
          Status schnell wechseln
        </div>
        <div className="grid grid-cols-4 gap-1.5">
          {(['purchased', 'arrived', 'listed', 'sold'] as InventoryStatus[]).map((st) => {
            const active = item.status === st;
            return (
              <button
                key={st}
                onClick={() => !active && onChangeStatus(st)}
                className={`rounded-lg py-1.5 text-[11px] font-semibold transition ${
                  active ? STATUS_META[st].badgeSolid : 'hover:bg-emerald-500/10'
                }`}
                style={!active ? { border: '1px solid var(--vs-border)', color: 'var(--vs-text-muted)' } : undefined}
              >
                {STATUS_META[st].label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Financial Breakdown Card (exact ResellOS style) */}
      <div className="vs-card-muted space-y-2 p-3.5 text-xs">
        {item.status === 'sold' ? (
          <>
            <Row label="KAUFPREIS (EINKAUF)" value={formatEur(item.total_cost)} />
            <Row label="VERKAUFSPREIS" value={formatEur(item.sale_price)} />
            <Row
              label="MARGE"
              value={`${formatEur(item.margin_eur)} ${item.margin_pct !== null ? `(${item.margin_pct}%)` : ''}`}
              valueClass="text-emerald-400 font-bold"
            />
          </>
        ) : item.status === 'listed' ? (
          <>
            <Row label="KAUFPREIS (EINKAUF)" value={formatEur(item.total_cost)} />
            <Row label="LISTENPREIS" value={formatEur(item.listing_price)} />
            <Row
              label="ERWARTETE MARGE"
              value={item.margin_eur !== null ? formatEur(item.margin_eur) : '—'}
              valueClass="text-emerald-400 font-bold"
            />
          </>
        ) : (
          <>
            <Row label="ARTIKELPREIS" value={formatEur(item.purchase_price)} />
            {(item.vinted_fee ?? 0) > 0 && (
              <Row label="VINTED-FEE (0,70€ + 5%)" value={formatEur(item.vinted_fee ?? 0)} />
            )}
            <Row label="VERSAND" value={formatEur(item.shipping_cost)} />
            <Row label="GESAMT EK" value={formatEur(item.total_cost)} valueClass="font-bold" />
          </>
        )}
      </div>

      {/* Metadata Rows */}
      <div className="vs-card-muted space-y-2 p-3.5 text-xs">
        <Row label="GRÖSSE" value={item.size || '—'} />
        <Row label="MARKE" value={item.brand || '—'} />
        <Row label="KATEGORIE" value={item.category || '—'} />
        <Row label="ZUSTAND" value={item.condition || '—'} />
        <Row label="FARBE" value={item.color || '—'} />
        {item.purchase_date && <Row label="PURCHASE DATE" value={formatDateDe(item.purchase_date)} />}
        {item.sale_date && <Row label="SALE DATE" value={formatDateDe(item.sale_date)} />}
        <Row label="CREATED" value={formatDateTimeDe(item.created_at)} />
        <Row label="LAST SYNC" value={formatDateTimeDe(item.last_sync_at)} />
        <Row label="AKTUALISIERT" value={formatDateTimeDe(item.updated_at)} />
      </div>

      {/* Action Buttons */}
      <div className="grid grid-cols-2 gap-2">
        <button onClick={onCreateListing} className="vs-btn-primary inline-flex items-center justify-center gap-1.5 py-2.5 text-xs">
          <Tag className="h-3.5 w-3.5" /> KI-Listing
        </button>
        {item.status !== 'sold' ? (
          <button
            onClick={() => onChangeStatus('sold')}
            className="vs-btn-secondary inline-flex items-center justify-center gap-1.5 py-2.5 text-xs text-emerald-400"
          >
            <CheckCircle2 className="h-3.5 w-3.5" /> Als verkauft
          </button>
        ) : (
          <div className="vs-card-muted flex items-center justify-center gap-1.5 py-2.5 text-xs text-emerald-400">
            <CheckCircle2 className="h-3.5 w-3.5" /> Verkauft
          </div>
        )}
      </div>
    </div>
  );
};

const Row: React.FC<{ label: string; value: string; valueClass?: string }> = ({ label, value, valueClass = '' }) => (
  <div className="flex items-center justify-between gap-3">
    <span className="font-semibold tracking-wider" style={{ color: 'var(--vs-text-muted)' }}>
      {label}
    </span>
    <span className={`text-right font-medium ${valueClass}`}>{value}</span>
  </div>
);
