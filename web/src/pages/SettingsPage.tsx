import React, { useEffect, useState } from 'react';
import {
  Crown,
  Save,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  Plus,
  Trash2,
  Search,
  Database,
  RefreshCw,
} from 'lucide-react';
import { api, formatEur } from '../api';
import type { AppSettings, PriceBenchmark } from '../types';

interface SettingsPageProps {
  settings: AppSettings;
  onUpdateSettings: (partial: Partial<AppSettings>) => Promise<void>;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({ settings, onUpdateSettings }) => {
  const [form, setForm] = useState<AppSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [aiTestResult, setAiTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [testingAi, setTestingAi] = useState(false);
  const [comfyTestResult, setComfyTestResult] = useState<{ ok: boolean; message: string; checkpoints?: string[] } | null>(null);
  const [testingComfy, setTestingComfy] = useState(false);
  const [vintedToken, setVintedToken] = useState('');
  const [savingVintedToken, setSavingVintedToken] = useState(false);

  // Price Benchmarks state
  const [benchmarks, setBenchmarks] = useState<PriceBenchmark[]>([]);
  const [bmSearch, setBmSearch] = useState('');
  const [newBm, setNewBm] = useState({
    brand: '',
    category: '',
    median_price: '',
    min_price: '',
    max_price: '',
    demand: 'hoch' as 'hoch' | 'mittel' | 'moderat',
  });

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  const loadBenchmarks = async (q = bmSearch) => {
    const list = await api.getBenchmarks(q);
    setBenchmarks(list);
  };

  useEffect(() => {
    loadBenchmarks();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onUpdateSettings(form);
      setSavedMsg('Einstellungen erfolgreich gespeichert!');
      setTimeout(() => setSavedMsg(null), 3000);
    } finally {
      setSaving(false);
    }
  };

  const handleTestAi = async () => {
    setTestingAi(true);
    setAiTestResult(null);
    try {
      const res = await api.testAi({
        ai_provider: form.ai_provider,
        ai_api_key: form.ai_api_key,
        ai_model: form.ai_model,
        colab_ollama_url: form.colab_ollama_url,
        ai_fallback_to_gemini: form.ai_fallback_to_gemini,
      });
      setAiTestResult({
        ok: res.ok,
        message: res.message || `Verbindung zu ${res.provider} (${res.model}) erfolgreich!`,
      });
    } catch (err) {
      setAiTestResult({
        ok: false,
        message: err instanceof Error ? err.message : 'Verbindung fehlgeschlagen',
      });
    } finally {
      setTestingAi(false);
    }
  };

  const handleTestComfyUi = async () => {
    setTestingComfy(true);
    setComfyTestResult(null);
    try {
      const res = await api.testComfyUi({
        comfyui_url: form.comfyui_url,
        comfyui_checkpoint: form.comfyui_checkpoint,
      });
      setComfyTestResult({
        ok: res.ok,
        message: res.message || 'ComfyUI verbunden!',
        checkpoints: res.checkpoints || [],
      });
      if (res.checkpoints && res.checkpoints.length > 0 && !form.comfyui_checkpoint) {
        const preferred = res.checkpoints.find((c) => /flux/i.test(c)) || res.checkpoints[0];
        setForm((prev) => ({ ...prev, comfyui_checkpoint: preferred }));
      }
    } catch (err) {
      setComfyTestResult({
        ok: false,
        message: err instanceof Error ? err.message : 'ComfyUI nicht erreichbar',
      });
    } finally {
      setTestingComfy(false);
    }
  };

  const handleAddBenchmark = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBm.brand || !newBm.category) return;
    await api.createBenchmark({
      brand: newBm.brand,
      category: newBm.category,
      median_price: Number(newBm.median_price) || 35,
      min_price: Number(newBm.min_price) || 20,
      max_price: Number(newBm.max_price) || 55,
      demand: newBm.demand,
    });
    setNewBm({ brand: '', category: '', median_price: '', min_price: '', max_price: '', demand: 'hoch' });
    await loadBenchmarks();
  };

  const handleDeleteBenchmark = async (id: string) => {
    await api.deleteBenchmark(id);
    await loadBenchmarks();
  };

