import type {
  AppSettings,
  BuyAdvisorAnalysis,
  DashboardData,
  InventoryItem,
  ListingRecord,
  PriceBenchmark,
  ReceiptRecord,
  RelistDryRunResult,
  RelistItem,
  RelistJob,
  RelistSnapshot,
  ShipmentRecord,
} from './types';

async function req<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(options?.headers || {}) },
    ...options,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || err.message || `HTTP ${res.status}`);
  }
  return res.json();
}

export const api = {
  health: () => req<{ ok: boolean; plan: string; version: string }>('/api/health'),
  dashboard: () => req<DashboardData>('/api/dashboard'),

  // Inventory
  getInventory: (params?: { status?: string; search?: string }) => {
    const qs = new URLSearchParams();
    if (params?.status && params.status !== 'all') qs.set('status', params.status);
    if (params?.search) qs.set('search', params.search);
    const s = qs.toString();
    return req<InventoryItem[]>(`/api/inventory${s ? `?${s}` : ''}`);
  },
  getInventoryItem: (id: string) => req<InventoryItem>(`/api/inventory/${id}`),
  createInventoryItem: (data: Partial<InventoryItem>) =>
    req<InventoryItem>('/api/inventory', { method: 'POST', body: JSON.stringify(data) }),
  updateInventoryItem: (id: string, data: Partial<InventoryItem>) =>
    req<InventoryItem>(`/api/inventory/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteInventoryItem: (id: string) =>
    req<{ ok: boolean }>(`/api/inventory/${id}`, { method: 'DELETE' }),
  importPurchase: (data: Record<string, unknown>) =>
    req<InventoryItem>('/api/inventory/import-purchase', { method: 'POST', body: JSON.stringify(data) }),
  importSale: (data: Record<string, unknown>) =>
    req<InventoryItem>('/api/inventory/import-sale', { method: 'POST', body: JSON.stringify(data) }),

  // Buy Advisor
  parseVintedUrl: (url: string) =>
    req<{
      vinted_url: string;
      vinted_item_id: string | null;
      title: string;
      asking_price: number | null;
      brand: string;
      size: string;
      condition: string;
      color: string;
      description: string;
      images: string[];
      fetched_live: boolean;
    }>('/api/vinted/parse-url', { method: 'POST', body: JSON.stringify({ url }) }),
  getAnalyses: () => req<BuyAdvisorAnalysis[]>('/api/buy-advisor'),
  runBuyAdvisor: (data: Record<string, unknown>) =>
    req<BuyAdvisorAnalysis>('/api/buy-advisor/analyze', { method: 'POST', body: JSON.stringify(data) }),
  deleteAnalysis: (id: string) =>
    req<{ ok: boolean }>(`/api/buy-advisor/${id}`, { method: 'DELETE' }),

  // Listings
  getListings: () => req<ListingRecord[]>('/api/listings'),
  generateListing: (data: Record<string, unknown>) =>
    req<ListingRecord>('/api/listings/generate', { method: 'POST', body: JSON.stringify(data) }),
  generateListingPhoto: (data: { image: string; title?: string; style?: string }) =>
    req<{ ok: boolean; image_url: string; model_used: string }>('/api/listings/generate-photo', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateListing: (id: string, data: Partial<ListingRecord>) =>
    req<ListingRecord>(`/api/listings/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  queueListingAutofill: (id: string) =>
    req<{ ok: boolean; listing: ListingRecord }>(`/api/listings/${id}/queue-autofill`, { method: 'POST' }),
  markListingListed: (id: string, vinted_url?: string) =>
    req<{ ok: boolean; listing: ListingRecord; inventory_item: InventoryItem | null }>(
      `/api/listings/${id}/mark-listed`,
      { method: 'POST', body: JSON.stringify({ vinted_url }) }
    ),
  deleteListing: (id: string) =>
    req<{ ok: boolean }>(`/api/listings/${id}`, { method: 'DELETE' }),

  // Receipts
  getReceipts: () => req<ReceiptRecord[]>('/api/receipts'),
  createReceipt: (data: Record<string, unknown>) =>
    req<ReceiptRecord>('/api/receipts', { method: 'POST', body: JSON.stringify(data) }),
  deleteReceipt: (id: string) =>
    req<{ ok: boolean }>(`/api/receipts/${id}`, { method: 'DELETE' }),

  // Benchmarks
  getBenchmarks: (search?: string) =>
    req<PriceBenchmark[]>(`/api/benchmarks${search ? `?search=${encodeURIComponent(search)}` : ''}`),
  createBenchmark: (data: Partial<PriceBenchmark>) =>
    req<PriceBenchmark>('/api/benchmarks', { method: 'POST', body: JSON.stringify(data) }),
  updateBenchmark: (id: string, data: Partial<PriceBenchmark>) =>
    req<PriceBenchmark>(`/api/benchmarks/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteBenchmark: (id: string) =>
    req<{ ok: boolean }>(`/api/benchmarks/${id}`, { method: 'DELETE' }),

  // Relister
  getRelistItems: () =>
    req<{ items: RelistItem[]; active_jobs: RelistJob[]; current_job: RelistJob | null }>('/api/relist/items'),
  runRelistDryRun: (data: { item_ids: string[]; price_adjust_eur?: number }) =>
    req<RelistDryRunResult>('/api/relist/dry-run', { method: 'POST', body: JSON.stringify(data) }),
  startRelist: (data: { item_ids: string[]; price_adjust_eur?: number }) =>
    req<{ jobs: RelistJob[]; current_job: RelistJob | null }>('/api/relist/start', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateRelistSnapshot: (jobId: string, data: Partial<RelistSnapshot>) =>
    req<RelistJob>(`/api/relist/jobs/${jobId}/snapshot`, { method: 'PUT', body: JSON.stringify(data) }),
  rewriteRelistDescription: (jobId: string, data?: { title?: string; description?: string }) =>
    req<{ ok: boolean; ai_used: string; job: RelistJob }>(`/api/relist/jobs/${jobId}/rewrite`, {
      method: 'POST',
      body: JSON.stringify(data || {}),
    }),
  verifyRelistJob: (jobId: string, new_vinted_url: string) =>
    req<{ ok: boolean; job: RelistJob }>(`/api/relist/jobs/${jobId}/verify`, {
      method: 'POST',
      body: JSON.stringify({ new_vinted_url }),
    }),
  completeRelistJob: (jobId: string) =>
    req<{ ok: boolean; completed_job: RelistJob; next_job: RelistJob | null }>(
      `/api/relist/jobs/${jobId}/complete`,
      { method: 'POST' }
    ),
  cancelRelistJob: (jobId: string) =>
    req<{ ok: boolean }>(`/api/relist/jobs/${jobId}/cancel`, { method: 'POST' }),
  getRelistHistory: () => req<RelistJob[]>('/api/relist/history'),

  // Shipments / Sendungsverfolgung
  getShipments: () =>
    req<{ shipments: ShipmentRecord[]; purchased_items: InventoryItem[] }>('/api/shipments'),
  createShipment: (data: {
    title: string;
    carrier: string;
    tracking_code: string;
    direction?: 'incoming' | 'outgoing' | 'haul';
    eta_text?: string;
    note?: string;
  }) => req<ShipmentRecord>('/api/shipments', { method: 'POST', body: JSON.stringify(data) }),
  updateShipment: (id: string, data: Partial<{ title: string; eta_text: string; note: string; delivered: boolean }>) =>
    req<ShipmentRecord>(`/api/shipments/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  deleteShipment: (id: string) => req<{ ok: boolean }>(`/api/shipments/${id}`, { method: 'DELETE' }),
  syncShipments: () => req<{ ok: boolean; updated: number }>('/api/shipments/sync', { method: 'POST' }),

  // Shared Vinted Live-API Bridge (Balance + Live Tracking across ResellOS & Companion Bridge)
  getVintedLive: () =>
    req<{
      connected: boolean;
      lastSync: string | null;
      error: string | null;
      api: {
        connected: boolean;
        lastSync: string | null;
        error: string | null;
        balance: { availableCents?: number; escrowCents?: number } | null;
      };
      summary: {
        toShip: number;
        incoming: number;
        outgoing: number;
        pendingPayoutCents: number;
      } | null;
      orders: Array<{
        key: string;
        direction: 'bought' | 'sold';
        title: string;
        status: string;
        priceCents?: number;
        paidCents?: number;
        walletCents?: number;
        eta?: string;
        pickup?: string;
        counterparty?: string;
        issue?: boolean;
        lastUpdate: string;
        dismissed?: boolean;
        image?: string | null;
        inventory_item_id?: string | null;
        inventory_status?: string | null;
        tracking?: {
          code?: string;
          carrier?: string;
          url?: string;
          status?: string;
          eta?: string;
          lastEvent?: { at: string; text: string };
        };
      }>;
    }>('/api/vinted-live'),
  saveVintedToken: (token: string) =>
    req<{ ok: boolean; sync?: { api?: { ok?: boolean; error?: string } } }>('/api/vinted-live/token', {
      method: 'POST',
      body: JSON.stringify({ token }),
    }),
  syncVintedLive: () => req<{ ok: boolean }>('/api/vinted-live/sync', { method: 'POST' }),
  dismissVintedOrder: (data: {
    key: string;
    dismissed: boolean;
    inventory_item_id?: string | null;
    direction?: 'bought' | 'sold';
  }) => req<{ ok: boolean }>('/api/vinted-live/dismiss', { method: 'POST', body: JSON.stringify(data) }),

  // Settings
  getSettings: () => req<AppSettings>('/api/settings'),
  updateSettings: (data: Partial<AppSettings>) =>
    req<AppSettings>('/api/settings', { method: 'PUT', body: JSON.stringify(data) }),
  testAi: (data: Partial<AppSettings>) =>
    req<{ ok: boolean; message?: string; provider?: string; model?: string }>('/api/settings/test-ai', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  testComfyUi: (data: Partial<AppSettings>) =>
    req<{ ok: boolean; message?: string; gpu?: string; vram?: string; checkpoints?: string[] }>(
      '/api/settings/test-comfyui',
      {
        method: 'POST',
        body: JSON.stringify(data),
      }
    ),
  seedDemo: () => req<{ seeded: boolean; message?: string }>('/api/settings/demo-data', { method: 'POST' }),
  clearDemo: () => req<{ cleared: boolean }>('/api/settings/clear-demo', { method: 'POST' }),
};

export function formatEur(val: number | null | undefined): string {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '—';
  return new Intl.NumberFormat('de-DE', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(val));
}

export function formatDateDe(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('de-DE');
}

export function formatDateTimeDe(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}
