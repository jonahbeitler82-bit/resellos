import React, { useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { api } from './api';
import type { AppSettings } from './types';
import { Layout } from './components/Layout';
import { DashboardPage } from './pages/DashboardPage';
import { InventoryPage } from './pages/InventoryPage';
import { BuyAdvisorPage } from './pages/BuyAdvisorPage';
import { ListingsPage } from './pages/ListingsPage';
import { RelisterPage } from './pages/RelisterPage';
import { ShipmentsPage } from './pages/ShipmentsPage';
import { AccountingPage } from './pages/AccountingPage';
import { ExtensionPage } from './pages/ExtensionPage';
import { SettingsPage } from './pages/SettingsPage';
import { ExtensionPanelPage } from './pages/ExtensionPanelPage';

const FALLBACK_SETTINGS: AppSettings = {
  profile_name: 'Reseller',
  profile_initials: 'RS',
  theme: 'dark',
  language: 'de',
  currency: 'EUR',
  monthly_goal: 1200,
  min_profit_eur: 15,
  target_margin_pct: 40,
  default_shipping_buffer: 0,
  ai_provider: 'gemini',
  ai_api_key: '',
  ai_model: 'gemini-2.5-flash',
  colab_ollama_url: '',
  ai_fallback_to_gemini: true,
  image_provider: 'comfyui',
  comfyui_url: '',
  comfyui_checkpoint: '',
  comfyui_denoise: 0.62,
  listing_template: 'resellos_default',
  listing_language: 'mixed',
  listing_hashtag_count: 22,
  listing_footer: 'Feel free to message me with any questions! 🫶\nShipping possible within 24 hours 🚀',
  listing_custom_prompt: '',
  listing_next_sku: 1,
  csv_delimiter: ';',
  autofill_pending_listing_id: null,
};

export const App: React.FC = () => {
  const [settings, setSettings] = useState<AppSettings>(FALLBACK_SETTINGS);

  useEffect(() => {
    api
      .getSettings()
      .then((s) => setSettings(s))
      .catch(() => {});
  }, []);

  useEffect(() => {
    const html = document.documentElement;
    if (settings.theme === 'dark') {
      html.classList.add('dark');
    } else {
      html.classList.remove('dark');
    }
  }, [settings.theme]);

  const handleUpdateSettings = async (partial: Partial<AppSettings>) => {
    const updated = await api.updateSettings(partial);
    setSettings(updated);
  };

  return (
    <BrowserRouter>
      <Routes>
        <Route
          path="/extension-panel"
          element={<ExtensionPanelPage settings={settings} onUpdateSettings={handleUpdateSettings} />}
        />
        <Route
          path="/*"
          element={
            <Layout settings={settings} onUpdateSettings={handleUpdateSettings}>
              <Routes>
                <Route path="/" element={<DashboardPage settings={settings} />} />
                <Route path="/dashboard" element={<DashboardPage settings={settings} />} />
                <Route path="/inventory" element={<InventoryPage settings={settings} />} />
                <Route path="/buy-advisor" element={<BuyAdvisorPage settings={settings} />} />
                <Route path="/listings" element={<ListingsPage settings={settings} />} />
                <Route path="/relist" element={<RelisterPage />} />
                <Route path="/shipments" element={<ShipmentsPage />} />
                <Route path="/accounting" element={<AccountingPage />} />
                <Route path="/extension" element={<ExtensionPage />} />
                <Route
                  path="/settings"
                  element={<SettingsPage settings={settings} onUpdateSettings={handleUpdateSettings} />}
                />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Layout>
          }
        />
      </Routes>
    </BrowserRouter>
  );
};

export default App;
