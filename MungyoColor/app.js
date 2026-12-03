/**
 * MUNGYO 油性粉彩（MOPV）色號與混色查詢工具 - 互動邏輯
 */
document.addEventListener('DOMContentLoaded', () => {
  const {
    COLOR_FAMILIES,
    MOPV_COLORS,
    COLOR_MAP,
    RECIPE_CATEGORIES,
    MIXING_RECIPES
  } = window.MUNGYO_DATA;

  const MAX_PICK_COLORS = 3;

  // 若從調色盤頁面返回，可讀取網址上的 set 與 colors 參數
  const initParams = new URLSearchParams(location.search);
  const initSetParam = Number(initParams.get('set'));
  const initialSet = [48, 72, 120].includes(initSetParam) ? initSetParam : 48;
  const initialPicked = (initParams.get('colors') || '')
    .split(',')
    .map(v => Number(v.trim()))
    .filter(code => Boolean(COLOR_MAP[code]))
    .slice(0, MAX_PICK_COLORS);

  const state = {
    selectedSet: initialSet,   // 48 | 72 | 120
    activeView: 'swatches',    // 'swatches' | 'recipes'
    selectedFamily: 'all',
    selectedRecipeCat: '全部主題',
    searchQuery: '',
    pickedColors: [...new Set(initialPicked)]
  };

  // DOM 參考
  const setButtons = document.querySelectorAll('.set-btn');
  const tabButtons = document.querySelectorAll('.tab-btn');
  const swatchTabCount = document.getElementById('swatchTabCount');
  const recipeTabCount = document.getElementById('recipeTabCount');
  const searchInput = document.getElementById('searchInput');
  const searchClear = document.getElementById('searchClear');
  const filterPills = document.getElementById('filterPills');
  const filterMeta = document.getElementById('filterMeta');
  const contentArea = document.getElementById('contentArea');

  const mixerTray = document.getElementById('mixerTray');
  const trayCount = document.getElementById('trayCount');
  const traySlots = document.getElementById('traySlots');
  const trayClearBtn = document.getElementById('trayClearBtn');
  const trayOpenLink = document.getElementById('trayOpenLink');

  const modalBackdrop = document.getElementById('modalBackdrop');
  const modalHero = document.getElementById('modalHero');
  const modalTitle = document.getElementById('modalTitle');
  const modalSubtitle = document.getElementById('modalSubtitle');
  const modalCopyBtn = document.getElementById('modalCopyBtn');
  const modalBody = document.getElementById('modalBody');
  const modalClose = document.getElementById('modalClose');
  const toastEl = document.getElementById('toast');

  let toastTimer = null;
  let currentCopyText = '';

  // ================= 工具函式 =================
  const TEMP_LABEL = { warm: '暖色調', cool: '冷色調', neutral: '中性調' };
  const TONE_LABEL = { light: '高明度（亮色）', mid: '中明度（中間調）', dark: '低明度（深色）' };

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function hexToRgbString(hex) {
    const clean = hex.replace('#', '');
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `RGB(${r}, ${g}, ${b})`;
  }

  function showToast(message) {
    toastEl.textContent = message;
    toastEl.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.classList.remove('show');
    }, 2000);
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
      showToast('複製失敗，請手動選取文字');
    }
  }

  function getColorsInSet(setSize) {
    return MOPV_COLORS.filter(c => c.set <= setSize);
  }

  function getRecipeAllCodes(recipe) {
    return [...recipe.light, ...recipe.mid, ...recipe.shadow].map(item => item.code);
  }

  function getMissingCodesForRecipe(recipe, setSize) {
    const codes = getRecipeAllCodes(recipe);
    const missing = codes.filter(code => {
      const c = COLOR_MAP[code];
      return c && c.set > setSize;
    });
    return [...new Set(missing)];
  }

  function getRecipesInSet(setSize) {
    return MIXING_RECIPES.filter(r => getMissingCodesForRecipe(r, setSize).length === 0);
  }

  function getRecipesUsingColor(code) {
    return getRecipesInSet(state.selectedSet).filter(r => getRecipeAllCodes(r).includes(code));
  }

  function getFamilyLabel(familyId) {
    const found = COLOR_FAMILIES.find(f => f.id === familyId);
    return found ? found.label : familyId;
  }

  // ================= 篩選計算 =================
  function getFilteredColors() {
    const q = state.searchQuery.trim().toLowerCase();
    return getColorsInSet(state.selectedSet).filter(c => {
      if (state.selectedFamily !== 'all' && c.family !== state.selectedFamily) {
        return false;
      }
      if (!q) return true;
      return (
        String(c.code).includes(q) ||
        c.zh.toLowerCase().includes(q) ||
        c.en.toLowerCase().includes(q) ||
        getFamilyLabel(c.family).toLowerCase().includes(q) ||
        c.tip.toLowerCase().includes(q)
      );
    });
  }

  function getFilteredRecipes() {
    const q = state.searchQuery.trim().toLowerCase();
    return getRecipesInSet(state.selectedSet).filter(r => {
      if (state.selectedRecipeCat !== '全部主題' && r.category !== state.selectedRecipeCat) {
        return false;
      }
      if (!q) return true;
      const allCodes = getRecipeAllCodes(r);
      const codeMatch = allCodes.some(code => {
        const c = COLOR_MAP[code];
        return String(code).includes(q) || (c && (c.zh.toLowerCase().includes(q) || c.en.toLowerCase().includes(q)));
      });
      return (
        r.title.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q) ||
        r.summary.toLowerCase().includes(q) ||
        r.tags.some(t => t.toLowerCase().includes(q)) ||
        codeMatch
      );
    });
  }

  // ================= 渲染函式 =================
  function renderTabCounts() {
    swatchTabCount.textContent = getColorsInSet(state.selectedSet).length;
    recipeTabCount.textContent = getRecipesInSet(state.selectedSet).length;
  }

  function renderFilterBar() {
    if (state.activeView === 'swatches') {
      const setColors = getColorsInSet(state.selectedSet);
      filterPills.innerHTML = COLOR_FAMILIES.map(fam => {
        const count = fam.id === 'all'
          ? setColors.length
          : setColors.filter(c => c.family === fam.id).length;
        const activeClass = state.selectedFamily === fam.id ? 'active' : '';
        return `
          <button type="button" class="filter-pill ${activeClass}" data-family="${fam.id}">
            <span class="pill-dot" style="background: ${fam.dot}"></span>
            <span>${escapeHtml(fam.label)}</span>
            <span class="pill-num">${count}</span>
          </button>
        `;
      }).join('');

      const shownCount = getFilteredColors().length;
      filterMeta.innerHTML = `
        <span>目前顯示 <strong>${shownCount}</strong> / ${setColors.length} 色（MOPV ${state.selectedSet} 色組）</span>
      `;
    } else {
      const setRecipes = getRecipesInSet(state.selectedSet);
      filterPills.innerHTML = RECIPE_CATEGORIES.map(cat => {
        const count = cat === '全部主題'
          ? setRecipes.length
          : setRecipes.filter(r => r.category === cat).length;
        const activeClass = state.selectedRecipeCat === cat ? 'active' : '';
        return `
          <button type="button" class="filter-pill ${activeClass}" data-rcat="${escapeHtml(cat)}">
            <span>${escapeHtml(cat)}</span>
            <span class="pill-num">${count}</span>
          </button>
        `;
      }).join('');

      const shownRecipes = getFilteredRecipes().length;
      filterMeta.innerHTML = `
        <span>目前顯示 <strong>${shownRecipes}</strong> / ${setRecipes.length} 組配方（MOPV ${state.selectedSet} 色組）</span>
      `;
    }
  }

  function renderSwatchGrid() {
    const colors = getFilteredColors();
    if (colors.length === 0) {
      contentArea.innerHTML = `
        <div class="empty-state">
          <h3>找不到符合條件的色號</h3>
          <p>試試切換更大的套組（如 72 色或 120 色），或清除搜尋與色系篩選條件。</p>
          <button type="button" class="btn-reset" id="resetFiltersBtn">重設篩選條件</button>
        </div>
      `;
      bindResetButton();
      return;
    }

    contentArea.innerHTML = `
      <div class="swatch-grid">
        ${colors.map(c => {
          const recipeCount = getRecipesUsingColor(c.code).length;
          const pickIdx = state.pickedColors.indexOf(c.code);
          const isPicked = pickIdx !== -1;
          return `
            <div class="swatch-card ${isPicked ? 'is-picked' : ''}" role="button" tabindex="0" data-open-color="${c.code}" aria-label="查看色號 ${c.code} ${escapeHtml(c.zh)} 詳情">
              <button
                type="button"
                class="swatch-pick-btn ${isPicked ? 'picked' : ''}"
                data-pick-color="${c.code}"
                aria-pressed="${isPicked}"
                title="${isPicked ? '從調色盤取消勾選' : '勾選加入調色盤（最多 3 色）'}"
              >${isPicked ? `✓ ${pickIdx + 1}` : '+ 調色'}</button>
              <div class="swatch-visual" style="background-color: ${c.hex};">
                <span class="swatch-code-badge">${c.code}</span>
                <span class="swatch-set-badge">${c.set}色</span>
              </div>
              <div class="swatch-body">
                <div class="swatch-zh">${escapeHtml(c.zh)}</div>
                <div class="swatch-en" title="${escapeHtml(c.en)}">${escapeHtml(c.en)}</div>
                <div class="swatch-tags">
                  <span class="mini-tag ${c.temp}">${TEMP_LABEL[c.temp]}</span>
                  ${recipeCount > 0 ? `<span class="mini-tag recipe-link">${recipeCount} 組配方</span>` : ''}
                </div>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  function renderChipHtml(item, setSize) {
    const c = COLOR_MAP[item.code];
    if (!c) return '';
    const isMissing = c.set > setSize;
    return `
      <button
        type="button"
        class="color-chip ${isMissing ? 'missing' : ''}"
        data-open-color="${c.code}"
        title="${escapeHtml(item.role)}${isMissing ? `（屬 ${c.set} 色組，點開看詳情）` : ''}"
      >
        <span class="chip-dot" style="background-color: ${c.hex};"></span>
        <span class="chip-code">${c.code}</span>
        <span>${escapeHtml(c.zh)}</span>
      </button>
    `;
  }

  function renderRecipeGrid() {
    const recipes = getFilteredRecipes();
    if (recipes.length === 0) {
      contentArea.innerHTML = `
        <div class="empty-state">
          <h3>找不到符合條件的混色配方</h3>
          <p>可嘗試切換上方 72 色／120 色套組，或重設主題與搜尋關鍵字。</p>
          <button type="button" class="btn-reset" id="resetFiltersBtn">重設篩選條件</button>
        </div>
      `;
      bindResetButton();
      return;
    }

    contentArea.innerHTML = `
      <div class="recipe-grid">
        ${recipes.map(r => {
          const statusHtml = `<span class="recipe-status ready">✓ ${r.minSet}色起適用</span>`;

          return `
            <article class="recipe-card">
              <div class="recipe-gradient" style="background: ${r.gradient};"></div>
              <div class="recipe-content">
                <div class="recipe-top">
                  <div>
                    <span class="recipe-cat">${escapeHtml(r.category)}</span>
                    <h3 class="recipe-title">${escapeHtml(r.title)}</h3>
                  </div>
                  ${statusHtml}
                </div>

                <p class="recipe-summary">${escapeHtml(r.summary)}</p>

                <div class="recipe-zones">
                  <div class="zone-row">
                    <span class="zone-label">☀️ 受光／提亮色</span>
                    <div class="chip-list">
                      ${r.light.map(item => renderChipHtml(item, state.selectedSet)).join('')}
                    </div>
                  </div>
                  <div class="zone-row">
                    <span class="zone-label">🎨 主色／中間調</span>
                    <div class="chip-list">
                      ${r.mid.map(item => renderChipHtml(item, state.selectedSet)).join('')}
                    </div>
                  </div>
                  <div class="zone-row">
                    <span class="zone-label">🌑 暗部／陰影色</span>
                    <div class="chip-list">
                      ${r.shadow.map(item => renderChipHtml(item, state.selectedSet)).join('')}
                    </div>
                  </div>
                </div>

                <ol class="recipe-steps-preview">
                  ${r.steps.slice(0, 2).map(s => `<li>${escapeHtml(s)}</li>`).join('')}
                </ol>

                <div class="recipe-footer">
                  <span style="font-size:0.78rem;color:var(--text-muted);">共 ${r.steps.length} 步揉壓順序</span>
                  <button type="button" class="btn-detail" data-open-recipe="${r.id}">查看完整揉壓步驟 →</button>
                </div>
              </div>
            </article>
          `;
        }).join('')}
      </div>
    `;
  }

  function bindResetButton() {
    const btn = document.getElementById('resetFiltersBtn');
    if (btn) {
      btn.addEventListener('click', () => {
        state.searchQuery = '';
        searchInput.value = '';
        searchClear.classList.remove('visible');
        state.selectedFamily = 'all';
        state.selectedRecipeCat = '全部主題';
        renderAll();
      });
    }
  }

  function togglePickColor(code) {
    const idx = state.pickedColors.indexOf(code);
    if (idx !== -1) {
      state.pickedColors.splice(idx, 1);
      renderAll();
      return;
    }
    if (state.pickedColors.length >= MAX_PICK_COLORS) {
      showToast(`最多只能勾選 ${MAX_PICK_COLORS} 個色票，請先取消其中一色`);
      return;
    }
    state.pickedColors.push(code);
    const c = COLOR_MAP[code];
    showToast(`已勾選 #${code} ${c ? c.zh : ''}（${state.pickedColors.length}/${MAX_PICK_COLORS}）`);
    renderAll();
  }

  function renderMixerTray() {
    if (!mixerTray) return;
    const count = state.pickedColors.length;
    if (count === 0) {
      mixerTray.hidden = true;
      document.body.classList.remove('has-mixer-tray');
      return;
    }

    mixerTray.hidden = false;
    document.body.classList.add('has-mixer-tray');
    trayCount.textContent = count;

    const slotsHtml = [];
    for (let i = 0; i < MAX_PICK_COLORS; i++) {
      const code = state.pickedColors[i];
      if (code && COLOR_MAP[code]) {
        const c = COLOR_MAP[code];
        slotsHtml.push(`
          <span class="tray-slot">
            <span class="tray-slot-dot" style="background-color: ${c.hex};"></span>
            <span>#${c.code} ${escapeHtml(c.zh)}</span>
            <button type="button" class="tray-slot-remove" data-remove-pick="${c.code}" aria-label="移除 ${c.code}">×</button>
          </span>
        `);
      } else {
        slotsHtml.push(`<span class="tray-slot empty">色票 ${i + 1}（可再選）</span>`);
      }
    }
    traySlots.innerHTML = slotsHtml.join('');

    const params = new URLSearchParams();
    params.set('colors', state.pickedColors.join(','));
    params.set('set', String(state.selectedSet));
    trayOpenLink.href = `mixer.html?${params.toString()}`;
  }

  function renderAll() {
    renderTabCounts();
    renderFilterBar();
    if (state.activeView === 'swatches') {
      renderSwatchGrid();
    } else {
      renderRecipeGrid();
    }
    renderMixerTray();
    updateMobileStatusChip();
  }

  // ================= 詳情彈窗（色票 / 配方） =================
  function openColorModal(code) {
    const c = COLOR_MAP[code];
    if (!c) return;

    modalHero.style.background = c.hex;
    modalTitle.textContent = `#${c.code} ${c.zh}`;
    modalSubtitle.textContent = `${c.en} · ${c.hex.toUpperCase()} · ${hexToRgbString(c.hex)}`;
    currentCopyText = `MUNGYO MOPV #${c.code} ${c.zh} (${c.en})`;
    modalCopyBtn.textContent = '複製色號與色名';

    const inCurrentSet = c.set <= state.selectedSet;
    const relatedRecipes = getRecipesUsingColor(c.code);

    const buildSuggestChips = (codes) => {
      if (!codes || codes.length === 0) {
        return `<span style="font-size:0.84rem;color:var(--text-muted);">此色已接近極亮／極暗端點，建議直接作為局部提亮或收深使用。</span>`;
      }
      return codes.map(targetCode => {
        const tc = COLOR_MAP[targetCode];
        if (!tc) return '';
        const missing = tc.set > state.selectedSet;
        return `
          <button type="button" class="color-chip ${missing ? 'missing' : ''}" data-open-color="${tc.code}">
            <span class="chip-dot" style="background-color: ${tc.hex};"></span>
            <span class="chip-code">${tc.code}</span>
            <span>${escapeHtml(tc.zh)}</span>
          </button>
        `;
      }).join('');
    };

    const blendingSteps = [
      c.tone === 'dark'
        ? `先薄鋪中間調或直接以 #${c.code} 輕鋪暗部輪廓，避免一次下筆過重吃滿紙紋。`
        : `先在紙面薄鋪一層 #${c.code} 建立底色，力道約 4–5 分即可。`,
      c.shadow.length > 0
        ? `於背光交界處輕疊建議暗部色（如 #${c.shadow[0]}），再由亮面往暗面畫小圈揉壓融合。`
        : `作為最深壓暗色，留到畫面最後局部點壓收邊，避免提早弄髒淺色區。`,
      c.highlight.length > 0
        ? `受光面疊上提亮色（如 #${c.highlight[0]}），保留些許厚塗肌理或以乾淨指腹輕推邊緣。`
        : `作為高光提亮色，可於最後階段直接厚塗點壓，呈現油性粉彩立體光澤。`
    ];

    modalBody.innerHTML = `
      <div class="meta-grid">
        <div class="meta-box">
          <div class="meta-k">所屬套組</div>
          <div class="meta-v">${c.set} 色起收錄 ${inCurrentSet ? '✓' : '（高於目前套組）'}</div>
        </div>
        <div class="meta-box">
          <div class="meta-k">色系分類</div>
          <div class="meta-v">${escapeHtml(getFamilyLabel(c.family))}</div>
        </div>
        <div class="meta-box">
          <div class="meta-k">冷暖屬性</div>
          <div class="meta-v">${TEMP_LABEL[c.temp]}</div>
        </div>
        <div class="meta-box">
          <div class="meta-k">明度定位</div>
          <div class="meta-v">${TONE_LABEL[c.tone]}</div>
        </div>
      </div>

      <div class="detail-section">
        <h4>💡 實戰調色與手感筆記</h4>
        <div class="tip-box">${escapeHtml(c.tip)}</div>
      </div>

      <div class="detail-section">
        <h4>☀️ 受光／提亮搭配推薦（點擊切換色票）</h4>
        <div class="chip-list">${buildSuggestChips(c.highlight)}</div>
      </div>

      <div class="detail-section">
        <h4>🌑 暗部／陰影搭配推薦（點擊切換色票）</h4>
        <div class="chip-list">${buildSuggestChips(c.shadow)}</div>
      </div>

      <div class="detail-section">
        <h4>✋ 建議疊色與揉壓順序</h4>
        <ol class="step-list">
          ${blendingSteps.map((st, idx) => `
            <li class="step-item">
              <span class="step-num">${idx + 1}</span>
              <span>${escapeHtml(st)}</span>
            </li>
          `).join('')}
        </ol>
      </div>

      <div class="detail-section">
        <h4>🎨 包含此色號的常見混色配方（${relatedRecipes.length}）</h4>
        ${relatedRecipes.length > 0 ? `
          <div class="related-recipes">
            ${relatedRecipes.map(r => `
              <button type="button" class="related-btn" data-open-recipe="${r.id}">
                <div>
                  <strong>${escapeHtml(r.title)}</strong><br />
                  <span>${escapeHtml(r.category)} · 建議 ${r.minSet} 色組</span>
                </div>
                <span style="color:var(--accent);font-weight:700;">查看配方 →</span>
              </button>
            `).join('')}
          </div>
        ` : `<p style="margin:0;font-size:0.86rem;color:var(--text-muted);">目前配方庫尚未直接收錄此單色，建議參考上方受光與暗部推薦色自由混搭！</p>`}
      </div>
    `;

    openModal();
  }

  function openRecipeModal(recipeId) {
    const r = MIXING_RECIPES.find(item => item.id === recipeId);
    if (!r) return;

    const allCodes = getRecipeAllCodes(r);
    const missing = getMissingCodesForRecipe(r, state.selectedSet);

    modalHero.style.background = r.gradient;
    modalTitle.textContent = r.title;
    modalSubtitle.textContent = `${r.category} · 建議套組：${r.minSet} 色起 · 共 ${allCodes.length} 支色號`;
    currentCopyText = `${r.title}（MOPV 色號：${allCodes.map(code => `#${code} ${COLOR_MAP[code].zh}`).join('、')}）`;
    modalCopyBtn.textContent = '複製配方色號清單';

    const renderZoneDetail = (items) => items.map(item => {
      const c = COLOR_MAP[item.code];
      if (!c) return '';
      const isMissing = c.set > state.selectedSet;
      return `
        <button type="button" class="color-chip ${isMissing ? 'missing' : ''}" data-open-color="${c.code}">
          <span class="chip-dot" style="background-color: ${c.hex};"></span>
          <span class="chip-code">${c.code}</span>
          <span>${escapeHtml(c.zh)}</span>
          <span style="color:var(--text-muted);font-weight:500;">· ${escapeHtml(item.role)}</span>
        </button>
      `;
    }).join('');

    let substituteHtml = '';
    if (missing.length > 0 && r.substitutes) {
      const itemsHtml = missing.map(code => {
        const c = COLOR_MAP[code];
        const sub = r.substitutes[code];
        if (!sub) return `<li><strong>#${code} ${escapeHtml(c.zh)}</strong>（屬 ${c.set} 色組）：可使用相近明度的同色系替代。</li>`;
        const fbCode = state.selectedSet === 48 ? sub.fallback48 : sub.fallback72;
        const fbColor = COLOR_MAP[fbCode];
        return `
          <li>
            <strong>#${code} ${escapeHtml(c.zh)}</strong> → 建議改用
            <strong>#${fbCode} ${fbColor ? escapeHtml(fbColor.zh) : ''}</strong>（${escapeHtml(sub.note)}）
          </li>
        `;
      }).join('');

      substituteHtml = `
        <div class="sub-box">
          <strong>🔄 目前選擇 ${state.selectedSet} 色組：以下色號提供替代方案</strong>
          <ul>${itemsHtml}</ul>
        </div>
      `;
    }

    modalBody.innerHTML = `
      <p style="margin:0;font-size:0.92rem;color:var(--text-secondary);">${escapeHtml(r.summary)}</p>

      ${substituteHtml}

      <div class="detail-section">
        <h4>☀️ 受光／提亮色（Highlight）</h4>
        <div class="chip-list">${renderZoneDetail(r.light)}</div>
      </div>

      <div class="detail-section">
        <h4>🎨 主色／中間調（Midtone）</h4>
        <div class="chip-list">${renderZoneDetail(r.mid)}</div>
      </div>

      <div class="detail-section">
        <h4>🌑 暗部／陰影色（Shadow）</h4>
        <div class="chip-list">${renderZoneDetail(r.shadow)}</div>
      </div>

      <div class="detail-section">
        <h4>✋ 揉壓與疊色順序提示</h4>
        <ol class="step-list">
          ${r.steps.map((step, i) => `
            <li class="step-item">
              <span class="step-num">${i + 1}</span>
              <span>${escapeHtml(step)}</span>
            </li>
          `).join('')}
        </ol>
      </div>
    `;

    openModal();
  }

  function openModal() {
    modalBackdrop.classList.add('open');
    document.body.style.overflow = 'hidden';
    modalBody.scrollTop = 0;
  }

  function closeModal() {
    modalBackdrop.classList.remove('open');
    document.body.style.overflow = '';
  }

  // ================= 事件監聽 =================
  setButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      const nextSet = Number(btn.dataset.set);
      if (state.selectedSet === nextSet) return;
      state.selectedSet = nextSet;
      setButtons.forEach(b => {
        const isActive = Number(b.dataset.set) === nextSet;
        b.classList.toggle('active', isActive);
        b.setAttribute('aria-checked', String(isActive));
      });
      renderAll();
      showToast(`已切換為 MUNGYO MOPV ${nextSet} 色組`);
    });
  });

  tabButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      const nextView = btn.dataset.view;
      if (state.activeView === nextView) return;
      state.activeView = nextView;
      tabButtons.forEach(b => {
        const isActive = b.dataset.view === nextView;
        b.classList.toggle('active', isActive);
        b.setAttribute('aria-selected', String(isActive));
      });
      renderAll();
    });
  });

  searchInput.addEventListener('input', e => {
    state.searchQuery = e.target.value;
    searchClear.classList.toggle('visible', state.searchQuery.length > 0);
    renderAll();
  });

  searchClear.addEventListener('click', () => {
    state.searchQuery = '';
    searchInput.value = '';
    searchClear.classList.remove('visible');
    searchInput.focus();
    renderAll();
  });

  filterPills.addEventListener('click', e => {
    const pill = e.target.closest('.filter-pill');
    if (!pill) return;
    if (pill.dataset.family) {
      state.selectedFamily = pill.dataset.family;
      renderAll();
    } else if (pill.dataset.rcat) {
      state.selectedRecipeCat = pill.dataset.rcat;
      renderAll();
    }
  });

  // 事件委派：點擊色票勾選、查看詳情或配方按鈕（含主畫面與彈窗內跨跳轉）
  function handleDelegatedClick(e) {
    const pickBtn = e.target.closest('[data-pick-color]');
    if (pickBtn) {
      e.stopPropagation();
      togglePickColor(Number(pickBtn.dataset.pickColor));
      return;
    }
    const colorBtn = e.target.closest('[data-open-color]');
    if (colorBtn) {
      openColorModal(Number(colorBtn.dataset.openColor));
      return;
    }
    const recipeBtn = e.target.closest('[data-open-recipe]');
    if (recipeBtn) {
      openRecipeModal(recipeBtn.dataset.openRecipe);
    }
  }

  contentArea.addEventListener('click', handleDelegatedClick);
  contentArea.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') {
      const card = e.target.closest('.swatch-card[data-open-color]');
      if (card && e.target === card) {
        e.preventDefault();
        openColorModal(Number(card.dataset.openColor));
      }
    }
  });
  modalBody.addEventListener('click', handleDelegatedClick);

  if (traySlots) {
    traySlots.addEventListener('click', e => {
      const rm = e.target.closest('[data-remove-pick]');
      if (rm) {
        togglePickColor(Number(rm.dataset.removePick));
      }
    });
  }

  if (trayClearBtn) {
    trayClearBtn.addEventListener('click', () => {
      state.pickedColors = [];
      renderAll();
      showToast('已清空調色勾選');
    });
  }

  modalCopyBtn.addEventListener('click', () => {
    if (currentCopyText) copyText(currentCopyText);
  });

  modalClose.addEventListener('click', closeModal);
  modalBackdrop.addEventListener('click', e => {
    if (e.target === modalBackdrop) closeModal();
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && modalBackdrop.classList.contains('open')) {
      closeModal();
    }
  });

  // 同步套組按鈕 UI（支援從 mixer.html 帶 ?set= 返回）
  setButtons.forEach(b => {
    const isActive = Number(b.dataset.set) === state.selectedSet;
    b.classList.toggle('active', isActive);
    b.setAttribute('aria-checked', String(isActive));
  });

  const appHeader = document.getElementById('appHeader');
  const headerToggleBtn = document.getElementById('headerToggleBtn');
  const mobileStatusChip = document.getElementById('mobileStatusChip');

  let ignoreAutoCollapseUntil = 0;
  let expandedAtScrollY = window.scrollY;

  function setMobileHeaderCollapsed(collapsed) {
    if (!appHeader || !headerToggleBtn) return;
    appHeader.classList.toggle('is-collapsed', collapsed);
    headerToggleBtn.setAttribute('aria-expanded', String(!collapsed));
    headerToggleBtn.textContent = collapsed ? '展開選單 ▾' : '收合 ▴';
    if (!collapsed) {
      // 剛展開時暫緩自動收合，避免 sticky header 撐開造成捲軸微調立刻觸發收合
      ignoreAutoCollapseUntil = Date.now() + 500;
      requestAnimationFrame(() => {
        expandedAtScrollY = window.scrollY;
      });
    }
  }

  function updateMobileStatusChip() {
    if (!mobileStatusChip) return;
    const viewText = state.activeView === 'swatches' ? '色票總覽' : '混色配方';
    const qText = state.searchQuery.trim() ? ` · 搜尋中` : '';
    mobileStatusChip.textContent = `${state.selectedSet}色 · ${viewText}${qText}`;
  }

  if (headerToggleBtn) {
    headerToggleBtn.addEventListener('click', () => {
      const nextCollapsed = !appHeader.classList.contains('is-collapsed');
      setMobileHeaderCollapsed(nextCollapsed);
    });
  }

  // 手機版展開後，若使用者明顯向下捲動超過 80px 才自動收合（輸入搜尋時不中斷）
  window.addEventListener('scroll', () => {
    if (Date.now() < ignoreAutoCollapseUntil) {
      expandedAtScrollY = window.scrollY;
      return;
    }
    const curY = window.scrollY;
    if (
      window.innerWidth <= 768 &&
      appHeader &&
      !appHeader.classList.contains('is-collapsed') &&
      document.activeElement !== searchInput &&
      curY - expandedAtScrollY > 80
    ) {
      setMobileHeaderCollapsed(true);
    }
  }, { passive: true });

  // 初始渲染
  initInAppBrowserNotice();
  renderAll();

  // ================= App 內建瀏覽器偵測與跳轉 =================
  function detectInAppBrowser() {
    const ua = navigator.userAgent || '';
    const params = new URLSearchParams(location.search);
    const preview = params.get('previewInApp');

    if (preview) {
      return { isInApp: true, appName: preview.toUpperCase(), isLine: preview.toLowerCase() === 'line' };
    }
    if (/\bLine\//i.test(ua)) return { isInApp: true, appName: 'LINE', isLine: true };
    if (/FBAN|FBAV|FB_IAB|FBIOS|FB4A/i.test(ua)) return { isInApp: true, appName: 'Facebook', isLine: false };
    if (/Instagram/i.test(ua)) return { isInApp: true, appName: 'Instagram', isLine: false };
    if (/Barcelona/i.test(ua)) return { isInApp: true, appName: 'Threads', isLine: false };
    if (/MicroMessenger/i.test(ua)) return { isInApp: true, appName: 'WeChat', isLine: false };
    if (/Messenger|Orca-Android/i.test(ua)) return { isInApp: true, appName: 'Messenger', isLine: false };
    if (/Twitter|X-App/i.test(ua)) return { isInApp: true, appName: 'X (Twitter)', isLine: false };
    if (/\bwv\b|; wv\)/i.test(ua) && /Android/i.test(ua)) return { isInApp: true, appName: 'App', isLine: false };
    return { isInApp: false, appName: '', isLine: false };
  }

  function buildExternalBrowserUrl(isLine) {
    const url = new URL(location.href);
    url.searchParams.delete('previewInApp');
    if (isLine) {
      url.searchParams.set('openExternalBrowser', '1');
    }
    return url.toString();
  }

  function openInDefaultBrowser(info) {
    const isHttp = location.protocol === 'http:' || location.protocol === 'https:';
    if (!isHttp) {
      showToast('目前為本機檔案模式，請部署至網址後即可自動跳轉外部瀏覽器');
      return;
    }

    const ua = navigator.userAgent || '';
    const isAndroid = /Android/i.test(ua);
    const isIOS = /iPhone|iPad|iPod/i.test(ua);
    const targetUrl = buildExternalBrowserUrl(info.isLine);

    if (info.isLine) {
      location.href = targetUrl;
      return;
    }

    if (isAndroid) {
      const scheme = location.protocol.replace(':', '');
      const cleanPath = targetUrl.replace(/^https?:\/\//i, '');
      const intentUrl = `intent://${cleanPath}#Intent;scheme=${scheme};package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(targetUrl)};end`;
      location.href = intentUrl;
      return;
    }

    if (isIOS) {
      copyText(targetUrl);
      showToast(`已複製網址！請點選 ${info.appName} 右下／右上角選單選擇「以預設瀏覽器開啟」`);
      return;
    }

    window.open(targetUrl, '_blank', 'noopener,noreferrer');
  }

  function initInAppBrowserNotice() {
    const info = detectInAppBrowser();
    if (!info.isInApp) return;

    const banner = document.getElementById('inAppBanner');
    const titleEl = document.getElementById('inAppTitle');
    const descEl = document.getElementById('inAppDesc');
    const openBtn = document.getElementById('inAppOpenBtn');
    const copyBtn = document.getElementById('inAppCopyBtn');
    const closeBtn = document.getElementById('inAppCloseBtn');
    if (!banner) return;

    const ua = navigator.userAgent || '';
    const isAndroid = /Android/i.test(ua);
    const isIOS = /iPhone|iPad|iPod/i.test(ua);
    const isHttp = location.protocol === 'http:' || location.protocol === 'https:';

    titleEl.textContent = `偵測到 ${info.appName} 內建瀏覽器`;
    if (isIOS && !info.isLine) {
      descEl.textContent = `iOS 系統限制自動跳轉，請點選 ${info.appName} 畫面右上／右下角「⋯」並選擇「在預設瀏覽器中開啟」，或複製網址貼至 Safari。`;
    } else {
      descEl.textContent = '建議改用系統預設瀏覽器（Safari／Chrome）開啟，操作與一鍵複製色號更順暢。';
    }

    // Android 非 LINE 內建瀏覽器（如 FB / IG）於 http(s) 環境下嘗試自動觸發一次 Intent 跳轉
    if (isHttp && isAndroid && !info.isLine && !sessionStorage.getItem('mopv_android_intent_tried')) {
      sessionStorage.setItem('mopv_android_intent_tried', '1');
      openInDefaultBrowser(info);
    }

    banner.hidden = false;

    openBtn.addEventListener('click', () => openInDefaultBrowser(info));
    copyBtn.addEventListener('click', () => copyText(buildExternalBrowserUrl(false)));
    closeBtn.addEventListener('click', () => {
      banner.hidden = true;
    });
  }
});
