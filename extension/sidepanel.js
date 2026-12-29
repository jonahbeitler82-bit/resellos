const DEFAULT_API_BASE = 'http://localhost:3847';
const frame = document.getElementById('app-frame');
const offline = document.getElementById('offline');
const retryBtn = document.getElementById('retry-btn');

async function getServerConfig() {
  return new Promise((resolve) => {
    chrome.storage.local.get(['resellos_server_url', 'resellos_auth_header'], (res) => {
      const apiBase = String(res?.resellos_server_url || DEFAULT_API_BASE).replace(/\/+$/, '');
      const authHeader = String(res?.resellos_auth_header || '').trim();
      resolve({ apiBase, authHeader });
    });
  });
}

async function loadPanel(tab = 'dashboard') {
  try {
    const { apiBase, authHeader } = await getServerConfig();
    const headers = authHeader ? { Authorization: authHeader } : {};
    const res = await fetch(`${apiBase}/api/health`, { headers });
    if (!res.ok) throw new Error('offline');
    offline.classList.remove('show');
    frame.style.display = 'block';
    frame.src = `${apiBase}/extension-panel?tab=${encodeURIComponent(tab)}&t=${Date.now()}`;
  } catch {
    frame.style.display = 'none';
    offline.classList.add('show');
  }
}

chrome.storage.local.get(['vz_active_tab'], (res) => {
  loadPanel(res.vz_active_tab || 'dashboard');
});

chrome.storage.onChanged.addListener((changes) => {
  if (changes.vz_refresh_ts || changes.vz_active_tab) {
    chrome.storage.local.get(['vz_active_tab'], (res) => {
      loadPanel(res.vz_active_tab || 'dashboard');
    });
  }
});

retryBtn.addEventListener('click', () => loadPanel('dashboard'));
