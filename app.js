const pageUrl = new URL(window.location.href);
const english = pageUrl.searchParams.get('lang') === 'en';
const language = document.querySelector('#language');

if (english) {
  document.documentElement.lang = 'en';
  for (const element of document.querySelectorAll('[data-en]')) {
    element.textContent = element.dataset.en;
  }
  for (const element of document.querySelectorAll('[data-en-alt]')) {
    element.alt = element.dataset.enAlt;
  }
  for (const element of document.querySelectorAll('[data-en-label]')) {
    element.setAttribute('aria-label', element.dataset.enLabel);
  }
  for (const element of document.querySelectorAll('[data-en-content]')) {
    element.content = element.dataset.enContent;
  }
  for (const link of document.querySelectorAll('a[data-local]')) {
    const destination = new URL(link.href);
    destination.searchParams.set('lang', 'en');
    link.href = destination;
  }

  pageUrl.searchParams.delete('lang');
  language.textContent = '简体中文';
  language.lang = 'zh-CN';
  language.hreflang = 'zh-CN';
} else {
  pageUrl.searchParams.set('lang', 'en');
}
language.href = pageUrl;

const form = document.querySelector('#review-form');
if (form) enableDemo(form);

const evidence = document.querySelector('#evidence');
if (evidence && window.location.hash === '#evidence') evidence.open = true;

for (const button of document.querySelectorAll('[data-copy]')) {
  const input = document.getElementById(button.dataset.copy);
  const status = button.closest('details').querySelector('output');
  button.hidden = false;
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(input.value);
      status.textContent = english ? 'Link copied.' : '已复制安装地址。';
    } catch {
      input.focus();
      input.select();
      status.textContent = english ? 'The link is selected. Copy it manually.' : '已选中地址，可以手动复制。';
    }
  });
}

function enableDemo(form) {
  const candidates = form.querySelector('#candidates');
  const send = form.querySelector('#send-answer');
  const reset = form.querySelector('#reset-example');
  const state = document.querySelector('#demo-state');
  const result = form.querySelector('#demo-result');
  const queued = state.textContent;
  const sent = english ? 'Sent in the demo' : '已模拟回传';

  candidates.disabled = false;
  form.addEventListener('change', () => {
    send.disabled = false;
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const selected = form.elements.candidate.value;
    if (!selected || candidates.disabled) return;

    candidates.disabled = true;
    send.disabled = true;
    reset.hidden = false;
    state.dataset.sent = 'true';
    state.textContent = sent;
    result.textContent = english
      ? `Demo handoff: sent candidate ${selected} to OCS after manual review.`
      : `演示结果：人工核对后，已将候选 ${selected} 回传给原版 OCS。`;
    reset.focus();
  });

  reset.addEventListener('click', () => {
    form.reset();
    candidates.disabled = false;
    send.disabled = true;
    reset.hidden = true;
    delete state.dataset.sent;
    state.textContent = queued;
    result.textContent = '';
    candidates.querySelector('input').focus();
  });
}
