// Resolve display preferences before the first paint. No network requests.
(() => {
  const key = 'ocs-plus-color-theme';
  const query = matchMedia('(prefers-color-scheme: dark)');
  const html = document.documentElement;
  const params = new URLSearchParams(location.search);
  html.lang = params.get('lang') === 'en' ? 'en' : 'zh-CN';
  let preference;
  try {
    preference = localStorage.getItem(key);
  } catch {}
  function apply(value) {
    preference = ['light', 'dark'].includes(value) ? value : 'system';
    const isDark = preference === 'dark' || (preference === 'system' && query.matches);
    html.dataset.theme = isDark ? 'dark' : 'light';
    html.dataset.themePref = preference;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = isDark ? '#0d1027' : '#fff9f3';
    window.dispatchEvent(new Event('ocs-theme'));
  }
  apply(preference || 'dark');
  query.addEventListener('change', () => apply(preference));
  window.addEventListener('storage', (e) => {
    if (e.key === key) apply(e.newValue);
  });
  window.ocsTheme = (value) => {
    apply(value);
    try {
      localStorage.setItem(key, preference);
    } catch {}
  };
})();
