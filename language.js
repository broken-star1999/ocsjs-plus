const currentUrl = new URL(window.location.href);
const languageLink = document.querySelector('#language');

function setLanguage(useEnglish) {
  document.documentElement.lang = useEnglish ? 'en' : 'zh-CN';
  document.title = useEnglish ? 'OCS Plus · Project Homepage' : 'OCS Plus · 开源项目主页';

  for (const element of document.querySelectorAll('[data-en]')) {
    element.dataset.zh ??= element.textContent;
    element.textContent = useEnglish ? element.dataset.en : element.dataset.zh;
  }

  for (const [attribute, key] of [['alt', 'Alt'], ['aria-label', 'Label']]) {
    for (const element of document.querySelectorAll(`[data-en-${key.toLowerCase()}]`)) {
      element.dataset[`zh${key}`] ??= element.getAttribute(attribute);
      element.setAttribute(attribute, element.dataset[`${useEnglish ? 'en' : 'zh'}${key}`]);
    }
  }

  const nextUrl = new URL(window.location.href);
  nextUrl.hash = '';
  if (useEnglish) {
    nextUrl.searchParams.delete('lang');
  } else {
    nextUrl.searchParams.set('lang', 'en');
  }
  languageLink.href = nextUrl;
  languageLink.textContent = useEnglish ? '简体中文' : 'English';
  languageLink.lang = useEnglish ? 'zh-CN' : 'en';
  languageLink.hreflang = languageLink.lang;
}

setLanguage(currentUrl.searchParams.get('lang') === 'en');
