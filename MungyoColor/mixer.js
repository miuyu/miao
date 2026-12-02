/**
 * MUNGYO MOPV 三色數值滑桿調色盤 - 互動與顏料減色混色引擎
 */
document.addEventListener('DOMContentLoaded', () => {
  const { MOPV_COLORS, COLOR_MAP } = window.MUNGYO_DATA;

  const params = new URLSearchParams(location.search);
  const setParam = Number(params.get('set'));
  const activeSet = [48, 72, 120].includes(setParam) ? setParam : 48;

  const MAX_SLOTS = 3;

  // 解析傳入色號（1–3 色，完全依使用者勾選數量顯示，不自動補滿 3 色）
  const rawCodes = (params.get('colors') || '')
    .split(',')
    .map(v => Number(v.trim()))
    .filter(code => Boolean(COLOR_MAP[code]));

  const uniqueCodes = [...new Set(rawCodes)].slice(0, MAX_SLOTS);
  const fallbackPool = [202, 221, 244]; // 僅在完全沒帶參數直接開啟頁面時使用的預設色

  const rawWeights = (params.get('weights') || '')
    .split(',')
    .map(v => Number(v.trim()))
    .filter(v => Number.isFinite(v) && v >= 0 && v <= 100);

  const initCodes = uniqueCodes.length > 0 ? uniqueCodes : [202, 221];
  const slots = initCodes.map((code, i) => {
    const defaultW = initCodes.length === 1
      ? 100
      : (i === initCodes.length - 1
          ? 100 - Math.floor(100 / initCodes.length) * (initCodes.length - 1)
          : Math.floor(100 / initCodes.length));
    const weight = rawWeights[i] !== undefined ? rawWeights[i] : defaultW;
    return { code, weight };
  });

  let mixMode = 'pigment'; // 'pigment' | 'rgb'

  // DOM 參考
  const backToIndex = document.getElementById('backToIndex');
  const mixPreviewStage = document.getElementById('mixPreviewStage');
  const mixHexEl = document.getElementById('mixHex');
  const mixRgbEl = document.getElementById('mixRgb');
  const ratioSummaryText = document.getElementById('ratioSummaryText');
  const blendStrip = document.getElementById('blendStrip');
  const slidersGrid = document.getElementById('slidersGrid');
  const nearestList = document.getElementById('nearestList');
  const copyRecipeBtn = document.getElementById('copyRecipeBtn');
  const copyShareUrlBtn = document.getElementById('copyShareUrlBtn');
  const modeButtons = document.querySelectorAll('.mode-btn');
  const presetButtons = document.querySelectorAll('.preset-btn');
  const toastEl = document.getElementById('toast');

  let toastTimer = null;

  // ================= 色彩轉換與顏料減色混色引擎 =================
  function hexToRgb(hex) {
    const clean = hex.replace('#', '');
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16)
    ];
  }

  function rgbToHex(r, g, b) {
    const clamp = v => Math.max(0, Math.min(255, Math.round(v)));
    return '#' + [clamp(r), clamp(g), clamp(b)]
      .map(v => v.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase();
  }

  function srgbToLinear(c255) {
    const c = c255 / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }

  function linearToSrgb(lin) {
    const c = Math.max(0, Math.min(1, lin));
    const s = c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
    return Math.round(s * 255);
  }

  /**
   * 顏料減色混色（Kubelka-Munk 近似 + 白色散射補正）
   * - 單一顏色 100% 時精準還原原色
   * - 黃 + 藍 → 自然綠；紅 + 白 → 柔和粉紅；紅 + 黃 → 暖橘
   */
  function mixPigment(entries) {
    const active = entries.filter(e => e.weight > 0);
    if (active.length === 0) return [247, 244, 238];
    if (active.length === 1) return hexToRgb(COLOR_MAP[active[0].code].hex);

    const totalW = active.reduce((sum, e) => sum + e.weight, 0);
    const eps = 0.018;

    // 計算每個色票的線性 RGB 與亮度（淺色/白色油性粉彩含較多鈦白，散射力較高）
    const prepared = active.map(e => {
      const w = e.weight / totalW;
      const [r, g, b] = hexToRgb(COLOR_MAP[e.code].hex);
      const lin = [srgbToLinear(r), srgbToLinear(g), srgbToLinear(b)];
      const lum = 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
      // 散射權重：高明度色票散射力較強，讓混白呈現柔和粉彩感而不致過暗
      const scatter = 0.8 + 1.4 * Math.pow(lum, 1.5);
      return { w, lin, scatter };
    });

    const ksSum = [0, 0, 0];
    let scatterTotal = 0;

    for (const p of prepared) {
      const effW = p.w * p.scatter;
      scatterTotal += effW;
      for (let ch = 0; ch < 3; ch++) {
        const R = Math.max(eps, Math.min(0.998, p.lin[ch]));
        const ks = ((1 - R) * (1 - R)) / (2 * R);
        ksSum[ch] += effW * ks;
      }
    }

    const out = [0, 0, 0];
    for (let ch = 0; ch < 3; ch++) {
      const ksMix = ksSum[ch] / scatterTotal;
      const rMix = 1 + ksMix - Math.sqrt(ksMix * ksMix + 2 * ksMix);
      out[ch] = linearToSrgb(rMix);
    }
    return out;
  }

  function mixRgbLinear(entries) {
    const active = entries.filter(e => e.weight > 0);
    if (active.length === 0) return [247, 244, 238];
    const totalW = active.reduce((sum, e) => sum + e.weight, 0);
    const acc = [0, 0, 0];
    for (const e of active) {
      const w = e.weight / totalW;
      const [r, g, b] = hexToRgb(COLOR_MAP[e.code].hex);
      acc[0] += r * w;
      acc[1] += g * w;
      acc[2] += b * w;
    }
    return acc.map(Math.round);
  }

  function computeMixedRgb(entries) {
    return mixMode === 'pigment' ? mixPigment(entries) : mixRgbLinear(entries);
  }

  function colorDistance(rgb1, rgb2) {
    // 加權歐氏距離（近似人眼感知）
    const rMean = (rgb1[0] + rgb2[0]) / 2;
    const dr = rgb1[0] - rgb2[0];
    const dg = rgb1[1] - rgb2[1];
    const db = rgb1[2] - rgb2[2];
    return Math.sqrt(
      (2 + rMean / 256) * dr * dr +
      4 * dg * dg +
      (2 + (255 - rMean) / 256) * db * db
    );
  }

  function findNearestColors(targetRgb, topN = 3) {
    return MOPV_COLORS
      .map(c => {
        const dist = colorDistance(targetRgb, hexToRgb(c.hex));
        const similarity = Math.max(0, Math.round((1 - dist / 765) * 100));
        return { color: c, dist, similarity };
      })
      .sort((a, b) => a.dist - b.dist)
      .slice(0, topN);
  }

  // ================= 工具函式 =================
  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function showToast(message) {
    toastEl.textContent = message;
    toastEl.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2000);
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      showToast(`已複製：${text}`);
    } catch {
      showToast('複製失敗，請手動選取');
    }
  }

  function getPercentages() {
    const total = slots.reduce((s, item) => s + item.weight, 0);
    if (total === 0) return slots.map(() => 0);
    return slots.map(item => Math.round((item.weight / total) * 100));
  }

  function updateBackLink() {
    const activeCodes = slots.map(s => s.code).join(',');
    backToIndex.href = `index.html?set=${activeSet}&colors=${activeCodes}`;
  }

  function buildShareUrl() {
    const url = new URL(location.href);
    url.searchParams.set('colors', slots.map(s => s.code).join(','));
    url.searchParams.set('weights', slots.map(s => s.weight).join(','));
    url.searchParams.set('set', String(activeSet));
    return url.toString();
  }

  // ================= 畫面渲染 =================
  function renderSliders() {
    const pcts = getPercentages();
    const optionsHtml = (selectedCode) => MOPV_COLORS.map(c => {
      const sel = c.code === selectedCode ? 'selected' : '';
      return `<option value="${c.code}" ${sel}>#${c.code} ${escapeHtml(c.zh)} (${escapeHtml(c.en)}) [${c.set}色]</option>`;
    }).join('');

    const cardsHtml = slots.map((slot, idx) => {
      const c = COLOR_MAP[slot.code];
      const canRemove = slots.length > 1;
      return `
        <article class="slider-card" data-slot="${idx}">
          <div class="slider-card-swatch" style="background-color: ${c.hex};">
            <span class="slider-slot-tag">色票 ${idx + 1} · #${c.code}</span>
            <div style="display:flex;align-items:center;gap:6px;">
              <span class="slider-pct-badge" id="pctBadge-${idx}">${pcts[idx]}%</span>
              ${canRemove ? `<button type="button" class="slider-remove-btn" data-remove-slot="${idx}" aria-label="移除色票 ${idx + 1}" title="移除此色票">×</button>` : ''}
            </div>
          </div>
          <div class="slider-card-body">
            <select class="slider-color-select" data-select-slot="${idx}" aria-label="選擇色票 ${idx + 1}">
              ${optionsHtml(slot.code)}
            </select>

            <div class="slider-control-row">
              <button type="button" class="step-adj-btn" data-adj-slot="${idx}" data-delta="-5" aria-label="減少比例">−</button>
              <input
                type="range"
                class="range-slider"
                min="0"
                max="100"
                step="1"
                value="${slot.weight}"
                data-range-slot="${idx}"
                aria-label="色票 ${idx + 1} 份量滑桿"
              />
              <button type="button" class="step-adj-btn" data-adj-slot="${idx}" data-delta="5" aria-label="增加比例">+</button>
              <input
                type="number"
                class="slider-val-input"
                min="0"
                max="100"
                value="${slot.weight}"
                data-num-slot="${idx}"
                aria-label="色票 ${idx + 1} 數值"
              />
            </div>

            <div style="font-size:0.78rem;color:var(--text-secondary);">
              ${escapeHtml(c.tip)}
            </div>
          </div>
        </article>
      `;
    }).join('');

    const addSlotHtml = slots.length < MAX_SLOTS
      ? `
        <button type="button" class="slider-add-card" id="addSlotBtn">
          <span class="slider-add-plus">＋</span>
          <strong>加入第 ${slots.length + 1} 個顏色</strong>
          <span>最多可同時混合 ${MAX_SLOTS} 個色票</span>
        </button>
      `
      : '';

    slidersGrid.innerHTML = cardsHtml + addSlotHtml;
  }

  function updateMixDisplay() {
    const pcts = getPercentages();
    const mixedRgb = computeMixedRgb(slots);
    const mixedHex = rgbToHex(mixedRgb[0], mixedRgb[1], mixedRgb[2]);

    mixPreviewStage.style.backgroundColor = mixedHex;
    mixHexEl.textContent = mixedHex;
    mixRgbEl.textContent = `RGB(${mixedRgb[0]}, ${mixedRgb[1]}, ${mixedRgb[2]})`;

    // 更新三張卡片上的百分比與滑桿值
    slots.forEach((slot, idx) => {
      const badge = document.getElementById(`pctBadge-${idx}`);
      if (badge) badge.textContent = `${pcts[idx]}%`;
      const rangeEl = slidersGrid.querySelector(`[data-range-slot="${idx}"]`);
      const numEl = slidersGrid.querySelector(`[data-num-slot="${idx}"]`);
      if (rangeEl && Number(rangeEl.value) !== slot.weight) rangeEl.value = slot.weight;
      if (numEl && Number(numEl.value) !== slot.weight) numEl.value = slot.weight;
    });

    // 比例摘要文字
    ratioSummaryText.textContent = slots
      .map((s, i) => `#${s.code} ${pcts[i]}%`)
      .join(' · ');

    // 紙面三色揉壓漸層帶：左端色1 → 1+2揉壓 → 全三色混色 → 2+3揉壓 → 右端色3
    const activeSlots = slots.filter(s => s.weight > 0);
    if (activeSlots.length === 0) {
      blendStrip.style.background = '#F7F4EE';
    } else if (activeSlots.length === 1) {
      blendStrip.style.background = COLOR_MAP[activeSlots[0].code].hex;
    } else if (activeSlots.length === 2) {
      const c1 = COLOR_MAP[activeSlots[0].code].hex;
      const c2 = COLOR_MAP[activeSlots[1].code].hex;
      blendStrip.style.background = `linear-gradient(90deg, ${c1} 0%, ${mixedHex} 50%, ${c2} 100%)`;
    } else {
      const c1 = COLOR_MAP[activeSlots[0].code].hex;
      const c2 = COLOR_MAP[activeSlots[1].code].hex;
      const c3 = COLOR_MAP[activeSlots[2].code].hex;
      const mid12 = rgbToHex(...computeMixedRgb([activeSlots[0], activeSlots[1]]));
      const mid23 = rgbToHex(...computeMixedRgb([activeSlots[1], activeSlots[2]]));
      blendStrip.style.background = `linear-gradient(90deg, ${c1} 0%, ${mid12} 25%, ${mixedHex} 50%, ${mid23} 75%, ${c3} 100%)`;
    }

    // 最接近的 MUNGYO 既有單支色號
    const nearest = findNearestColors(mixedRgb, 3);
    nearestList.innerHTML = nearest.map(({ color, similarity }) => `
      <div class="nearest-item">
        <span class="nearest-swatch" style="background-color: ${color.hex};"></span>
        <div class="nearest-info">
          <span class="nearest-name">#${color.code} ${escapeHtml(color.zh)}</span>
          <span class="nearest-meta">${escapeHtml(color.en)} · ${color.set}色組 · 相似度 ${similarity}%</span>
        </div>
      </div>
    `).join('');

    updateBackLink();
  }

  // ================= 事件監聽 =================
  slidersGrid.addEventListener('input', e => {
    const rangeIdx = e.target.dataset.rangeSlot;
    if (rangeIdx !== undefined) {
      slots[Number(rangeIdx)].weight = Number(e.target.value);
      updateMixDisplay();
      return;
    }
    const numIdx = e.target.dataset.numSlot;
    if (numIdx !== undefined) {
      const val = Math.max(0, Math.min(100, Number(e.target.value) || 0));
      slots[Number(numIdx)].weight = val;
      updateMixDisplay();
    }
  });

  slidersGrid.addEventListener('change', e => {
    const selIdx = e.target.dataset.selectSlot;
    if (selIdx !== undefined) {
      slots[Number(selIdx)].code = Number(e.target.value);
      renderSliders();
      updateMixDisplay();
    }
  });

  slidersGrid.addEventListener('click', e => {
    const addBtn = e.target.closest('#addSlotBtn');
    if (addBtn && slots.length < MAX_SLOTS) {
      const nextCode = fallbackPool.find(fc => !slots.some(s => s.code === fc)) || 244;
      slots.push({ code: nextCode, weight: 25 });
      renderSliders();
      updateMixDisplay();
      return;
    }

    const rmBtn = e.target.closest('[data-remove-slot]');
    if (rmBtn && slots.length > 1) {
      slots.splice(Number(rmBtn.dataset.removeSlot), 1);
      renderSliders();
      updateMixDisplay();
      return;
    }

    const btn = e.target.closest('[data-adj-slot]');
    if (!btn) return;
    const idx = Number(btn.dataset.adjSlot);
    const delta = Number(btn.dataset.delta);
    slots[idx].weight = Math.max(0, Math.min(100, slots[idx].weight + delta));
    updateMixDisplay();
  });

  modeButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      mixMode = btn.dataset.mode;
      modeButtons.forEach(b => {
        const active = b.dataset.mode === mixMode;
        b.classList.toggle('active', active);
        b.setAttribute('aria-checked', String(active));
      });
      updateMixDisplay();
    });
  });

  presetButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      const p = btn.dataset.preset;
      const n = slots.length;
      if (n === 1) {
        slots[0].weight = 100;
      } else if (n === 2) {
        if (p === 'equal') [slots[0].weight, slots[1].weight] = [50, 50];
        if (p === 'primary') [slots[0].weight, slots[1].weight] = [80, 20];
        if (p === 'duo') [slots[0].weight, slots[1].weight] = [65, 35];
        if (p === 'tint') [slots[0].weight, slots[1].weight] = [30, 70];
      } else {
        if (p === 'equal') [slots[0].weight, slots[1].weight, slots[2].weight] = [33, 33, 34];
        if (p === 'primary') [slots[0].weight, slots[1].weight, slots[2].weight] = [70, 20, 10];
        if (p === 'duo') [slots[0].weight, slots[1].weight, slots[2].weight] = [50, 50, 0];
        if (p === 'tint') [slots[0].weight, slots[1].weight, slots[2].weight] = [60, 10, 30];
      }
      updateMixDisplay();
    });
  });

  copyRecipeBtn.addEventListener('click', () => {
    const pcts = getPercentages();
    const parts = slots
      .map((s, i) => `#${s.code} ${COLOR_MAP[s.code].zh} ${pcts[i]}%`)
      .join(' + ');
    copyText(`MUNGYO MOPV 調色：${parts} → ${mixHexEl.textContent}`);
  });

  copyShareUrlBtn.addEventListener('click', () => {
    copyText(buildShareUrl());
  });

  // App 內建瀏覽器橫幅（與主頁一致）
  function initInAppBanner() {
    const ua = navigator.userAgent || '';
    const preview = params.get('previewInApp');
    let appName = '';
    let isLine = false;
    if (preview) {
      appName = preview.toUpperCase();
      isLine = preview.toLowerCase() === 'line';
    } else if (/\bLine\//i.test(ua)) {
      appName = 'LINE';
      isLine = true;
    } else if (/FBAN|FBAV|FB_IAB|FBIOS|FB4A/i.test(ua)) {
      appName = 'Facebook';
    } else if (/Instagram/i.test(ua)) {
      appName = 'Instagram';
    } else if (/Barcelona/i.test(ua)) {
      appName = 'Threads';
    } else if (/MicroMessenger/i.test(ua)) {
      appName = 'WeChat';
    }
    if (!appName) return;

    const banner = document.getElementById('inAppBanner');
    const titleEl = document.getElementById('inAppTitle');
    const openBtn = document.getElementById('inAppOpenBtn');
    const copyBtn = document.getElementById('inAppCopyBtn');
    const closeBtn = document.getElementById('inAppCloseBtn');
    if (!banner) return;

    titleEl.textContent = `偵測到 ${appName} 內建瀏覽器`;
    banner.hidden = false;
    openBtn.addEventListener('click', () => {
      const url = new URL(location.href);
      url.searchParams.delete('previewInApp');
      if (isLine) url.searchParams.set('openExternalBrowser', '1');
      location.href = url.toString();
    });
    copyBtn.addEventListener('click', () => copyText(buildShareUrl()));
    closeBtn.addEventListener('click', () => { banner.hidden = true; });
  }

  initInAppBanner();
  renderSliders();
  updateMixDisplay();
});
