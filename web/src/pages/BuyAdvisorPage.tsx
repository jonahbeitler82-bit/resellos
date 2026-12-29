import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Sparkles,
  Upload,
  X,
  ExternalLink,
  ShoppingBag,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  Scale,
  ChevronLeft,
  ChevronRight,
  Link2,
  ClipboardPaste,
  Loader2,
} from 'lucide-react';
import { api, fileToBase64, formatDateTimeDe, formatEur } from '../api';
import type { AppSettings, BuyAdvisorAnalysis } from '../types';

interface BuyAdvisorPageProps {
  settings: AppSettings;
  compact?: boolean;
}

export const BuyAdvisorPage: React.FC<BuyAdvisorPageProps> = ({ settings, compact = false }) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [analyses, setAnalyses] = useState<BuyAdvisorAnalysis[]>([]);
  const [selected, setSelected] = useState<BuyAdvisorAnalysis | null>(null);
  const [running, setRunning] = useState(false);
  const [parsingUrl, setParsingUrl] = useState(false);
  const [quickUrl, setQuickUrl] = useState('');
  const [toast, setToast] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const autoHandledRef = useRef<string | null>(null);
  const pageSize = 6;

  const [form, setForm] = useState({
    title: '',
    asking_price: '',
    brand: '',
    category: '',
    size: '',
    condition: 'Sehr gut',
    color: '',
    vinted_url: '',
    description: '',
    images: [] as string[],
  });

  const load = async () => {
    const list = await api.getAnalyses();
    setAnalyses(list);
    if (!selected && list.length > 0) setSelected(list[0]);
  };

  useEffect(() => {
    load();
  }, []);

  const handleLoadFromVintedUrl = async (rawUrl: string, autoAnalyze = true) => {
    const cleaned = rawUrl.trim();
    if (!cleaned) return;
    setParsingUrl(true);
    try {
      const parsed = await api.parseVintedUrl(cleaned);
      const nextForm = {
        title: parsed.title || '',
        asking_price: parsed.asking_price != null ? String(parsed.asking_price) : '',
        brand: parsed.brand || '',
        category: '',
        size: parsed.size || '',
        condition: parsed.condition || 'Sehr gut',
        color: parsed.color || '',
        vinted_url: parsed.vinted_url || cleaned,
        description: parsed.description || '',
        images: parsed.images || [],
      };
      setForm(nextForm);
      setQuickUrl(parsed.vinted_url || cleaned);

      if (autoAnalyze && nextForm.title) {
        setRunning(true);
        try {
          const created = await api.runBuyAdvisor({
            ...nextForm,
            asking_price: nextForm.asking_price !== '' ? Number(nextForm.asking_price) : null,
            context: 'iPhone / Link-Import · Vinted',
          });
          await load();
          setSelected(created);
          setToast(
            parsed.fetched_live
              ? 'Vinted-Artikel live geladen & Buy Advisor abgeschlossen!'
              : 'Link übernommen (Fallback) — prüfe kurz den Preis oben!'
          );
          setTimeout(() => setToast(null), 5000);
        } finally {
          setRunning(false);
        }
      } else {
        setToast(
          parsed.fetched_live
            ? 'Artikeldaten von Vinted geladen — jetzt prüfen!'
            : 'Titel aus Link übernommen — Preis kurz ergänzen und starten.'
        );
        setTimeout(() => setToast(null), 4000);
      }
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Vinted-Link konnte nicht geladen werden.');
      setTimeout(() => setToast(null), 4500);
    } finally {
      setParsingUrl(false);
    }
  };

  useEffect(() => {
    const incomingUrl = searchParams.get('vintedUrl') || searchParams.get('url');
    if (incomingUrl && autoHandledRef.current !== incomingUrl) {
      autoHandledRef.current = incomingUrl;
      setQuickUrl(incomingUrl);
      const auto = searchParams.get('auto') !== '0';
      setSearchParams({}, { replace: true });
      void handleLoadFromVintedUrl(incomingUrl, auto);
    }
  }, [searchParams]);

  const handlePasteClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text?.trim()) {
        setToast('Zwischenablage ist leer — kopiere erst einen Vinted-Link.');
        setTimeout(() => setToast(null), 3500);
        return;
      }
      setQuickUrl(text.trim());
      await handleLoadFromVintedUrl(text.trim(), true);
    } catch {
      setToast('Tippe kurz ins Link-Feld und wähle „Einsetzen“ (iOS Clipboard-Schutz).');
      setTimeout(() => setToast(null), 4000);
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    const b64 = await Promise.all(files.map(fileToBase64));
    setForm((p) => ({ ...p, images: [...p.images, ...b64].slice(0, 4) }));
  };

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    setRunning(true);
    try {
      const created = await api.runBuyAdvisor({
        ...form,
        asking_price: form.asking_price !== '' ? Number(form.asking_price) : null,
        context: compact ? 'Extension · Vinted' : 'Web · Manuell',
      });
      await load();
      setSelected(created);
      if (created.ai_warning) {
        setToast(`KI-Fallback aktiv (${created.ai_warning}) — Marktanalyse aus interner Preisliste erstellt.`);
      } else {
        setToast('Buy Advisor Analyse abgeschlossen!');
      }
      setTimeout(() => setToast(null), 5000);
    } finally {
      setRunning(false);
    }
  };

  const handleImportAsPurchase = async (a: BuyAdvisorAnalysis) => {
    const attr = (field: string) => a.attributes.find((x) => x.field.toLowerCase() === field.toLowerCase())?.value || '';
    await api.importPurchase({
      title: a.title,
      price: a.asking_price ?? a.max_buy_price,
      listing_price: a.estimated_resale,
      brand: attr('Marke'),
      category: attr('Kategorie'),
      size: attr('Größe'),
      condition: attr('Zustand'),
      color: attr('Farbe'),
      vinted_url: a.vinted_url,
      images: a.images,
      notes: `Übernommen aus Buy Advisor (Empfehlung: ${a.recommendation}, Konfidenz ${a.confidence}%)`,
    });
    setToast('Als Einkauf ins Inventar übernommen!');
    setTimeout(() => setToast(null), 3500);
  };

  const handleDelete = async (id: string) => {
    await api.deleteAnalysis(id);
    const list = await api.getAnalyses();
    setAnalyses(list);
    if (selected?.id === id) setSelected(list[0] || null);
  };

  const totalPages = Math.max(1, Math.ceil(analyses.length / pageSize));
  const paginated = analyses.slice((page - 1) * pageSize, page * pageSize);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Buy Advisor</h1>
        <p className="mt-1 text-sm" style={{ color: 'var(--vs-text-muted)' }}>
          KI-gestützte Deal-Bewertung mit Wiederverkaufsschätzung (Fast Sale &amp; Max Profit), Max. Kaufpreis, Risiken &amp; Marktdaten — unbegrenzt im Pro-Modus.
        </p>
      </div>

      {toast && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-3 text-sm text-emerald-300">
          {toast}
        </div>
      )}

      <div className={`grid gap-6 ${compact ? 'grid-cols-1' : 'lg:grid-cols-[420px_1fr]'}`}>
        {/* Left: Input Form */}
        <form onSubmit={handleAnalyze} className="vs-card h-fit space-y-4 p-4 sm:p-5">
          {/* iPhone / Safari / Arc Search Quick Vinted Link Importer */}
          <div
            className="rounded-xl p-3 space-y-2.5"
            style={{
              background: 'linear-gradient(135deg, rgba(59,130,246,0.12), rgba(34,211,238,0.08))',
              border: '1px solid var(--vs-border-strong)',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-400">
                <Link2 className="h-3.5 w-3.5" />
                <span>Vinted-Link direkt prüfen (iPhone / Arc / Safari)</span>
              </div>
              <button
                type="button"
                disabled={parsingUrl || running}
                onClick={handlePasteClipboard}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/30"
              >
                <ClipboardPaste className="h-3 w-3" />
                <span>Einfügen</span>
              </button>
            </div>
            <div className="flex gap-2">
              <input
                type="url"
                value={quickUrl}
                onChange={(e) => setQuickUrl(e.target.value)}
                placeholder="https://www.vinted.de/items/..."
                className="vs-input flex-1"
              />
              <button
                type="button"
                disabled={!quickUrl.trim() || parsingUrl || running}
                onClick={() => handleLoadFromVintedUrl(quickUrl, true)}
                className="vs-btn-primary shrink-0 px-3.5 py-2 text-xs inline-flex items-center gap-1.5"
              >
                {parsingUrl ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                <span>{parsingUrl ? 'Lädt...' : 'Prüfen'}</span>
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold">Deal prüfen</h2>
            <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-400">
              {settings.ai_provider === 'colab_ollama' && settings.colab_ollama_url
                ? 'Colab GPU Vision'
                : settings.ai_provider === 'offline' || !settings.has_ai_api_key
                ? 'Parser + Preisliste'
                : `${settings.ai_provider.toUpperCase()} Vision`}
            </span>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>
              Titel / Artikelbeschreibung *
            </label>
            <input
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="z. B. Carhartt Detroit Jacket Schwarz Gr. L"
              className="vs-input"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>
                Kaufpreis (€)
              </label>
              <input
                type="number"
                step="0.01"
                value={form.asking_price}
                onChange={(e) => setForm({ ...form, asking_price: e.target.value })}
                placeholder="15,00"
                className="vs-input"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>
                Marke (optional)
              </label>
              <input
                value={form.brand}
                onChange={(e) => setForm({ ...form, brand: e.target.value })}
                placeholder="Auto-Erkennung"
                className="vs-input"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>Größe</label>
              <input value={form.size} onChange={(e) => setForm({ ...form, size: e.target.value })} placeholder="L" className="vs-input" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>Zustand</label>
              <select value={form.condition} onChange={(e) => setForm({ ...form, condition: e.target.value })} className="vs-input">
                <option value="Neu mit Etikett">Neu m. Etikett</option>
                <option value="Neu ohne Etikett">Neu o. Etikett</option>
                <option value="Sehr gut">Sehr gut</option>
                <option value="Gut">Gut</option>
                <option value="Zufriedenstellend">Zufriedenst.</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>Farbe</label>
              <input value={form.color} onChange={(e) => setForm({ ...form, color: e.target.value })} placeholder="Schwarz" className="vs-input" />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>
              Vinted Link (optional)
            </label>
            <input
              value={form.vinted_url}
              onChange={(e) => setForm({ ...form, vinted_url: e.target.value })}
              placeholder="https://www.vinted.de/items/..."
              className="vs-input"
            />
          </div>

          {/* Photos */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>
              Artikel-Fotos (für Bild-KI Analyse)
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
          </div>

          <button
            type="submit"
            disabled={running}
            className="vs-btn-primary flex w-full items-center justify-center gap-2 py-2.5 text-sm"
          >
            <Sparkles className="h-4 w-4" />
            <span>{running ? 'Analysiere Deal...' : 'Buy Advisor starten'}</span>
          </button>
        </form>

        {/* Right: Exact ResellOS Buy Advisor Details Card */}
        <div className="space-y-5">
          {selected ? (
            <div className="vs-card p-5 sm:p-6">
              <div className="mb-4 flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold">Buy Advisor Details</h2>
                  <div className="mt-2 grid gap-1 text-xs">
                    <div className="flex gap-2">
                      <span className="w-20 font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>AKTION</span>
                      <span>Buy Advisor</span>
                    </div>
                    <div className="flex gap-2">
                      <span className="w-20 font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>KONTEXT</span>
                      <span>{selected.context}</span>
                    </div>
                    <div className="flex gap-2">
                      <span className="w-20 font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>LISTING</span>
                      <span className="font-medium">{selected.title}</span>
                    </div>
                  </div>
                </div>
                <button
                  onClick={() => handleImportAsPurchase(selected)}
                  className="vs-btn-primary inline-flex shrink-0 items-center gap-1.5 px-3.5 py-2 text-xs"
                >
                  <ShoppingBag className="h-3.5 w-3.5" />
                  <span>Als Einkauf speichern</span>
                </button>
              </div>

              {/* Inner Summary Card */}
              <div className="vs-card-muted space-y-5 p-4 sm:p-5">
                {/* Recommendation & Confidence */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <RecommendationBadge rec={selected.recommendation} />
                    <span className="text-sm font-medium" style={{ color: 'var(--vs-text-muted)' }}>
                      Konfidenz: <strong style={{ color: 'var(--vs-text)' }}>{selected.confidence}%</strong>
                    </span>
                  </div>
                  {selected.asking_price !== null && (() => {
                    const fee = selected.asking_price > 0 ? Math.round((0.7 + selected.asking_price * 0.05) * 100) / 100 : 0;
                    return (
                      <span className="text-xs" style={{ color: 'var(--vs-text-muted)' }}>
                        Angebotspreis: <strong style={{ color: 'var(--vs-text)' }}>{formatEur(selected.asking_price)}</strong>
                        {fee > 0 && (
                          <>
                            {' '}+ <strong className="text-amber-300">{formatEur(fee)} Vinted-Fee</strong> ={' '}
                            <strong className="text-emerald-400">{formatEur(selected.asking_price + fee)}</strong>
                          </>
                        )}
                      </span>
                    );
                  })()}
                </div>

                {/* Valuation Metrics */}
                <div className="grid gap-3 sm:grid-cols-4">
                  <MetricBox label="Geschätzter Wiederverkauf" value={formatEur(selected.estimated_resale)} highlight="sky" />
                  <MetricBox label="Max. Kaufpreis" value={formatEur(selected.max_buy_price)} highlight="emerald" />
                  <MetricBox label="Fast Sale" value={formatEur(selected.fast_sale_price)} />
                  <MetricBox label="Max Profit" value={formatEur(selected.max_profit_price)} />
                </div>

                {/* Reasons & Risks */}
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-400">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Gründe
                    </div>
                    <ul className="space-y-1.5 text-sm">
                      {selected.reasons.map((r, i) => (
                        <li key={i} className="flex gap-2">
                          <span className="text-emerald-400">•</span>
                          <span>{r}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-400">
                      <AlertTriangle className="h-3.5 w-3.5" /> Risiken
                    </div>
                    <ul className="space-y-1.5 text-sm">
                      {selected.risks.map((r, i) => (
                        <li key={i} className="flex gap-2">
                          <span className="text-amber-400">•</span>
                          <span>{r}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                {/* Erkannte Eigenschaften 4-Column Table */}
                <div className="border-t pt-4" style={{ borderColor: 'var(--vs-border)' }}>
                  <div className="mb-2.5 text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--vs-text-muted)' }}>
                    Erkannte Eigenschaften
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b" style={{ borderColor: 'var(--vs-border)', color: 'var(--vs-text-muted)' }}>
                          <th className="pb-2 font-semibold">Feld</th>
                          <th className="pb-2 font-semibold">Wert</th>
                          <th className="pb-2 font-semibold">Konfidenz</th>
                          <th className="pb-2 font-semibold">Quelle</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selected.attributes.map((a, idx) => (
                          <tr key={idx} className="border-b last:border-0" style={{ borderColor: 'var(--vs-border)' }}>
                            <td className="py-2 font-medium">{a.field}</td>
                            <td className="py-2">{a.value}</td>
                            <td className="py-2">{a.confidence}%</td>
                            <td className="py-2">
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                  a.source === 'Bild'
                                    ? 'bg-purple-500/15 text-purple-300'
                                    : 'bg-emerald-500/15 text-emerald-300'
                                }`}
                              >
                                {a.source}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Marktdaten */}
                <div className="border-t pt-4" style={{ borderColor: 'var(--vs-border)' }}>
                  <div className="mb-2.5 flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--vs-text-muted)' }}>
                      Marktdaten
                    </span>
                    <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-cyan-300">
                      {selected.market_data.stage || 'Stufe 2: Marke + Kategorie'}
                    </span>
                    <span className="rounded-full bg-blue-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-blue-300">
                      {selected.market_data.source || 'Interne Preisliste'}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-3 text-xs">
                    <div>
                      <div style={{ color: 'var(--vs-text-muted)' }}>Median</div>
                      <div className="mt-0.5 text-sm font-bold">{formatEur(selected.market_data.median)}</div>
                    </div>
                    <div>
                      <div style={{ color: 'var(--vs-text-muted)' }}>Spanne</div>
                      <div className="mt-0.5 text-sm font-bold">
                        {formatEur(selected.market_data.min)} – {formatEur(selected.market_data.max)}
                      </div>
                    </div>
                    <div>
                      <div style={{ color: 'var(--vs-text-muted)' }}>Stichprobe</div>
                      <div className="mt-0.5 text-sm font-bold">{selected.market_data.sample_size}</div>
                    </div>
                  </div>
                  <div className="mt-3 text-[11px]" style={{ color: 'var(--vs-text-muted)' }}>
                    Analyse vom {formatDateTimeDe(selected.created_at)} · Engine: {selected.ai_used}
                  </div>
                </div>
              </div>

              {selected.vinted_url && (
                <div className="mt-4">
                  <a
                    href={selected.vinted_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-400 hover:underline"
                  >
                    <ExternalLink className="h-4 w-4" />
                    <span>Auf Vinted ansehen</span>
                  </a>
                </div>
              )}
            </div>
          ) : (
            <div className="vs-card flex flex-col items-center justify-center py-16 text-center">
              <Scale className="h-10 w-10 text-emerald-400/50" />
              <div className="mt-3 font-semibold">Noch keine Analyse ausgewählt</div>
              <p className="mt-1 text-sm" style={{ color: 'var(--vs-text-muted)' }}>
                Starte links eine Deal-Analyse oder nutze den Buy Advisor direkt auf Vinted per Chrome-Extension.
              </p>
            </div>
          )}

          {/* Analysis History with Pagination */}
          <div className="vs-card p-5">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold">Letzte Analysen ({analyses.length})</h3>
              <div className="flex items-center gap-1.5 text-xs">
                <button
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                  className="vs-btn-secondary p-1 disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <span className="px-2">
                  {page} / {totalPages}
                </span>
                <button
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="vs-btn-secondary p-1 disabled:opacity-40"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            <div className="space-y-2">
              {paginated.map((a) => (
                <div
                  key={a.id}
                  onClick={() => setSelected(a)}
                  className={`vs-card-muted flex cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5 transition ${
                    selected?.id === a.id ? 'border-emerald-400' : 'hover:border-emerald-500/30'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium">{a.title}</div>
                    <div className="text-[11px]" style={{ color: 'var(--vs-text-muted)' }}>
                      {formatDateTimeDe(a.created_at)} · Wiederverkauf {formatEur(a.estimated_resale)} · Max EK {formatEur(a.max_buy_price)}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <RecommendationBadge rec={a.recommendation} small />
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDelete(a.id);
                      }}
                      className="rounded p-1 text-red-400 hover:bg-red-500/10"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

const RecommendationBadge: React.FC<{ rec: 'buy' | 'negotiate' | 'skip'; small?: boolean }> = ({ rec, small }) => {
  const map = {
    buy: { text: 'Kaufen', cls: 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40' },
    negotiate: { text: 'Verhandeln', cls: 'bg-amber-500/20 text-amber-300 border-amber-500/40' },
    skip: { text: 'Nicht kaufen', cls: 'bg-red-500/20 text-red-400 border-red-500/40' },
  };
  const cfg = map[rec] || map.negotiate;
  return (
    <span
      className={`inline-flex items-center rounded-full border font-bold ${cfg.cls} ${
        small ? 'px-2 py-0.5 text-[11px]' : 'px-3 py-1 text-xs'
      }`}
    >
      {cfg.text}
    </span>
  );
};

const MetricBox: React.FC<{ label: string; value: string; highlight?: 'sky' | 'emerald' }> = ({
  label,
  value,
  highlight,
}) => (
  <div className="rounded-xl p-3" style={{ background: 'var(--vs-surface)', border: '1px solid var(--vs-border)' }}>
    <div className="text-[11px]" style={{ color: 'var(--vs-text-muted)' }}>
      {label}
    </div>
    <div
      className={`mt-1 text-lg font-bold ${
        highlight === 'sky' ? 'text-emerald-400' : highlight === 'emerald' ? 'text-emerald-400' : ''
      }`}
    >
      {value}
    </div>
  </div>
);
