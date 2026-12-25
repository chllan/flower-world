'use strict';
(() => {
  const catalog = $('catalog');
  const toolPanel = $('garden-tools');
  const toggle = $('garden-tools-toggle');
  let mode = 'flower';
  function setTools(open) {
    toolPanel.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
  }
  // Preserve the original single toolbar row and the admin-only second row.
  toggle.onclick = () => setTools(toolPanel.hidden);
  document.addEventListener('flower-admin-updated', () => {
    if (adminToken) setTools(true);
  });
  function syncMode() {
    catalog.dataset.queryMode = mode;
    $('query-heading').textContent = mode === 'friend' ? '查詢好友' : '搜尋花名';
    $('query-caption').textContent = mode === 'friend' ? '看看好友收藏了哪些花' : '查找好友收藏的花';
    for (const button of document.querySelectorAll('[data-query]')) {
      button.setAttribute('aria-pressed', String(button.dataset.query === mode && view === 'catalog'));
    }
  }
  function setMode(next, scroll = true) {
    mode = next;
    show('catalog');
    // Only put the selected filter first; never silently erase current filters.
    syncMode();
    if (scroll) catalog.scrollIntoView({behavior:'smooth',block:'start'});
  }
  for (const button of document.querySelectorAll('[data-query]')) {
    button.onclick = () => setMode(button.dataset.query);
  }
  function refreshTotals() {
    const totals = new Map();
    for (const flower of flowers.values()) {
      const grade = flower.grade === '普品' ? '普通' : flower.grade;
      totals.set(grade,(totals.get(grade)||0)+1);
    }
    for (const button of document.querySelectorAll('[data-summary-grade]')) {
      const grade = button.dataset.summaryGrade;
      button.querySelector('strong').textContent = (totals.get(grade)||0).toLocaleString('zh-TW');
      button.setAttribute('aria-pressed',String($('catalog-grade').value===grade));
    }
  }
  for (const button of document.querySelectorAll('[data-summary-grade]')) {
    button.onclick = () => {
      const select = $('catalog-grade');
      select.value = select.value === button.dataset.summaryGrade ? '' : button.dataset.summaryGrade;
      select.dispatchEvent(new Event('change'));
      setMode(mode);
    };
  }
  document.addEventListener('flower-collection-updated',refreshTotals);
  document.addEventListener('flower-catalog-updated',syncMode);
  refreshTotals();
  syncMode();
})();
