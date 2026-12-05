const pageUrl = new URL(window.location.href);
const english = pageUrl.searchParams.get('lang') === 'en';
const language = document.querySelector('#language');

if (english) {
  document.documentElement.lang = 'en';
  document.title = 'OCS Plus · Project Homepage';
  document.querySelector('meta[name="description"]').content =
    'OCS Plus adds configurable model queries, candidate answers, and manual review to OCS.';

  for (const element of document.querySelectorAll('[data-en]')) {
    element.textContent = element.dataset.en;
  }
  for (const element of document.querySelectorAll('[data-en-alt]')) {
    element.alt = element.dataset.enAlt;
  }
  for (const element of document.querySelectorAll('[data-en-label]')) {
    element.setAttribute('aria-label', element.dataset.enLabel);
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
const candidates = document.querySelector('#candidates');
const send = document.querySelector('#send-answer');
const reset = document.querySelector('#reset-example');
const state = document.querySelector('#demo-state');
const result = document.querySelector('#demo-result');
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
