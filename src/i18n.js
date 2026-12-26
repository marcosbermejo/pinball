// Idiomas. El idioma sale del perfil; mientras no hay perfil (o si nunca lo ha cambiado),
// del navegador. Si el navegador está en un idioma que no tenemos, inglés.
//
// Uso: t('clave', { variable }) -> texto. En el HTML, data-i18n="clave" (texto),
// data-i18n-html="clave" (con etiquetas), data-i18n-title / data-i18n-placeholder (atributos).
import es from './locales/es.js';
import en from './locales/en.js';

const DICTS = { es, en };
export const LANGS = [
  { code: 'es', name: 'Español' },
  { code: 'en', name: 'English' },
];
const LANG_KEY = 'pinpals-lang';
const FALLBACK = 'en';

function detect() {
  const saved = localStorage.getItem(LANG_KEY);
  if (DICTS[saved]) return saved;
  for (const l of navigator.languages || [navigator.language]) {
    const code = String(l).slice(0, 2).toLowerCase();
    if (DICTS[code]) return code;
  }
  return FALLBACK;
}

let lang = detect();
const listeners = [];

export const getLang = () => lang;

export function setLang(code) {
  if (!DICTS[code] || code === lang) return;
  lang = code;
  localStorage.setItem(LANG_KEY, code);
  applyStatic();
  for (const fn of listeners) fn(code);
}

export const onLangChange = (fn) => listeners.push(fn);

export function t(key, vars) {
  let text = DICTS[lang][key] ?? DICTS[FALLBACK][key] ?? key;
  if (vars) text = text.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? `{${k}}`));
  return text;
}

// Números con el formato del idioma: 1.234.567 / 1,234,567.
export const fmt = (n) => Number(n).toLocaleString(lang === 'es' ? 'es-ES' : 'en-US', { useGrouping: 'always' });

// Escapa texto que pone el jugador (su nombre) antes de meterlo en HTML.
export const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function applyStatic(root = document) {
  document.documentElement.lang = lang;
  for (const el of root.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  for (const el of root.querySelectorAll('[data-i18n-html]')) el.innerHTML = t(el.dataset.i18nHtml);
  for (const el of root.querySelectorAll('[data-i18n-title]')) el.title = t(el.dataset.i18nTitle);
  for (const el of root.querySelectorAll('[data-i18n-placeholder]')) el.placeholder = t(el.dataset.i18nPlaceholder);
}
