import React, { useEffect, useState } from 'react';
import {
  RefreshCw,
  ShieldCheck,
  Play,
  FlaskConical,
  CheckCircle2,
  Lock,
  ExternalLink,
  Trash2,
  AlertTriangle,
  Clock,
  Sparkles,
  Package,
  X,
  Check,
  Copy,
} from 'lucide-react';
import { api, fileToBase64, formatDateTimeDe, formatEur } from '../api';
import type { RelistDryRunResult, RelistItem, RelistJob } from '../types';

export const RelisterPage: React.FC = () => {
  const [items, setItems] = useState<RelistItem[]>([]);
  const [activeJobs, setActiveJobs] = useState<RelistJob[]>([]);
  const [currentJob, setCurrentJob] = useState<RelistJob | null>(null);
  const [history, setHistory] = useState<RelistJob[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [priceAdjust, setPriceAdjust] = useState<string>('0');
  const [dryRunResult, setDryRunResult] = useState<RelistDryRunResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ msg: string; err?: boolean } | null>(null);

  // Active job step controls
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editPrice, setEditPrice] = useState('');
  const [newUrlInput, setNewUrlInput] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [rewriting, setRewriting] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  const notify = (msg: string, err = false) => {
    setToast({ msg, err });
    setTimeout(() => setToast(null), 5000);
  };

  const load = async () => {
    setLoading(true);
    try {
      const [res, hist] = await Promise.all([api.getRelistItems(), api.getRelistHistory()]);
      setItems(res.items);
      setActiveJobs(res.active_jobs);
      setCurrentJob(res.current_job);
      setHistory(hist);
      if (res.current_job) {
        setEditTitle(res.current_job.snapshot?.title || '');
        setEditDesc(res.current_job.snapshot?.description || '');
        setEditPrice(String(res.current_job.snapshot?.price ?? res.current_job.new_price ?? ''));
        setNewUrlInput(res.current_job.new_vinted_url || '');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const selectByAge = (minDays: number) => {
    setSelectedIds(items.filter((i) => i.age_days >= minDays).map((i) => i.id));
  };

  const handleDryRun = async () => {
    if (selectedIds.length === 0) {
      notify('Wähle zuerst mindestens einen gelisteten Artikel aus.', true);
      return;
    }
    try {
      const res = await api.runRelistDryRun({
        item_ids: selectedIds,
        price_adjust_eur: Number(priceAdjust) || 0,
      });
      setDryRunResult(res);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Trockenlauf fehlgeschlagen', true);
    }
  };

  const handleStartLive = async () => {
    if (selectedIds.length === 0) {
      notify('Wähle zuerst mindestens einen gelisteten Artikel aus.', true);
      return;
    }
    try {
      await api.startRelist({
        item_ids: selectedIds,
        price_adjust_eur: Number(priceAdjust) || 0,
      });
      setDryRunResult(null);
      await load();
      notify('Relist gestartet! Schritt 1: Neue Anzeige auf Vinted erstellen.');
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Start fehlgeschlagen', true);
    }
  };

  const handleRewriteWithAi = async () => {
    if (!currentJob) return;
    setRewriting(true);
    try {
      const res = await api.rewriteRelistDescription(currentJob.id, {
        title: editTitle,
        description: editDesc,
      });
      setEditTitle(res.job.snapshot.title || editTitle);
      setEditDesc(res.job.snapshot.description || editDesc);
      setCurrentJob(res.job);
      notify('Beschreibung minimal & natürlich ohne Emojis angepasst!');
    } catch (e) {
      notify(e instanceof Error ? e.message : 'KI-Umformulierung fehlgeschlagen', true);
    } finally {
      setRewriting(false);
    }
  };

  const handleMakeCoverPhoto = async (index: number) => {
    if (!currentJob || index === 0) return;
    const imgs = [...(currentJob.snapshot.images || [])];
    const [picked] = imgs.splice(index, 1);
    imgs.unshift(picked);
    const updated = await api.updateRelistSnapshot(currentJob.id, { images: imgs });
    setCurrentJob(updated);
    notify('Neues Titelbild (#1) festgelegt!');
  };

  const handleAddCoverPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!currentJob) return;
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    const converted = await Promise.all(files.map(fileToBase64));
    const imgs = [...converted, ...(currentJob.snapshot.images || [])];
    const updated = await api.updateRelistSnapshot(currentJob.id, { images: imgs });
    setCurrentJob(updated);
    notify('Neues Foto als Titelbild hinzugefügt!');
  };

  const handleOpenCreateOnVinted = async () => {
    if (!currentJob) return;
    await api.updateRelistSnapshot(currentJob.id, {
      title: editTitle,
      description: editDesc,
      price: Number(editPrice) || currentJob.snapshot.price,
    });
    window.open('https://www.vinted.de/items/new', '_blank', 'noopener,noreferrer');
    notify('Vinted-Formular geöffnet! Klicke oben in der ResellOS-Leiste auf „Relist ausfüllen“.');
  };

  const handleVerifyNewListing = async () => {
    if (!currentJob) return;
    setVerifying(true);
    try {
      await api.verifyRelistJob(currentJob.id, newUrlInput);
      await load();
      notify('Schritt 2 bestätigt! Neue Anzeige ist online — Schritt 3 (Alte löschen) ist jetzt freigeschaltet.');
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Prüfung fehlgeschlagen', true);
    } finally {
      setVerifying(false);
    }
  };

  const handleCompleteDelete = async () => {
    if (!currentJob) return;
    try {
      const res = await api.completeRelistJob(currentJob.id);
      setNewUrlInput('');
      await load();
      notify(
        res.next_job
          ? 'Relist abgeschlossen! Nächster Artikel aus deiner Auswahl ist direkt bereit.'
          : 'Relist komplett abgeschlossen! Artikel startet frisch bei 0 Tagen.'
      );
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Abschluss fehlgeschlagen', true);
    }
  };

  const handleCancelJob = async () => {
    if (!currentJob) return;
    await api.cancelRelistJob(currentJob.id);
    await load();
    notify('Relist-Job abgebrochen — deine alte Anzeige wurde nicht angerührt.');
  };

  const copyField = (k: string, val: string) => {
    navigator.clipboard.writeText(val);
    setCopied(k);
    setTimeout(() => setCopied(null), 1600);
  };

  const completedCount = history.filter((h) => h.status === 'completed').length;
  const savedBumpEur = Math.round(completedCount * 1.33 * 100) / 100;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold text-emerald-300">
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Vinted Relister · Gratis Push-Alternative</span>
          </div>
          <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">Anzeigen sicher neu einstellen</h1>
          <p className="mt-1 text-sm" style={{ color: 'var(--vs-text-muted)' }}>
            Vinted sortiert nach Aktualität — mit Trockenlauf und fester 3-Schritte-Sicherheitsreihenfolge holst du dir in unter 1 Minute frische Aufrufe zurück.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="vs-card-muted px-4 py-2 text-right">
            <div className="text-[10px] uppercase tracking-wider" style={{ color: 'var(--vs-text-muted)' }}>
              Erfolgreiche Relists
            </div>
            <div className="text-sm font-bold text-emerald-400">
              {completedCount}× · ~{formatEur(savedBumpEur)} Bump gespart
            </div>
          </div>
          <button onClick={load} className="vs-btn-secondary p-2.5" title="Aktualisieren">
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </div>

      {toast && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm ${
            toast.err
              ? 'border-red-500/40 bg-red-500/15 text-red-300'
              : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
          }`}
        >
          {toast.msg}
        </div>
      )}

      {/* 3-Step Safety Order Banner */}
      <div className="vs-card p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-400">
            <ShieldCheck className="h-4 w-4" />
            <span>Immer in dieser Sicherheits-Reihenfolge</span>
          </div>
          <span className="text-xs" style={{ color: 'var(--vs-text-muted)' }}>
            Hinweis: Alte Likes fallen weg — dafür startet das neue Inserat wieder ganz oben im Feed.
          </span>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          {[
            { n: '1', title: 'Neue Anzeige rein', desc: 'Fotos, Titel, Beschreibung & Preis per 1-Klick-Autofill auf Vinted erstellen.' },
            { n: '2', title: 'Prüfen, ob sie online ist', desc: 'Neue Anzeige wird erst verifiziert — Schritt 3 bleibt bis dahin gesperrt.' },
            { n: '3', title: 'Erst dann die alte löschen', desc: 'Altes Inserat sicher entfernen, Alter springt wieder auf 0 Tage.' },
          ].map((s) => (
            <div key={s.n} className="vs-card-muted flex items-start gap-3 p-3.5">
              <span
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                style={{ background: 'linear-gradient(135deg, var(--vs-gradient-from), var(--vs-gradient-to))' }}
              >
                {s.n}
              </span>
              <div>
                <div className="text-xs font-bold">{s.title}</div>
                <div className="mt-0.5 text-[11px] leading-relaxed" style={{ color: 'var(--vs-text-muted)' }}>
                  {s.desc}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ACTIVE 3-STEP RELIST RUNNER */}
      {currentJob && (
        <div className="vs-card border-emerald-500/40 p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4" style={{ borderColor: 'var(--vs-border)' }}>
            <div className="flex items-center gap-3">
              {currentJob.snapshot.images?.[0] ? (
                <img
                  src={currentJob.snapshot.images[0]}
                  alt=""
                  className="h-12 w-12 rounded-xl object-cover border border-emerald-500/30"
                />
              ) : (
                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
                  <Package className="h-5 w-5" />
                </div>
              )}
              <div>
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
                    AKTIVER RELIST-JOB
                  </span>
                  {activeJobs.length > 1 && (
                    <span className="text-xs" style={{ color: 'var(--vs-text-muted)' }}>
                      + {activeJobs.length - 1} weitere in Warteschlange
                    </span>
                  )}
                </div>
                <h2 className="mt-1 text-base font-bold">{currentJob.snapshot.title}</h2>
              </div>
            </div>
            <button
              onClick={handleCancelJob}
              className="vs-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs text-red-400"
            >
              <X className="h-3.5 w-3.5" /> Abbrechen
            </button>
          </div>

          <div className="grid gap-5 lg:grid-cols-3">
            {/* STEP 1 */}
            <div
              className={`vs-card-muted p-4 space-y-3 ${
                currentJob.status === 'step1_creating' ? 'ring-2 ring-emerald-400' : ''
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                  Schritt 1 · Neue Anzeige rein
                </span>
                {currentJob.verified_online_at && <CheckCircle2 className="h-4 w-4 text-emerald-400" />}
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-[11px] font-semibold" style={{ color: 'var(--vs-text-muted)' }}>Titel</label>
                  <button onClick={() => copyField('t', editTitle)} className="text-[11px] text-emerald-400 inline-flex items-center gap-1">
                    {copied === 't' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />} Kopieren
                  </button>
                </div>
                <input value={editTitle} onChange={(e) => setEditTitle(e.target.value)} className="vs-input text-xs" />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label className="text-[11px] font-semibold" style={{ color: 'var(--vs-text-muted)' }}>Beschreibung (ohne Emojis)</label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleRewriteWithAi}
                      disabled={rewriting}
                      className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-50"
                    >
                      <Sparkles className={`h-3 w-3 ${rewriting ? 'animate-spin' : ''}`} />
                      <span>{rewriting ? 'Formuliere um...' : 'KI minimal anpassen'}</span>
                    </button>
                    <button onClick={() => copyField('d', editDesc)} className="text-[11px] text-emerald-400 inline-flex items-center gap-1">
                      {copied === 'd' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />} Kopieren
                    </button>
                  </div>
                </div>
                <textarea rows={6} value={editDesc} onChange={(e) => setEditDesc(e.target.value)} className="vs-input text-xs leading-relaxed" />
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label className="text-[11px] font-semibold" style={{ color: 'var(--vs-text-muted)' }}>
                    Fotos ({currentJob.snapshot.images?.length || 0}) · Klick = neues Titelbild
                  </label>
                  <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-400">
                    Frischer Hash aktiv
                  </span>
                </div>
                <div className="mb-2.5 flex flex-wrap items-center gap-1.5">
                  {(currentJob.snapshot.images || []).map((img, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => handleMakeCoverPhoto(i)}
                      title={i === 0 ? 'Aktuelles Titelbild' : 'Als neues Titelbild nach vorne setzen'}
                      className={`relative h-14 w-14 overflow-hidden rounded-lg border-2 transition hover:scale-105 ${
                        i === 0 ? 'border-emerald-400' : 'border-transparent opacity-80 hover:opacity-100'
                      }`}
                    >
                      <img src={img} alt="" className="h-full w-full object-cover" />
                      {i === 0 && (
                        <span className="absolute inset-x-0 bottom-0 bg-emerald-500/90 py-0.5 text-[9px] font-bold text-slate-950">
                          Titelbild
                        </span>
                      )}
                    </button>
                  ))}
                  <label
                    title="Eigenes neues Foto als Titelbild hinzufügen"
                    className="flex h-14 w-14 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-emerald-500/40 text-[10px] font-semibold text-emerald-400 hover:bg-emerald-500/10"
                  >
                    <span>+ Neu</span>
                    <input type="file" accept="image/*" onChange={handleAddCoverPhoto} className="hidden" />
                  </label>
                </div>
                <label className="mb-1 block text-[11px] font-semibold" style={{ color: 'var(--vs-text-muted)' }}>
                  Neuer Preis (€)
                </label>
                <input type="number" step="0.01" value={editPrice} onChange={(e) => setEditPrice(e.target.value)} className="vs-input text-xs font-bold" />
              </div>

              <button
                onClick={handleOpenCreateOnVinted}
                className="vs-btn-primary flex w-full items-center justify-center gap-2 py-2.5 text-xs"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>Auf Vinted neu einstellen (Autofill)</span>
              </button>
            </div>

            {/* STEP 2 */}
            <div
              className={`vs-card-muted p-4 flex flex-col justify-between space-y-3 ${
                !currentJob.verified_online_at ? 'border-emerald-500/30' : 'border-emerald-500/40'
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                    Schritt 2 · Online prüfen
                  </span>
                  {currentJob.verified_online_at ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-400">
                      <CheckCircle2 className="h-3 w-3" /> Online ✓
                    </span>
                  ) : (
                    <span className="text-[11px] text-amber-300">Wartet auf neue URL</span>
                  )}
                </div>

                <p className="text-xs leading-relaxed" style={{ color: 'var(--vs-text-muted)' }}>
                  Sobald deine neue Anzeige veröffentlicht ist, klicke auf Vinted oben in der Leiste auf{' '}
                  <strong>„Als neue Relist-Anzeige bestätigen“</strong> — oder füge die neue Vinted-URL hier ein:
                </p>

                <div>
                  <label className="mb-1 block text-[11px] font-semibold" style={{ color: 'var(--vs-text-muted)' }}>
                    Neue Vinted-Anzeigen-URL
                  </label>
                  <input
                    value={newUrlInput}
                    onChange={(e) => setNewUrlInput(e.target.value)}
                    placeholder="https://www.vinted.de/items/..."
                    className="vs-input text-xs"
                  />
                </div>
              </div>

              <button
                onClick={handleVerifyNewListing}
                disabled={verifying || !newUrlInput.trim()}
                className="vs-btn-primary flex w-full items-center justify-center gap-2 py-2.5 text-xs"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>{verifying ? 'Prüfe Anzeige...' : 'Neue Anzeige prüfen & bestätigen'}</span>
              </button>
            </div>

            {/* STEP 3 */}
            <div
              className={`vs-card-muted p-4 flex flex-col justify-between space-y-3 ${
                currentJob.status === 'step3_ready_delete'
                  ? 'ring-2 ring-emerald-400'
                  : 'opacity-65'
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                    Schritt 3 · Alte löschen
                  </span>
                  {currentJob.verified_online_at ? (
                    <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-400">
                      Freigeschaltet
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-slate-700/60 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
                      <Lock className="h-3 w-3" /> Gesperrt
                    </span>
                  )}
                </div>

                {!currentJob.verified_online_at ? (
                  <p className="text-xs leading-relaxed" style={{ color: 'var(--vs-text-muted)' }}>
                    Sicherheits-Sperre aktiv: Die alte Anzeige wird erst freigegeben, nachdem Schritt 2 bestätigt hat, dass deine neue Anzeige live ist.
                  </p>
                ) : (
                  <p className="text-xs leading-relaxed text-emerald-300">
                    Neue Anzeige ist verifiziert online! Öffne jetzt die alte Anzeige, lösche sie auf Vinted und schließe den Job ab.
                  </p>
                )}

                {currentJob.old_vinted_url && (
                  <a
                    href={currentJob.old_vinted_url}
                    target="_blank"
                    rel="noreferrer"
                    className={`vs-btn-secondary flex w-full items-center justify-center gap-2 py-2 text-xs ${
                      !currentJob.verified_online_at ? 'pointer-events-none opacity-40' : ''
                    }`}
                    style={{ textDecoration: 'none' }}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-red-400" />
                    <span>Alte Anzeige auf Vinted öffnen</span>
                  </a>
                )}
              </div>

              <button
                onClick={handleCompleteDelete}
                disabled={!currentJob.verified_online_at}
                className="vs-btn-primary flex w-full items-center justify-center gap-2 py-2.5 text-xs"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Alte gelöscht → Relist abschließen</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DRY RUN PREVIEW PANEL */}
      {dryRunResult && (
        <div className="vs-card border-amber-400/40 p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15 text-amber-300">
                <FlaskConical className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-bold">
                  Trockenlauf-Vorschau ({dryRunResult.count} Artikel) — verändert nichts
                </h2>
                <p className="text-xs" style={{ color: 'var(--vs-text-muted)' }}>
                  Geschätzte Dauer: ~{dryRunResult.estimated_minutes} Min · Ersparnis gegenüber Vinted-Bump: ~{formatEur(dryRunResult.saved_bump_eur)}
                </p>
              </div>
            </div>
            <div className="flex gap-2">
              <button onClick={() => setDryRunResult(null)} className="vs-btn-secondary px-3 py-2 text-xs">
                Schließen
              </button>
              <button onClick={handleStartLive} className="vs-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs">
                <Play className="h-3.5 w-3.5" /> Jetzt echt starten (3 Schritte)
              </button>
            </div>
          </div>

          <div className="space-y-2.5">
            {dryRunResult.items.map((it) => (
              <div key={it.inventory_item_id} className="vs-card-muted p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <CheckCircle2 className={`h-4 w-4 ${it.ready ? 'text-emerald-400' : 'text-amber-400'}`} />
                    <span className="text-sm font-semibold">Würde neu eingestellt: {it.title}</span>
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-slate-300">
                      Alter: {it.age_days} Tage → 0 Tage
                    </span>
                    <span className="font-bold text-emerald-400">
                      {formatEur(it.old_price)} → {formatEur(it.new_price)}
                    </span>
                    <span style={{ color: 'var(--vs-text-muted)' }}>{it.photo_count} Fotos</span>
                  </div>
                </div>
                {it.warnings.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {it.warnings.map((w, idx) => (
                      <span
                        key={idx}
                        className="inline-flex items-center gap-1 rounded-lg bg-amber-500/10 px-2.5 py-1 text-[11px] text-amber-300"
                      >
                        <AlertTriangle className="h-3 w-3 shrink-0" /> {w}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ACTIVE LISTED ITEMS SELECTION */}
      <div className="vs-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-base font-bold">Deine aktiven Vinted-Anzeigen ({items.length})</h2>
            <p className="text-xs" style={{ color: 'var(--vs-text-muted)' }}>
              Wähle die Anzeigen aus, die wieder ganz oben im Vinted-Feed erscheinen sollen.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button onClick={() => setSelectedIds(items.map((i) => i.id))} className="vs-period-pill">
              Alle ({items.length})
            </button>
            <button onClick={() => selectByAge(14)} className="vs-period-pill">
              ≥ 14 Tage ({items.filter((i) => i.age_days >= 14).length})
            </button>
            <button onClick={() => selectByAge(28)} className="vs-period-pill">
              ≥ 28 Tage ({items.filter((i) => i.age_days >= 28).length})
            </button>
            <button onClick={() => setSelectedIds([])} className="vs-period-pill">
              Keine
            </button>
          </div>
        </div>

        {/* Controls Bar */}
        <div className="vs-card-muted flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5 text-xs">
            <span style={{ color: 'var(--vs-text-muted)' }}>Preis-Anpassung beim Relist (€):</span>
            <input
              type="number"
              step="0.5"
              value={priceAdjust}
              onChange={(e) => setPriceAdjust(e.target.value)}
              className="vs-input w-24 py-1.5 text-xs"
            />
            <span className="text-[11px]" style={{ color: 'var(--vs-text-muted)' }}>
              (0 = gleicher Preis, z. B. -1 für leichten Rabatt)
            </span>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              onClick={handleDryRun}
              disabled={selectedIds.length === 0}
              className="vs-btn-secondary inline-flex items-center gap-2 px-4 py-2 text-xs disabled:opacity-45"
            >
              <FlaskConical className="h-3.5 w-3.5 text-amber-300" />
              <span>Trockenlauf ({selectedIds.length})</span>
            </button>
            <button
              onClick={handleStartLive}
              disabled={selectedIds.length === 0}
              className="vs-btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Sicher relisten ({selectedIds.length})</span>
            </button>
          </div>
        </div>

        {/* Item List */}
        {loading ? (
          <div className="py-10 text-center text-sm" style={{ color: 'var(--vs-text-muted)' }}>
            Lade aktive Anzeigen...
          </div>
        ) : items.length === 0 ? (
          <div className="py-10 text-center text-sm" style={{ color: 'var(--vs-text-muted)' }}>
            Aktuell sind keine Artikel im Status <strong>Listed</strong>. Markiere Artikel im Inventar als <strong>Listed</strong>, dann erscheinen sie hier automatisch.
          </div>
        ) : (
          <div className="space-y-2.5">
            {items.map((item) => {
              const checked = selectedIds.includes(item.id);
              const ageBadge =
                item.age_status === 'stale'
                  ? 'bg-red-500/20 text-red-400 border-red-500/40'
                  : item.age_status === 'aging'
                  ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                  : 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30';

              return (
                <div
                  key={item.id}
                  onClick={() => toggleSelect(item.id)}
                  className={`vs-card-muted flex cursor-pointer flex-col gap-3 p-3.5 transition sm:flex-row sm:items-center sm:justify-between ${
                    checked ? 'border-emerald-400 bg-emerald-500/10' : 'hover:border-emerald-500/30'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3.5">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => {}}
                      className="h-4 w-4 shrink-0 accent-emerald-400"
                    />
                    {item.images[0] ? (
                      <img src={item.images[0]} alt="" className="h-12 w-12 shrink-0 rounded-lg object-cover" />
                    ) : (
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-400">
                        <Package className="h-5 w-5" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold">{item.title}</div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs" style={{ color: 'var(--vs-text-muted)' }}>
                        <span>{item.brand || '—'}</span>
                        <span>· Gr. {item.size || '—'}</span>
                        <span>· {item.images.length} Fotos</span>
                        {item.relist_count > 0 && <span className="text-emerald-400">· {item.relist_count}× relisted</span>}
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center justify-between gap-3 sm:justify-end">
                    <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-bold ${ageBadge}`}>
                      <Clock className="h-3 w-3" />
                      {item.age_days} {item.age_days === 1 ? 'Tag' : 'Tage'}
                    </span>
                    <div className="w-20 text-right text-sm font-bold">
                      {formatEur(item.listing_price ?? item.total_cost)}
                    </div>
                    {item.vinted_url && (
                      <a
                        href={item.vinted_url}
                        target="_blank"
                        rel="noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="rounded-lg p-1.5 text-emerald-400 hover:bg-emerald-500/10"
                        title="Auf Vinted öffnen"
                      >
                        <ExternalLink className="h-4 w-4" />
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* RELIST HISTORY */}
      {history.length > 0 && (
        <div className="vs-card p-5 sm:p-6">
          <h3 className="mb-3 text-sm font-bold">Relist-Verlauf ({history.length})</h3>
          <div className="space-y-2">
            {history.map((h) => (
              <div key={h.id} className="vs-card-muted flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs">
                <div className="min-w-0">
                  <span className="font-semibold">{h.snapshot.title || 'Artikel'}</span>
                  <span className="ml-2" style={{ color: 'var(--vs-text-muted)' }}>
                    ({h.old_age_days} Tage → 0 Tage · {formatDateTimeDe(h.updated_at)})
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-full px-2.5 py-0.5 font-semibold ${
                      h.status === 'completed'
                        ? 'bg-emerald-500/15 text-emerald-400'
                        : 'bg-slate-700/50 text-slate-400'
                    }`}
                  >
                    {h.status === 'completed' ? 'Abgeschlossen ✓' : 'Abgebrochen'}
                  </span>
                  {h.new_vinted_url && (
                    <a href={h.new_vinted_url} target="_blank" rel="noreferrer" className="text-emerald-400 hover:underline">
                      Neue Anzeige
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
