// The mirror and the public domain share this file. Installation URLs never
// come from the network, a URL parameter, or user-provided text.
(() => {
  'use strict';
  const root = document.documentElement;
  const $ = (selector) => document.querySelector(selector);
  const all = (selector) => [...document.querySelectorAll(selector)];
  const english = root.lang === 'en';
  const t = (zh, en) => (english ? en : zh);
  const production = 'https://ocs.brokenstar.cn.eu.org';
  const github = 'https://github.com/broken-star1999/ocsjs-plus';
  const mirror = 'https://broken-star1999.github.io/ocsjs-plus/';
  const isMirror = location.hostname === 'broken-star1999.github.io';
  const language = $('#language');
  function languageLink() {
    const dest = new URL(location.href);
    if (english) dest.searchParams.delete('lang');
    else dest.searchParams.set('lang', 'en');
    language.href = dest.href;
  }
  if (english) {
    all('[data-en]').forEach((el) => {
      el.textContent = el.dataset.en;
    });
    all('[data-en-label]:not(#motion)').forEach((el) => el.setAttribute('aria-label', el.dataset.enLabel));
    all('[data-en-content]').forEach((el) => {
      el.content = el.dataset.enContent;
    });
    all('a[data-local]').forEach((a) => {
      if (a.getAttribute('href').startsWith('#')) return;
      const dest = new URL(a.href);
      dest.searchParams.set('lang', 'en');
      a.href = dest.href;
    });
    language.textContent = '中';
    language.lang = language.hreflang = 'zh-CN';
  }
  language.title = t('English', '简体中文');
  language.setAttribute('aria-label', language.textContent + ' ' + language.title);
  languageLink();
  window.addEventListener('hashchange', languageLink);
  const other = $('#other-site');
  if (isMirror) other.querySelector('span').textContent = t('访问加速站点', 'Accelerated site');
  const otherBase = isMirror ? production + '/' : mirror;
  function updateOther() {
    const dest = new URL(document.body.dataset.page === 'install' ? 'install.html' : '', otherBase);
    if (english) dest.searchParams.set('lang', 'en');
    if (location.search.includes('edition=companion')) dest.searchParams.set('edition', 'companion');
    if (/^#[a-z-]+$/.test(location.hash)) dest.hash = location.hash;
    other.href = dest.href;
  }
  updateOther();
  window.addEventListener('hashchange', updateOther);
  const header = $('.masthead'),
    nav = $('#nav'),
    menu = $('#menu-toggle');
  function toggleMenu(open) {
    menu.setAttribute('aria-expanded', String(open));
    nav.classList.toggle('open', open);
  }
  menu.addEventListener('click', (e) => {
    const open = !nav.classList.contains('open');
    toggleMenu(open);
    if (open && e.detail === 0) nav.querySelector('a').focus();
  });
  nav.addEventListener('click', () => toggleMenu(false));
  document.addEventListener('click', (e) => {
    if (!menu.contains(e.target)) toggleMenu(false);
  });
  document.addEventListener('focusin', (e) => {
    if (!header.contains(e.target)) toggleMenu(false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && nav.classList.contains('open')) {
      toggleMenu(false);
      menu.focus();
    }
  });
  matchMedia('(max-width: 740px)').addEventListener('change', () => toggleMenu(false));
  const home = document.body.dataset.page === 'home';
  const sections = home ? all('#nav a[href^="#"]').map((a) => [a, $(a.hash)]) : [];
  let current;
  function updateScroll() {
    header.classList.toggle('scrolled', window.scrollY > 18);
    if (!home) return;
    const active = sections
      .filter(([, s]) => s && s.getBoundingClientRect().top < Math.max(133, innerHeight * 0.32))
      .pop()?.[0];
    if (active !== current) {
      sections.forEach(([a]) => a.removeAttribute('aria-current'));
      active?.setAttribute('aria-current', 'location');
      current = active;
    }
  }
  window.addEventListener('scroll', updateScroll, { passive: true });
  window.addEventListener('resize', updateScroll);
  updateScroll();

  const theme = $('#theme-toggle'),
    system = $('#system-colors');
  function syncTheme() {
    const label =
      root.dataset.theme === 'dark'
        ? t('切换到晨光主题', 'Use dawn theme')
        : t('切换到暮色主题', 'Use dusk theme');
    theme.setAttribute('aria-label', label);
    theme.title = label;
    system.classList.toggle('system-mode', root.dataset.themePref === 'system');
    system.setAttribute('aria-pressed', String(root.dataset.themePref === 'system'));
  }
  theme.addEventListener('click', () => window.ocsTheme(root.dataset.theme === 'dark' ? 'light' : 'dark'));
  system.addEventListener('click', () =>
    window.ocsTheme(root.dataset.themePref === 'system' ? root.dataset.theme : 'system')
  );
  window.addEventListener('ocs-theme', syncTheme);
  syncTheme();

  const installs = {
    integrated: { file: 'ocs.user.js', tag: 'v', original: github + '/releases/latest/download/ocs.user.js' },
    companion: {
      file: 'ocs-plus-companion.user.js',
      tag: 'companion-v',
      original:
        'https://raw.githubusercontent.com/broken-star1999/ocsjs-plus/companion-dist/ocs-plus-companion.user.js',
    },
  };
  const installUrl = (id) =>
    isMirror ? installs[id].original : production + '/download/' + installs[id].file;
  for (const a of all('[data-install]')) {
    const id = a.dataset.install;
    a.href = installUrl(id);
    const box = $('#' + id + '-url');
    if (box) {
      box.value = a.href;
      box.addEventListener('click', () => box.select());
      // Older engines need explicit rows when the card wraps or a hidden guide tab opens.
      if (!CSS.supports('field-sizing', 'content')) {
        let width = 0;
        new ResizeObserver(() => {
          if (!box.clientWidth || width === box.clientWidth) return;
          width = box.clientWidth;
          const style = getComputedStyle(box);
          const padding = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
          box.rows = 2;
          box.rows = Math.max(2, Math.ceil((box.scrollHeight - padding) / parseFloat(style.lineHeight)));
        }).observe(box);
      }
    }
  }
  if (isMirror) {
    for (const a of all('[data-backup]')) {
      a.href = production + '/download/' + installs[a.dataset.backup].file;
      a.querySelector('span').textContent = t('加速下载', 'CDN download');
    }
  }
  const versionPattern = /^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/;
  const versionNumber = (v) => v.split('.').reduce((a, n) => a * 1000000n + BigInt(n), 0n);
  async function syncVersions() {
    if (!all('[data-version]').length || isMirror || location.protocol === 'file:') return;
    try {
      const response = await fetch('/api/releases.json', {
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal: AbortSignal.timeout(5500),
      });
      if (!response.ok) return;
      const data = await response.json();
      for (const a of all('[data-version]')) {
        const id = a.dataset.version,
          version = data?.[id]?.version;
        if (typeof version !== 'string' || !versionPattern.test(version)) continue;
        if (versionNumber(version) < versionNumber(a.textContent.slice(1))) continue;
        a.textContent = 'v' + version;
        a.setAttribute('aria-label', a.textContent + t(' 版本说明', ' release notes'));
        a.href = github + '/releases/tag/' + installs[id].tag + version;
      }
    } catch {
      /* Embedded stable versions and direct links remain usable offline. */
    }
  }
  syncVersions();
  const status = $('#status'),
    dialog = $('#copy-dialog'),
    input = dialog.querySelector('input');
  let toastTimer;
  for (const button of all('[data-copy]')) {
    button.addEventListener('click', async () => {
      const target = installUrl(button.dataset.copy);
      try {
        await navigator.clipboard.writeText(target);
        clearTimeout(toastTimer);
        all('.copied').forEach((el) => el.classList.remove('copied'));
        button.classList.add('copied');
        status.textContent = t('已复制安装地址', 'Installation URL copied');
        status.hidden = false;
        toastTimer = setTimeout(() => {
          status.hidden = true;
          button.classList.remove('copied');
        }, 2300);
      } catch {
        input.value = target;
        dialog.showModal();
        input.focus();
        input.select();
      }
    });
  }
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close();
  });
  const tabs = all('[data-edition]');
  if (tabs.length) {
    const special = ['#upgrade', '#import', '#guide-companion', '#companion-url'];
    function select(id, commit = false) {
      for (const tab of tabs) {
        const chosen = tab.dataset.edition === id;
        tab.setAttribute('aria-selected', String(chosen));
        tab.tabIndex = chosen ? 0 : -1;
        $('#guide-' + tab.dataset.edition).hidden = !chosen;
      }
      if (commit) {
        const url = new URL(location.href);
        url.searchParams.set('edition', id);
        if (special.includes(url.hash) || ['#integrated-url', '#guide-integrated'].includes(url.hash))
          url.hash = 'editions';
        if (url.href !== location.href) history.pushState(null, '', url);
      }
      languageLink();
      updateOther();
    }
    function fromUrl() {
      const requested = new URLSearchParams(location.search).get('edition');
      const isCompanion =
        special.includes(location.hash) ||
        (requested === 'companion' && !['#integrated-url', '#guide-integrated'].includes(location.hash));
      select(isCompanion ? 'companion' : 'integrated');
      if (special.includes(location.hash))
        requestAnimationFrame(() =>
          document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: 'instant' })
        );
    }
    tabs.forEach((tab, i) => {
      tab.addEventListener('click', () => select(tab.dataset.edition, true));
      tab.addEventListener('keydown', (e) => {
        const n = {
          ArrowRight: (i + 1) % tabs.length,
          ArrowLeft: (i + tabs.length - 1) % tabs.length,
          Home: 0,
          End: tabs.length - 1,
        }[e.key];
        if (!Number.isInteger(n)) return;
        e.preventDefault();
        tabs[n].focus();
        select(tabs[n].dataset.edition, true);
      });
    });
    window.addEventListener('popstate', fromUrl);
    window.addEventListener('hashchange', fromUrl);
    fromUrl();
  }

  // This demonstration is local, uses fixed examples and sends nothing to an AI.
  if (!home) return;
  const examples = [
    [
      t('十进制的 10，写成二进制是多少？', 'Which binary number equals decimal 10?'),
      ['1010', '1001', '1100', '1011'],
      [0, 0, 1, 0],
    ],
    [
      t('以下哪一种是样式表语言？', 'Which is a style sheet language?'),
      ['HTML', 'CSS', 'JSON', 'XML'],
      [1, 0, 1, 0],
    ],
    [t('一小时有多少秒？', 'How many seconds are in an hour?'), ['60', '600', '3600', '6000'], [2, 2, 2, 2]],
    [
      t('在 RGB 颜色模型中，B 代表哪种颜色？', 'What does B stand for in RGB?'),
      [t('红色', 'Red'), t('绿色', 'Green'), t('黑色', 'Black'), t('蓝色', 'Blue')],
      [2, 3, 3, 3],
    ],
  ];
  const choices = $('#choices'),
    votes = $('#votes'),
    slider = $('#threshold'),
    result = $('#vote-result'),
    undo = $('#undo');
  let index = 0,
    manual = -1;
  const letters = 'ABCD';
  const node = (tag, label, cls) => {
    const el = document.createElement(tag);
    el.textContent = label;
    if (cls) el.className = cls;
    return el;
  };
  function updateVote() {
    const [, options, answers] = examples[index];
    const count = options.map((_, n) => answers.filter((value) => value === n).length);
    const size = Math.max(...count),
      majority = count.indexOf(size);
    const percent = (size / answers.length) * 100,
      limit = Number(slider.value);
    const tied = count.filter((value) => value === size).length > 1;
    const pass = !tied && percent >= limit;
    const picked = manual >= 0 ? manual : pass ? majority : -1;
    $('#amount').value = limit + '%';
    [...choices.children].forEach((button, i) => button.setAttribute('aria-pressed', String(i === picked)));
    result.className = 'vote-result' + (manual >= 0 ? ' manual' : pass ? ' accepted' : '');
    const line = node('div', '');
    const explanation = tied
      ? t('票数相同，需要核对', 'Tie. Review the options.')
      : pass
        ? t('达到门槛，采用 ' + letters[majority], 'Threshold met. Use ' + letters[majority] + '.')
        : t('未达门槛，需要核对', 'Below the threshold. Review the options.');
    const note =
      manual >= 0
        ? t('可撤销，恢复按一致率判断。', 'Undo to restore the voting rule.')
        : tied
          ? t('平票时不会自动选择，请点击上方选项。', 'Choose an option above to break the tie.')
          : t(
              size + ' 个候选选择了 ' + letters[majority] + '。点击选项可手动改选。',
              size + ' of 4 votes for ' + letters[majority] + '. Select an option to override.'
            );
    line.append(
      node('strong', manual >= 0 ? t('你选择了 ', 'You chose ') + letters[manual] : explanation),
      node('span', note)
    );
    result.replaceChildren(node('b', percent + '%', 'result-percent'), line);
    undo.hidden = manual < 0;
  }
  function renderVote() {
    const [question, options, answers] = examples[index];
    $('#question').textContent = question;
    choices.replaceChildren();
    votes.replaceChildren();
    options.forEach((caption, i) => {
      const option = node('button', caption, 'option');
      option.type = 'button';
      option.dataset.choice = letters[i];
      option.setAttribute('aria-label', letters[i] + ' ' + caption);
      option.append($('.copy .i-check').cloneNode(true));
      option.addEventListener('click', () => {
        manual = i;
        updateVote();
      });
      choices.append(option);
    });
    const maxVotes = Math.max(...options.map((_, i) => answers.filter((answer) => answer === i).length));
    answers.forEach((answer, i) => {
      const minor = answers.filter((n) => n === answer).length < maxVotes;
      const candidate = node('div', '', 'candidate' + (minor ? ' minority' : ''));
      const robot = node('i', '');
      robot.setAttribute('aria-hidden', 'true');
      candidate.append(robot, node('span', t('模型 ', 'Model ') + (i + 1)), node('b', letters[answer]));
      votes.append(candidate);
    });
    window.dispatchEvent(new CustomEvent('ocs-vote', { detail: answers }));
    updateVote();
  }
  slider.addEventListener('input', updateVote);
  $('#next').addEventListener('click', () => {
    index = (index + 1) % examples.length;
    manual = -1;
    renderVote();
  });
  undo.addEventListener('click', () => {
    const previous = manual;
    manual = -1;
    updateVote();
    choices.children[previous]?.focus({ preventScroll: true });
  });
  undo.querySelector('span').textContent = t('撤销选择', 'Undo');
  renderVote();
})();
