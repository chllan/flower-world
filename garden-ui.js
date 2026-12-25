'use strict';
(() => {
  const catalog = $('catalog');
  const toolPanel = $('garden-tools');
  const toggle = $('garden-tools-toggle');
  let previousFriend = '';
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
    const mode = catalogQueryMode;
    catalog.dataset.queryMode = mode;
    catalog.querySelector('.flower-search').hidden = mode !== 'flower';
    catalog.querySelector('.friend-filter').hidden = mode !== 'friend';
    $('query-heading').textContent = mode === 'friend' ? '找好友' : '搜花名';
    $('query-caption').textContent = mode === 'friend' ? '查看好友的收藏' : '查看擁有者';
    for (const button of document.querySelectorAll('[data-query]')) {
      button.setAttribute('aria-pressed', String(button.dataset.query === mode && view === 'catalog'));
    }
  }
  function setMode(next, scroll = true) {
    if (next === 'flower' && catalogQueryMode === 'friend') {
      previousFriend = filter.value;
      filter.value = '';
    } else if (next === 'friend' && catalogQueryMode === 'flower' && friends.includes(previousFriend)
      && key(friendFilterSearch.value) === key(previousFriend)) {
      filter.value = previousFriend;
    }
    catalogQueryMode = next;
    show('catalog');
    syncMode();
    refreshFriendFilter();
    updateFilter();
    // Both searches retain their own values but never filter the other page.
    if (scroll) window.scrollTo({top:0, behavior:'smooth'});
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
      setMode(catalogQueryMode);
    };
  }
  document.addEventListener('flower-collection-updated',refreshTotals);
  document.addEventListener('flower-catalog-updated',syncMode);
  document.addEventListener('flower-query-mode-updated',syncMode);
  refreshTotals();
  syncMode();
})();
