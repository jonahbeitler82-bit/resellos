import React, { useState } from 'react';
import { BarChart3, Package, Sparkles, Tag, Moon, Sun, ExternalLink } from 'lucide-react';
import type { AppSettings } from '../types';
import { DashboardPage } from './DashboardPage';
import { InventoryPage } from './InventoryPage';
import { BuyAdvisorPage } from './BuyAdvisorPage';
import { ListingsPage } from './ListingsPage';

interface ExtensionPanelPageProps {
  settings: AppSettings;
  onUpdateSettings: (partial: Partial<AppSettings>) => Promise<void>;
}

export const ExtensionPanelPage: React.FC<ExtensionPanelPageProps> = ({ settings, onUpdateSettings }) => {
  const params = new URLSearchParams(window.location.search);
  const initialTab = (params.get('tab') as 'dashboard' | 'inventory' | 'buy-advisor' | 'listings') || 'dashboard';
  const [tab, setTab] = useState<'dashboard' | 'inventory' | 'buy-advisor' | 'listings'>(initialTab);

  return (
    <div className="flex min-h-screen flex-col">
      {/* Compact Extension Header matching ResellOS - Extension */}
      <header
        className="sticky top-0 z-30 flex h-14 items-center justify-between px-3.5 backdrop-blur-md"
        style={{
          background: settings.theme === 'dark' ? 'rgba(2,6,23,0.92)' : 'rgba(248,250,252,0.94)',
          borderBottom: '1px solid var(--vs-border)',
        }}
      >
        <div className="flex items-center gap-2.5">
          <div
            className="flex h-7 w-7 items-center justify-center rounded-lg text-xs font-bold text-white"
            style={{ background: 'linear-gradient(135deg, var(--vs-gradient-from), var(--vs-gradient-to))' }}
          >
            V
          </div>
          <div className="leading-tight">
            <div className="text-xs font-bold">ResellOS - Extension</div>
            <div className="text-[10px] text-emerald-400">Pro Local</div>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => onUpdateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' })}
            className="rounded-lg p-1.5"
            style={{ border: '1px solid var(--vs-border)' }}
          >
            {settings.theme === 'dark' ? <Moon className="h-3.5 w-3.5 text-emerald-300" /> : <Sun className="h-3.5 w-3.5 text-amber-500" />}
          </button>
          <a
            href="/"
            target="_blank"
            rel="noreferrer"
            className="rounded-lg p-1.5 text-emerald-400"
            style={{ border: '1px solid var(--vs-border)' }}
            title="Vollbild Web-App öffnen"
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </header>

      {/* Bottom/Top Tab Strip */}
      <div
        className="grid grid-cols-4 gap-1 p-2"
        style={{ background: 'var(--vs-surface)', borderBottom: '1px solid var(--vs-border)' }}
      >
        {[
          { id: 'dashboard', label: 'Dashboard', icon: BarChart3 },
          { id: 'inventory', label: 'Inventar', icon: Package },
          { id: 'buy-advisor', label: 'Advisor', icon: Sparkles },
          { id: 'listings', label: 'Listings', icon: Tag },
        ].map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id as typeof tab)}
              className={`flex flex-col items-center gap-1 rounded-lg py-1.5 text-[10px] font-semibold transition ${
                active ? 'text-white' : ''
              }`}
              style={
                active
                  ? { background: 'linear-gradient(135deg, var(--vs-gradient-from), var(--vs-gradient-to))' }
                  : { color: 'var(--vs-text-muted)' }
              }
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Compact Content */}
      <main className="flex-1 p-3.5">
        {tab === 'dashboard' && <DashboardPage settings={settings} compact />}
        {tab === 'inventory' && <InventoryPage settings={settings} compact />}
        {tab === 'buy-advisor' && <BuyAdvisorPage settings={settings} compact />}
        {tab === 'listings' && <ListingsPage settings={settings} compact />}
      </main>
    </div>
  );
};