  const handleClearDemo = async () => {
    if (!confirm('Alle Demo-Beispieleinträge entfernen? Deine eigenen Einträge bleiben erhalten.')) return;
    await api.clearDemo();
    setSavedMsg('Demo-Daten entfernt — dein Dashboard startet jetzt komplett sauber!');
    setTimeout(() => setSavedMsg(null), 4000);
  };

  const handleSeedDemo = async () => {
    const res = await api.seedDemo();
    setSavedMsg(res.seeded ? 'Demo-Daten wurden wieder geladen.' : res.message || 'Bereits vorhanden.');
    setTimeout(() => setSavedMsg(null), 4000);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Einstellungen</h1>
          <p className="mt-1 text-sm" style={{ color: 'var(--vs-text-muted)' }}>
            Profil, Pro-Status, Monatsziel, KI-Anbindung, Listing-Vorlagen und deine interne Marktdaten-Preisliste.
          </p>
        </div>
        <div
          className="inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold text-emerald-300"
          style={{
            background: 'linear-gradient(135deg, rgba(59,130,246,0.18), rgba(34,211,238,0.12))',
            border: '1px solid var(--vs-border-strong)',
          }}
        >
          <Crown className="h-4 w-4 text-emerald-400" />
          <span>PRO-TARIF · LOKAL &amp; UNBEGRENZT</span>
        </div>
      </div>

      {savedMsg && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-3 text-sm text-emerald-300">
          {savedMsg}
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-6">
        {/* 1. Plan & Profile */}
        <div className="vs-card p-6 space-y-4">
          <h2 className="text-base font-bold">Profil, Design &amp; Pro-Features</h2>
          <div className="grid gap-4 sm:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>Name</label>
              <input
                value={form.profile_name}
                onChange={(e) => setForm({ ...form, profile_name: e.target.value })}
                className="vs-input"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>Initialen (Avatar)</label>
              <input
                maxLength={3}
                value={form.profile_initials}
                onChange={(e) => setForm({ ...form, profile_initials: e.target.value.toUpperCase() })}
                className="vs-input"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>Design</label>
              <select
                value={form.theme}
                onChange={(e) => setForm({ ...form, theme: e.target.value as 'dark' | 'light' })}
                className="vs-input"
              >
                <option value="dark">Dark Mode (Standard)</option>
                <option value="light">Light Mode</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>App-Sprache</label>
              <select
                value={form.language}
                onChange={(e) => setForm({ ...form, language: e.target.value as 'de' | 'en' })}
                className="vs-input"
              >
                <option value="de">Deutsch</option>
                <option value="en">English</option>
              </select>
            </div>
          </div>

          <div className="vs-card-muted grid gap-3 p-4 text-xs sm:grid-cols-3 lg:grid-cols-5">
            <div>
              <div style={{ color: 'var(--vs-text-muted)' }}>Buy Advisor</div>
              <div className="mt-0.5 font-bold text-emerald-400">Unbegrenzt / Tag</div>
            </div>
            <div>
              <div style={{ color: 'var(--vs-text-muted)' }}>Listing Generator</div>
              <div className="mt-0.5 font-bold text-emerald-400">Unbegrenzt / Tag</div>
            </div>
            <div>
              <div style={{ color: 'var(--vs-text-muted)' }}>Inventar-Kapazität</div>
              <div className="mt-0.5 font-bold text-emerald-400">Unbegrenzt</div>
            </div>
            <div>
              <div style={{ color: 'var(--vs-text-muted)' }}>Chrome Extension</div>
              <div className="mt-0.5 font-bold text-emerald-400">Freigeschaltet</div>
            </div>
            <div>
              <div style={{ color: 'var(--vs-text-muted)' }}>CSV &amp; Excel Export</div>
              <div className="mt-0.5 font-bold text-emerald-400">Freigeschaltet</div>
            </div>
          </div>
        </div>

        {/* 2. Goals & Buy Advisor Math */}
        <div className="vs-card p-6 space-y-4">
          <h2 className="text-base font-bold">Monatsziel &amp; Buy-Advisor Kalkulation</h2>
          <div className="grid gap-4 sm:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>
                Monatsziel Umsatz (€)
              </label>
              <input
                type="number"
                value={form.monthly_goal}
                onChange={(e) => setForm({ ...form, monthly_goal: Number(e.target.value) })}
                className="vs-input"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>
                Mindestgewinn für „Kaufen“ (€)
              </label>
              <input
                type="number"
                value={form.min_profit_eur}
                onChange={(e) => setForm({ ...form, min_profit_eur: Number(e.target.value) })}
                className="vs-input"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>
                Versand-/Verpackungspuffer (€)
              </label>
              <input
                type="number"
                step="0.5"
                value={form.default_shipping_buffer}
                onChange={(e) => setForm({ ...form, default_shipping_buffer: Number(e.target.value) })}
                className="vs-input"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>
                CSV Trennzeichen
              </label>
              <select
                value={form.csv_delimiter}
                onChange={(e) => setForm({ ...form, csv_delimiter: e.target.value as ';' | ',' })}
                className="vs-input"
              >
                <option value=";">Semikolon (;) — Deutsches Excel</option>
                <option value=",">Komma (,) — Standard</option>
              </select>
            </div>
          </div>
        </div>

        {/* 3. AI Provider Configuration */}
        <div className="vs-card p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-base font-bold">
                <Sparkles className="h-4 w-4 text-emerald-400" /> KI-Provider (Buy Advisor, Listings &amp; Relist — 0 € ohne OpenRouter)
              </h2>
              <p className="mt-0.5 text-xs" style={{ color: 'var(--vs-text-muted)' }}>
                Nutze entweder Google Gemini (kostenloser Tier / Google AI Studio Credits, 24/7 online) oder deine eigene Colab GPU mit Ollama — komplett ohne OpenRouter-Kosten.
              </p>
            </div>
            <button
              type="button"
              onClick={handleTestAi}
              disabled={testingAi}
              className="vs-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${testingAi ? 'animate-spin' : ''}`} />
              <span>KI testen</span>
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>Text &amp; Vision Provider</label>
              <select
                value={form.ai_provider}
                onChange={(e) => {
                  const p = e.target.value as AppSettings['ai_provider'];
                  const defaultModel =
                    p === 'gemini'
                      ? 'gemini-2.5-flash'
                      : p === 'colab_ollama'
                      ? 'gemma3:12b'
                      : p === 'openai'
                      ? 'gpt-4o-mini'
                      : p === 'openrouter'
                      ? 'google/gemini-2.5-flash-lite'
                      : '';
                  setForm({ ...form, ai_provider: p, ai_model: defaultModel });
                }}
                className="vs-input"
              >
                <option value="gemini">Google Gemini API (0 € Free Tier / 24/7)</option>
                <option value="colab_ollama">Colab GPU · Ollama (0 € Open-Source)</option>
                <option value="openrouter">OpenRouter (Fallback)</option>
                <option value="openai">OpenAI (GPT-4o / 4o-mini)</option>
                <option value="offline">Offline / Nur Parser + Preisliste</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>Modell</label>
              <input
                value={form.ai_model}
                onChange={(e) => setForm({ ...form, ai_model: e.target.value })}
                placeholder={form.ai_provider === 'colab_ollama' ? 'gemma3:12b oder qwen2.5vl:7b' : 'gemini-2.5-flash'}
                disabled={form.ai_provider === 'offline'}
                className="vs-input"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>
                {form.ai_provider === 'colab_ollama'
                  ? 'Optional: Gemini Fallback Key'
                  : 'API-Key (bleibt lokal in SQLite)'}
              </label>
              <input
                type="password"
                value={form.ai_api_key}
                onChange={(e) => setForm({ ...form, ai_api_key: e.target.value })}
                placeholder={form.has_ai_api_key ? 'Key gespeichert (zum Ändern neu eingeben)' : 'AIza... (Google AI Studio)'}
                disabled={form.ai_provider === 'offline'}
                className="vs-input"
              />
            </div>
          </div>

          {form.ai_provider === 'colab_ollama' && (
            <div className="vs-card-muted grid gap-4 p-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>
                  Colab Ollama Tunnel-URL
                </label>
                <input
                  value={form.colab_ollama_url || ''}
                  onChange={(e) => setForm({ ...form, colab_ollama_url: e.target.value })}
                  placeholder="https://....trycloudflare.com"
                  className="vs-input"
                />
              </div>
              <div className="flex items-center gap-2.5 pt-5">
                <input
                  id="fallback-gemini"
                  type="checkbox"
                  checked={form.ai_fallback_to_gemini !== false}
                  onChange={(e) => setForm({ ...form, ai_fallback_to_gemini: e.target.checked })}
                  className="h-4 w-4 rounded"
                />
                <label htmlFor="fallback-gemini" className="text-xs" style={{ color: 'var(--vs-text-muted)' }}>
                  Automatisch auf Google Gemini (Free Tier) wechseln, wenn Colab gerade aus ist
                </label>
              </div>
            </div>
          )}

          {aiTestResult && (
            <div
              className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
                aiTestResult.ok
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-red-500/40 bg-red-500/15 text-red-300'
              }`}
            >
              {aiTestResult.ok ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}
              <span>{aiTestResult.message}</span>
            </div>
          )}

          {/* 3b. Image Generation (ComfyUI on Colab GPU / Gemini) */}
          <div className="border-t pt-5 space-y-4" style={{ borderColor: 'var(--vs-border)' }}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold">Studio-Foto Bildgenerierung (ComfyUI auf Colab GPU)</h3>
                <p className="mt-0.5 text-xs" style={{ color: 'var(--vs-text-muted)' }}>
                  Erstellt Early-2000s-Beton-Flatlays direkt über dein ComfyUI auf der Google-Colab-GPU (FLUX.1 Schnell, 0 €) oder direkt über Google Gemini Image — ohne OpenRouter.
                </p>
              </div>
              {form.image_provider === 'comfyui' && (
                <button
                  type="button"
                  onClick={handleTestComfyUi}
                  disabled={testingComfy}
                  className="vs-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${testingComfy ? 'animate-spin' : ''}`} />
                  <span>ComfyUI testen</span>
                </button>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>
                  Bild-Provider
                </label>
                <select
                  value={form.image_provider || 'comfyui'}
                  onChange={(e) =>
                    setForm({ ...form, image_provider: e.target.value as AppSettings['image_provider'] })
                  }
                  className="vs-input"
                >
                  <option value="comfyui">ComfyUI · Colab GPU (0 € Open-Source)</option>
                  <option value="gemini">Google Gemini Image API (0 € Free / Credits)</option>
                  <option value="openrouter">OpenRouter (kostenpflichtig)</option>
                </select>
              </div>

              {form.image_provider === 'comfyui' && (
                <>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>
                      ComfyUI Server-URL (Colab Cloudflare-Tunnel oder localhost)
                    </label>
                    <input
                      value={form.comfyui_url || ''}
                      onChange={(e) => setForm({ ...form, comfyui_url: e.target.value })}
                      placeholder="https://....trycloudflare.com"
                      className="vs-input"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>
                      ComfyUI Checkpoint (leer = Auto-Erkennung)
                    </label>
                    <input
                      value={form.comfyui_checkpoint || ''}
                      onChange={(e) => setForm({ ...form, comfyui_checkpoint: e.target.value })}
                      placeholder="flux1-schnell-fp8.safetensors"
                      className="vs-input"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>
                      Stil-Stärke / Denoise ({Math.round((form.comfyui_denoise ?? 0.62) * 100)}%)
                    </label>
                    <input
                      type="range"
                      min={0.35}
                      max={0.85}
                      step={0.05}
                      value={form.comfyui_denoise ?? 0.62}
                      onChange={(e) => setForm({ ...form, comfyui_denoise: Number(e.target.value) })}
                      className="w-full accent-emerald-400 mt-2"
                    />
                  </div>
                </>
              )}
            </div>

            {comfyTestResult && (
              <div
                className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
                  comfyTestResult.ok
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                    : 'border-red-500/40 bg-red-500/15 text-red-300'
                }`}
              >
                {comfyTestResult.ok ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}
                <span>{comfyTestResult.message}</span>
              </div>
            )}
          </div>
        </div>

        {/* 4. Listing Templates */}
        <div className="vs-card p-6 space-y-4">
          <h2 className="text-base font-bold">Listing-Vorlagen &amp; SEO-Stil</h2>
          <div className="grid gap-4 sm:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>Standard-Vorlage</label>
              <select
                value={form.listing_template}
                onChange={(e) => setForm({ ...form, listing_template: e.target.value as AppSettings['listing_template'] })}
                className="vs-input"
              >
                <option value="resellos_default">ResellOS Standard</option>
                <option value="y2k_archive">Early 2000s / Y2K Archive (#001)</option>
                <option value="minimal_clean">Minimal Clean (Deutsch)</option>
                <option value="custom">Eigener Prompt</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>Listing-Sprache</label>
              <select
                value={form.listing_language}
                onChange={(e) => setForm({ ...form, listing_language: e.target.value as AppSettings['listing_language'] })}
                className="vs-input"
              >
                <option value="mixed">DE + EN Mix (Max. Reichweite)</option>
                <option value="de">Nur Deutsch</option>
                <option value="en">Nur Englisch</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>Anzahl Hashtags</label>
              <input
                type="number"
                min={5}
                max={30}
                value={form.listing_hashtag_count}
                onChange={(e) => setForm({ ...form, listing_hashtag_count: Number(e.target.value) })}
                className="vs-input"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>Nächste Archive-Nr. (#)</label>
              <input
                type="number"
                min={1}
                value={form.listing_next_sku}
                onChange={(e) => setForm({ ...form, listing_next_sku: Number(e.target.value) })}
                className="vs-input"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>
              Standard-Footer (Versand &amp; CTA)
            </label>
            <textarea
              rows={2}
              value={form.listing_footer}
              onChange={(e) => setForm({ ...form, listing_footer: e.target.value })}
              className="vs-input"
            />
          </div>

          {form.listing_template === 'custom' && (
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase" style={{ color: 'var(--vs-text-muted)' }}>
                Eigener Stil-Prompt für die KI
              </label>
              <textarea
                rows={3}
                value={form.listing_custom_prompt}
                onChange={(e) => setForm({ ...form, listing_custom_prompt: e.target.value })}
                placeholder="Beschreibe genau, wie deine Vinted-Titel & Beschreibungen aufgebaut sein sollen..."
                className="vs-input"
              />
            </div>
          )}

          <div className="flex justify-end">
            <button type="submit" disabled={saving} className="vs-btn-primary inline-flex items-center gap-2 px-6 py-2.5 text-sm">
              <Save className="h-4 w-4" />
              <span>{saving ? 'Speichere...' : 'Alle Einstellungen speichern'}</span>
            </button>
          </div>
        </div>
      </form>

      {/* 5. Internal Price List (Interne Preisliste for Buy Advisor) */}
      <div className="vs-card p-6 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-bold">Interne Preisliste ({benchmarks.length} Marktdaten-Einträge)</h2>
            <p className="text-xs" style={{ color: 'var(--vs-text-muted)' }}>
              Grundlage für den Buy Advisor („Stufe 1/2 · Interne Preisliste“). Wird automatisch mit deinen eigenen Verkäufen verfeinert.
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2" style={{ color: 'var(--vs-text-muted)' }} />
            <input
              value={bmSearch}
              onChange={(e) => {
                setBmSearch(e.target.value);
                loadBenchmarks(e.target.value);
              }}
              placeholder="Marke / Kategorie suchen..."
              className="vs-input pl-9"
            />
          </div>
        </div>

        {/* Add new benchmark */}
        <form onSubmit={handleAddBenchmark} className="vs-card-muted grid gap-2.5 p-3.5 sm:grid-cols-7">
          <input
            required
            placeholder="Marke (z. B. Carhartt)"
            value={newBm.brand}
            onChange={(e) => setNewBm({ ...newBm, brand: e.target.value })}
            className="vs-input sm:col-span-2"
          />
          <input
            required
            placeholder="Kategorie (z. B. Zip Hoodie)"
            value={newBm.category}
            onChange={(e) => setNewBm({ ...newBm, category: e.target.value })}
            className="vs-input sm:col-span-2"
          />
          <input
            type="number"
            placeholder="Median €"
            value={newBm.median_price}
            onChange={(e) => setNewBm({ ...newBm, median_price: e.target.value })}
            className="vs-input"
          />
          <select
            value={newBm.demand}
            onChange={(e) => setNewBm({ ...newBm, demand: e.target.value as 'hoch' | 'mittel' | 'moderat' })}
            className="vs-input"
          >
            <option value="hoch">Nachfrage: Hoch</option>
            <option value="mittel">Mittel</option>
            <option value="moderat">Moderat</option>
          </select>
          <button type="submit" className="vs-btn-primary inline-flex items-center justify-center gap-1 text-xs">
            <Plus className="h-3.5 w-3.5" /> Hinzufügen
          </button>
        </form>

        <div className="max-h-72 overflow-y-auto rounded-xl border" style={{ borderColor: 'var(--vs-border)' }}>
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0" style={{ background: 'var(--vs-surface-muted)' }}>
              <tr className="border-b" style={{ borderColor: 'var(--vs-border)', color: 'var(--vs-text-muted)' }}>
                <th className="px-3.5 py-2.5">Marke</th>
                <th className="px-3.5 py-2.5">Kategorie</th>
                <th className="px-3.5 py-2.5">Median</th>
                <th className="px-3.5 py-2.5">Spanne</th>
                <th className="px-3.5 py-2.5">Nachfrage</th>
                <th className="px-3.5 py-2.5 text-right">Löschen</th>
              </tr>
            </thead>
            <tbody>
              {benchmarks.map((b) => (
                <tr key={b.id} className="border-b last:border-0" style={{ borderColor: 'var(--vs-border)' }}>
                  <td className="px-3.5 py-2 font-semibold">{b.brand}</td>
                  <td className="px-3.5 py-2">{b.category}</td>
                  <td className="px-3.5 py-2 font-bold text-emerald-400">{formatEur(b.median_price)}</td>
                  <td className="px-3.5 py-2" style={{ color: 'var(--vs-text-muted)' }}>
                    {formatEur(b.min_price)} – {formatEur(b.max_price)}
                  </td>
                  <td className="px-3.5 py-2 capitalize">{b.demand}</td>
                  <td className="px-3.5 py-2 text-right">
                    <button
                      onClick={() => handleDeleteBenchmark(b.id)}
                      className="rounded p-1 text-red-400 hover:bg-red-500/10"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 5b. Optional Vinted Token Reserve (falls Chrome-Sync mal nicht genutzt wird) */}
      <div className="vs-card p-6 space-y-3">
        <div>
          <h2 className="text-base font-bold">Vinted Live-Token (Reserve / Optional)</h2>
          <p className="mt-0.5 text-xs" style={{ color: 'var(--vs-text-muted)' }}>
            Normalerweise synct deine Chrome-Extension Guthaben &amp; Live-Tracking automatisch über deine Heim-IP. Nur falls du mal manuell einen <code className="text-emerald-400">refresh_token_web</code> hinterlegen willst:
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            type="password"
            value={vintedToken}
            onChange={(e) => setVintedToken(e.target.value)}
            placeholder="refresh_token_web (optional)..."
            className="vs-input flex-1 font-mono text-xs"
          />
          <button
            type="button"
            disabled={!vintedToken.trim() || savingVintedToken}
            onClick={async () => {
              setSavingVintedToken(true);
              try {
                await api.saveVintedToken(vintedToken.trim());
                setVintedToken('');
                setSavedMsg('Vinted-Token zentral für ResellOS & Companion Bridge gespeichert.');
                setTimeout(() => setSavedMsg(null), 4000);
              } catch (err) {
                setSavedMsg(err instanceof Error ? err.message : 'Token speichern fehlgeschlagen.');
                setTimeout(() => setSavedMsg(null), 4000);
              } finally {
                setSavingVintedToken(false);
              }
            }}
            className="vs-btn-secondary shrink-0 px-4 py-2 text-xs font-semibold"
          >
            {savingVintedToken ? 'Speichere...' : 'Token speichern'}
          </button>
        </div>
      </div>

      {/* 6. Data & Demo Management */}
      <div className="vs-card flex flex-col gap-3 p-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold">
            <Database className="h-4 w-4 text-emerald-400" /> Datenbank &amp; Demo-Einträge
          </h2>
          <p className="mt-0.5 text-xs" style={{ color: 'var(--vs-text-muted)' }}>
            Alle Daten liegen lokal in deiner SQLite-Datenbank (data/reseller.db). Demo-Daten lassen sich jederzeit mit 1 Klick entfernen.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={handleSeedDemo} className="vs-btn-secondary px-3.5 py-2 text-xs">
            Demo-Daten laden
          </button>
          <button
            onClick={handleClearDemo}
            className="rounded-xl border border-red-500/40 bg-red-500/10 px-3.5 py-2 text-xs font-semibold text-red-400 hover:bg-red-500/20"
          >
            Demo-Daten entfernen
          </button>
        </div>
      </div>
    </div>
  );
};
