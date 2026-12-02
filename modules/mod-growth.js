/* ==========================================================================
   BB成長記錄表 v1.1 — modules/mod-growth.js（成長檔案獨立模組）
   分頁順序（左至右）：🥣 加固 ｜ 🌟 發展 ｜ 💉 疫苗
   亮點升級：
   1. 針後 48 小時觀察提醒條常駐於分頁上方，預設停喺「加固」都絕唔會漏睇
   2. 還原 v0.9 獨立「疫苗接種詳情」彈窗（可改針名、月齡、日期時間、地點、48H反應、備註）
   3. 接種地點三合一：📍 自動定位填地址 ＋ 🗺️ 開 Google Maps ＋ 常用地點記憶標籤
   4. 香港兒童免疫接種計劃完整核對（0–18 個月＋小學小一/小五/小六摺疊區＋自費針快捷鍵）
   5. 所有疫苗、發展里程碑與加固試食均自動連動至 24H 時間線及過往清單
   ========================================================================== */

let ctx = null;
let rootEl = null;

const local = {
  subTab: 'solid', // 預設停於「加固」：'solid' | 'milestone' | 'vaccine'
  solidFilter: 'all', // 'all' | 'safe' | 'watch' | 'allergy'
  editingMilestoneId: '',
  schoolExpanded: false,
  solidForm: {
    foodName: '',
    texture: '',
    allergen: '',
    trialDays: 1,
    reaction: 'safe',
    date: '',
    time: '',
    note: ''
  }
};

const FOOD_ALLERGEN_HINTS = Object.freeze({
  '蛋黃': '雞蛋',
  '蛋白': '雞蛋',
  '三文魚': '魚類',
  '豆腐': '大豆',
  '蝦': '甲殼類/蝦蟹'
});

const DEFAULT_LOCATION_PRESETS = Object.freeze(['母嬰健康院', '兒科診所', '出生醫院']);

function el(tag, attrs, children) {
  return ctx.utils.el(tag, attrs, children);
}

function clear(node) {
  ctx.utils.clearEl(node);
}

function indexGrowthById(items) {
  const map = new Map();
  (Array.isArray(items) ? items : []).forEach((it) => {
    if (it && it.id) map.set(it.id, it);
  });
  return map;
}

function resetSolidForm() {
  const now = Date.now();
  local.solidForm = {
    foodName: '',
    texture: '',
    allergen: '',
    trialDays: 1,
    reaction: 'safe',
    date: ctx.utils.toLocalDateKey(now),
    time: ctx.utils.formatTimeHM(now),
    note: ''
  };
}

function combineDateTimeToMs(dateStr, timeStr, fallbackMs) {
  if (dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const dp = dateStr.split('-').map(Number);
    if (timeStr && /^\d{2}:\d{2}$/.test(timeStr)) {
      const tp = timeStr.split(':').map(Number);
      const ms = new Date(dp[0], dp[1] - 1, dp[2], tp[0], tp[1], 0, 0).getTime();
      if (Number.isFinite(ms)) return ms;
    }
    const midday = new Date(dp[0], dp[1] - 1, dp[2], 12, 0, 0, 0).getTime();
    if (Number.isFinite(midday)) return midday;
  }
  return fallbackMs;
}

function getSavedLocations(allGrowth) {
  const seen = new Set();
  const list = [];
  (Array.isArray(allGrowth) ? allGrowth : []).forEach((g) => {
    if (g && !g.deletedAt && g.kind === 'vaccine' && g.location && g.location.trim()) {
      const loc = g.location.trim();
      if (!seen.has(loc)) {
        seen.add(loc);
        list.push(loc);
      }
    }
  });
  DEFAULT_LOCATION_PRESETS.forEach((d) => {
    if (!seen.has(d)) {
      seen.add(d);
      list.push(d);
    }
  });
  return list.slice(0, 8);
}

function buildGoogleMapsUrl(locationText, coords) {
  const q = String(locationText || '').trim();
  if (q) {
    return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q);
  }
  if (coords && Number.isFinite(Number(coords.lat)) && Number.isFinite(Number(coords.lng))) {
    return 'https://www.google.com/maps/search/?api=1&query=' + coords.lat + ',' + coords.lng;
  }
  return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent('母嬰健康院 兒科診所');
}

async function resolveCurrentLocationName() {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    throw new Error('此瀏覽器或裝置不支援 GPS 定位');
  }
  const pos = await new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: true,
      timeout: 10000,
      maximumAge: 60000
    });
  });

  const lat = Math.round(pos.coords.latitude * 1000000) / 1000000;
  const lng = Math.round(pos.coords.longitude * 1000000) / 1000000;
  const coords = { lat, lng };

  // Reverse geocode via free no-key OpenStreetMap Nominatim (Hong Kong Traditional Chinese)
  try {
    const url = 'https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=' + lat + '&lon=' + lng + '&zoom=18&accept-language=zh-HK';
    const resp = await fetch(url, { headers: { Accept: 'application/json' } });
    if (resp.ok) {
      const data = await resp.json();
      const addr = data && data.address ? data.address : {};
      const poi = data.name || addr.amenity || addr.building || addr.hospital || addr.clinic || '';
      const area = addr.suburb || addr.quarter || addr.city_district || addr.district || '';
      const road = addr.road || '';
      const parts = [poi, road && road !== poi ? road : '', area && area !== poi ? area : ''].filter(Boolean);
      const label = parts.join(' ').trim();
      if (label) {
        return { label: label.slice(0, 80), coords };
      }
    }
  } catch (_) {
    // Offline or reverse-geocode timeout: still return GPS coords gracefully
  }

  return { label: '', coords };
}

