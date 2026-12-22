const tabs = document.querySelectorAll('[data-tab]');
tabs.forEach((tab) => tab.addEventListener('click', () => tabs.forEach((t) => {
  t.setAttribute('aria-pressed', String(t === tab));
  document.getElementById(t.dataset.tab).hidden = t !== tab;
})));
