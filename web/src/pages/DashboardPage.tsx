import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Euro,
  ShoppingCart,
  TrendingUp,
  Sparkles,
  Plus,
  Tag,
  Download,
  Settings,
  ArrowUpRight,
  Package,
  ShieldCheck,
  BarChart3,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { api, formatEur } from '../api';
import type { AppSettings, DashboardData } from '../types';

type PeriodKey = '7' | '30' | '60' | '90' | 'all';

interface DashboardPageProps {
  settings: AppSettings;
  compact?: boolean;
}

const SemiCircleGauge: React.FC<{
  percentage: number;
  current: number;
  target: number;
  salesCount: number;
  isEn: boolean;
}> = ({ percentage, current, target, salesCount, isEn }) => {
  const clamped = Math.max(0, Math.min(100, percentage));
  const radius = 84;
  const strokeWidth = 14;
  const circumference = Math.PI * radius;
  const dashOffset = circumference - (clamped / 100) * circumference;

  return (
    <div className="flex flex-col items-center justify-center py-2">
      <div className="relative flex w-full max-w-[16rem] flex-col items-center">
        <svg viewBox="0 0 200 116" className="w-full overflow-visible">
          <defs>
            <linearGradient id="vsGoalGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#10b981" />
              <stop offset="100%" stopColor="#34d399" />
            </linearGradient>
          </defs>
          {/* Track */}
          <path
            d="M 16 102 A 84 84 0 0 1 184 102"
            fill="none"
            stroke="rgba(148, 163, 184, 0.2)"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
          />
          {/* Progress */}
          <path
            d="M 16 102 A 84 84 0 0 1 184 102"
            fill="none"
            stroke="url(#vsGoalGrad)"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            style={{ transition: 'stroke-dashoffset 0.6s ease' }}
          />
        </svg>
        <div className="absolute bottom-2 flex flex-col items-center text-center">
          <div className="text-[2rem] font-bold leading-none tracking-tight">{clamped}%</div>
          <div className="mt-1.5 text-[13px]" style={{ color: 'var(--vs-text-muted)' }}>
            {formatEur(current)} / {formatEur(target)}
          </div>
        </div>
      </div>
      <div className="mt-3 text-xs" style={{ color: 'var(--vs-text-muted)' }}>
        {salesCount} {isEn ? 'sales this month' : 'Verkäufe diesen Monat'}
      </div>
    </div>
  );
};

