/* ==========================================================================
   BB成長記錄表 v1.0 — modules/mod-more.js（底部第 5 分頁：預留日後擴充區）
   目前保持純淨空白預留狀態，不設任何跳轉連結；日後新增大型獨立功能可直接掛載於此
   ========================================================================== */

let ctx = null;
let rootEl = null;

function render() {
  if (!rootEl || !ctx) return;
  const { el, clearEl } = ctx.utils;
  clearEl(rootEl);

  const panel = el('section', { class: 'tab-panel' }, [
    el('div', { class: 'more-reserved-card' }, [
      el('div', { class: 'more-reserved-icon', 'aria-hidden': 'true', text: '🧩' }),
      el('h2', { class: 'more-reserved-title', text: '更多功能（預留擴充區）' }),
      el('p', {
        class: 'more-reserved-desc',
        text: '此分頁已預留畀日後新增全新獨立模組（零影響現有快記、時間線、過往清單、圖表及成長檔案）。'
      })
    ])
  ]);

  rootEl.appendChild(panel);
}

export default {
  init(sharedCtx) {
    ctx = sharedCtx;
  },
  mount(container) {
    rootEl = container;
    render();
  },
  unmount() {
    rootEl = null;
  },
  onDataChange() {
    // No dynamic data dependency yet
  }
};