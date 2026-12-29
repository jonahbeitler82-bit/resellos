const pill = document.getElementById('cloud-pill');
const valBalance = document.getElementById('val-balance');
const subEscrow = document.getElementById('sub-escrow');
const valStock = document.getElementById('val-stock');
const subProfit = document.getElementById('sub-profit');
const statusMsg = document.getElementById('status-msg');
const syncBtn = document.getElementById('btn-sync');

function eur(v) {
  const n = Number(v || 0);
  return `${n.toFixed(2).replace('.', ',')} €`;
}

function apiFetch(path, method = 'GET', body = null) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ type: 'API_FETCH', path, method, body }, (res) => {
      resolve(res || { ok: false, error: 'Keine Antwort' });
    });
  });
}

async function loadStats() {
  const [dashRes, liveRes] = await Promise.all([
    apiFetch('/api/dashboard'),
    apiFetch('/api/vinted-live/status'),
  ]);

  if (dashRes.ok) {
    pill.textContent = 'Cloud Online';
    pill.classList.remove('off');
    const kpi = dashRes.data?.kpis || dashRes.data || {};
    const activeCount = kpi.active_inventory_count ?? kpi.stockCount ?? kpi.listed_count ?? '–';
    const profit = kpi.net_profit ?? kpi.total_profit ?? kpi.profit ?? 0;
    valStock.textContent = typeof activeCount === 'number' ? `${activeCount} Teile` : String(activeCount);
    subProfit.textContent = `Gewinn: ${eur(profit)}`;
  } else {
    pill.textContent = 'Offline';
    pill.classList.add('off');
  }

  if (liveRes.ok && liveRes.data?.balance) {
    const avail = (liveRes.data.balance.availableCents || 0) / 100;
    const esc = (liveRes.data.balance.escrowCents || 0) / 100;
    valBalance.textContent = eur(avail);
    subEscrow.textContent = `ausstehend: ${eur(esc)}`;
  }
}

syncBtn.addEventListener('click', () => {
  syncBtn.disabled = true;
  statusMsg.className = 'status-msg';
  statusMsg.textContent = 'Synchronisiere Vinted-Sitzung…';

  // Prefer syncing via an active vinted.de tab (same-origin cookies in Safari!)
  chrome.tabs.query({ url: ['https://*.vinted.de/*'] }, (tabs) => {
    const vintedTab = Array.isArray(tabs) && tabs[0];
    if (vintedTab?.id) {
      chrome.tabs.sendMessage(vintedTab.id, { type: 'RUN_IN_PAGE_SYNC' }, (res) => {
        if (chrome.runtime.lastError || !res) {
          fallbackBgSync();
          return;
        }
        handleSyncResult(res);
      });
    } else {
      fallbackBgSync();
    }
  });
});

function fallbackBgSync() {
  chrome.runtime.sendMessage({ type: 'SYNC_VINTED_LIVE' }, (res) => {
    handleSyncResult(res);
  });
}

function handleSyncResult(res) {
  syncBtn.disabled = false;
  if (res?.ok) {
    const avail = (res.balance?.availableCents || 0) / 100;
    const esc = (res.balance?.escrowCents || 0) / 100;
    valBalance.textContent = eur(avail);
    subEscrow.textContent = `ausstehend: ${eur(esc)}`;
    statusMsg.className = 'status-msg ok';
    statusMsg.textContent = `Sync ✓ · ${res.trackedCount || 0} Live-Sendungen aktualisiert`;
  } else {
    statusMsg.className = 'status-msg err';
    statusMsg.textContent = res?.error || 'Öffne kurz vinted.de in Safari und melde dich an.';
  }
}

document.querySelectorAll('[data-tab]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const tab = btn.getAttribute('data-tab') || 'dashboard';
    chrome.runtime.sendMessage({ type: 'OPEN_CLOUD_TAB', tab });
    window.close();
  });
});

loadStats();
