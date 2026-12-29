export interface AppSettings {
  profile_name: string;
  profile_initials: string;
  theme: 'dark' | 'light';
  language: 'de' | 'en';
  currency: string;
  monthly_goal: number;
  min_profit_eur: number;
  target_margin_pct: number;
  default_shipping_buffer: number;
  ai_provider: 'gemini' | 'colab_ollama' | 'openai' | 'openrouter' | 'offline';
  ai_api_key: string;
  has_ai_api_key?: boolean;
  ai_model: string;
  colab_ollama_url: string;
  ai_fallback_to_gemini: boolean;
  image_provider: 'comfyui' | 'gemini' | 'openrouter';
  comfyui_url: string;
  comfyui_checkpoint: string;
  comfyui_denoise: number;
  listing_template: 'resellos_default' | 'y2k_archive' | 'minimal_clean' | 'custom';
  listing_language: 'mixed' | 'de' | 'en';
  listing_hashtag_count: number;
  listing_footer: string;
  listing_custom_prompt: string;
  listing_next_sku: number;
  csv_delimiter: ';' | ',';
  autofill_pending_listing_id: string | null;
}

export interface InventoryItem {
  id: string;
  title: string;
  brand: string;
  category: string;
  size: string;
  condition: string;
  color: string;
  status: 'purchased' | 'arrived' | 'listed' | 'sold';
  item_type: 'purchase' | 'arrived' | 'listed' | 'sale';
  purchase_price: number;
  vinted_fee?: number;
  shipping_cost: number;
  total_cost: number;
  listing_price: number | null;
  sale_price: number | null;
  margin_eur: number | null;
  margin_pct: number | null;
  purchase_date: string | null;
  sale_date: string | null;
  vinted_item_id: string | null;
  vinted_url: string | null;
  vinted_sale_url: string | null;
  images: string[];
  notes: string;
  sku: string;
  is_demo?: number;
  last_sync_at: string;
  created_at: string;
  updated_at: string;
}

export interface DetectedAttribute {
  field: string;
  value: string;
  confidence: number;
  source: 'Parser' | 'Bild' | string;
}

export interface MarketData {
  stage: string;
  source: string;
  median: number;
  min: number;
  max: number;
  sample_size: number;
  demand: string;
}

export interface BuyAdvisorAnalysis {
  id: string;
  title: string;
  context: string;
  vinted_url: string | null;
  asking_price: number | null;
  recommendation: 'buy' | 'negotiate' | 'skip';
  confidence: number;
  estimated_resale: number;
  fast_sale_price: number;
  max_profit_price: number;
  max_buy_price: number;
  estimated_profit: number;
  reasons: string[];
  risks: string[];
  attributes: DetectedAttribute[];
  market_data: MarketData;
  images: string[];
  ai_used: string;
  ai_warning?: string | null;
  created_at: string;
}

export interface ListingRecord {
  id: string;
  inventory_item_id: string | null;
  title: string;
  description: string;
  hashtags: string[];
  price: number;
  fast_sale_price: number | null;
  max_profit_price: number | null;
  suggested_category: string;
  attributes: DetectedAttribute[];
  images: string[];
  vinted_url: string | null;
  status: 'draft' | 'published';
  ai_used: string;
  ai_warning?: string | null;
  created_at: string;
  updated_at: string;
}

export interface ReceiptRecord {
  id: string;
  inventory_item_id: string | null;
  title: string;
  type: 'purchase' | 'sale' | 'expense';
  amount: number;
  date: string;
  vendor: string;
  file_url: string | null;
  file_name: string;
  notes: string;
  created_at: string;
}

export interface ShipmentRecord {
  id: string;
  title: string;
  carrier: string;
  tracking_code: string;
  direction: 'incoming' | 'outgoing' | 'haul';
  status_text: string | null;
  eta_text: string | null;
  note: string;
  delivered: boolean;
  tracking_synced_at: string | null;
  url: string;
  created_at: string;
  updated_at: string;
}

export interface PriceBenchmark {
  id: string;
  brand: string;
  category: string;
  median_price: number;
  min_price: number;
  max_price: number;
  sample_size: number;
  demand: 'hoch' | 'mittel' | 'moderat';
  updated_at: string;
}

export interface PeriodKpi {
  income: number;
  sales_count: number;
  expenses: number;
  purchases_count: number;
  extra_expenses: number;
  profit: number;
}

export interface DashboardData {
  kpis: Record<'7' | '30' | '60' | '90' | 'all', PeriodKpi>;
  monthly_goal: {
    current: number;
    target: number;
    percentage: number;
    sales_count: number;
  };
  monthly_series: Array<{
    day: number;
    date: string;
    einnahmen: number;
    ausgaben: number;
    gewinn: number;
  }>;
  margin_summary: {
    avg_margin_eur: number;
    avg_margin_pct: number;
    total_profit_30d: number;
    total_profit_all: number;
    linked_sales_count: number;
    total_sales_count: number;
  };
  stock_summary: {
    count: number;
    invested_cost: number;
    potential_revenue: number;
  };
  top_brands: Array<{
    brand: string;
    count: number;
    revenue: number;
    profit: number;
  }>;
  dac7?: {
    current_year: string;
    years: string[];
    by_year: Record<
      string,
      {
        year: string;
        sales_count: number;
        sales_limit: number;
        sales_pct: number;
        remaining_sales: number;
        revenue: number;
        revenue_limit: number;
        revenue_pct: number;
        remaining_revenue: number;
        realized_profit: number;
        profit_allowance: number;
        profit_pct: number;
        triggered: boolean;
      }
    >;
  };
  profit_insights?: {
    by_category: Array<{
      category: string;
      count: number;
      revenue: number;
      profit: number;
      avg_profit: number;
      avg_margin_pct: number;
      avg_days_to_sell: number | null;
    }>;
    by_price_range: Array<{
      key: string;
      label: string;
      count: number;
      revenue: number;
      profit: number;
      avg_profit: number;
      avg_margin_pct: number;
    }>;
    best_category: {
      category: string;
      count: number;
      profit: number;
      avg_margin_pct: number;
    } | null;
    best_price_range: {
      key: string;
      label: string;
      count: number;
      profit: number;
      avg_margin_pct: number;
    } | null;
  };
  recent_items: InventoryItem[];
}

export interface RelistSnapshot {
  title: string;
  description: string;
  price: number;
  brand: string;
  category: string;
  size: string;
  condition: string;
  color: string;
  images: string[];
}

export interface RelistJob {
  id: string;
  inventory_item_id: string;
  status: 'queued' | 'step1_creating' | 'step2_verifying' | 'step3_ready_delete' | 'completed' | 'cancelled';
  old_vinted_url: string | null;
  new_vinted_url: string | null;
  old_age_days: number;
  new_price: number | null;
  snapshot: RelistSnapshot;
  verified_online_at: string | null;
  deleted_old_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface RelistItem extends InventoryItem {
  listed_at: string;
  age_days: number;
  age_status: 'fresh' | 'aging' | 'stale';
  relist_count: number;
  active_job: RelistJob | null;
  has_description: boolean;
}

export interface RelistDryRunResult {
  dry_run: boolean;
  changes_made: boolean;
  count: number;
  estimated_minutes: number;
  saved_bump_eur: number;
  items: Array<{
    inventory_item_id: string;
    title: string;
    image: string | null;
    age_days: number;
    old_price: number;
    new_price: number;
    photo_count: number;
    old_vinted_url: string | null;
    ready: boolean;
    warnings: string[];
    steps: string[];
  }>;
}
