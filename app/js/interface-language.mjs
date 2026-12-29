const languages = { en:'English', es:'Español', fr:'Français', pt:'Português', de:'Deutsch', si:'සිංහල', ta:'தமிழ்' };
const preference = 'tefsen_interface_language';
const postPreference = 'tefsen_post_translation_language';
let catalog = {};
let choice = 'system';
let language = 'en';
let changeVersion = 0;
const catalogs = new Map([['en', {}]]);

function read(key) {
  try { return globalThis.localStorage?.getItem(key); } catch { return null; }
}

function write(key, value) {
  try { globalThis.localStorage?.setItem(key, value); } catch { /* Browser storage may be disabled. */ }
}

export function uiText(english, ...values) {
  const translated = Object.hasOwn(catalog, english) ? catalog[english] : english;
  return values.length ? translated.replace(/\{(\d+)\}/g, (_, index) => String(values[Number(index)] ?? '')) : translated;
}

export function uiMarkup(english, ...values) {
  return uiText(english, ...values).replace(/[&<>"']/g, character =>
    ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[character]);
}

export async function setInterfaceLanguage(selected = read(preference) || 'system') {
  if (selected !== 'system' && !Object.hasOwn(languages, selected)) selected = 'system';
  const version = ++changeVersion;
  const device = globalThis.navigator?.language?.split('-')[0]?.toLowerCase();
  const requested = selected === 'system' ? device : selected;
  const next = Object.hasOwn(languages, requested) ? requested : 'en';
  const translations = catalogs.get(next) || await fetch(new URL(`../locales/${next}.json`, import.meta.url)).then(response => {
    if (!response.ok) throw new Error('Couldn’t load this language.');
    return response.json();
  });
  catalogs.set(next, translations);
  if (version !== changeVersion) return false;
  choice = selected;
  language = next;
  catalog = translations;
  write(preference, selected);
  if (globalThis.document) document.documentElement.lang = next;
  return true;
}

export function languagePickerMarkup() {
  const options = { system:'Follow device language', ...languages };
  return `<label class="interface-language"><span>${uiMarkup('App language')}</span>
    <select class="select" data-interface-language>${Object.entries(options).map(([id, name]) =>
      `<option value="${id}" ${id === 'system' ? '' : `lang="${id}"`} ${choice === id ? 'selected' : ''}>${uiMarkup(name)}</option>`).join('')}</select></label>`;
}

export function preferredPostTranslationLanguage() { return read(postPreference) || language; }
export function rememberPostTranslationLanguage(selected) { write(postPreference, selected); }
