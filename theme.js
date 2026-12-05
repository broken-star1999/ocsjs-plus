(() => {
  const storageKey = 'ocs-plus-color-theme';
  const system = window.matchMedia('(prefers-color-scheme: dark)');
  const themeColor = document.querySelector('meta[name="theme-color"]');
  const root = document.documentElement;
  let preference = 'system';
  let selector;

  function normalize(value) {
    return value === 'light' || value === 'dark' ? value : 'system';
  }

  try {
    preference = normalize(window.localStorage.getItem(storageKey));
  } catch {
    // The system preference also works when storage is disabled.
  }

  function applyTheme() {
    const systemTheme = system.matches ? 'dark' : 'light';
    const activeTheme = preference === 'system' ? systemTheme : preference;
    root.dataset.theme = activeTheme;
    themeColor.content = activeTheme === 'dark' ? '#17131f' : '#fcfbff';
    if (selector) selector.value = preference;
  }

  applyTheme();
  system.addEventListener('change', applyTheme);

  window.addEventListener('storage', (event) => {
    if (event.key === storageKey || event.key === null) {
      preference = normalize(event.newValue);
      applyTheme();
    }
  });

  document.addEventListener('DOMContentLoaded', () => {
    selector = document.querySelector('#theme');
    selector.value = preference;
    selector.closest('label').hidden = false;
    selector.addEventListener('change', () => {
      preference = normalize(selector.value);
      applyTheme();
      try {
        if (preference === 'system') window.localStorage.removeItem(storageKey);
        else window.localStorage.setItem(storageKey, preference);
      } catch {
        // A blocked storage write still leaves the current page in the selected theme.
      }
    });
  });
})();
