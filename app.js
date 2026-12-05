(() => {
  const root = document.documentElement;
  const pageUrl = new URL(window.location.href);
  const english = pageUrl.searchParams.get('lang') === 'en';
  const t = (zh, en) => (english ? en : zh);

  /* ---------- i18n ---------- */
  const language = document.querySelector('#language');
  if (english) {
    root.lang = 'en';
    document.querySelectorAll('[data-en]').forEach((el) => { el.textContent = el.dataset.en; });
    document.querySelectorAll('[data-en-html]').forEach((el) => { el.innerHTML = el.dataset.enHtml; });
    document.querySelectorAll('[data-en-alt]').forEach((el) => { el.alt = el.dataset.enAlt; });
    document.querySelectorAll('[data-en-label]').forEach((el) => { el.setAttribute('aria-label', el.dataset.enLabel); });
    document.querySelectorAll('[data-en-content]').forEach((el) => { el.content = el.dataset.enContent; });
    document.querySelectorAll('a[data-local]').forEach((link) => {
      const url = new URL(link.href);
      url.searchParams.set('lang', 'en');
      link.href = url;
    });
    pageUrl.searchParams.delete('lang');
    if (language) {
      language.textContent = '中';
      language.lang = 'zh-CN';
      language.hreflang = 'zh-CN';
      language.title = '简体中文';
    }
  } else {
    pageUrl.searchParams.set('lang', 'en');
    if (language) language.title = 'English';
  }
  if (language) language.href = pageUrl;
  if (window.ocsTheme) window.ocsTheme.apply();

  /* ---------- header ---------- */
  const header = document.querySelector('.site-header');
  const onScroll = () => header && header.classList.toggle('scrolled', window.scrollY > 8);
  onScroll();
  window.addEventListener('scroll', onScroll, { passive: true });

  const menu = document.querySelector('#menu-toggle');
  const nav = document.querySelector('#nav');
  if (menu && nav) {
    const close = () => { nav.classList.remove('open'); menu.setAttribute('aria-expanded', 'false'); };
    menu.addEventListener('click', () => {
      const open = nav.classList.toggle('open');
      menu.setAttribute('aria-expanded', String(open));
    });
    nav.addEventListener('click', (e) => { if (e.target.closest('a')) close(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  }

  /* ---------- reveal on scroll ---------- */
  const pending = new Set(document.querySelectorAll('.reveal'));
  const sweep = () => {
    const limit = window.innerHeight - 24;
    pending.forEach((el) => {
      if (el.getBoundingClientRect().top < limit) { el.classList.add('in'); pending.delete(el); }
    });
  };
  let ticking = false;
  const onSweep = () => {
    if (ticking || !pending.size) return;
    ticking = true;
    requestAnimationFrame(() => { ticking = false; sweep(); });
  };
  sweep();
  window.addEventListener('scroll', onSweep, { passive: true });
  window.addEventListener('resize', onSweep);
  window.addEventListener('hashchange', () => setTimeout(sweep, 50));
  window.addEventListener('load', sweep);
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) { entry.target.classList.add('in'); pending.delete(entry.target); io.unobserve(entry.target); }
      });
    }, { threshold: 0 });
    pending.forEach((el) => io.observe(el));
  }
  document.querySelectorAll('.bento .reveal, .pipeline .stage, .editions .reveal, .steps-grid .reveal').forEach((el) => {
    const i = [...el.parentElement.children].indexOf(el);
    el.style.transitionDelay = `${Math.min(i * 50, 200)}ms`;
  });

  /* ---------- tabs ---------- */
  const tabs = [...document.querySelectorAll('[role="tab"]')];
  const select = (tab) => {
    tabs.forEach((other) => {
      const on = other === tab;
      other.setAttribute('aria-selected', String(on));
      other.tabIndex = on ? 0 : -1;
      document.getElementById(other.getAttribute('aria-controls')).hidden = !on;
    });
  };
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => select(tab));
    tab.addEventListener('keydown', (e) => {
      const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!d) return;
      const next = tabs[(i + d + tabs.length) % tabs.length];
      select(next);
      next.focus();
    });
  });

  /* ---------- copy install url ---------- */
  const copyStatus = document.querySelector('#copy-status');
  document.querySelectorAll('[data-copy]').forEach((button) => {
    const input = document.getElementById(button.dataset.copy);
    const label = button.textContent;
    button.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(input.value);
        button.textContent = t('已复制', 'Copied');
        button.classList.add('copied');
        if (copyStatus) copyStatus.textContent = t('已复制安装地址，粘贴到脚本管理器的「从 URL 安装」即可。', 'Link copied. Paste it into your userscript manager\u2019s “Install from URL”.');
        setTimeout(() => { button.textContent = label; button.classList.remove('copied'); }, 2000);
      } catch {
        input.focus();
        input.select();
        if (copyStatus) copyStatus.textContent = t('已选中地址，请手动复制。', 'The link is selected — copy it manually.');
      }
    });
  });

  /* ---------- demo ---------- */
  const form = document.querySelector('#review-form');
  if (form) {
    const candidates = form.querySelector('#candidates');
    const send = form.querySelector('#send-answer');
    const reset = form.querySelector('#reset-example');
    const state = document.querySelector('#demo-state');
    const result = form.querySelector('#demo-result');
    const waiting = state.textContent;
    candidates.disabled = false;
    form.addEventListener('change', () => { send.disabled = false; });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const picked = form.elements.candidate.value;
      if (!picked) return;
      candidates.disabled = true;
      send.disabled = true;
      reset.hidden = false;
      state.dataset.sent = '';
      state.textContent = t('已回传', 'Sent');
      result.textContent = picked === 'B'
        ? t('✓ 已将候选 B「len(s)」回传给 OCS 并填写。答对了！', '✓ Sent candidate B “len(s)” to OCS. Correct!')
        : t('已回传候选 C。其实 Python 字符串没有 size() 方法——这正是人工核对的意义。', 'Sent candidate C. Python strings have no size() method — that\u2019s why review matters.');
      result.style.color = picked === 'B' ? '' : 'var(--warn)';
      reset.focus();
    });
    reset.addEventListener('click', () => {
      form.reset();
      candidates.disabled = false;
      send.disabled = true;
      reset.hidden = true;
      delete state.dataset.sent;
      state.textContent = waiting;
      result.textContent = '';
      candidates.querySelector('input').focus();
    });
  }

  const evidence = document.querySelector('#evidence');
  if (evidence && window.location.hash === '#evidence') evidence.open = true;

  /* ---------- live repo info ---------- */
  const repo = 'broken-star1999/ocsjs-plus';
  const cacheKey = 'ocs-plus-repo-info';
  const fmt = (n) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));

  function render(info) {
    if (!info) return;
    if (typeof info.stars === 'number') {
      document.querySelectorAll('[data-stars]').forEach((el) => { el.textContent = fmt(info.stars); el.hidden = false; });
    }
    const release = document.querySelector('[data-release]');
    if (release && (info.integrated || info.companion)) {
      const parts = [];
      if (info.integrated) parts.push(t(`整合版 ${info.integrated}`, `Integrated ${info.integrated}`));
      if (info.companion) parts.push(t(`搭档版 ${info.companion}`, `Companion ${info.companion}`));
      release.textContent = parts.join(' · ');
    }
  }

  let cached = null;
  try { cached = JSON.parse(sessionStorage.getItem(cacheKey)); } catch { /* ignore */ }
  if (cached && Date.now() - cached.time < 30 * 60 * 1000) {
    render(cached);
  } else if (window.fetch) {
    const get = (path) => fetch(`https://api.github.com/repos/${repo}${path}`, { headers: { Accept: 'application/vnd.github+json' } })
      .then((r) => (r.ok ? r.json() : null)).catch(() => null);
    Promise.all([get(''), get('/releases?per_page=30')]).then(([meta, releases]) => {
      const info = { time: Date.now() };
      if (meta) info.stars = meta.stargazers_count;
      if (Array.isArray(releases)) {
        const stable = releases.filter((r) => !r.draft && !r.prerelease);
        const integrated = stable.find((r) => /^v\d/.test(r.tag_name));
        const companion = stable.find((r) => /^companion-v\d/.test(r.tag_name));
        if (integrated) info.integrated = integrated.tag_name;
        if (companion) info.companion = companion.tag_name.replace(/^companion-/, '');
      }
      render(info);
      try { sessionStorage.setItem(cacheKey, JSON.stringify(info)); } catch { /* ignore */ }
    });
  }
})();