export const DashboardPage: React.FC<DashboardPageProps> = ({ settings, compact = false }) => {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [incomePeriod, setIncomePeriod] = useState<PeriodKey>('30');
  const [expensePeriod, setExpensePeriod] = useState<PeriodKey>('30');
  const [profitPeriod, setProfitPeriod] = useState<PeriodKey>('30');
  const [dac7Year, setDac7Year] = useState<string>('');
  const [insightTab, setInsightTab] = useState<'category' | 'price'>('category');
  const navigate = useNavigate();

  const isEn = settings.language === 'en';

  const periods: Array<{ key: PeriodKey; label: string }> = isEn
    ? [
        { key: '7', label: 'Last 7 days' },
        { key: '30', label: 'Last 30 days' },
        { key: '60', label: 'Last 60 days' },
        { key: '90', label: 'Last 90 days' },
        { key: 'all', label: 'All time' },
      ]
    : [
        { key: '7', label: 'Letzte 7 Tage' },
        { key: '30', label: 'Letzte 30 Tage' },
        { key: '60', label: 'Letzte 60 Tage' },
        { key: '90', label: 'Letzte 90 Tage' },
        { key: 'all', label: 'Gesamt' },
      ];

  useEffect(() => {
    api
      .dashboard()
      .then(setData)
      .finally(() => setLoading(false));
  }, []);

  if (loading || !data) {
    return (
      <div className="flex h-64 items-center justify-center text-sm" style={{ color: 'var(--vs-text-muted)' }}>
        {isEn ? 'Loading dashboard...' : 'Dashboard wird geladen...'}
      </div>
    );
  }

  const inc = data.kpis[incomePeriod];
  const exp = data.kpis[expensePeriod];
  const prof = data.kpis[profitPeriod];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Dashboard</h1>
          <p className="mt-1 text-sm" style={{ color: 'var(--vs-text-muted)' }}>
            {isEn
              ? 'Your resale performance at a glance — income, expenses, profit, and monthly goals.'
              : 'Deine Resale-Performance auf einen Blick — Einnahmen, Ausgaben, Gewinn und Monatsziele.'}
          </p>
        </div>

        {!compact && (
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <button
              onClick={() => navigate('/buy-advisor')}
              className="vs-btn-primary inline-flex items-center gap-2 whitespace-nowrap px-4 py-2 text-sm"
            >
              <Sparkles className="h-4 w-4" />
              <span>Buy Advisor</span>
            </button>
            <button
              onClick={() => navigate('/listings')}
              className="vs-btn-secondary inline-flex items-center gap-2 whitespace-nowrap px-3.5 py-2 text-sm"
            >
              <Tag className="h-4 w-4 text-emerald-400" />
              <span>{isEn ? 'New Listing' : 'KI-Listing'}</span>
            </button>
            <a
              href="/api/exports/excel"
              className="vs-btn-secondary inline-flex items-center gap-2 whitespace-nowrap px-3.5 py-2 text-sm"
              style={{ textDecoration: 'none' }}
            >
              <Download className="h-4 w-4 text-emerald-400" />
              <span>Excel</span>
            </a>
          </div>
        )}
      </div>

      {/* Main 6-Card Grid (2-col on desktop matching ResellOS exact layout) */}
      <div className={`grid gap-5 ${compact ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-2'}`}>
        {/* Card 1: Einnahmen */}
        <div className="vs-card p-5 sm:p-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-400">
              <Euro className="h-5 w-5" />
            </div>
            <h2 className="text-base font-semibold">{isEn ? 'Income' : 'Einnahmen'}</h2>
          </div>
          <div className="mt-4 text-3xl font-bold tracking-tight">{formatEur(inc.income)}</div>
          <div className="mt-1 text-sm" style={{ color: 'var(--vs-text-muted)' }}>
            {inc.sales_count} {isEn ? 'sales' : inc.sales_count === 1 ? 'Verkauf' : 'Verkäufe'}
          </div>
          <div className="mt-4 flex flex-wrap gap-1.5">
            {periods.map((p) => (
              <button
                key={p.key}
                onClick={() => setIncomePeriod(p.key)}
                className={`vs-period-pill ${incomePeriod === p.key ? 'vs-period-pill--active' : ''}`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {/* Card 2: Ausgaben */}
        <div className="vs-card p-5 sm:p-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-amber-500/15 text-amber-400">
              <ShoppingCart className="h-5 w-5" />
            </div>
            <h2 className="text-base font-semibold">{isEn ? 'Expenses' : 'Ausgaben'}</h2>
          </div>
          <div className="mt-4 text-3xl font-bold tracking-tight">{formatEur(exp.expenses)}</div>
          <div className="mt-1 text-sm" style={{ color: 'var(--vs-text-muted)' }}>
            {exp.purchases_count} {isEn ? 'purchases' : exp.purchases_count === 1 ? 'Einkauf' : 'Einkäufe'}
            {exp.extra_expenses > 0 ? ` (+ ${formatEur(exp.extra_expenses)} Belege)` : ''}
          </div>
          <div className="mt-4 flex flex-wrap gap-1.5">
            {periods.map((p) => (
              <button
                key={p.key}
                onClick={() => setExpensePeriod(p.key)}
                className={`vs-period-pill ${expensePeriod === p.key ? 'vs-period-pill--active' : ''}`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {/* Card 3: Gewinn */}
        <div className="vs-card p-5 sm:p-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-400">
              <TrendingUp className="h-5 w-5" />
            </div>
            <h2 className="text-base font-semibold">{isEn ? 'Profit' : 'Gewinn'}</h2>
          </div>
          <div
            className={`mt-4 text-3xl font-bold tracking-tight ${
              prof.profit >= 0 ? 'text-emerald-400' : 'text-red-400'
            }`}
          >
            {formatEur(prof.profit)}
          </div>
          <div className="mt-1 text-sm" style={{ color: 'var(--vs-text-muted)' }}>
            {isEn ? 'Income minus expenses' : 'Einnahmen − Ausgaben'}
          </div>
          <div className="mt-4 flex flex-wrap gap-1.5">
            {periods.map((p) => (
              <button
                key={p.key}
                onClick={() => setProfitPeriod(p.key)}
                className={`vs-period-pill ${profitPeriod === p.key ? 'vs-period-pill--active' : ''}`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {/* Card 4: Monatsziel */}
        <div className="vs-card p-5 sm:p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold">{isEn ? 'Monthly goal' : 'Monatsziel'}</h2>
            {!compact && (
              <button
                onClick={() => navigate('/settings')}
                className="rounded-lg p-1.5 transition hover:bg-emerald-500/10"
                style={{ color: 'var(--vs-text-muted)' }}
                title="Monatsziel anpassen"
              >
                <Settings className="h-4 w-4" />
              </button>
            )}
          </div>
          <SemiCircleGauge
            percentage={data.monthly_goal.percentage}
            current={data.monthly_goal.current}
            target={data.monthly_goal.target}
            salesCount={data.monthly_goal.sales_count}
            isEn={isEn}
          />
        </div>

        {/* Card 5: Monatliche Übersicht */}
        <div className="vs-card p-4 sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold">{isEn ? 'Monthly overview' : 'Monatliche Übersicht'}</h2>
            <div className="flex flex-wrap items-center gap-2.5 text-[11px]" style={{ color: 'var(--vs-text-muted)' }}>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-emerald-400" />
                {isEn ? 'Income' : 'Einnahmen'}
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-amber-400" />
                {isEn ? 'Expenses' : 'Ausgaben'}
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-emerald-400" />
                {isEn ? 'Profit' : 'Gewinn'}
              </span>
            </div>
          </div>
          <div className="h-52 w-full min-w-0 overflow-hidden">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.monthly_series} margin={{ top: 6, right: 6, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="gradInc" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="gradExp" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#f59e0b" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="gradProf" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#34d399" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#34d399" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" vertical={false} />
                <XAxis
                  dataKey="day"
                  ticks={[1, 7, 14, 21, 28]}
                  tick={{ fill: '#94a3b8', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    background: '#0f172a',
                    border: '1px solid rgba(56,189,248,0.25)',
                    borderRadius: '0.75rem',
                    fontSize: '12px',
                    color: '#f8fafc',
                  }}
                  formatter={(v: number) => formatEur(v)}
                  labelFormatter={(l) => `Tag ${l}`}
                />
                <Area type="monotone" dataKey="einnahmen" name="Einnahmen" stroke="#10b981" strokeWidth={2} fill="url(#gradInc)" />
                <Area type="monotone" dataKey="ausgaben" name="Ausgaben" stroke="#f59e0b" strokeWidth={2} fill="url(#gradExp)" />
                <Area type="monotone" dataKey="gewinn" name="Gewinn" stroke="#34d399" strokeWidth={2} fill="url(#gradProf)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Card 6: Marge & Gewinn */}
        <div className="vs-card flex flex-col justify-between p-5 sm:p-6">
          <div>
            <h2 className="text-base font-semibold">{isEn ? 'Margin & Profit' : 'Marge & Gewinn'}</h2>
            <div className="mt-5 space-y-4">
              <div className="flex items-baseline justify-between border-b pb-3" style={{ borderColor: 'var(--vs-border)' }}>
                <span className="text-sm" style={{ color: 'var(--vs-text-muted)' }}>
                  {isEn ? 'Avg. margin per sale' : 'Ø Marge pro Verkauf'}
                </span>
                <span className="text-xl font-bold">
                  {formatEur(data.margin_summary.avg_margin_eur)}{' '}
                  <span className="text-sm font-semibold text-emerald-400">({data.margin_summary.avg_margin_pct}%)</span>
                </span>
              </div>
              <div className="flex items-baseline justify-between border-b pb-3" style={{ borderColor: 'var(--vs-border)' }}>
                <span className="text-sm" style={{ color: 'var(--vs-text-muted)' }}>
                  {isEn ? 'Total profit (30d)' : 'Gesamtgewinn (30T)'}
                </span>
                <span className="text-xl font-bold text-emerald-400">
                  {formatEur(data.margin_summary.total_profit_30d)}
                </span>
              </div>
              <div className="flex items-baseline justify-between">
                <span className="text-sm" style={{ color: 'var(--vs-text-muted)' }}>
                  {isEn ? 'Active Stock Value' : 'Aktueller Bestandswert'}
                </span>
                <span className="text-sm font-semibold">
                  {data.stock_summary.count} Items · {formatEur(data.stock_summary.potential_revenue)} Potenzial
                </span>
              </div>
            </div>
          </div>
          <p className="mt-4 text-xs" style={{ color: 'var(--vs-text-muted)' }}>
            {isEn
              ? `Based on ${data.margin_summary.linked_sales_count} of ${data.margin_summary.total_sales_count} sales with purchase price`
              : `Basierend auf ${data.margin_summary.linked_sales_count} von ${data.margin_summary.total_sales_count} Verkäufen mit Einkaufspreis`}
          </p>
        </div>
      </div>

      {/* DAC7 Finanzamt-Grenzen (DE) & Gewinn-Insights (Kategorie & Preisspanne) */}
      {!compact && data.dac7 && data.profit_insights && (() => {
        const activeYear = dac7Year && data.dac7.by_year[dac7Year] ? dac7Year : data.dac7.current_year;
        const yr = data.dac7.by_year[activeYear] || Object.values(data.dac7.by_year)[0];
        const barColor = (pct: number) =>
          pct >= 100 ? 'bg-red-500' : pct >= 70 ? 'bg-amber-400' : 'bg-emerald-400';

        return (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {/* DAC7 / PStTG Tracker */}
            {yr && (
              <div className="vs-card min-w-0 p-4 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-amber-500/15 text-amber-400">
                      <ShieldCheck className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="truncate text-base font-semibold">
                        {isEn ? 'EU DAC7 / Tax Limits (DE)' : 'DAC7 & Steuer-Grenzen (DE)'}
                      </h3>
                      <p className="truncate text-xs" style={{ color: 'var(--vs-text-muted)' }}>
                        Vinted-Meldegrenze (PStTG): 30 Verkäufe oder 2.000 € / Jahr
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    {data.dac7.years.map((y) => (
                      <button
                        key={y}
                        type="button"
                        onClick={() => setDac7Year(y)}
                        className={`vs-period-pill ${activeYear === y ? 'vs-period-pill--active' : ''}`}
                      >
                        {y}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Progress 1: Sales count */}
                <div className="space-y-1.5">
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="font-semibold">Verkäufe ({activeYear})</span>
                    <span className="font-bold">
                      <span className={yr.sales_pct >= 100 ? 'text-red-400' : yr.sales_pct >= 70 ? 'text-amber-300' : 'text-emerald-400'}>
                        {yr.sales_count}
                      </span>{' '}
                      / {yr.sales_limit}{' '}
                      <span style={{ color: 'var(--vs-text-muted)' }}>({yr.sales_pct}%)</span>
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800/90">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${barColor(yr.sales_pct)}`}
                      style={{ width: `${Math.max(yr.sales_count > 0 ? 4 : 0, yr.sales_pct)}%` }}
                    />
                  </div>
                </div>

                {/* Progress 2: Revenue */}
                <div className="space-y-1.5">
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="font-semibold">Umsatz ({activeYear})</span>
                    <span className="font-bold">
                      <span className={yr.revenue_pct >= 100 ? 'text-red-400' : yr.revenue_pct >= 70 ? 'text-amber-300' : 'text-emerald-400'}>
                        {formatEur(yr.revenue)}
                      </span>{' '}
                      / {formatEur(yr.revenue_limit)}{' '}
                      <span style={{ color: 'var(--vs-text-muted)' }}>({yr.revenue_pct}%)</span>
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800/90">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${yr.revenue_pct >= 100 ? 'bg-red-500' : yr.revenue_pct >= 70 ? 'bg-amber-400' : 'bg-emerald-400'}`}
                      style={{ width: `${Math.max(yr.revenue > 0 ? 4 : 0, yr.revenue_pct)}%` }}
                    />
                  </div>
                </div>

                {/* Progress 3: Profit orientation */}
                <div className="space-y-1.5">
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="font-semibold">Realisierter Gewinn (Orientierung)</span>
                    <span className="font-bold">
                      <span className="text-emerald-400">{formatEur(yr.realized_profit)}</span> / {formatEur(yr.profit_allowance)}
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800/90">
                    <div
                      className="h-full rounded-full bg-emerald-400/80 transition-all duration-500"
                      style={{ width: `${Math.max(yr.realized_profit > 0 ? 3 : 0, yr.profit_pct)}%` }}
                    />
                  </div>
                </div>

                <div
                  className={`rounded-xl border px-3.5 py-2.5 text-xs ${
                    yr.triggered
                      ? 'border-red-500/40 bg-red-500/10 text-red-300'
                      : 'border-emerald-500/25 bg-emerald-500/5 text-emerald-300'
                  }`}
                >
                  {yr.triggered
                    ? `DAC7-Meldegrenze für ${activeYear} erreicht (Vinted meldet Jahresdaten automatisch). Keine Steuerberatung.`
                    : `Noch ${yr.remaining_sales} Verkäufe und ${formatEur(yr.remaining_revenue)} Umsatz Puffer in ${activeYear} bis zur Vinted-DAC7-Grenze. (Nur Info, keine Steuerberatung)`}
                </div>
              </div>
            )}

            {/* Profit Insights: Category & Price Range */}
            <div className="vs-card min-w-0 p-4 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-400">
                    <BarChart3 className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="truncate text-base font-semibold">
                      {isEn ? 'What sells best?' : 'Was bringt am meisten Gewinn?'}
                    </h3>
                    <p className="truncate text-xs" style={{ color: 'var(--vs-text-muted)' }}>
                      {data.profit_insights.best_category
                        ? `Top-Kategorie: ${data.profit_insights.best_category.category}${
                            data.profit_insights.best_price_range
                              ? ` · Sweet Spot: ${data.profit_insights.best_price_range.label}`
                              : ''
                          }`
                        : 'Auswertung deiner verkauften Artikel'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setInsightTab('category')}
                    className={`vs-period-pill ${insightTab === 'category' ? 'vs-period-pill--active' : ''}`}
                  >
                    Kategorie
                  </button>
                  <button
                    type="button"
                    onClick={() => setInsightTab('price')}
                    className={`vs-period-pill ${insightTab === 'price' ? 'vs-period-pill--active' : ''}`}
                  >
                    Preisspanne
                  </button>
                </div>
              </div>

              {insightTab === 'category' ? (
                data.profit_insights.by_category.length === 0 ? (
                  <p className="py-6 text-center text-sm" style={{ color: 'var(--vs-text-muted)' }}>
                    Noch keine Verkäufe für Kategorie-Insights vorhanden.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {data.profit_insights.by_category.slice(0, 5).map((cat, idx) => (
                      <div key={cat.category} className="vs-card-muted flex items-center justify-between gap-3 px-3.5 py-2.5">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="truncate text-sm font-semibold">{cat.category}</span>
                            {idx === 0 && (
                              <span className="shrink-0 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-400">
                                Top
                              </span>
                            )}
                          </div>
                          <div className="truncate text-xs" style={{ color: 'var(--vs-text-muted)' }}>
                            {cat.count} {cat.count === 1 ? 'Verkauf' : 'Verkäufe'} · Ø +{formatEur(cat.avg_profit)} ({cat.avg_margin_pct}%)
                            {cat.avg_days_to_sell !== null ? ` · Ø ${cat.avg_days_to_sell}T` : ''}
                          </div>
                        </div>
                        <div className="shrink-0 text-right">
                          <div className={`text-sm font-bold ${cat.profit >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                            {cat.profit >= 0 ? '+' : ''}
                            {formatEur(cat.profit)}
                          </div>
                          <div className="text-[11px]" style={{ color: 'var(--vs-text-muted)' }}>
                            Umsatz {formatEur(cat.revenue)}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )
              ) : (
                <div className="space-y-2.5">
                  {data.profit_insights.by_price_range.map((rng) => {
                    const isBest = data.profit_insights?.best_price_range?.key === rng.key && rng.count > 0;
                    return (
                      <div key={rng.key} className="vs-card-muted flex items-center justify-between gap-3 px-3.5 py-2.5">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="truncate text-sm font-semibold">{rng.label}</span>
                            {isBest && (
                              <span className="shrink-0 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-400">
                                Sweet Spot
                              </span>
                            )}
                          </div>
                          <div className="truncate text-xs" style={{ color: 'var(--vs-text-muted)' }}>
                            {rng.count} {rng.count === 1 ? 'Verkauf' : 'Verkäufe'}
                            {rng.count > 0 ? ` · Ø +${formatEur(rng.avg_profit)} (${rng.avg_margin_pct}%)` : ''}
                          </div>
                        </div>
                        <div className="shrink-0 text-right">
                          <div className={`text-sm font-bold ${rng.count === 0 ? 'text-slate-500' : rng.profit >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                            {rng.count === 0 ? '—' : `${rng.profit >= 0 ? '+' : ''}${formatEur(rng.profit)}`}
                          </div>
                          {rng.count > 0 && (
                            <div className="text-[11px]" style={{ color: 'var(--vs-text-muted)' }}>
                              Umsatz {formatEur(rng.revenue)}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* Extended Insights below fold (Desktop Web App) */}
      {!compact && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {/* Top Brands */}
          <div className="vs-card min-w-0 p-4 sm:p-6">
            <div className="mb-4 flex items-center justify-between gap-2">
              <h3 className="text-base font-semibold truncate">{isEn ? 'Top Brands by Profit' : 'Top Marken nach Gewinn'}</h3>
              <span className="shrink-0 text-xs" style={{ color: 'var(--vs-text-muted)' }}>
                {isEn ? 'Sold items' : 'Verkaufte Artikel'}
              </span>
            </div>
            {data.top_brands.length === 0 ? (
              <p className="text-sm" style={{ color: 'var(--vs-text-muted)' }}>
                Noch keine Verkäufe erfasst.
              </p>
            ) : (
              <div className="space-y-2.5">
                {data.top_brands.map((b) => (
                  <div
                    key={b.brand}
                    className="vs-card-muted flex items-center justify-between gap-3 px-3.5 py-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold">{b.brand}</div>
                      <div className="truncate text-xs" style={{ color: 'var(--vs-text-muted)' }}>
                        {b.count} {b.count === 1 ? 'Verkauf' : 'Verkäufe'} · Umsatz {formatEur(b.revenue)}
                      </div>
                    </div>
                    <div className="shrink-0 text-sm font-bold text-emerald-400">+{formatEur(b.profit)}</div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Recent Inventory Movements */}
          <div className="vs-card min-w-0 p-4 sm:p-6">
            <div className="mb-4 flex items-center justify-between gap-2">
              <h3 className="text-base font-semibold truncate">{isEn ? 'Recent Activity' : 'Letzte Inventar-Bewegungen'}</h3>
              <button
                onClick={() => navigate('/inventory')}
                className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-emerald-400 hover:underline"
              >
                <span>{isEn ? 'Open Inventory' : 'Zum Inventar'}</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="space-y-2.5">
              {data.recent_items.map((item) => (
                <div
                  key={item.id}
                  onClick={() => navigate('/inventory')}
                  className="vs-card-muted flex cursor-pointer items-center justify-between gap-2.5 px-3 py-2.5 transition hover:border-emerald-500/40"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    {item.images[0] ? (
                      <img src={item.images[0]} alt="" className="h-10 w-10 shrink-0 rounded-lg object-cover" />
                    ) : (
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-400">
                        <Package className="h-4 w-4" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">{item.title}</div>
                      <div className="truncate text-xs" style={{ color: 'var(--vs-text-muted)' }}>
                        {item.brand || 'Ohne Marke'} · Gr. {item.size || '—'}
                      </div>
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-2">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        item.status === 'sold'
                          ? 'bg-emerald-500/15 text-emerald-400'
                          : item.status === 'listed'
                          ? 'bg-emerald-500/15 text-emerald-400'
                          : item.status === 'arrived'
                          ? 'bg-amber-500/15 text-amber-300'
                          : 'bg-blue-500/15 text-blue-400'
                      }`}
                    >
                      {item.status === 'sold'
                        ? 'Sold'
                        : item.status === 'listed'
                        ? 'Listed'
                        : item.status === 'arrived'
                        ? 'Arrived'
                        : 'Purchased'}
                    </span>
                    <span className="text-xs sm:text-sm font-semibold whitespace-nowrap">
                      {formatEur(item.sale_price ?? item.listing_price ?? item.total_cost)}
                    </span>
                  </div>
                </div>
              ))}
              {data.recent_items.length === 0 && (
                <button
                  onClick={() => navigate('/inventory')}
                  className="vs-btn-secondary flex w-full items-center justify-center gap-2 py-6 text-sm"
                >
                  <Plus className="h-4 w-4" /> Ersten Artikel ins Inventar aufnehmen
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
