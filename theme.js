(() => {
  const storageKey = 'ocs-plus-color-theme';
  const order = ['system', 'light', 'dark'];
  const system = window.matchMedia('(prefers-color-scheme: dark)');
  const root = document.documentElement;
  let preference = 'system';
  if ('IntersectionObserver' in window) root.classList.add('js');
  if (new URLSearchParams(window.location.search).get('lang') === 'en') root.lang = 'en';

  const normalize = (value) => (value === 'light' || value === 'dark' ? value : 'system');

  try {
    preference = normalize(window.localStorage.getItem(storageKey));
  } catch {
    /* storage disabled: follow the system */
  }

  function apply() {
    const active = preference === 'system' ? (system.matches ? 'dark' : 'light') : preference;
    root.dataset.theme = active;
    root.dataset.themePref = preference;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = active === 'dark' ? '#0b0a12' : '#fbfaff';
    const button = document.querySelector('#theme-toggle');
    if (button) {
      const en = root.lang === 'en';
      const names = en
        ? { system: 'System', light: 'Light', dark: 'Dark' }
        : { system: '跟随系统', light: '浅色', dark: '深色' };
      const label = (en ? 'Theme: ' : '主题：') + names[preference];
      button.setAttribute('aria-label', label);
      button.title = label;
    }
  }

  apply();
  system.addEventListener('change', apply);
  window.addEventListener('storage', (event) => {
    if (event.key === storageKey || event.key === null) {
      preference = normalize(event.newValue);
      apply();
    }
  });

  window.ocsTheme = { apply };

  document.addEventListener('DOMContentLoaded', () => {
    const button = document.querySelector('#theme-toggle');
    if (!button) return;
    apply();
    button.addEventListener('click', () => {
      preference = order[(order.indexOf(preference) + 1) % order.length];
      try {
        if (preference === 'system') window.localStorage.removeItem(storageKey);
        else window.localStorage.setItem(storageKey, preference);
      } catch {
        /* ignore */
      }
      apply();
    });
  });
})();
