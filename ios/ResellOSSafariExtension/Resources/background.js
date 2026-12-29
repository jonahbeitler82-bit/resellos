const ext = typeof browser !== 'undefined' ? browser : chrome;
const DEFAULT_API_BASE = 'http://localhost:3847';

const TAB_ROUTES = {
  dashboard: '/',
  inventory: '/inventory',
  listings: '/listings',
  'buy-advisor': '/buy-advisor',
  shipments: '/shipments',
  accounting: '/accounting',
  settings: '/settings',
};

async function getServerConfig() {
  return new Promise((resolve) => {
    chrome.storage.local.get(['resellos_server_url', 'resellos_auth_header'], (res) => {
      const apiBase = String(res?.resellos_server_url || DEFAULT_API_BASE).replace(/\/+$/, '');
      const authHeader = String(res?.resellos_auth_header || '').trim();
      resolve({ apiBase, authHeader });
    });
  });
}

function buildHeaders(authHeader, json = false) {
  const headers = {};
  if (json) headers['Content-Type'] = 'application/json';
  if (authHeader) headers.Authorization = authHeader;
  return headers;
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type === 'API_FETCH') {
    getServerConfig().then(({ apiBase, authHeader }) => {
      const url = `${apiBase}${msg.path}`;
      fetch(url, {
        method: msg.method || 'GET',
        headers: buildHeaders(authHeader, true),
        body: msg.body ? JSON.stringify(msg.body) : undefined,
      })
        .then(async (res) => {
          const data = await res.json().catch(() => ({}));
          sendResponse({ ok: res.ok, status: res.status, data });
        })
        .catch((err) => {
          sendResponse({ ok: false, error: err.message || `ResellOS server unreachable (${apiBase})` });
        });
    });
    return true;
  }

  if (msg?.type === 'FETCH_IMAGE_BASE64') {
    getServerConfig().then(({ apiBase, authHeader }) => {
      const targetUrl = msg.url.startsWith('http')
        ? `${apiBase}/api/proxy-image?url=${encodeURIComponent(msg.url)}`
        : `${apiBase}${msg.url}`;
      fetch(targetUrl, { headers: buildHeaders(authHeader, false) })
        .then((r) => {
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          return r.blob();
        })
        .then(async (blob) => {
          const buf = await blob.arrayBuffer();
          const bytes = new Uint8Array(buf);
          let binary = '';
          const chunk = 0x8000;
          for (let i = 0; i < bytes.byteLength; i += chunk) {
            binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
          }
          const b64 = btoa(binary);
          sendResponse({
            ok: true,
            mime: blob.type || 'image/jpeg',
            dataUrl: `data:${blob.type || 'image/jpeg'};base64,${b64}`,
          });
        })
        .catch((err) => sendResponse({ ok: false, error: err.message }));
    });
    return true;
  }

  if (msg?.type === 'OPEN_SIDE_PANEL' || msg?.type === 'OPEN_CLOUD_TAB') {
    getServerConfig().then(({ apiBase }) => {
      const tab = msg.tab || 'dashboard';
      const route = TAB_ROUTES[tab] || '/';
      chrome.storage.local.set({ vz_active_tab: tab, vz_refresh_ts: Date.now() });
      const targetUrl = `${apiBase}${route}`;
      try {
        ext.tabs.create({ url: targetUrl });
      } catch {
        chrome.tabs.create({ url: targetUrl });
      }
      sendResponse({ ok: true });
    });
    return true;
  }
});
