let language = 'en';

function configureLocale(systemLanguage) {
  language = /^ko(?:[-_]|$)/i.test(systemLanguage ?? '') ? 'ko' : 'en';
}

const locale = () => language;
const riotLocale = () => language === 'ko' ? 'ko_KR' : 'en_US';
const t = (ko, en) => language === 'ko' ? ko : en;

module.exports = { configureLocale, locale, riotLocale, t };
