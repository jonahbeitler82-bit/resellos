(function () {
  if (window.__VZ_LOCAL_LOADED__) return;
  window.__VZ_LOCAL_LOADED__ = true;

  let lastUrl = location.href;
  let trackedItem = null;
  let activeRelistJob = null;

  function apiFetch(path, method = 'GET', body = null) {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage({ type: 'API_FETCH', path, method, body }, (res) => {
        resolve(res || { ok: false, error: 'Keine Antwort von Extension' });
      });
    });
  }

  function showToast(text, isError = false) {
    const old = document.querySelector('.vz-toast');
    if (old) old.remove();
    const el = document.createElement('div');
    el.className = 'vz-toast';
    if (isError) el.style.borderColor = 'rgba(248,113,113,0.6)';
    el.textContent = text;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 4200);
  }

  function parsePrice(str) {
    if (!str) return null;
    const cleaned = String(str).replace(/\u00a0/g, ' ').trim();
    const m = cleaned.match(/(\d[\d.,]*)/);
    if (!m) return null;
    const raw = m[1];
    const lastSep = Math.max(raw.lastIndexOf(','), raw.lastIndexOf('.'));
    if (lastSep >= 0) {
      const decimals = raw.length - lastSep - 1;
      if (decimals === 1 || decimals === 2) {
        const intPart = raw.slice(0, lastSep).replace(/[.,]/g, '');
        const fracPart = raw.slice(lastSep + 1);
        return parseFloat(`${intPart}.${fracPart}`);
      }
    }
    return parseFloat(raw.replace(/[.,]/g, ''));
  }

  function scrapeVintedItemPage() {
    const titleEl =
      document.querySelector('[data-testid="item-page-summary-plugin"] h1') ||
      document.querySelector('h1.web_ui__Text__title') ||
      document.querySelector('h1');
    const title = titleEl ? titleEl.textContent.trim() : document.title.replace(/\s*\|\s*Vinted.*$/i, '').trim();

    // Price extraction
    const priceCandidates = [
      document.querySelector('[data-testid="item-price"]'),
      document.querySelector('.web_ui__Text__subtitle'),
    ].filter(Boolean);
    let price = null;
    for (const el of priceCandidates) {
      const p = parsePrice(el.textContent);
      if (p !== null) {
        price = p;
        break;
      }
    }
    if (price === null) {
      const bodyMatch = document.body.innerText.match(/(\d{1,4},\d{2})\s*€/);
      if (bodyMatch) price = parsePrice(bodyMatch[1]);
    }

    // Detail rows (Marke, Größe, Zustand, Farbe)
    const getDetail = (keys) => {
      const allText = document.body.innerText.split('\n').map((s) => s.trim()).filter(Boolean);
      for (let i = 0; i < allText.length - 1; i++) {
        const line = allText[i].toLowerCase();
        if (keys.some((k) => line === k || line.startsWith(k + ':'))) {
          return allText[i + 1];
        }
      }
      return '';
    };

    const brand =
      document.querySelector('[itemprop="brand"]')?.textContent?.trim() ||
      getDetail(['marke', 'brand']);
    const size = getDetail(['größe', 'size', 'taille']);
    const condition = getDetail(['zustand', 'condition', 'état']);
    const color = getDetail(['farbe', 'color', 'colour', 'couleur']);

    // Images
    const imgEls = Array.from(document.querySelectorAll('img')).filter((img) => {
      const src = img.src || '';
      return src.includes('vinted.net') && img.naturalWidth >= 200;
    });
    const images = [...new Set(imgEls.map((i) => i.src))].slice(0, 6);

    const isSold = /\bverkauft\b|\bsold\b|\bvendu\b/i.test(
      document.querySelector('[data-testid="item-status--content"]')?.textContent || ''
    );

    const descriptionEl =
      document.querySelector('[itemprop="description"]') ||
      document.querySelector('[data-testid="item-description"]');
    const description = descriptionEl ? descriptionEl.innerText.trim() : '';

    return {
      title,
      price,
      brand,
      size,
      condition,
      color,
      description,
      images,
      isSold,
      vinted_url: location.href.split('?')[0],
    };
  }

  function removeModal() {
    const existing = document.getElementById('vz-modal-root');
    if (existing) existing.remove();
  }

  function calcVintedFee(price) {
    const p = Number(price) || 0;
    return p > 0 ? Math.round((0.7 + p * 0.05) * 100) / 100 : 0;
  }

  function openPurchaseModal(scraped) {
    removeModal();
    const initialPrice = scraped.price ?? 0;
    const initialFee = calcVintedFee(initialPrice);
    const root = document.createElement('div');
    root.id = 'vz-modal-root';
    root.innerHTML = `
      <div class="vz-modal" style="max-width:500px;">
        <h3>Import bestätigen</h3>
        <p class="vz-modal-sub">Optional den Preis anpassen — Vinted-Fee (0,70 € + 5 %) wird automatisch berechnet.</p>
        <div class="vz-preview-box">
          ${scraped.images[0] ? `<img src="${scraped.images[0]}" />` : ''}
          <div>
            <div style="font-weight:700;font-size:13px;">${escapeHtml(scraped.title)}</div>
            <div style="font-size:12px;color:#38bdf8;margin-top:2px;">${scraped.price ? scraped.price.toFixed(2).replace('.', ',') + ' €' : '—'}</div>
          </div>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px;">
          <div>
            <label class="vz-field-label">PREIS (EUR)</label>
            <input id="vz-imp-price" class="vz-input" type="number" step="0.01" value="${scraped.price ?? ''}" />
          </div>
          <div>
            <label class="vz-field-label" style="display:flex;align-items:center;justify-content:space-between;gap:4px;">
              <span>VINTED-FEE</span>
              <input id="vz-imp-auto-fee" type="checkbox" checked title="Automatisch 0,70 € + 5 %" style="accent-color:#38bdf8;cursor:pointer;" />
            </label>
            <input id="vz-imp-fee" class="vz-input" type="number" step="0.01" value="${initialFee.toFixed(2)}" />
          </div>
          <div>
            <label class="vz-field-label">VERSAND (EUR)</label>
            <input id="vz-imp-ship" class="vz-input" type="number" step="0.01" value="0" />
          </div>
        </div>
        <div id="vz-imp-total-row" style="margin-top:10px;padding:8px 12px;border-radius:10px;background:#081020;border:1px solid rgba(56,189,248,0.2);display:flex;justify-content:space-between;align-items:center;font-size:12px;">
          <span style="color:#94a3b8;">Gesamt-EK (Preis + Vinted-Fee + Versand)</span>
          <strong id="vz-imp-total" style="color:#38bdf8;font-size:14px;">${(initialPrice + initialFee).toFixed(2).replace('.', ',')} €</strong>
        </div>
        <div class="vz-modal-footer">
          <button class="vz-btn" id="vz-cancel">Abbrechen</button>
          <button class="vz-btn vz-btn-primary" id="vz-confirm">Importieren</button>
        </div>
      </div>
    `;
    document.body.appendChild(root);

    const priceEl = root.querySelector('#vz-imp-price');
    const feeEl = root.querySelector('#vz-imp-fee');
    const autoFeeEl = root.querySelector('#vz-imp-auto-fee');
    const shipEl = root.querySelector('#vz-imp-ship');
    const totalEl = root.querySelector('#vz-imp-total');

    const updateTotals = () => {
      const p = parseFloat(priceEl.value) || 0;
      if (autoFeeEl.checked) {
        feeEl.value = calcVintedFee(p).toFixed(2);
      }
      const f = parseFloat(feeEl.value) || 0;
      const s = parseFloat(shipEl.value) || 0;
      totalEl.textContent = `${(p + f + s).toFixed(2).replace('.', ',')} €`;
    };

    priceEl.addEventListener('input', updateTotals);
    shipEl.addEventListener('input', updateTotals);
    feeEl.addEventListener('input', () => {
      autoFeeEl.checked = false;
      updateTotals();
    });
    autoFeeEl.addEventListener('change', () => {
      if (!autoFeeEl.checked) feeEl.value = '0.00';
      updateTotals();
    });

    root.querySelector('#vz-cancel').onclick = removeModal;
    root.querySelector('#vz-confirm').onclick = async () => {
      const price = parseFloat(priceEl.value) || 0;
      const vinted_fee = parseFloat(feeEl.value) || 0;
      const shipping_cost = parseFloat(shipEl.value) || 0;
      const res = await apiFetch('/api/inventory/import-purchase', 'POST', {
        ...scraped,
        price,
        vinted_fee,
        shipping_cost,
      });
      removeModal();
      if (res.ok) {
        trackedItem = res.data;
        renderTopBar();
        showToast(`Einkauf importiert (${(price + vinted_fee + shipping_cost).toFixed(2).replace('.', ',')} € Gesamt-EK) ✓`);
        chrome.runtime.sendMessage({ type: 'OPEN_SIDE_PANEL', tab: 'inventory' });
      } else {
        showToast(res.error || 'Import fehlgeschlagen — ist dein Cloud-Server erreichbar?', true);
      }
    };
  }

  async function openSaleModal(scraped) {
    removeModal();
    const invRes = await apiFetch('/api/inventory?status=stock');
    const stockItems = invRes.ok && Array.isArray(invRes.data) ? invRes.data : [];
    let selectedId = stockItems[0]?.id || '';

    const today = new Date().toISOString().slice(0, 10);
    const root = document.createElement('div');
    root.id = 'vz-modal-root';
    root.innerHTML = `
      <div class="vz-modal">
        <h3>Verkauf importieren</h3>
        <p class="vz-modal-sub">Optional ein Stock- oder Einkauf-Item wählen, um den neuen Verkauf damit zu verknüpfen.</p>
        <div class="vz-grid-2">
          <div>
            <div class="vz-preview-box">
              ${scraped.images[0] ? `<img src="${scraped.images[0]}" />` : ''}
              <div>
                <div style="font-weight:700;font-size:12px;">${escapeHtml(scraped.title)}</div>
                <div style="font-size:12px;color:#34d399;margin-top:2px;">${scraped.price ? scraped.price.toFixed(2).replace('.', ',') + ' €' : '—'} · Verkauf</div>
              </div>
            </div>
            <div style="margin-bottom:12px;">
              <label class="vz-field-label">PREIS (EUR)</label>
              <input id="vz-sale-price" class="vz-input" type="number" step="0.01" value="${scraped.price ?? ''}" />
            </div>
            <div>
              <label class="vz-field-label">VERKAUFSDATUM</label>
              <input id="vz-sale-date" class="vz-input" type="date" value="${today}" />
            </div>
          </div>
          <div>
            <label class="vz-field-label">VERKNÜPFEN MIT</label>
            <input id="vz-sale-search" class="vz-input" placeholder="Inventar durchsuchen..." />
            <div class="vz-stock-list" id="vz-stock-list"></div>
          </div>
        </div>
        <div class="vz-modal-footer">
          <button class="vz-btn" id="vz-cancel">Abbrechen</button>
          <button class="vz-btn" id="vz-unlinked">Ohne Verknüpfung importieren</button>
          <button class="vz-btn vz-btn-primary" id="vz-linked">Importieren</button>
        </div>
      </div>
    `;
    document.body.appendChild(root);

    const listEl = root.querySelector('#vz-stock-list');
    const renderList = (query = '') => {
      const q = query.toLowerCase();
      const filtered = stockItems.filter(
        (i) => !q || (i.title || '').toLowerCase().includes(q) || (i.brand || '').toLowerCase().includes(q)
      );
      if (filtered.length === 0) {
        listEl.innerHTML = '<div style="font-size:12px;color:#94a3b8;padding:16px;text-align:center;">Keine Stock-Items gefunden.</div>';
        return;
      }
      listEl.innerHTML = filtered
        .map((it) => {
          const rawImg = it.images && it.images[0] ? it.images[0] : '';
          const thumbUrl = rawImg
            ? rawImg.startsWith('http')
              ? rawImg
              : `http://localhost:3847${rawImg}`
            : '';
          const thumbHtml = thumbUrl
            ? `<img src="${escapeHtml(thumbUrl)}" alt="" style="width:42px;height:42px;border-radius:8px;object-fit:cover;flex-shrink:0;border:1px solid rgba(56,189,248,0.25);" />`
            : `<div style="width:42px;height:42px;border-radius:8px;background:#1e293b;display:flex;align-items:center;justify-content:center;flex-shrink:0;font-size:16px;">👕</div>`;
          return `
        <div class="vz-stock-row ${selectedId === it.id ? 'selected' : ''}" data-id="${it.id}" style="display:flex;align-items:center;gap:10px;">
          <input type="radio" name="vz-link" ${selectedId === it.id ? 'checked' : ''} />
          ${thumbHtml}
          <div style="min-width:0;flex:1;">
            <div style="font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(it.title)}</div>
            <div style="font-size:11px;color:#94a3b8;">${escapeHtml(it.status || 'Stock')} · Gr. ${escapeHtml(it.size || '—')} · EK ${Number(it.total_cost || 0).toFixed(2).replace('.', ',')} €</div>
          </div>
        </div>
      `;
        })
        .join('');
      listEl.querySelectorAll('.vz-stock-row').forEach((row) => {
        row.onclick = () => {
          selectedId = row.dataset.id;
          renderList(root.querySelector('#vz-sale-search').value);
        };
      });
    };

    renderList();
    root.querySelector('#vz-sale-search').oninput = (e) => renderList(e.target.value);
    root.querySelector('#vz-cancel').onclick = removeModal;

    const submitSale = async (linkId) => {
      const price = parseFloat(root.querySelector('#vz-sale-price').value) || 0;
      const sale_date = root.querySelector('#vz-sale-date').value || today;
      const res = await apiFetch('/api/inventory/import-sale', 'POST', {
        ...scraped,
        price,
        sale_date,
        link_inventory_id: linkId || undefined,
      });
      removeModal();
      if (res.ok) {
        trackedItem = res.data;
        renderTopBar();
        showToast(linkId ? 'Verkauf verknüpft & Marge berechnet!' : 'Verkauf importiert!');
        chrome.runtime.sendMessage({ type: 'OPEN_SIDE_PANEL', tab: 'inventory' });
      } else {
        showToast(res.error || 'Verkauf-Import fehlgeschlagen', true);
      }
    };

    root.querySelector('#vz-unlinked').onclick = () => submitSale(null);
    root.querySelector('#vz-linked').onclick = () => submitSale(selectedId);
  }

  function setReactInputValue(el, value) {
    if (!el) return;
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    if (setter) setter.call(el, value);
    else el.value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  async function autofillSellForm(customSnapshot = null, isRelist = false) {
    let listing = customSnapshot;
    if (!listing) {
      const res = await apiFetch('/api/listings/autofill/pending');
      if (!res.ok) {
        showToast(res.error || 'Cloud-Server nicht erreichbar — bitte Extension in chrome://extensions neu laden (↻).', true);
        return;
      }
      if (!res.data?.listing) {
        showToast('Kein Listing vorgemerkt. Klicke in ResellOS erst auf „Auf Vinted listen“.', true);
        return;
      }
      listing = res.data.listing;
    }

    // Fill Title
    const titleInput =
      document.querySelector('input[name="title"]') ||
      document.querySelector('input[data-testid="title--input"]') ||
      document.querySelector('input[placeholder*="Titel"], input[placeholder*="Title"]');
    if (titleInput) setReactInputValue(titleInput, listing.title);

    // Fill Description
    const descInput =
      document.querySelector('textarea[name="description"]') ||
      document.querySelector('textarea[data-testid="description--input"]') ||
      document.querySelector('textarea');
    if (descInput) setReactInputValue(descInput, listing.description);

    // Fill Price
    const priceInput =
      document.querySelector('input[name="price"]') ||
      document.querySelector('input[data-testid="price--input"]') ||
      document.querySelector('input[placeholder*="0,00"], input[placeholder*="Preis"]');
    if (priceInput && listing.price) {
      setReactInputValue(priceInput, String(listing.price).replace('.', ','));
    }

    // Populate images via DataTransfer into Vinted's photo input.
    // On Relist: re-encode EVERY image via Canvas to strip old EXIF metadata, apply a subtle 1.5–2.8% micro-crop
    // + tiny ±1.5% brightness/contrast shift so every photo gets a 100% fresh image hash & fingerprint!
    async function dataUrlToJpegFile(dataUrl, mime, index, freshHash) {
      if (!freshHash && (mime === 'image/jpeg' || mime === 'image/png')) {
        const blob = await (await fetch(dataUrl)).blob();
        const ext = mime === 'image/png' ? 'png' : 'jpg';
        return new File([blob], `resellos-${Date.now()}-${index + 1}.${ext}`, { type: mime });
      }
      return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          const w = img.naturalWidth || 800;
          const h = img.naturalHeight || 800;
          const canvas = document.createElement('canvas');
          if (freshHash) {
            // Subtle 1.5% - 2.8% micro-crop + tiny random offset & lighting micro-shift
            const cropPct = 0.015 + Math.random() * 0.013;
            const sx = Math.round(w * cropPct * (0.3 + Math.random() * 0.7));
            const sy = Math.round(h * cropPct * (0.3 + Math.random() * 0.7));
            const sw = Math.max(100, Math.round(w * (1 - cropPct * 1.6)));
            const sh = Math.max(100, Math.round(h * (1 - cropPct * 1.6)));
            // Slightly adjust output dimensions by 1-3px for unique dimensions/hash
            canvas.width = sw - Math.floor(Math.random() * 3);
            canvas.height = sh - Math.floor(Math.random() * 3);
            const ctx = canvas.getContext('2d');
            const bright = (0.988 + Math.random() * 0.026).toFixed(3);
            const contrast = (0.992 + Math.random() * 0.024).toFixed(3);
            ctx.filter = `brightness(${bright}) contrast(${contrast})`;
            ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
          } else {
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0);
          }
          const quality = freshHash ? 0.89 + Math.random() * 0.04 : 0.92;
          const fname = `vtd-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}-${index + 1}.jpg`;
          canvas.toBlob(
            (blob) => {
              if (!blob) return reject(new Error('canvas toBlob failed'));
              resolve(new File([blob], fname, { type: 'image/jpeg', lastModified: Date.now() }));
            },
            'image/jpeg',
            quality
          );
        };
        img.onerror = reject;
        img.src = dataUrl;
      });
    }

    let photosFilled = 0;
    const fileInput =
      document.querySelector('[data-testid="media-upload"] input[type="file"][multiple]') ||
      document.querySelector('main input[type="file"][multiple]') ||
      document.querySelector('input[type="file"][multiple]') ||
      document.querySelector('input[type="file"]');

    if (fileInput && Array.isArray(listing.images) && listing.images.length > 0) {
      showToast(
        isRelist
          ? `Fülle Relist aus & erstelle ${listing.images.length} frische Fotos (Anti-Duplikat)...`
          : `Fülle Formular & lade ${listing.images.length} Fotos hoch...`
      );
      try {
        const files = [];
        for (let i = 0; i < listing.images.length; i++) {
          const imgRes = await new Promise((resolve) =>
            chrome.runtime.sendMessage({ type: 'FETCH_IMAGE_BASE64', url: listing.images[i] }, resolve)
          );
          if (imgRes?.ok && imgRes.dataUrl) {
            const file = await dataUrlToJpegFile(imgRes.dataUrl, imgRes.mime || 'image/jpeg', i, isRelist);
            files.push(file);
          }
        }
        if (files.length > 0) {
          const beforeImgs = document.querySelectorAll('[data-testid="media-upload"] img').length;
          const dt = new DataTransfer();
          for (const f of files) dt.items.add(f);
          const filesSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'files')?.set;
          if (filesSetter) filesSetter.call(fileInput, dt.files);
          else fileInput.files = dt.files;

          fileInput.dispatchEvent(new Event('input', { bubbles: true }));
          fileInput.dispatchEvent(new Event('change', { bubbles: true }));

          // Wait briefly and only fallback to dropzone DragEvent if Vinted didn't pick up input change
          await new Promise((r) => setTimeout(r, 400));
          const afterImgs = document.querySelectorAll('[data-testid="media-upload"] img').length;
          if (afterImgs <= beforeImgs) {
            const dropzone = document.querySelector('[data-testid="dropzone"]') || fileInput.parentElement;
            if (dropzone) {
              try {
                const dropEvt = new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt });
                dropzone.dispatchEvent(dropEvt);
              } catch {
                // ignore if DragEvent constructor restricts dataTransfer
              }
            }
          }
          photosFilled = files.length;
        }
      } catch (e) {
        console.warn('[ResellOS] Photo autofill error:', e);
      }
    }

    // Bei normalem Listing: Status im Inventar automatisch auf "Listed" umstellen & für Vinted-URL-Verknüpfung merken
    let autoMarkedListed = false;
    if (!isRelist && listing.id) {
      const markRes = await apiFetch(`/api/listings/${listing.id}/mark-listed`, 'POST', {});
      if (markRes.ok && markRes.data?.inventory_item) {
        autoMarkedListed = true;
      }
      chrome.storage.local.set({ vz_last_listed_id: listing.id, vz_last_listed_at: Date.now() });
    }

    showToast(
      `Ausgefüllt! Titel, Beschreibung, Preis${
        photosFilled > 0
          ? isRelist
            ? ` & ${photosFilled} frische Fotos (neuer Hash) hochgeladen ✓`
            : ` & ${photosFilled} Fotos hochgeladen ✓`
          : listing.images?.length
          ? ' (Fotos konnten nicht automatisch geladen werden — bitte Seite kurz neu laden)'
          : ''
      }${autoMarkedListed ? ' · Inventar → Listed ✓' : ''}`
    );
  }

  function escapeHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  async function renderTopBar() {
    const isSellPage = /\/items\/new|\/items\/\d+\/edit/.test(location.pathname);
    const isItemPage = /\/items\/\d+/.test(location.pathname) && !isSellPage;

    let bar = document.getElementById('vz-topbar');
    if (!isSellPage && !isItemPage) {
      if (bar) bar.remove();
      return;
    }

    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'vz-topbar';
      document.body.prepend(bar);
    }

    if (isSellPage) {
      const hasRelist = activeRelistJob && activeRelistJob.status === 'step1_creating' && activeRelistJob.snapshot;
      bar.innerHTML = hasRelist
        ? `
        <div class="vz-bar-inner">
          <div class="vz-brand-group">
            <span class="vz-logo">R</span>
            <span class="vz-brand-name">RELIST SCHRITT 1/3</span>
            <span class="vz-item-title">${escapeHtml(activeRelistJob.snapshot.title)} (${Number(activeRelistJob.snapshot.price || 0).toFixed(2).replace('.', ',')} €)</span>
          </div>
          <div class="vz-actions">
            <button class="vz-btn vz-btn-primary" id="vz-relist-fill-btn">Relist ausfüllen</button>
            <button class="vz-btn" id="vz-autofill-btn">Normal-Listing</button>
            <button class="vz-btn" id="vz-close-bar">×</button>
          </div>
        </div>
      `
        : `
        <div class="vz-bar-inner">
          <div class="vz-brand-group">
            <span class="vz-logo">R</span>
            <span class="vz-brand-name">RESELLOS</span>
            <span class="vz-item-title">Wollen Sie das Listing automatisch ausfüllen lassen?</span>
          </div>
          <div class="vz-actions">
            <button class="vz-btn vz-btn-primary" id="vz-autofill-btn">Listing ausfüllen</button>
            <button class="vz-btn" id="vz-open-listings">Side-Panel</button>
            <button class="vz-btn" id="vz-close-bar">×</button>
          </div>
        </div>
      `;
      if (hasRelist) {
        bar.querySelector('#vz-relist-fill-btn').onclick = () => autofillSellForm(activeRelistJob.snapshot, true);
      }
      bar.querySelector('#vz-autofill-btn').onclick = () => autofillSellForm(null, false);
      const openBtn = bar.querySelector('#vz-open-listings');
      if (openBtn) {
        openBtn.onclick = () => chrome.runtime.sendMessage({ type: 'OPEN_SIDE_PANEL', tab: 'listings' });
      }
      bar.querySelector('#vz-close-bar').onclick = () => bar.remove();
      return;
    }

    // Item Page Bar
    const scraped = scrapeVintedItemPage();
    const currentCleanUrl = location.href.split('?')[0];
    const currentIdMatch = currentCleanUrl.match(/\/items\/(\d+)/);
    const oldIdMatch = activeRelistJob?.old_vinted_url?.match(/\/items\/(\d+)/);
    const isOldRelistItem =
      activeRelistJob &&
      activeRelistJob.status === 'step3_ready_delete' &&
      currentIdMatch &&
      oldIdMatch &&
      currentIdMatch[1] === oldIdMatch[1];
    const canVerifyAsNewRelist =
      activeRelistJob &&
      activeRelistJob.status === 'step1_creating' &&
      currentIdMatch &&
      (!oldIdMatch || currentIdMatch[1] !== oldIdMatch[1]);

    bar.innerHTML = `
      <div class="vz-bar-inner">
        <div class="vz-brand-group">
          <span class="vz-logo">R</span>
          <span class="vz-brand-name">${isOldRelistItem ? 'RELIST SCHRITT 3/3' : 'RESELLOS'}</span>
          ${trackedItem ? '<span class="vz-status-pill">● Im Inventar</span>' : ''}
          <span class="vz-item-title">${
            isOldRelistItem
              ? 'Neue Anzeige ist online ✓ — diese alte Anzeige jetzt auf Vinted löschen!'
              : escapeHtml(scraped.title)
          }</span>
        </div>
        <div class="vz-actions">
          ${
            canVerifyAsNewRelist
              ? '<button class="vz-btn vz-btn-primary" id="vz-relist-verify-btn">✓ Als neue Relist-Anzeige bestätigen (2/3)</button>'
              : ''
          }
          ${
            isOldRelistItem
              ? '<button class="vz-btn vz-btn-primary" id="vz-relist-done-btn">✓ Als gelöscht markieren (Fertig)</button>'
              : ''
          }
          <button class="vz-btn vz-btn-primary" id="vz-import-toggle">Importieren ▾</button>
          <div class="vz-dropdown" id="vz-import-menu" style="display:none;">
            <button id="vz-imp-purchase">🛍️ Als Einkauf importieren</button>
            <button id="vz-imp-sale">💰 Als Verkauf importieren &amp; verknüpfen</button>
          </div>
          ${trackedItem ? '<button class="vz-btn" id="vz-sync-btn">Aktualisieren</button>' : ''}
          <button class="vz-btn" id="vz-vinted-live-sync" title="Guthaben &amp; alle Live-Sendungen an Cloud senden">☁️ Live-Sync</button>
          <button class="vz-btn" id="vz-listing-btn">Listing</button>
          <button class="vz-btn" id="vz-advisor-btn">Buy Advisor</button>
          <button class="vz-btn" id="vz-close-bar">×</button>
        </div>
      </div>
    `;

    const verifyBtn = bar.querySelector('#vz-relist-verify-btn');
    if (verifyBtn) {
      verifyBtn.onclick = async () => {
        const res = await apiFetch(`/api/relist/jobs/${activeRelistJob.id}/verify`, 'POST', {
          new_vinted_url: currentCleanUrl,
        });
        if (res.ok) {
          activeRelistJob = res.data.job;
          showToast('Schritt 2 bestätigt! Öffne jetzt die alte Anzeige zum Löschen.');
          if (activeRelistJob.old_vinted_url) {
            window.open(activeRelistJob.old_vinted_url, '_blank');
          }
          renderTopBar();
        } else {
          showToast(res.data?.error || res.error || 'Prüfung fehlgeschlagen', true);
        }
      };
    }

    const doneBtn = bar.querySelector('#vz-relist-done-btn');
    if (doneBtn) {
      doneBtn.onclick = async () => {
        const res = await apiFetch(`/api/relist/jobs/${activeRelistJob.id}/complete`, 'POST');
        if (res.ok) {
          activeRelistJob = res.data.next_job || null;
          showToast('Relist abgeschlossen ✓ — Alter auf 0 Tage zurückgesetzt!');
          renderTopBar();
        }
      };
    }

    const menu = bar.querySelector('#vz-import-menu');
    bar.querySelector('#vz-import-toggle').onclick = () => {
      menu.style.display = menu.style.display === 'none' ? 'block' : 'none';
    };
    bar.querySelector('#vz-imp-purchase').onclick = () => {
      menu.style.display = 'none';
      openPurchaseModal(scrapeVintedItemPage());
    };
    bar.querySelector('#vz-imp-sale').onclick = () => {
      menu.style.display = 'none';
      openSaleModal(scrapeVintedItemPage());
    };
    const syncBtn = bar.querySelector('#vz-sync-btn');
    if (syncBtn) {
      syncBtn.onclick = async () => {
        const fresh = scrapeVintedItemPage();
        const res = await apiFetch(`/api/inventory/${trackedItem.id}`, 'PUT', {
          title: fresh.title,
          brand: fresh.brand || trackedItem.brand,
          size: fresh.size || trackedItem.size,
          condition: fresh.condition || trackedItem.condition,
          color: fresh.color || trackedItem.color,
          description: fresh.description || trackedItem.description,
        });
        if (res.ok) showToast('Inventar-Daten & Beschreibung aktualisiert!');
      };
    }
    const liveSyncBtn = bar.querySelector('#vz-vinted-live-sync');
    if (liveSyncBtn) {
      liveSyncBtn.onclick = async () => {
        showToast('Synchronisiere Vinted-Guthaben & Live-Tracking an Cloud...');
        const res = await runInPageVintedSync();
        if (res?.ok) {
          const avail = ((res.balance?.availableCents || 0) / 100).toFixed(2).replace('.', ',');
          const esc = ((res.balance?.escrowCents || 0) / 100).toFixed(2).replace('.', ',');
          showToast(`Cloud-Sync ✓ · Guthaben ${avail} € (+ ${esc} € ausstehend) · ${res.trackedCount} Live-Sendungen`);
        } else {
          showToast(res?.error || 'Vinted-Sync fehlgeschlagen (bist du auf vinted.de eingeloggt?)', true);
        }
      };
    }

    bar.querySelector('#vz-listing-btn').onclick = async () => {
      const fresh = scrapeVintedItemPage();
      showToast('Erstelle SEO-Listing...');
      const res = await apiFetch('/api/listings/generate', 'POST', {
        title: fresh.title,
        brand: fresh.brand,
        size: fresh.size,
        condition: fresh.condition,
        color: fresh.color,
        price: fresh.price,
        images: fresh.images,
      });
      if (res.ok) {
        showToast('SEO-Listing erstellt & im Side-Panel geöffnet!');
        chrome.runtime.sendMessage({ type: 'OPEN_SIDE_PANEL', tab: 'listings' });
      } else {
        showToast(res.error || 'Cloud-Server nicht erreichbar (localhost:3847)', true);
      }
    };
    bar.querySelector('#vz-advisor-btn').onclick = async () => {
      const fresh = scrapeVintedItemPage();
      showToast('Buy Advisor analysiert Deal...');
      const res = await apiFetch('/api/buy-advisor/analyze', 'POST', {
        title: fresh.title,
        asking_price: fresh.price,
        brand: fresh.brand,
        size: fresh.size,
        condition: fresh.condition,
        color: fresh.color,
        vinted_url: fresh.vinted_url,
        images: fresh.images,
        context: 'Extension · Vinted',
      });
      if (res.ok) {
        const d = res.data;
        const label = d.recommendation === 'buy' ? '✅ KAUFEN' : d.recommendation === 'negotiate' ? '🟡 VERHANDELN' : '❌ NICHT KAUFEN';
        showToast(`${label} (${d.confidence}%) · Wiederverkauf ~${d.estimated_resale} € · Max EK ${d.max_buy_price} €`);
        chrome.runtime.sendMessage({ type: 'OPEN_SIDE_PANEL', tab: 'buy-advisor' });
      } else {
        showToast(res.error || 'Cloud-Server nicht erreichbar (localhost:3847)', true);
      }
    };
    bar.querySelector('#vz-close-bar').onclick = () => bar.remove();
  }

  async function initForCurrentUrl() {
    trackedItem = null;
    activeRelistJob = null;
    const jobRes = await apiFetch('/api/relist/active-job');
    if (jobRes.ok && jobRes.data?.job) {
      activeRelistJob = jobRes.data.job;
    }
    if (/\/items\/\d+/.test(location.pathname) && !/\/edit/.test(location.pathname)) {
      const cleanUrl = location.href.split('?')[0];
      // Wenn gerade ein Listing über Autofill erstellt wurde, neue Vinted-URL automatisch im Inventar speichern
      const stored = await new Promise((resolve) =>
        chrome.storage.local.get(['vz_last_listed_id', 'vz_last_listed_at'], resolve)
      );
      if (stored?.vz_last_listed_id && Date.now() - (stored.vz_last_listed_at || 0) < 10 * 60 * 1000) {
        const linkRes = await apiFetch(`/api/listings/${stored.vz_last_listed_id}/mark-listed`, 'POST', {
          vinted_url: cleanUrl,
        });
        if (linkRes.ok) {
          chrome.storage.local.remove(['vz_last_listed_id', 'vz_last_listed_at']);
          if (linkRes.data?.inventory_item) {
            trackedItem = linkRes.data.inventory_item;
            showToast('Neue Vinted-URL im Inventar verknüpft (Status: Listed) ✓');
          }
        }
      }
      if (!trackedItem) {
        const check = await apiFetch(`/api/inventory/by-vinted?url=${encodeURIComponent(cleanUrl)}`);
        if (check.ok && check.data?.found) {
          trackedItem = check.data.item;
        }
      }
    }
    renderTopBar();
  }

  function toCents(m) {
    if (!m) return undefined;
    const val = typeof m === 'object' ? m.amount : m;
    const n = Number(val);
    return Number.isFinite(n) ? Math.round(n * 100) : undefined;
  }

  function mapJourney(j) {
    if (!j) return undefined;
    const c = j.current_carrier || {};
    const last = Array.isArray(j.details) ? j.details[0] : null;
    return {
      code: c.tracking_code || undefined,
      carrier: c.code ? String(c.code).split('-')[0] : undefined,
      url: c.tracking_url || undefined,
      status: j.status || undefined,
      eta: j.estimated_detail?.time_period || undefined,
      lastEvent: last ? { at: last.timestamp, text: last.message } : undefined,
    };
  }

  // Local extension helper — connects strictly to the user's self-hosted ResellOS server.

  // Automatischer stiller Cloud-Sync (alle 15 Min.) für Guthaben & Live-Tracking über deine Heim-IP
  function maybeAutoSyncVinted() {
    if (!/vinted\.de$/i.test(location.hostname)) return;
    chrome.storage.local.get(['vz_last_vinted_sync'], (stored) => {
      const last = stored?.vz_last_vinted_sync || 0;
      if (Date.now() - last > 15 * 60 * 1000) {
        runInPageVintedSync().catch(() => {});
      }
    });
  }

  // Initial load + SPA navigation watcher (Vinted is a client-side SPA)
  setTimeout(() => {
    initForCurrentUrl();
    maybeAutoSyncVinted();
  }, 900);
  setInterval(() => {
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      setTimeout(initForCurrentUrl, 700);
    }
  }, 1000);
})();
