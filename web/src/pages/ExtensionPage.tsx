import React, { useEffect, useState } from 'react';
import {
  Chrome,
  CheckCircle2,
  Copy,
  Check,
  ExternalLink,
  Sparkles,
  ShoppingBag,
  Tag,
  Link2,
  PanelRight,
} from 'lucide-react';
import { api } from '../api';

const EXTENSION_PATH = './extension';

export const ExtensionPage: React.FC = () => {
  const [online, setOnline] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const purchaseShortcut = 'resellos://inventory?action=purchase&vintedUrl=';
  const saleShortcut = 'resellos://inventory?action=sale&vintedUrl=';

  useEffect(() => {
    api
      .health()
      .then((r) => setOnline(r.ok))
      .catch(() => setOnline(false));
  }, []);

  const copyPath = () => {
    navigator.clipboard.writeText(EXTENSION_PATH);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const copyShortcutUrl = (key: string, val: string) => {
    navigator.clipboard.writeText(val);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Extension &amp; iPhone</h1>
          <p className="mt-1 text-sm" style={{ color: 'var(--vs-text-muted)' }}>
            Deine Chrome-Extension auf dem Mac + dein 1-Klick iPhone Setup für Safari, Arc Search &amp; die Vinted-App — alles synchron über deine Cloud.
          </p>
        </div>
        <div
          className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-semibold ${
            online
              ? 'border border-emerald-500/40 bg-emerald-500/15 text-emerald-400'
              : 'border border-red-500/40 bg-red-500/15 text-red-400'
          }`}
        >
          <span className={`h-2 w-2 rounded-full ${online ? 'bg-emerald-400' : 'bg-red-400'}`} />
          <span>{online ? `Cloud-Server aktiv (${window.location.host})` : 'Server nicht erreichbar'}</span>
        </div>
      </div>

      {/* iPhone Setup (Safari, Arc Search & Vinted App) */}
      <div className="vs-card p-5 sm:p-6 space-y-5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
            <Link2 className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold">iPhone 16 Pro: App-Icon &amp; 1-Klick Teilen aus Vinted / Arc Search</h2>
            <p className="text-xs" style={{ color: 'var(--vs-text-muted)' }}>
              Da iOS keine Chrome-Extensions erlaubt, nutzt du ResellOS als Vollbild-App + Apple Kurzbefehl direkt aus dem Teilen-Menü.
            </p>
          </div>
        </div>

        <ol className="grid gap-3 sm:grid-cols-2">
          {[
            {
              step: '1',
              title: 'Als App auf den Home-Bildschirm',
              desc: 'Öffne diese Seite einmal kurz in Safari → Teilen-Symbol unten → „Zum Home-Bildschirm“. Danach startet ResellOS wie eine echte iPhone-App.',
            },
            {
              step: '2',
              title: 'Apple Kurzbefehl „Buy Advisor“ anlegen',
              desc: 'Öffne die Apple „Kurzbefehle“-App → „+“ → Info (i) unten → „Im Share-Sheet anzeigen“ aktivieren (Eingabe: URLs & Text).',
            },
            {
              step: '3',
              title: 'Aktion „URL öffnen“ hinzufügen',
              desc: 'Füge die Aktion „URL“ ein: erst den Link unten einfügen, dahinter direkt „Kurzbefehleingabe“ wählen → dann Aktion „URLs öffnen“.',
            },
            {
              step: '4',
              title: 'Aus Vinted App oder Arc Search teilen',
              desc: 'Bei jedem Vinted-Artikel auf Teilen → „Buy Advisor“ tippen: ResellOS lädt Titel, Preis & Fotos und bewertet den Deal automatisch!',
            },
          ].map((s) => (
            <li key={s.step} className="vs-card-muted flex gap-3 p-4">
              <span
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                style={{ background: 'linear-gradient(135deg, #10b981, #2563eb)' }}
              >
                {s.step}
              </span>
              <div>
                <div className="text-sm font-semibold">{s.title}</div>
                <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--vs-text-muted)' }}>
                  {s.desc}
                </p>
              </div>
            </li>
          ))}
        </ol>

        <div className="space-y-2.5">
          <div className="vs-card-muted flex flex-col gap-2 p-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <div className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--vs-text-muted)' }}>
                iPhone Kurzbefehl „Als Gekauft eintragen“ (dahinter Kurzbefehleingabe hängen)
              </div>
              <code className="mt-1 block truncate text-xs text-emerald-400">{purchaseShortcut}</code>
            </div>
            <button
              onClick={() => copyShortcutUrl('purchase', purchaseShortcut)}
              className="vs-btn-primary inline-flex shrink-0 items-center gap-1.5 px-3.5 py-2 text-xs"
            >
              {copiedKey === 'purchase' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copiedKey === 'purchase' ? 'Kopiert!' : 'URL kopieren'}</span>
            </button>
          </div>
          <div className="vs-card-muted flex flex-col gap-2 p-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <div className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--vs-text-muted)' }}>
                iPhone Kurzbefehl „Als Verkauft verknüpfen“ (dahinter Kurzbefehleingabe hängen)
              </div>
              <code className="mt-1 block truncate text-xs text-emerald-400">{saleShortcut}</code>
            </div>
            <button
              onClick={() => copyShortcutUrl('sale', saleShortcut)}
              className="vs-btn-primary inline-flex shrink-0 items-center gap-1.5 px-3.5 py-2 text-xs"
            >
              {copiedKey === 'sale' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copiedKey === 'sale' ? 'Kopiert!' : 'URL kopieren'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Installation Steps */}
      <div className="vs-card p-6 space-y-5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
            <Chrome className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold">In 60 Sekunden in Google Chrome installieren</h2>
            <p className="text-xs" style={{ color: 'var(--vs-text-muted)' }}>
              Kein Chrome Web Store nötig — einfach als entpackte Erweiterung laden.
            </p>
          </div>
        </div>

        <div className="vs-card-muted flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--vs-text-muted)' }}>
              Extension-Ordner auf deinem Mac
            </div>
            <code className="mt-1 block truncate text-xs text-emerald-400">{EXTENSION_PATH}</code>
          </div>
          <button onClick={copyPath} className="vs-btn-primary inline-flex shrink-0 items-center gap-1.5 px-3.5 py-2 text-xs">
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copied ? 'Pfad kopiert!' : 'Pfad kopieren'}</span>
          </button>
        </div>

        <ol className="grid gap-3 sm:grid-cols-2">
          {[
            {
              step: '1',
              title: 'chrome://extensions öffnen',
              desc: 'Öffne in Google Chrome einen neuen Tab und gib chrome://extensions in die Adressleiste ein.',
            },
            {
              step: '2',
              title: 'Entwicklermodus aktivieren',
              desc: 'Aktiviere oben rechts den Schalter „Entwicklermodus“ (Developer Mode).',
            },
            {
              step: '3',
              title: 'Entpackte Erweiterung laden',
              desc: 'Klicke oben links auf „Entpackte Erweiterung laden“ und wähle den oben kopierten Ordner extension aus.',
            },
            {
              step: '4',
              title: 'Vinted öffnen & loslegen',
              desc: 'Öffne beliebige Artikel oder „Artikel verkaufen“ auf vinted.de — die ResellOS-Leiste erscheint automatisch oben.',
            },
          ].map((s) => (
            <li key={s.step} className="vs-card-muted flex gap-3 p-4">
              <span
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                style={{ background: 'linear-gradient(135deg, var(--vs-gradient-from), var(--vs-gradient-to))' }}
              >
                {s.step}
              </span>
              <div>
                <div className="text-sm font-semibold">{s.title}</div>
                <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--vs-text-muted)' }}>
                  {s.desc}
                </p>
              </div>
            </li>
          ))}
        </ol>

        <div className="flex flex-wrap gap-2.5 pt-1">
          <a
            href="/extension-panel"
            target="_blank"
            rel="noreferrer"
            className="vs-btn-secondary inline-flex items-center gap-2 px-4 py-2 text-sm"
            style={{ textDecoration: 'none' }}
          >
            <PanelRight className="h-4 w-4 text-emerald-400" />
            <span>Side-Panel Vorschau öffnen</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
          <a
            href="https://www.vinted.de"
            target="_blank"
            rel="noreferrer"
            className="vs-btn-secondary inline-flex items-center gap-2 px-4 py-2 text-sm"
            style={{ textDecoration: 'none' }}
          >
            <span>Vinted.de öffnen</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </div>

      {/* Features included in Extension */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            icon: Sparkles,
            title: 'In-Page Buy Advisor',
            desc: 'Liest Marke, Größe, Zustand, Preis & Fotos direkt von der Vinted-Seite und zeigt dir sofort Kaufempfehlung + Max. Kaufpreis.',
          },
          {
            icon: ShoppingBag,
            title: '1-Klick Einkauf-Import',
            desc: 'Importiert Vinted-Einkäufe inkl. verhandeltem Preis & Fotos direkt ins Inventar und zeigt „● Im Inventar“ oben an.',
          },
          {
            icon: Link2,
            title: 'Verkauf & Marge verknüpfen',
            desc: 'Verknüpft verkaufte Vinted-Artikel mit deinem Stock-Eintrag und berechnet automatisch Marge & Gewinn.',
          },
          {
            icon: Tag,
            title: 'Listing-Autofill',
            desc: 'Füllt auf Vinted „Artikel verkaufen“ Titel, Beschreibung, Hashtags und Preis mit einem Klick automatisch aus.',
          },
        ].map((f) => {
          const Icon = f.icon;
          return (
            <div key={f.title} className="vs-card p-5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
                <Icon className="h-4 w-4" />
              </div>
              <div className="mt-3 text-sm font-bold">{f.title}</div>
              <p className="mt-1.5 text-xs leading-relaxed" style={{ color: 'var(--vs-text-muted)' }}>
                {f.desc}
              </p>
              <div className="mt-3 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" /> Aktiv im Pro-Modus
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
