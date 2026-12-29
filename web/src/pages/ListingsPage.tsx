import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Sparkles,
  Copy,
  Check,
  ExternalLink,
  Upload,
  X,
  Trash2,
  Tag,
  Save,
  Wand2,
  Loader2,
  Download,
} from 'lucide-react';
import { api, fileToBase64, formatDateTimeDe, formatEur } from '../api';
import type { AppSettings, InventoryItem, ListingRecord } from '../types';

interface ListingsPageProps {
  settings: AppSettings;
  compact?: boolean;
}

export const ListingsPage: React.FC<ListingsPageProps> = ({ settings, compact = false }) => {
  const [searchParams] = useSearchParams();
  const [listings, setListings] = useState<ListingRecord[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [active, setActive] = useState<ListingRecord | null>(null);
  const [generating, setGenerating] = useState(false);
  const [generatingPhoto, setGeneratingPhoto] = useState(false);
  const [invPickerOpen, setInvPickerOpen] = useState(false);
  const [invPickerSearch, setInvPickerSearch] = useState('');
  const [photoStyle, setPhotoStyle] = useState<'early_2000s_concrete' | 'clean_concrete' | 'bright_studio'>('early_2000s_concrete');
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [form, setForm] = useState({
    inventory_item_id: searchParams.get('itemId') || '',
    title: '',
    brand: '',
    category: '',
    size: '',
    condition: 'Sehr gut',
    color: '',
    price: '',
    notes: '',
    template: settings.listing_template || 'resellos_default',
    images: [] as string[],
  });

  const load = async () => {
    const [ls, inv] = await Promise.all([api.getListings(), api.getInventory()]);
    setListings(ls);
    setInventory(inv);
    if (!active && ls.length > 0) setActive(ls[0]);
  };

  useEffect(() => {
    load();
  }, []);

  // Pre-fill text fields from inventory item if chosen (NEVER pull old inventory/seller photos!)
  useEffect(() => {
    if (!form.inventory_item_id || inventory.length === 0) return;
    const found = inventory.find((i) => i.id === form.inventory_item_id);
    if (found) {
      setForm((p) => ({
        ...p,
        title: found.title,
        brand: found.brand,
        category: found.category,
        size: found.size,
        condition: found.condition || 'Sehr gut',
        color: found.color,
        price: found.listing_price ? String(found.listing_price) : '',
      }));
    }
  }, [form.inventory_item_id, inventory]);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    const b64 = await Promise.all(files.map(fileToBase64));
    setForm((p) => ({ ...p, images: [...p.images, ...b64].slice(0, 8) }));
  };

  const handleGenerateStudioPhoto = async () => {
    if (form.images.length === 0) {
      setToast('Lade zuerst mindestens 1 Foto deines Artikels hoch.');
      setTimeout(() => setToast(null), 4000);
      return;
    }
    setGeneratingPhoto(true);
    try {
      const res = await api.generateListingPhoto({
        image: form.images[0],
        title: form.title || `${form.brand} ${form.category}`.trim(),
        style: photoStyle,
      });
      // Ersetzt Foto #1 direkt durch das generierte Studio-Foto (kein doppeltes Rohfoto!)
      setForm((p) => ({ ...p, images: [res.image_url, ...p.images.slice(1)] }));
      setToast(`Studio-Foto erstellt (${res.model_used}) — Foto #1 wurde direkt ersetzt!`);
      setTimeout(() => setToast(null), 4500);
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Studio-Foto konnte nicht erstellt werden.');
      setTimeout(() => setToast(null), 5000);
    } finally {
      setGeneratingPhoto(false);
    }
  };

  const handleRemoveActiveImage = async (index: number) => {
    if (!active) return;
    const nextImages = active.images.filter((_, i) => i !== index);
    const updated = await api.updateListing(active.id, { images: nextImages });
    setActive(updated);
    setListings((prev) => prev.map((l) => (l.id === updated.id ? updated : l)));
  };

  const handleAddActivePhotos = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!active) return;
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    const b64 = await Promise.all(files.map(fileToBase64));
    const nextImages = [...active.images, ...b64].slice(0, 8);
    const updated = await api.updateListing(active.id, { images: nextImages });
    setActive(updated);
    setListings((prev) => prev.map((l) => (l.id === updated.id ? updated : l)));
  };

  const handleReplaceActiveImageWithAi = async (index: number) => {
    if (!active || !active.images[index]) return;
    setGeneratingPhoto(true);
    try {
      const res = await api.generateListingPhoto({
        image: active.images[index],
        title: active.title,
        style: photoStyle,
      });
      const nextImages = active.images.map((img, i) => (i === index ? res.image_url : img));
      const updated = await api.updateListing(active.id, { images: nextImages });
      setActive(updated);
      setListings((prev) => prev.map((l) => (l.id === updated.id ? updated : l)));
      setToast(`Foto #${index + 1} wurde durch das neue Studio-Foto (${res.model_used}) ersetzt!`);
      setTimeout(() => setToast(null), 4500);
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Studio-Foto konnte nicht erstellt werden.');
      setTimeout(() => setToast(null), 5000);
    } finally {
      setGeneratingPhoto(false);
    }
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setGenerating(true);
    try {
      const created = await api.generateListing({
        ...form,
        inventory_item_id: form.inventory_item_id || null,
        price: form.price !== '' ? Number(form.price) : undefined,
      });
      await load();
      setActive(created);
      setToast(
        created.ai_warning
          ? `Listing mit Vorlage erstellt (KI-Hinweis: ${created.ai_warning})`
          : 'SEO-Listing erstellt & für Vinted-Autofill vorgemerkt!'
      );
      setTimeout(() => setToast(null), 4500);
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveEdits = async () => {
    if (!active) return;
    const updated = await api.updateListing(active.id, {
      title: active.title,
      description: active.description,
      price: active.price,
      suggested_category: active.suggested_category,
      images: active.images,
    });
    setActive(updated);
    await load();
    setToast('Änderungen am Listing gespeichert.');
    setTimeout(() => setToast(null), 3000);
  };

  const handleOpenOnVinted = async (listing: ListingRecord) => {
    await api.queueListingAutofill(listing.id);
    window.open('https://www.vinted.de/items/new', '_blank', 'noopener,noreferrer');
    setToast('Listing für Vinted-Autofill bereitgestellt! Klicke auf Vinted oben auf „Listing ausfüllen“.');
    setTimeout(() => setToast(null), 5000);
  };

  const handleMarkListed = async (listing: ListingRecord) => {
    const res = await api.markListingListed(listing.id);
    setActive(res.listing);
    await load();
    setToast(
      res.inventory_item
        ? `„${res.inventory_item.title}“ steht jetzt auf Listed!`
        : 'Listing als veröffentlicht markiert.'
    );
    setTimeout(() => setToast(null), 3500);
  };

  const copyText = (key: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedField(key);
    setTimeout(() => setCopiedField(null), 1800);
  };

  const handleDelete = async (id: string) => {
    await api.deleteListing(id);
    const ls = await api.getListings();
    setListings(ls);
    if (active?.id === id) setActive(ls[0] || null);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">KI-Listing-Generator</h1>
        <p className="mt-1 text-sm" style={{ color: 'var(--vs-text-muted)' }}>
          Erstellt SEO-optimierte Vinted-Titel, strukturierte Beschreibungen, internationale Hashtags &amp; 1-Klick Autofill auf Vinted.
        </p>
      </div>

      {toast && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-3 text-sm text-emerald-300">
          {toast}
        </div>
      )}

      <div className={`grid gap-6 ${compact ? 'grid-cols-1' : 'lg:grid-cols-[410px_1fr]'}`}>
        {/* Left: Generator Form */}
        <div className="space-y-5">
          <form onSubmit={handleGenerate} className="vs-card space-y-3.5 p-5">
            <h2 className="text-base font-semibold">Neues Listing erstellen</h2>

            <div>
              <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>
                Aus Inventar wählen (optional · mit Vorschaubild)
              </label>
              {(() => {
                const chosenInv = inventory.find((i) => i.id === form.inventory_item_id) || null;
                const invFiltered = inventory.filter((i) => {
                  const q = invPickerSearch.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    i.title.toLowerCase().includes(q) ||
                    (i.brand || '').toLowerCase().includes(q) ||
                    (i.status || '').toLowerCase().includes(q)
                  );
                });
                return (
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => setInvPickerOpen((v) => !v)}
                      className="vs-input flex items-center justify-between gap-2.5 text-left"
                    >
                      {chosenInv ? (
                        <div className="flex min-w-0 flex-1 items-center gap-2.5">
                          {chosenInv.images?.[0] ? (
                            <img src={chosenInv.images[0]} alt="" className="h-9 w-9 shrink-0 rounded-lg object-cover" />
                          ) : (
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-slate-400">
                              <Tag className="h-4 w-4" />
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-xs font-semibold">{chosenInv.title}</div>
                            <div className="text-[11px]" style={{ color: 'var(--vs-text-muted)' }}>
                              {chosenInv.status} · EK {formatEur(chosenInv.total_cost)}
                            </div>
                          </div>
                        </div>
                      ) : (
                        <span className="text-xs" style={{ color: 'var(--vs-text-muted)' }}>
                          — Manuell eingeben (oder Artikel mit Bild wählen) —
                        </span>
                      )}
                      <span className="shrink-0 text-[11px] font-semibold text-emerald-400">
                        {invPickerOpen ? 'Schließen' : 'Wählen ▾'}
                      </span>
                    </button>

                    {invPickerOpen && (
                      <div className="vs-card-muted space-y-2 p-2.5">
                        <input
                          value={invPickerSearch}
                          onChange={(e) => setInvPickerSearch(e.target.value)}
                          placeholder="Inventar durchsuchen..."
                          className="vs-input py-1.5 text-xs"
                        />
                        <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                          <button
                            type="button"
                            onClick={() => {
                              setForm((p) => ({ ...p, inventory_item_id: '' }));
                              setInvPickerOpen(false);
                            }}
                            className={`flex w-full items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs ${
                              !form.inventory_item_id ? 'border-emerald-400 bg-emerald-500/10' : 'border-transparent hover:bg-white/5'
                            }`}
                          >
                            <span>— Manuell eingeben (keine Verknüpfung) —</span>
                          </button>
                          {invFiltered.map((i) => {
                            const selected = form.inventory_item_id === i.id;
                            return (
                              <button
                                key={i.id}
                                type="button"
                                onClick={() => {
                                  setForm((p) => ({ ...p, inventory_item_id: i.id }));
                                  setInvPickerOpen(false);
                                }}
                                className={`flex w-full items-center gap-2.5 rounded-lg border p-2 text-left transition ${
                                  selected ? 'border-emerald-400 bg-emerald-500/15' : 'border-slate-700/40 hover:border-emerald-500/40'
                                }`}
                              >
                                {i.images?.[0] ? (
                                  <img src={i.images[0]} alt="" className="h-10 w-10 shrink-0 rounded-lg object-cover" />
                                ) : (
                                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-slate-500">
                                    <Tag className="h-4 w-4" />
                                  </div>
                                )}
                                <div className="min-w-0 flex-1">
                                  <div className="truncate text-xs font-semibold">{i.title}</div>
                                  <div className="text-[11px]" style={{ color: 'var(--vs-text-muted)' }}>
                                    {i.status} · Gr. {i.size || '—'} · EK {formatEur(i.total_cost)}
                                  </div>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>
                Artikel / Stichworte *
              </label>
              <input
                required
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="z. B. Lonsdale Zip Jacke Schwarz Gr. L"
                className="vs-input"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>Marke</label>
                <input value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} placeholder="Auto" className="vs-input" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>Größe</label>
                <input value={form.size} onChange={(e) => setForm({ ...form, size: e.target.value })} placeholder="L" className="vs-input" />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>Zustand</label>
                <select value={form.condition} onChange={(e) => setForm({ ...form, condition: e.target.value })} className="vs-input">
                  <option value="Neu mit Etikett">Neu m. Et.</option>
                  <option value="Neu ohne Etikett">Neu o. Et.</option>
                  <option value="Sehr gut">Sehr gut</option>
                  <option value="Gut">Gut</option>
                  <option value="Zufriedenstellend">Zufriedenst.</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>Farbe</label>
                <input value={form.color} onChange={(e) => setForm({ ...form, color: e.target.value })} placeholder="Schwarz" className="vs-input" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>Preis (€)</label>
                <input type="number" step="0.01" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} placeholder="Auto" className="vs-input" />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>
                Listing-Vorlage
              </label>
              <select
                value={form.template}
                onChange={(e) => setForm({ ...form, template: e.target.value as AppSettings['listing_template'] })}
                className="vs-input"
              >
                <option value="resellos_default">ResellOS Standard (SEO + Emojis + DE/EN)</option>
                <option value="y2k_archive">Early 2000s / Y2K Archive (mit #001 Nummer)</option>
                <option value="minimal_clean">Minimal Clean (Deutsch)</option>
                <option value="custom">Eigener Prompt (aus Einstellungen)</option>
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>
                Listing-Fotos (für Vinted-Autofill &amp; Bild-KI)
              </label>
              <div className="flex flex-wrap gap-2">
                {form.images.map((img, i) => (
                  <div key={i} className="relative h-14 w-14 overflow-hidden rounded-lg border border-emerald-500/30">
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
                <label className="flex h-14 w-14 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-emerald-500/40 text-emerald-400 hover:bg-emerald-500/10">
                  <Upload className="h-4 w-4" />
                  <span className="text-[10px]">Foto</span>
                  <input type="file" accept="image/*" multiple onChange={handlePhotoUpload} className="hidden" />
                </label>
              </div>

              {/* AI Early 2000s Studio Flatlay Photo Generator */}
              <div
                className="mt-3 rounded-xl p-3 space-y-2"
                style={{
                  background: 'linear-gradient(135deg, rgba(59,130,246,0.12), rgba(34,211,238,0.08))',
                  border: '1px solid var(--vs-border-strong)',
                }}
              >
                <div className="flex items-center justify-between gap-1.5 text-xs font-bold text-emerald-400">
                  <span className="inline-flex items-center gap-1.5">
                    <Wand2 className="h-3.5 w-3.5" />
                    <span>KI Studio-Flatlay-Foto (Early 2000s Stil)</span>
                  </span>
                  <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                    {settings.image_provider === 'comfyui'
                      ? 'ComfyUI Colab'
                      : settings.image_provider === 'gemini'
                      ? 'Gemini'
                      : 'OpenRouter'}
                  </span>
                </div>
                <select
                  value={photoStyle}
                  onChange={(e) => setPhotoStyle(e.target.value as 'early_2000s_concrete' | 'clean_concrete' | 'bright_studio')}
                  className="vs-input text-xs"
                >
                  <option value="early_2000s_concrete">Early 2000s Archive (Beton + Jeans + EarPods)</option>
                  <option value="clean_concrete">Clean Beton-Flatlay (ohne Props)</option>
                  <option value="bright_studio">Helles Clean-Studio</option>
                </select>
                <button
                  type="button"
                  disabled={generatingPhoto || form.images.length === 0}
                  onClick={handleGenerateStudioPhoto}
                  className="vs-btn-secondary flex w-full items-center justify-center gap-2 py-2 text-xs font-semibold text-emerald-300"
                >
                  {generatingPhoto ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wand2 className="h-3.5 w-3.5" />}
                  <span>
                    {generatingPhoto
                      ? 'Generiere Studio-Foto (~10 Sek.)...'
                      : form.images.length > 0
                      ? 'Studio-Foto aus Foto #1 erstellen'
                      : 'Erst Artikelfoto hochladen'}
                  </span>
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={generating}
              className="vs-btn-primary flex w-full items-center justify-center gap-2 py-2.5 text-sm"
            >
              <Sparkles className="h-4 w-4" />
              <span>{generating ? 'Generiere SEO-Listing...' : 'Listing erstellen'}</span>
            </button>
          </form>

          {/* Saved Listings History */}
          <div className="vs-card p-5">
            <h3 className="mb-3 text-sm font-semibold">Gespeicherte Listings ({listings.length})</h3>
            <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
              {listings.map((l) => (
                <div
                  key={l.id}
                  onClick={() => setActive(l)}
                  className={`vs-card-muted flex cursor-pointer items-center justify-between gap-2.5 px-3 py-2 transition ${
                    active?.id === l.id ? 'border-emerald-400' : 'hover:border-emerald-500/30'
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    {l.images?.[0] ? (
                      <img src={l.images[0]} alt="" className="h-10 w-10 shrink-0 rounded-lg object-cover border border-emerald-500/20" />
                    ) : (
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-slate-500">
                        <Tag className="h-4 w-4" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-semibold">{l.title}</div>
                      <div className="text-[11px]" style={{ color: 'var(--vs-text-muted)' }}>
                        {formatEur(l.price)} · {l.images?.length || 0} Foto(s)
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDelete(l.id);
                    }}
                    className="shrink-0 rounded p-1 text-red-400 hover:bg-red-500/10"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Exact ResellOS Listing Preview + Autofill Trigger */}
        <div>
          {active ? (
            <div className="vs-card space-y-5 p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-lg font-bold">Listing-Vorschau &amp; Autofill</h2>
                  <p className="text-xs" style={{ color: 'var(--vs-text-muted)' }}>
                    Erstellt am {formatDateTimeDe(active.created_at)} · Engine: {active.ai_used}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={handleSaveEdits}
                    className="vs-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs"
                  >
                    <Save className="h-3.5 w-3.5" /> Speichern
                  </button>
                  {active.inventory_item_id && active.status !== 'published' && (
                    <button
                      onClick={() => handleMarkListed(active)}
                      className="vs-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs text-emerald-400"
                    >
                      <Check className="h-3.5 w-3.5" /> Als Listed markieren
                    </button>
                  )}
                  <button
                    onClick={() => handleOpenOnVinted(active)}
                    className="vs-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs"
                  >
                    <ExternalLink className="h-3.5 w-3.5" /> Auf Vinted listen
                  </button>
                </div>
              </div>

              {/* Listing Photos */}
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--vs-text-muted)' }}>
                  Listing-Fotos
                </div>
                <p className="mt-0.5 text-[11px]" style={{ color: 'var(--vs-text-muted)' }}>
                  Diese Fotos werden beim Autofill auf Vinted übernommen — nicht die Inventar-Galerie.
                </p>
                <div className="mt-2 flex flex-wrap gap-2.5">
                  {active.images.map((img, i) => (
                    <div key={i} className="relative h-24 w-24 overflow-hidden rounded-xl border border-emerald-500/30">
                      <img src={img} alt="" className="h-full w-full object-cover" />
                      <button
                        type="button"
                        onClick={() => handleRemoveActiveImage(i)}
                        className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-slate-950/85 text-white hover:bg-red-500"
                        title="Foto entfernen"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={generatingPhoto}
                        onClick={() => handleReplaceActiveImageWithAi(i)}
                        className="absolute bottom-1 left-1 flex h-6 w-6 items-center justify-center rounded-lg bg-slate-950/85 text-emerald-300 hover:bg-emerald-500 hover:text-white disabled:opacity-50"
                        title="Dieses Foto durch KI Studio-Foto ersetzen"
                      >
                        {generatingPhoto ? <Loader2 className="h-3 w-3 animate-spin" /> : <Wand2 className="h-3 w-3" />}
                      </button>
                      <a
                        href={img}
                        download={`resellos-photo-${i + 1}.jpg`}
                        className="absolute bottom-1 right-1 flex h-6 w-6 items-center justify-center rounded-lg bg-slate-950/85 text-emerald-300 hover:bg-emerald-500 hover:text-white"
                        title="Foto herunterladen"
                      >
                        <Download className="h-3 w-3" />
                      </a>
                    </div>
                  ))}
                  <label className="flex h-24 w-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-emerald-500/40 text-emerald-400 hover:bg-emerald-500/10">
                    <Upload className="h-4 w-4" />
                    <span className="text-[11px] font-medium">+ Foto</span>
                    <input type="file" accept="image/*" multiple onChange={handleAddActivePhotos} className="hidden" />
                  </label>
                </div>
              </div>

              {/* Editable Title */}
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--vs-text-muted)' }}>
                    Titel
                  </label>
                  <button
                    onClick={() => copyText('title', active.title)}
                    className="inline-flex items-center gap-1 text-xs text-emerald-400 hover:underline"
                  >
                    {copiedField === 'title' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copiedField === 'title' ? 'Kopiert!' : 'Titel kopieren'}</span>
                  </button>
                </div>
                <input
                  value={active.title}
                  onChange={(e) => setActive({ ...active, title: e.target.value })}
                  className="vs-input font-semibold"
                />
              </div>

              {/* Editable Description */}
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--vs-text-muted)' }}>
                    Beschreibung &amp; Hashtags
                  </label>
                  <button
                    onClick={() => copyText('desc', active.description)}
                    className="inline-flex items-center gap-1 text-xs text-emerald-400 hover:underline"
                  >
                    {copiedField === 'desc' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copiedField === 'desc' ? 'Kopiert!' : 'Beschreibung kopieren'}</span>
                  </button>
                </div>
                <textarea
                  rows={10}
                  value={active.description}
                  onChange={(e) => setActive({ ...active, description: e.target.value })}
                  className="vs-input font-mono text-xs leading-relaxed"
                />
              </div>

              {/* Price with Fast Sale / Max Profit Quick Pills */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--vs-text-muted)' }}>
                    Preis (€)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={active.price}
                    onChange={(e) => setActive({ ...active, price: Number(e.target.value) })}
                    className="vs-input font-bold"
                  />
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {active.fast_sale_price && (
                      <button
                        type="button"
                        onClick={() => setActive({ ...active, price: active.fast_sale_price! })}
                        className="vs-period-pill text-[11px]"
                      >
                        Fast Sale: {formatEur(active.fast_sale_price)}
                      </button>
                    )}
                    {active.max_profit_price && (
                      <button
                        type="button"
                        onClick={() => setActive({ ...active, price: active.max_profit_price! })}
                        className="vs-period-pill text-[11px]"
                      >
                        Max Profit: {formatEur(active.max_profit_price)}
                      </button>
                    )}
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--vs-text-muted)' }}>
                    Kategorie (Vorschlag)
                  </label>
                  <input
                    value={active.suggested_category}
                    onChange={(e) => setActive({ ...active, suggested_category: e.target.value })}
                    className="vs-input"
                  />
                </div>
              </div>

              {/* Erkannte Eigenschaften */}
              {active.attributes.length > 0 && (
                <div className="vs-card-muted p-4">
                  <div className="mb-2 text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--vs-text-muted)' }}>
                    Erkannte Eigenschaften
                  </div>
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b" style={{ borderColor: 'var(--vs-border)', color: 'var(--vs-text-muted)' }}>
                        <th className="pb-1.5">Feld</th>
                        <th className="pb-1.5">Wert</th>
                        <th className="pb-1.5">Konfidenz</th>
                        <th className="pb-1.5">Quelle</th>
                      </tr>
                    </thead>
                    <tbody>
                      {active.attributes.map((a, idx) => (
                        <tr key={idx} className="border-b last:border-0" style={{ borderColor: 'var(--vs-border)' }}>
                          <td className="py-1.5 font-medium">{a.field}</td>
                          <td className="py-1.5">{a.value}</td>
                          <td className="py-1.5">{a.confidence}%</td>
                          <td className="py-1.5 text-emerald-400">{a.source}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Helper info matching ResellOS */}
              <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3.5 text-xs leading-relaxed" style={{ color: 'var(--vs-text-muted)' }}>
                <strong className="text-emerald-400">1-Klick Vinted Autofill:</strong> Klicke auf <strong>„Auf Vinted listen“</strong>.
                Es öffnet sich das Vinted-Verkaufsformular — klicke dort in der ResellOS-Leiste oben auf <strong>„Listing ausfüllen“</strong>,
                um Titel, Beschreibung, Hashtags, Preis und Fotos automatisch einzutragen.
              </div>
            </div>
          ) : (
            <div className="vs-card flex flex-col items-center justify-center py-16 text-center">
              <Tag className="h-10 w-10 text-emerald-400/50" />
              <div className="mt-3 font-semibold">Noch kein Listing ausgewählt</div>
              <p className="mt-1 text-sm" style={{ color: 'var(--vs-text-muted)' }}>
                Erstelle links dein erstes SEO-Listing für maximale Reichweite auf Vinted.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
