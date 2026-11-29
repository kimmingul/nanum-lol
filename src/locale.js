const locale = new URLSearchParams(location.search).get('lang') === 'ko' ? 'ko' : 'en';
const t = (ko, en) => locale === 'ko' ? ko : en;

document.documentElement.lang = locale;
if (locale === 'en') {
  for (const attribute of ['text', 'title', 'aria-label', 'placeholder']) {
    const marker = `data-i18n-${attribute}`;
    for (const node of document.querySelectorAll(`[${marker}]`)) {
      const text = node.getAttribute(marker);
      if (attribute === 'text') node.textContent = text;
      else node.setAttribute(attribute, text);
    }
  }
}