/* ==========================================================================
   Restored v0.9 Vaccine Details Modal (with Rename + 3-in-1 Location + 48H Reaction)
   ========================================================================== */

function openVaccineDetailModal({ item = null, isNewCustom = false } = {}) {
  const { growth } = ctx.getState();
  const now = Date.now();
  const existing = item || {};

  let titleVal = existing.title || '';
  let stageVal = existing.stage || (isNewCustom ? '自訂／私家針劑' : '');
  let dateVal = existing.date || ctx.utils.toLocalDateKey(now);
  let timeVal = existing.time || ctx.utils.formatTimeHM(now);
  let locationVal = existing.location || '';
  let locationCoords = existing.locationCoords || null;
  let reaction48hVal = existing.reaction48h || '';
  let noteVal = existing.note || '';

  const errEl = el('p', { class: 'field-error', role: 'alert', hidden: true });
  const titleInput = el('input', {
    id: 'vac-modal-title',
    type: 'text',
    maxlength: '80',
    autocomplete: 'off',
    placeholder: '例：卡介苗 (BCG) / 六合一混合疫苗',
    value: titleVal,
    onInput: (e) => { titleVal = e.target.value; errEl.hidden = true; }
  });

  const stageInput = el('input', {
    id: 'vac-modal-stage',
    type: 'text',
    maxlength: '24',
    autocomplete: 'off',
    placeholder: '例：初生 / 2 個月 / 自費',
    value: stageVal,
    onInput: (e) => { stageVal = e.target.value; }
  });

  const datePicker = ctx.utils.createUnifiedDateInput({
    id: 'vac-modal-date',
    value: dateVal,
    ariaLabel: '完成／接種日期',
    onChange: (nextVal) => { dateVal = nextVal; }
  });

  const timeInput = el('input', {
    id: 'vac-modal-time',
    type: 'time',
    value: timeVal,
    onChange: (e) => { timeVal = e.target.value; }
  });

  const locationInput = el('input', {
    id: 'vac-modal-location',
    type: 'text',
    maxlength: '80',
    autocomplete: 'off',
    placeholder: '例：母嬰健康院 / 兒科診所',
    value: locationVal,
    onInput: (e) => { locationVal = e.target.value; }
  });

  const geoBtn = el('button', {
    type: 'button',
    class: 'btn-mini btn-accent',
    text: '📍 自動定位',
    onClick: async () => {
      geoBtn.disabled = true;
      geoBtn.textContent = '📍 定位中…';
      try {
        const res = await resolveCurrentLocationName();
        locationCoords = res.coords;
        if (res.label) {
          locationVal = res.label;
          locationInput.value = res.label;
          ctx.toast('📍 已填入目前位置（可自行微調為診所名）');
        } else {
          ctx.toast('📍 已記低 GPS 座標，可按「🗺️ 開 Google Maps」查看診所名稱');
        }
      } catch (err) {
        const msg = err && err.code === 1
          ? '未允許位置權限，請改為手動輸入或按 Google Maps 查看'
          : (err && err.message ? err.message : '定位失敗，請手動輸入地點');
        ctx.toast(msg);
      } finally {
        geoBtn.disabled = false;
        geoBtn.textContent = '📍 自動定位';
      }
    }
  });

  const mapsBtn = el('button', {
    type: 'button',
    class: 'btn-mini',
    text: '🗺️ 開 Google Maps',
    onClick: () => {
      const url = buildGoogleMapsUrl(locationInput.value, locationCoords);
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  });

  const savedLocs = getSavedLocations(growth);
  const locationChips = el('div', { class: 'preset-chips', role: 'group', 'aria-label': '常用接種地點快捷鍵' },
    savedLocs.map((loc) => el('button', {
      type: 'button',
      class: 'preset-chip',
      text: loc,
      onClick: () => {
        locationVal = loc;
        locationInput.value = loc;
      }
    }))
  );

  const reactionInput = el('input', {
    id: 'vac-modal-reaction48h',
    type: 'text',
    maxlength: '160',
    autocomplete: 'off',
    placeholder: '例：針口微紅、低燒 37.6°C、精神好',
    value: reaction48hVal,
    onInput: (e) => { reaction48hVal = e.target.value; }
  });

  const noteInput = el('input', {
    id: 'vac-modal-note',
    type: 'text',
    maxlength: '160',
    autocomplete: 'off',
    placeholder: '補充記錄',
    value: noteVal,
    onInput: (e) => { noteVal = e.target.value; }
  });

  const privatePresetSection = isNewCustom
    ? el('div', { class: 'sub-block-stack' }, [
        el('span', { class: 'helper-text', text: '常見私家／建議自費疫苗（一撳填入名稱）：' }),
        el('div', { class: 'preset-chips', role: 'group', 'aria-label': '常見自費疫苗快捷鍵' },
          ctx.utils.HK_PRIVATE_VACCINE_PRESETS.map((pName) => el('button', {
            type: 'button',
            class: 'preset-chip',
            text: pName,
            onClick: () => {
              titleVal = pName;
              titleInput.value = pName;
              errEl.hidden = true;
            }
          }))
        )
      ])
    : null;

  const formEl = el('form', {
    class: 'more-form',
    novalidate: 'novalidate',
    onSubmit: async (e) => {
      e.preventDefault();
      errEl.hidden = true;
      const cleanTitle = titleVal.trim();
      if (!cleanTitle) {
        errEl.textContent = '請輸入疫苗名稱';
        errEl.hidden = false;
        titleInput.focus();
        return;
      }
      const ts = Date.now();
      const targetId = existing.id || ('vac_custom_' + ctx.utils.generateId('v').slice(0, 8));
      await ctx.saveGrowthItem({
        id: targetId,
        kind: 'vaccine',
        stage: stageVal.trim() || (isNewCustom ? '自訂／私家針劑' : '其他'),
        title: cleanTitle,
        status: 'done',
        done: true,
        date: dateVal || ctx.utils.toLocalDateKey(ts),
        time: timeVal || ctx.utils.formatTimeHM(ts),
        location: locationVal.trim(),
        locationCoords,
        reaction48h: reaction48hVal.trim(),
        vaccinatedAt: combineDateTimeToMs(dateVal, timeVal, ts),
        isCustom: Boolean(isNewCustom || existing.isCustom),
        note: noteVal.trim(),
        updatedAt: ts,
        deletedAt: null
      }, isNewCustom ? '💉 已新增疫苗並同步至時間線及過往清單' : '✅ 已儲存疫苗接種詳情並同步至時間線');
      ctx.closeDynamicModal();
    }
  }, [
    privatePresetSection,

    el('div', { class: 'form-field' }, [
      el('label', { for: 'vac-modal-title', text: '名稱' }),
      titleInput
    ]),

    el('div', { class: 'modal-grid-2' }, [
      el('div', { class: 'form-field' }, [
        el('label', { for: 'vac-modal-stage', text: '月齡階段' }),
        stageInput
      ]),
      el('div', { class: 'form-field' }, [
        el('label', { for: 'vac-modal-date', text: '完成／接種日期' }),
        datePicker
      ])
    ]),

    el('div', { class: 'form-field' }, [
      el('label', { for: 'vac-modal-time', text: '接種時間（選填，用於 24H 時間線顯示）' }),
      timeInput
    ]),

    el('div', { class: 'form-field' }, [
      el('label', { for: 'vac-modal-location', text: '接種地點（選填）' }),
      locationInput,
      el('div', { class: 'location-tools-row' }, [geoBtn, mapsBtn]),
      locationChips
    ]),

    el('div', { class: 'form-field' }, [
      el('label', { for: 'vac-modal-reaction48h', text: '針後 48 小時反應（選填）' }),
      reactionInput
    ]),

    el('div', { class: 'form-field' }, [
      el('label', { for: 'vac-modal-note', text: '備註（選填）' }),
      noteInput
    ]),

    errEl,

    el('div', { class: 'modal-footer' }, [
      (!isNewCustom && existing.isCustom) ? el('button', {
        type: 'button',
        class: 'btn-danger',
        text: '刪除',
        onClick: async () => {
          const yes = await ctx.openConfirmModal({
            title: '刪除此自訂疫苗？',
            desc: '刪除「' + existing.title + '」將會同步從 24H 時間線及過往清單移除。',
            okText: '刪除',
            cancelText: '保留'
          });
          if (!yes) return;
          await ctx.saveGrowthItem({
            ...existing,
            kind: 'vaccine',
            isCustom: true,
            updatedAt: Date.now(),
            deletedAt: Date.now()
          }, '已刪除自訂疫苗');
          ctx.closeDynamicModal();
        }
      }) : null,
      el('button', {
        type: 'button',
        class: 'btn-secondary',
        text: '取消',
        onClick: () => ctx.closeDynamicModal()
      }),
      el('button', {
        type: 'submit',
        class: 'btn-primary',
        text: '儲存'
      })
    ])
  ]);

  ctx.openDynamicModal({
    title: isNewCustom ? '＋ 新增私家／自訂疫苗' : '疫苗接種詳情',
    content: formEl,
    focusEl: titleInput
  });
}

/* ==========================================================================
   Sub-Tab 1 (預設): 完整版加固試食與食物敏感測試
   ========================================================================== */

function renderSolidTab(panel, allGrowth) {
  const f = local.solidForm;
  if (!f.date) {
    f.date = ctx.utils.toLocalDateKey(Date.now());
    f.time = ctx.utils.formatTimeHM(Date.now());
  }

  const allActiveSolids = allGrowth.filter((g) => !g.deletedAt && g.kind === 'solid');
  const safeCount = allActiveSolids.filter((s) => s.reaction === 'safe').length;
  const watchCount = allActiveSolids.filter((s) => s.reaction === 'watch').length;
  const allergyCount = allActiveSolids.filter((s) => s.reaction === 'allergy').length;

  panel.appendChild(el('div', { class: 'solid-summary-grid', 'aria-label': '加固試食進度摘要' }, [
    el('div', { class: 'stat-item' }, [
      el('span', { class: 'stat-label', text: '已試食材' }),
      el('strong', { class: 'stat-value', text: allActiveSolids.length + ' 種' })
    ]),
    el('div', { class: 'stat-item' }, [
      el('span', { class: 'stat-label', text: '安全無敏' }),
      el('strong', { class: 'stat-value stat-diaper', text: String(safeCount) })
    ]),
    el('div', { class: 'stat-item' }, [
      el('span', { class: 'stat-label', text: '觀察中' }),
      el('strong', { class: 'stat-value stat-milk', text: String(watchCount) })
    ]),
    el('div', { class: 'stat-item' }, [
      el('span', { class: 'stat-label', text: '致敏異常' }),
      el('strong', { class: 'stat-value stat-danger', text: String(allergyCount) })
    ])
  ]));

  const foodInput = el('input', {
    id: 'solid-food-input',
    type: 'text',
    maxlength: '40',
    autocomplete: 'off',
    placeholder: '點上方常見食材或自行輸入（例：白米糊、蛋黃）',
    value: f.foodName,
    onInput: (e) => { f.foodName = e.target.value; }
  });

  const textureInput = el('input', {
    id: 'solid-texture-input',
    type: 'text',
    maxlength: '30',
    autocomplete: 'off',
    placeholder: '點上方標籤或自填（例：糊狀/蓉狀、2 匙）',
    value: f.texture,
    onInput: (e) => { f.texture = e.target.value; }
  });

  const reactionSelect = el('select', {
    id: 'solid-reaction-select',
    onChange: (e) => { f.reaction = e.target.value; }
  }, [
    el('option', { value: 'safe', text: '✅ 安全無敏' }),
    el('option', { value: 'watch', text: '🕒 觀察中（建議連試 3 日）' }),
    el('option', { value: 'allergy', text: '🚨 敏感異常（紅疹／嘔吐／肚瀉）' })
  ]);
  reactionSelect.value = f.reaction;

  const solidDatePicker = ctx.utils.createUnifiedDateInput({
    id: 'solid-date-input',
    value: f.date,
    ariaLabel: '試食日期',
    onChange: (nextVal) => { f.date = nextVal; }
  });

  panel.appendChild(el('form', {
    class: 'card-block',
    onSubmit: async (e) => {
      e.preventDefault();
      const name = f.foodName.trim();
      if (!name) return ctx.toast('請輸入或點選試食食材名稱');
      const now = Date.now();
      await ctx.saveGrowthItem({
        id: 'solid_' + ctx.utils.generateId('s').slice(0, 8),
        kind: 'solid',
        title: name,
        foodName: name,
        texture: f.texture.trim(),
        allergen: f.allergen.trim(),
        trialDays: Number(f.trialDays) || 1,
        reaction: f.reaction,
        status: ctx.utils.SOLID_REACTIONS[f.reaction] || '安全無敏',
        date: f.date || ctx.utils.toLocalDateKey(now),
        time: f.time || ctx.utils.formatTimeHM(now),
        note: f.note.trim(),
        updatedAt: now,
        deletedAt: null
      }, '🥣 已記錄加固試食「' + name + '」並同步至時間線及清單');
      resetSolidForm();
      render();
    }
  }, [
    el('span', { class: 'field-label', text: '🥣 新增加固試食／食物敏感測試' }),

    el('div', { class: 'sub-block-stack' }, [
      el('span', { class: 'helper-text', text: '常見初期食材（一撳填入，自動提示常見致敏原）：' }),
      el('div', { class: 'preset-chips', role: 'group', 'aria-label': '常見加固食材快捷鍵' },
        ctx.utils.SOLID_FOOD_PRESETS.map((preset) => el('button', {
          type: 'button',
          class: 'preset-chip',
          'aria-pressed': String(f.foodName === preset),
          text: preset,
          onClick: () => {
            f.foodName = preset;
            if (FOOD_ALLERGEN_HINTS[preset]) {
              f.allergen = FOOD_ALLERGEN_HINTS[preset];
            }
            render();
          }
        }))
      )
    ]),

    el('div', { class: 'form-field' }, [
      el('label', { for: 'solid-food-input', text: '食材名稱' }),
      foodInput
    ]),

    el('div', { class: 'sub-block-stack' }, [
      el('span', { class: 'helper-text', text: '質地與份量（可多選組合）：' }),
      el('div', { class: 'preset-chips', role: 'group', 'aria-label': '質地與份量標籤' },
        ctx.utils.SOLID_TEXTURES.map((tx) => {
          const active = f.texture.includes(tx);
          return el('button', {
            type: 'button',
            class: 'preset-chip',
            'aria-pressed': String(active),
            text: tx,
            onClick: () => {
              const parts = f.texture ? f.texture.split('・').map((x) => x.trim()).filter(Boolean) : [];
              const idx = parts.indexOf(tx);
              if (idx >= 0) parts.splice(idx, 1);
              else parts.push(tx);
              f.texture = parts.join('・').slice(0, 30);
              render();
            }
          });
        })
      ),
      el('div', { class: 'form-field' }, [
        el('label', { for: 'solid-texture-input', text: '質地／份量（選填）' }),
        textureInput
      ])
    ]),

    el('div', { class: 'sub-block-stack' }, [
      el('span', { class: 'helper-text', text: '主要致敏原標記（選填，方便覆診對照）：' }),
      el('div', { class: 'preset-chips', role: 'group', 'aria-label': '常見食物致敏原' },
        ctx.utils.SOLID_ALLERGENS.map((al) => el('button', {
          type: 'button',
          class: 'preset-chip chip-allergen',
          'aria-pressed': String(f.allergen === al),
          text: al,
          onClick: () => {
            f.allergen = f.allergen === al ? '' : al;
            render();
          }
        }))
      )
    ]),

    el('div', { class: 'modal-grid-2' }, [
      el('div', { class: 'form-field' }, [
        el('label', { text: '試食第幾日（3 日敏感測試）' }),
        el('div', { class: 'trial-day-row', role: 'group', 'aria-label': '試食日數' }, [
          [1, '第1日'],
          [2, '第2日'],
          [3, '第3日'],
          [4, '3日+']
        ].map(([dNum, lbl]) => el('button', {
          type: 'button',
          class: 'preset-chip',
          'aria-pressed': String(f.trialDays === dNum),
          text: lbl,
          onClick: () => { f.trialDays = dNum; render(); }
        })))
      ]),
      el('div', { class: 'form-field' }, [
        el('label', { for: 'solid-reaction-select', text: 'BB 反應狀態' }),
        reactionSelect
      ])
    ]),

    el('div', { class: 'modal-grid-datetime' }, [
      el('div', { class: 'form-field' }, [
        el('label', { for: 'solid-time-input', text: '試食時間（同步至 24H 時間線）' }),
        el('input', {
          id: 'solid-time-input',
          type: 'time',
          value: f.time,
          onChange: (e) => { f.time = e.target.value; }
        })
      ]),
      el('div', { class: 'form-field' }, [
        el('label', { for: 'solid-date-input', text: '試食日期' }),
        solidDatePicker
      ])
    ]),

    el('div', { class: 'form-field' }, [
      el('label', { for: 'solid-note-input', text: '反應／喜好備註（選填）' }),
      el('input', {
        id: 'solid-note-input',
        type: 'text',
        maxlength: '160',
        autocomplete: 'off',
        placeholder: '例：好鍾意食、食完冇出紅點、便便正常…',
        value: f.note,
        onInput: (e) => { f.note = e.target.value; }
      })
    ]),

    el('button', { type: 'submit', class: 'btn-primary-save btn-theme-sleep-stop', text: '✅ 儲存試食並同步至時間線與清單' })
  ]));

  panel.appendChild(el('div', { class: 'solid-filter-row', role: 'group', 'aria-label': '篩選試食反應' }, [
    ['all', '全部 (' + allActiveSolids.length + ')'],
    ['safe', '✅ 安全 (' + safeCount + ')'],
    ['watch', '🕒 觀察 (' + watchCount + ')'],
    ['allergy', '🚨 致敏 (' + allergyCount + ')']
  ].map(([k, lbl]) => el('button', {
    type: 'button',
    class: 'solid-filter-pill',
    'aria-pressed': String(local.solidFilter === k),
    text: lbl,
    onClick: () => { local.solidFilter = k; render(); }
  }))));

  const solids = allActiveSolids
    .filter((g) => local.solidFilter === 'all' || g.reaction === local.solidFilter)
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

  const listWrap = el('div', { class: 'growth-section-list' });
  if (solids.length === 0) {
    listWrap.appendChild(el('div', { class: 'empty-state', text: '此篩選暫未有加固試食記錄。' }));
  } else {
    solids.forEach((s) => {
      const nextMap = { safe: 'watch', watch: 'allergy', allergy: 'safe' };
      const rowCls = 'growth-item-row' + (s.reaction === 'allergy' ? ' is-allergy' : (s.reaction === 'safe' ? ' is-done' : ''));
      const dayBadge = s.trialDays >= 4 ? '3日+穩定' : ('第' + (s.trialDays || 1) + '日');
      const dateLabel = s.date ? ctx.utils.formatDateChineseWithWeekday(s.date) : '';

      const tagsRow = el('div', { class: 'growth-tags-row' }, [
        el('span', { class: 'record-badge', text: dayBadge }),
        s.texture ? el('span', { class: 'record-badge', text: s.texture }) : null,
        s.allergen ? el('span', { class: 'record-badge badge-allergen', text: '⚠️ ' + s.allergen }) : null
      ]);

      listWrap.appendChild(el('div', { class: rowCls }, [
        el('div', { class: 'growth-item-left' }, [
          el('div', { class: 'growth-item-info' }, [
            el('span', { class: 'growth-item-title', text: (s.foodName || s.title) + ' — ' + (ctx.utils.SOLID_REACTIONS[s.reaction] || '安全無敏') }),
            tagsRow,
            el('span', {
              class: 'growth-item-sub',
              text: [dateLabel, s.time].filter(Boolean).join(' ') + (s.note ? ' · ' + s.note : '')
            })
          ])
        ]),
        el('div', { class: 'growth-item-actions' }, [
          el('button', {
            type: 'button',
            class: 'btn-row-action',
            'aria-label': '增加試食日數',
            text: '+1日',
            onClick: async () => {
              const nextDay = Math.min(14, (Number(s.trialDays) || 1) + 1);
              await ctx.saveGrowthItem({
                ...s,
                trialDays: nextDay,
                updatedAt: Date.now()
              }, '已更新試食至第 ' + nextDay + ' 日');
            }
          }),
          el('button', {
            type: 'button',
            class: 'btn-row-action',
            text: '轉狀態',
            onClick: async () => {
              const nextR = nextMap[s.reaction] || 'safe';
              await ctx.saveGrowthItem({
                ...s,
                reaction: nextR,
                status: ctx.utils.SOLID_REACTIONS[nextR],
                updatedAt: Date.now()
              }, '已更新狀態：' + ctx.utils.SOLID_REACTIONS[nextR]);
            }
          }),
          el('button', {
            type: 'button',
            class: 'btn-row-action btn-row-delete',
            text: '刪除',
            onClick: async () => {
              const yes = await ctx.openConfirmModal({
                title: '刪除此試食記錄？',
                desc: '刪除「' + (s.foodName || s.title) + '」將會同步從 24H 時間線及過往清單移除。',
                okText: '刪除',
                cancelText: '保留'
              });
              if (yes) {
                await ctx.saveGrowthItem({ ...s, deletedAt: Date.now(), updatedAt: Date.now() }, '已刪除試食記錄');
              }
            }
          })
        ])
      ]));
    });
  }
  panel.appendChild(listWrap);
}

/* ==========================================================================
   Sub-Tab 2: 衞生署 0–3 歲發展里程碑
   ========================================================================== */

function renderMilestoneTab(panel, growthMap) {
  const stageMap = new Map();
  ctx.utils.HK_MILESTONES_PRESETS.forEach((m) => {
    if (!stageMap.has(m.stage)) stageMap.set(m.stage, []);
    const saved = growthMap.get(m.id);
    stageMap.get(m.stage).push({
      id: m.id,
      stage: m.stage,
      title: m.title,
      done: Boolean(saved && saved.done && !saved.deletedAt),
      date: saved && !saved.deletedAt ? (saved.date || '') : '',
      time: saved && !saved.deletedAt ? (saved.time || '') : '',
      note: saved && !saved.deletedAt ? (saved.note || '') : ''
    });
  });

  const listWrap = el('div', { class: 'growth-section-list' });
  stageMap.forEach((items, stageName) => {
    const doneCount = items.filter((x) => x.done).length;
    const card = el('div', { class: 'growth-stage-card' }, [
      el('div', { class: 'growth-stage-head' }, [
        el('h3', { text: '🌟 ' + stageName + ' 發展里程碑' }),
        el('span', {
          class: 'growth-stage-badge' + (doneCount === items.length ? ' done' : ''),
          text: doneCount + ' / ' + items.length
        })
      ])
    ]);

    items.forEach((it) => {
      const isEditing = local.editingMilestoneId === it.id;
      const doneDateText = it.done && it.date
        ? ('達成日期：' + ctx.utils.formatDateChineseWithWeekday(it.date) + (it.time ? ' ' + it.time : ''))
        : '參考衞生署 0–3 歲兒童發展指引';

      card.appendChild(el('div', { class: 'growth-item-row' + (it.done ? ' is-done' : '') }, [
        el('div', { class: 'growth-item-left' }, [
          el('button', {
            type: 'button',
            class: 'growth-check-btn',
            'aria-label': (it.done ? '取消達成：' : '標記達成：') + it.title,
            text: it.done ? '✓' : '',
            onClick: async () => {
              const now = Date.now();
              const nextDone = !it.done;
              await ctx.saveGrowthItem({
                id: it.id,
                kind: 'milestone',
                stage: it.stage,
                title: it.title,
                status: nextDone ? 'done' : 'pending',
                done: nextDone,
                date: nextDone ? (it.date || ctx.utils.toLocalDateKey(now)) : '',
                time: nextDone ? (it.time || ctx.utils.formatTimeHM(now)) : '',
                note: it.note,
                updatedAt: now,
                deletedAt: null
              }, nextDone ? '🌟 恭喜 BB 達成里程碑（已同步至時間線及清單）！' : '已取消達成標記');
            }
          }),
          el('div', { class: 'growth-item-info' }, [
            el('span', { class: 'growth-item-title', text: it.title }),
            el('span', {
              class: 'growth-item-sub',
              text: doneDateText + (it.note ? ' · ' + it.note : '')
            })
          ])
        ]),
        el('div', { class: 'growth-item-actions' }, [
          el('button', {
            type: 'button',
            class: 'btn-row-action',
            text: isEditing ? '收起' : '日期',
            onClick: () => {
              local.editingMilestoneId = isEditing ? '' : it.id;
              render();
            }
          })
        ])
      ]));

      if (isEditing) {
        const now = Date.now();
        let mDate = it.date || ctx.utils.toLocalDateKey(now);
        let mTime = it.time || ctx.utils.formatTimeHM(now);
        let mNote = it.note || '';
        const mDatePicker = ctx.utils.createUnifiedDateInput({
          value: mDate,
          ariaLabel: '達成日期',
          onChange: (nextVal) => { mDate = nextVal; }
        });
        card.appendChild(el('form', {
          class: 'card-block',
          onSubmit: async (e) => {
            e.preventDefault();
            await ctx.saveGrowthItem({
              id: it.id,
              kind: 'milestone',
              stage: it.stage,
              title: it.title,
              status: 'done',
              done: true,
              date: mDate,
              time: mTime,
              note: mNote,
              updatedAt: Date.now(),
              deletedAt: null
            }, '🌟 已儲存里程碑日期並同步至時間線與清單');
            local.editingMilestoneId = '';
          }
        }, [
          el('div', { class: 'modal-grid-datetime' }, [
            el('div', { class: 'form-field' }, [
              el('label', { text: '時間' }),
              el('input', { type: 'time', value: mTime, onChange: (e) => { mTime = e.target.value; } })
            ]),
            el('div', { class: 'form-field' }, [
              el('label', { text: '達成日期' }),
              mDatePicker
            ])
          ]),
          el('div', { class: 'form-field' }, [
            el('label', { text: '記錄備註（選填）' }),
            el('input', { type: 'text', maxlength: '160', placeholder: '例：今日喺地墊第一次自己轉身！', value: mNote, onInput: (e) => { mNote = e.target.value; } })
          ]),
          el('div', { class: 'modal-footer' }, [
            el('button', { type: 'submit', class: 'btn-primary', text: '儲存並同步時間線' })
          ])
        ]));
      }
    });

    listWrap.appendChild(card);
  });

  panel.appendChild(listWrap);
}

/* ==========================================================================
   Sub-Tab 3: 香港兒童免疫接種計劃（0–18 個月＋小學摺疊區＋還原 v0.9 詳情彈窗）
   ========================================================================== */

function buildVaccineRow(it) {
  const dateTimeText = it.done && it.date
    ? ('已接種：' + ctx.utils.formatDateChineseWithWeekday(it.date) + (it.time ? ' ' + it.time : ''))
    : it.defaultNote;

  const extraLines = [];
  if (it.location) extraLines.push('📍 ' + it.location);
  if (it.reaction48h) extraLines.push('🌡️ 反應：' + it.reaction48h);
  if (it.note) extraLines.push(it.note);

  return el('div', { class: 'growth-item-row' + (it.done ? ' is-done' : '') }, [
    el('div', { class: 'growth-item-left' }, [
      el('button', {
        type: 'button',
        class: 'growth-check-btn',
        'aria-label': (it.done ? '取消已接種：' : '標記已接種：') + it.title,
        text: it.done ? '✓' : '',
        onClick: async () => {
          const now = Date.now();
          const nextDone = !it.done;
          const useDate = nextDone ? (it.date || ctx.utils.toLocalDateKey(now)) : '';
          const useTime = nextDone ? (it.time || ctx.utils.formatTimeHM(now)) : '';
          await ctx.saveGrowthItem({
            id: it.id,
            kind: 'vaccine',
            stage: it.stage,
            title: it.title,
            status: nextDone ? 'done' : 'pending',
            done: nextDone,
            date: useDate,
            time: useTime,
            location: it.location || '',
            locationCoords: it.locationCoords || null,
            reaction48h: it.reaction48h || '',
            vaccinatedAt: nextDone ? combineDateTimeToMs(useDate, useTime, now) : null,
            isCustom: it.isCustom,
            note: it.note || '',
            updatedAt: now,
            deletedAt: null
          }, nextDone ? '💉 已記錄接種並同步至時間線及清單' : '已取消接種標記');
        }
      }),
      el('div', { class: 'growth-item-info' }, [
        el('span', { class: 'growth-item-title', text: it.title }),
        el('span', { class: 'growth-item-sub', text: dateTimeText }),
        extraLines.length > 0
          ? el('span', { class: 'growth-item-sub', text: extraLines.join(' · ') })
          : null
      ])
    ]),
    el('div', { class: 'growth-item-actions' }, [
      (it.location || it.locationCoords) ? el('button', {
        type: 'button',
        class: 'btn-row-action',
        'aria-label': '於 Google Maps 開啟接種地點',
        text: '🗺️',
        onClick: () => window.open(buildGoogleMapsUrl(it.location, it.locationCoords), '_blank', 'noopener,noreferrer')
      }) : null,
      el('button', {
        type: 'button',
        class: 'btn-row-action',
        text: '詳情',
        onClick: () => openVaccineDetailModal({ item: it, isNewCustom: false })
      })
    ])
  ]);
}

function renderVaccineTab(panel, growthMap, allGrowth) {
  const customVacs = allGrowth.filter((g) => !g.deletedAt && g.kind === 'vaccine' && g.isCustom);
  const infantStageMap = new Map();
  const schoolStageMap = new Map();
  let schoolTotal = 0;
  let schoolDone = 0;

  ctx.utils.HK_VACCINE_SCHEDULE.forEach((preset) => {
    const saved = growthMap.get(preset.id);
    const isAliveSaved = saved && !saved.deletedAt;
    const item = {
      id: preset.id,
      stage: (isAliveSaved && saved.stage) ? saved.stage : preset.stage,
      title: (isAliveSaved && saved.title) ? saved.title : preset.title,
      defaultNote: preset.note,
      done: Boolean(isAliveSaved && saved.done),
      date: isAliveSaved ? (saved.date || '') : '',
      time: isAliveSaved ? (saved.time || '') : '',
      location: isAliveSaved ? (saved.location || '') : '',
      locationCoords: isAliveSaved ? (saved.locationCoords || null) : null,
      reaction48h: isAliveSaved ? (saved.reaction48h || '') : '',
      note: isAliveSaved ? (saved.note || '') : '',
      isCustom: false
    };

    const targetMap = preset.group === 'school' ? schoolStageMap : infantStageMap;
    if (preset.group === 'school') {
      schoolTotal += 1;
      if (item.done) schoolDone += 1;
    }
    if (!targetMap.has(item.stage)) targetMap.set(item.stage, []);
    targetMap.get(item.stage).push(item);
  });

  if (customVacs.length > 0) {
    customVacs.forEach((c) => {
      const stageName = c.stage || '自訂／私家針劑';
      if (!infantStageMap.has(stageName)) infantStageMap.set(stageName, []);
      infantStageMap.get(stageName).push({
        id: c.id,
        stage: stageName,
        title: c.title,
        defaultNote: '自費／自訂疫苗',
        done: Boolean(c.done),
        date: c.date || '',
        time: c.time || '',
        location: c.location || '',
        locationCoords: c.locationCoords || null,
        reaction48h: c.reaction48h || '',
        note: c.note || '',
        isCustom: true
      });
    });
  }

  // Top action bar: Add private/custom vaccine via the restored modal
  panel.appendChild(el('div', { class: 'card-block' }, [
    el('div', { class: 'amount-header' }, [
      el('span', { class: 'field-label', text: '💉 香港兒童免疫接種計劃（0–18 個月）' }),
      el('button', {
        type: 'button',
        class: 'btn-mini btn-solid-accent',
        text: '＋ 新增自費／自訂針',
        onClick: () => openVaccineDetailModal({ isNewCustom: true })
      })
    ]),
    el('p', {
      class: 'helper-text',
      text: '按「詳情」可改針名（如轉打六合一）、記低診所地點／Google Maps 及 48 小時針後反應；儲存即自動同步 24H 時間線及過往清單。'
    })
  ]));

  const listWrap = el('div', { class: 'growth-section-list' });

  infantStageMap.forEach((items, stageName) => {
    const doneCount = items.filter((x) => x.done).length;
    const card = el('div', { class: 'growth-stage-card' }, [
      el('div', { class: 'growth-stage-head' }, [
        el('h3', { text: '💉 ' + stageName }),
        el('span', {
          class: 'growth-stage-badge' + (doneCount === items.length && items.length > 0 ? ' done' : ''),
          text: doneCount + ' / ' + items.length
        })
      ])
    ]);
    items.forEach((it) => card.appendChild(buildVaccineRow(it)));
    listWrap.appendChild(card);
  });

  // Collapsible Primary School Vaccine Section (P1, P5, P6)
  if (schoolStageMap.size > 0) {
    const schoolDetails = el('details', { class: 'school-vaccine-details' });
    schoolDetails.open = local.schoolExpanded;
    schoolDetails.addEventListener('toggle', () => {
      local.schoolExpanded = schoolDetails.open;
    });

    schoolDetails.appendChild(el('summary', { class: 'school-vaccine-summary' }, [
      el('span', { text: '🏫 小學階段免疫接種（小一・小五・小六）' }),
      el('span', {
        class: 'growth-stage-badge' + (schoolDone === schoolTotal ? ' done' : ''),
        text: schoolDone + ' / ' + schoolTotal
      })
    ]));

    const schoolInner = el('div', { class: 'growth-section-list school-vaccine-body' });
    schoolStageMap.forEach((items, stageName) => {
      const doneCount = items.filter((x) => x.done).length;
      const card = el('div', { class: 'growth-stage-card' }, [
        el('div', { class: 'growth-stage-head' }, [
          el('h3', { text: '🏫 ' + stageName }),
          el('span', {
            class: 'growth-stage-badge' + (doneCount === items.length ? ' done' : ''),
            text: doneCount + ' / ' + items.length
          })
        ])
      ]);
      items.forEach((it) => card.appendChild(buildVaccineRow(it)));
      schoolInner.appendChild(card);
    });
    schoolDetails.appendChild(schoolInner);
    listWrap.appendChild(schoolDetails);
  }

  panel.appendChild(listWrap);
}

/* ==========================================================================
   Main Module Render & Lifecycle
   ========================================================================== */

function render() {
  if (!rootEl || !ctx) return;
  clear(rootEl);

  const { growth } = ctx.getState();
  const growthMap = indexGrowthById(growth);
  const panel = el('section', { class: 'tab-panel' });

  // Top Back Bar
  panel.appendChild(el('div', { class: 'growth-top-bar' }, [
    el('button', {
      type: 'button',
      class: 'btn-mini',
      text: '← 返回快記',
      onClick: () => ctx.switchTab('record', { mode: 'more' })
    }),
    el('div', { class: 'growth-top-title' }, [
      el('strong', { text: '🌱 成長檔案' }),
      el('span', { text: '自動連動時間線及過往清單' })
    ])
  ]));

  // 48-hour post-vaccine reminder banner placed ABOVE the 3 sub-tabs so it's never missed
  const alerts48h = ctx.utils.getRecentVaccine48hAlerts(growth, Date.now());
  if (alerts48h.length > 0) {
    const names = alerts48h.map((a) => a.title + '（尚餘約 ' + a.hoursLeft + ' 小時觀察期）').join('；');
    panel.appendChild(el('div', {
      class: 'growth-alert-48h',
      role: 'status',
      text: '🌡️ 針後 48 小時觀察提醒：' + names + '。請留意針口及體溫，有需要可去「快記 → 體溫生長」記錄。'
    }));
  }

  // Sub-tabs ordered left-to-right: 加固 -> 發展 -> 疫苗
  panel.appendChild(el('div', { class: 'growth-tabs', role: 'tablist', 'aria-label': '成長檔案分類' }, [
    ['solid', '🥣 加固'],
    ['milestone', '🌟 發展'],
    ['vaccine', '💉 疫苗']
  ].map(([k, lbl]) => el('button', {
    type: 'button',
    class: 'growth-tab-btn',
    role: 'tab',
    'aria-selected': String(local.subTab === k),
    text: lbl,
    onClick: () => { local.subTab = k; local.editingMilestoneId = ''; render(); }
  }))));

  if (local.subTab === 'solid') renderSolidTab(panel, growth);
  else if (local.subTab === 'milestone') renderMilestoneTab(panel, growthMap);
  else renderVaccineTab(panel, growthMap, growth);

  rootEl.appendChild(panel);
}

export default {
  init(sharedCtx) {
    ctx = sharedCtx;
    resetSolidForm();
  },
  mount(container, opts = {}) {
    rootEl = container;
    if (opts && opts.subTab && ['solid', 'milestone', 'vaccine'].includes(opts.subTab)) {
      local.subTab = opts.subTab;
    } else {
      local.subTab = 'solid';
    }
    if (!local.solidForm.date) resetSolidForm();
    render();
  },
  unmount() {
    rootEl = null;
  },
  onDataChange() {
    render();
  }
};