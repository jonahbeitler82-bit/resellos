import React, { useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Package,
  Compass,
  Tag,
  FileSpreadsheet,
  Blocks,
  Settings,
  Moon,
  Sun,
  Menu,
  X,
  ChevronDown,
  Download,
  RefreshCw,
  Truck,
  Database,
  Plus,
} from 'lucide-react';
import type { AppSettings } from '../types';

interface LayoutProps {
  settings: AppSettings;
  onUpdateSettings: (partial: Partial<AppSettings>) => Promise<void>;
  children: React.ReactNode;
}

const ResellOSMark: React.FC = () => (
  <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
    <rect width="28" height="28" rx="7" fill="var(--vs-accent)" />
    <path
      d="M8.5 9.5H15.5C17.433 9.5 19 11.067 19 13C19 14.933 17.433 16.5 15.5 16.5H11.5M11.5 9.5V19.5M15 16.5L19.5 19.5"
      stroke="var(--vs-accent-ink)"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const Layout: React.FC<LayoutProps> = ({ settings, onUpdateSettings, children }) => {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  const isEn = settings.language === 'en';

  const navGroups = [
    {
      label: isEn ? 'Overview' : 'Übersicht',
      items: [
        { to: '/', icon: BarChart3, label: 'Dashboard' },
        { to: '/inventory', icon: Package, label: isEn ? 'Inventory' : 'Inventar' },
        { to: '/shipments', icon: Truck, label: isEn ? 'Shipments' : 'Sendungen' },
      ],
    },
    {
      label: isEn ? 'Workflow' : 'Workflow',
      items: [
        { to: '/buy-advisor', icon: Compass, label: 'Buy Advisor' },
        { to: '/listings', icon: Tag, label: 'Listings' },
        { to: '/relist', icon: RefreshCw, label: 'Relister' },
      ],
    },
    {
      label: isEn ? 'Workspace' : 'System',
      items: [
        { to: '/accounting', icon: FileSpreadsheet, label: isEn ? 'Accounting' : 'Buchhaltung' },
        { to: '/extension', icon: Blocks, label: isEn ? 'Extensions & iOS' : 'Extensions & iOS' },
        { to: '/settings', icon: Settings, label: isEn ? 'Settings' : 'Einstellungen' },
      ],
    },
  ];

  const allNavItems = navGroups.flatMap((g) => g.items);
  const currentNav =
    allNavItems.find((item) =>
      item.to === '/'
        ? location.pathname === '/' || location.pathname === '/dashboard'
        : location.pathname.startsWith(item.to)
    ) || allNavItems[0];

  const mobileTabItems = [
    { to: '/', icon: BarChart3, label: 'Home' },
    { to: '/inventory', icon: Package, label: isEn ? 'Stock' : 'Inventar' },
    { to: '/buy-advisor', icon: Compass, label: 'Advisor' },
    { to: '/shipments', icon: Truck, label: isEn ? 'Parcels' : 'Pakete' },
    { to: '/listings', icon: Tag, label: 'Listings' },
  ];

  const toggleTheme = () => {
    const next = settings.theme === 'dark' ? 'light' : 'dark';
    onUpdateSettings({ theme: next });
  };

  const toggleLanguage = () => {
    const next = settings.language === 'de' ? 'en' : 'de';
    onUpdateSettings({ language: next });
  };

  const SidebarContent = (
    <div className="flex h-full flex-col justify-between p-4">
      <div>
        {/* Brand Header */}
        <div className="mb-6 flex items-center justify-between px-2 pt-1">
          <div className="flex items-center gap-2.5">
            <ResellOSMark />
            <div className="leading-tight">
              <div className="text-[15px] font-semibold tracking-tight" style={{ color: 'var(--vs-text)' }}>
                ResellOS
              </div>
              <div className="font-mono-num text-[11px]" style={{ color: 'var(--vs-text-muted)' }}>
                v1.0 · self-hosted
              </div>
            </div>
          </div>
        </div>

        {/* Grouped Navigation */}
        <nav className="space-y-5">
          {navGroups.map((group) => (
            <div key={group.label}>
              <div
                className="mb-1.5 px-3 text-[11px] font-medium"
                style={{ color: 'var(--vs-text-muted)' }}
              >
                {group.label}
              </div>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active =
                    item.to === '/'
                      ? location.pathname === '/' || location.pathname === '/dashboard'
                      : location.pathname.startsWith(item.to);
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      onClick={() => setMobileOpen(false)}
                      className={`vs-nav-link ${active ? 'vs-nav-link--active' : ''}`}
                    >
                      <Icon
                        className="h-4 w-4 shrink-0"
                        strokeWidth={1.75}
                        style={{ color: active ? 'var(--vs-accent)' : 'var(--vs-text-muted)' }}
                      />
                      <span>{item.label}</span>
                    </NavLink>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>
      </div>

      {/* Self-Hosted Local Status Footer */}
      <div
        className="mt-6 rounded-xl p-3"
        style={{
          background: 'var(--vs-surface-muted)',
          border: '1px solid var(--vs-border)',
        }}
      >
        <div className="flex items-center justify-between text-xs font-medium" style={{ color: 'var(--vs-text)' }}>
          <span className="inline-flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            <span>{isEn ? 'Local SQLite' : 'Lokales SQLite'}</span>
          </span>
          <span className="font-mono-num text-[10px]" style={{ color: 'var(--vs-text-muted)' }}>
            MIT
          </span>
        </div>
        <p className="mt-1.5 text-[11px] leading-relaxed" style={{ color: 'var(--vs-text-muted)' }}>
          {isEn
            ? 'Open-source & private. Your inventory, margins, and exports stay on your own server.'
            : 'Open Source & privat. Inventar, Margen und Exporte bleiben auf deinem eigenen Server.'}
        </p>
        <div className="mt-2.5 flex items-center gap-2">
          <a
            href="/api/exports/backup"
            className="inline-flex items-center gap-1.5 text-[11px] font-medium hover:underline"
            style={{ color: 'var(--vs-accent)', textDecoration: 'none' }}
          >
            <Database className="h-3.5 w-3.5" />
            <span>{isEn ? 'Backup JSON' : 'JSON-Backup'}</span>
          </a>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen w-full max-w-full overflow-x-clip">
      {/* Desktop Sidebar */}
      <aside
        className="hidden lg:flex lg:w-60 lg:shrink-0 lg:flex-col sticky top-0 h-screen"
        style={{
          background: 'var(--vs-surface)',
          borderRight: '1px solid var(--vs-border)',
        }}
      >
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-black/60 backdrop-blur-xs" onClick={() => setMobileOpen(false)} />
          <aside
            className="relative z-10 flex w-72 max-w-[85vw] flex-col"
            style={{
              background: 'var(--vs-surface)',
              borderRight: '1px solid var(--vs-border)',
            }}
          >
            <button
              onClick={() => setMobileOpen(false)}
              className="absolute right-3 top-4 rounded-lg p-1.5"
              style={{ color: 'var(--vs-text-muted)' }}
              aria-label="Close menu"
            >
              <X className="h-5 w-5" />
            </button>
            {SidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Wrapper */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar */}
        <header
          className="sticky top-0 z-30 flex min-h-14 items-center justify-between px-4 sm:px-6 backdrop-blur-md"
          style={{
            paddingTop: 'env(safe-area-inset-top)',
            background: settings.theme === 'dark' ? 'rgba(11,11,13,0.86)' : 'rgba(246,245,240,0.9)',
            borderBottom: '1px solid var(--vs-border)',
          }}
        >
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileOpen(true)}
              className="flex h-9 w-9 items-center justify-center rounded-lg lg:hidden"
              style={{ border: '1px solid var(--vs-border)', background: 'var(--vs-surface)' }}
              aria-label="Open menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2 lg:hidden">
              <ResellOSMark />
              <span className="text-sm font-semibold tracking-tight">ResellOS</span>
            </div>
            <div className="hidden lg:flex items-center gap-2 text-sm">
              <span style={{ color: 'var(--vs-text-muted)' }}>ResellOS</span>
              <span style={{ color: 'var(--vs-border-strong)' }}>/</span>
              <span className="font-medium" style={{ color: 'var(--vs-text)' }}>
                {currentNav.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Quick Add Button */}
            <button
              onClick={() => navigate('/inventory')}
              className="vs-btn-secondary hidden sm:inline-flex h-8 items-center gap-1.5 px-3 text-xs"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{isEn ? 'Inventory' : 'Artikel'}</span>
            </button>

            {/* Language Switch */}
            <button
              onClick={toggleLanguage}
              className="flex h-8 items-center justify-center rounded-lg px-2.5 font-mono-num text-xs font-medium transition-colors"
              style={{
                background: 'var(--vs-surface)',
                border: '1px solid var(--vs-border)',
                color: 'var(--vs-text-muted)',
              }}
              title="Switch language (DE/EN)"
            >
              {settings.language.toUpperCase()}
            </button>

            {/* Theme Toggle */}
            <button
              onClick={toggleTheme}
              className="flex h-8 w-8 items-center justify-center rounded-lg transition-colors"
              style={{
                background: 'var(--vs-surface)',
                border: '1px solid var(--vs-border)',
                color: 'var(--vs-text)',
              }}
              title={settings.theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
            >
              {settings.theme === 'dark' ? <Moon className="h-4 w-4 text-zinc-300" /> : <Sun className="h-4 w-4 text-amber-600" />}
            </button>

            {/* Account Pill Dropdown */}
            <div className="relative">
              <button
                onClick={() => setProfileMenuOpen((v) => !v)}
                className="flex items-center gap-1.5 rounded-lg py-1 pl-1.5 pr-2 transition-colors"
                style={{
                  background: 'var(--vs-surface)',
                  border: '1px solid var(--vs-border)',
                }}
              >
                <span
                  className="flex h-6 w-6 items-center justify-center rounded-md font-mono-num text-[11px] font-semibold"
                  style={{
                    background: 'var(--vs-accent-tint)',
                    color: 'var(--vs-accent)',
                  }}
                >
                  {settings.profile_initials || 'RS'}
                </span>
                <ChevronDown className="h-3.5 w-3.5" style={{ color: 'var(--vs-text-muted)' }} />
              </button>

              {profileMenuOpen && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setProfileMenuOpen(false)} />
                  <div
                    className="vs-card absolute right-0 z-20 mt-2 w-56 p-1.5"
                    style={{ background: 'var(--vs-surface-elevated)' }}
                  >
                    <div className="border-b px-3 py-2 mb-1" style={{ borderColor: 'var(--vs-border)' }}>
                      <div className="text-sm font-semibold">{settings.profile_name}</div>
                      <div className="text-xs" style={{ color: 'var(--vs-text-muted)' }}>
                        {isEn ? 'Self-hosted workspace' : 'Self-Hosted Workspace'}
                      </div>
                    </div>
                    <button
                      onClick={() => {
                        setProfileMenuOpen(false);
                        navigate('/settings');
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm transition-colors hover:bg-emerald-500/10"
                    >
                      <Settings className="h-4 w-4" style={{ color: 'var(--vs-text-muted)' }} />
                      <span>{isEn ? 'Settings' : 'Einstellungen'}</span>
                    </button>
                    <a
                      href="/api/exports/excel"
                      onClick={() => setProfileMenuOpen(false)}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm transition-colors hover:bg-emerald-500/10"
                      style={{ color: 'var(--vs-text)', textDecoration: 'none' }}
                    >
                      <Download className="h-4 w-4 text-emerald-500" />
                      <span>{isEn ? 'Export Excel (.xlsx)' : 'Excel-Export (.xlsx)'}</span>
                    </a>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        {/* Page Body */}
        <main className="mx-auto w-full max-w-[1380px] flex-1 px-4 pt-5 pb-28 sm:p-6 sm:pb-28 lg:p-8">{children}</main>

        {/* Mobile Bottom Navigation Bar */}
        <nav
          className="fixed inset-x-0 bottom-0 z-40 border-t backdrop-blur-xl lg:hidden"
          style={{
            background: settings.theme === 'dark' ? 'rgba(11,11,13,0.94)' : 'rgba(255,255,255,0.95)',
            borderColor: 'var(--vs-border)',
            paddingBottom: 'env(safe-area-inset-bottom)',
          }}
          aria-label="Mobile Navigation"
        >
          <div className="mx-auto grid max-w-lg grid-cols-5 px-1.5 py-1.5">
            {mobileTabItems.map((item) => {
              const Icon = item.icon;
              const active =
                item.to === '/'
                  ? location.pathname === '/' || location.pathname === '/dashboard'
                  : location.pathname.startsWith(item.to);
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className="flex flex-col items-center justify-center gap-0.5 rounded-lg py-1.5 text-[10px] font-medium transition-colors"
                  style={{
                    color: active ? 'var(--vs-accent)' : 'var(--vs-text-muted)',
                    background: active ? 'var(--vs-accent-tint)' : 'transparent',
                    textDecoration: 'none',
                  }}
                >
                  <Icon className="h-[18px] w-[18px]" strokeWidth={1.75} />
                  <span className="truncate">{item.label}</span>
                </NavLink>
              );
            })}
          </div>
        </nav>
      </div>
    </div>
  );
};
