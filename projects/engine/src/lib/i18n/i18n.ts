/**
 * Los idiomas de una app y los textos del framework. Ver `docs/i18n.md`.
 *
 * `i18n.locale` es un dato observable: una plantilla que usa `t()` depende de
 * él, y se vuelve a pintar al cambiarlo. También funciona en Node, sin DOM.
 */
import { reactive } from '../reactive/reactive';
import { valueAt } from '../util/value-at';
import { FrameworkKey, es } from './es';

/** Un texto por cada forma del plural del idioma; se elige según el parámetro `n`. */
export type PluralText = { other: string } & Partial<Record<Intl.LDMLPluralRule, string>>;
/** Textos por su clave. Se pueden agrupar: `{ menu: { inicio: 'Inicio' } }` es `t('menu.inicio')`. */
export interface Messages {
  [key: string]: string | PluralText | Messages;
}
type Loaded = Messages | { default: Messages };
export type Translate = (key: string, params?: Record<string, unknown>) => string;

export interface I18nConfig {
  /** El idioma al empezar: `es`, `en-US`... o `auto`, el del navegador si está en `messages`. Por defecto, el `lang` de la página. */
  locale?: string;
  /** Los textos de cada idioma, o una función que los importa: se descargan solo al usarlos. */
  messages?: Record<string, Messages | (() => Loaded | Promise<Loaded>)>;
  /** El idioma en el que se busca un texto que falte. */
  fallback?: string;
  /** Clave de `localStorage` donde se guarda el idioma que elija el usuario, para la próxima visita. */
  remember?: string;
}

export interface I18n {
  /** El idioma actual. Al cambiarlo se repinta todo; si hay que descargar sus textos, cambia al tenerlos. */
  locale: string;
  /** Lo llama `createApp`. Sin app, llámala tú. La promesa termina con los textos cargados. */
  configure(config: I18nConfig): Promise<void>;
}

/** Los textos ya cargados de cada idioma, y dónde buscar los que falten. */
interface Texts {
  tables: Record<string, Messages>;
  fallback?: string;
}

interface State {
  /** `locale` está vacío hasta que se configura: entonces cuenta el `lang` de la página, y no se toca. `version` cambia también si son otros textos del mismo idioma. */
  view: { locale: string; version: number };
  config: I18nConfig;
  /** Los textos de `config`. */
  texts: Texts;
  /** Los que se ven: al configurar otra vez, los de antes hasta tener los nuevos. */
  shown: Texts;
  /** Cambia con cada petición de cambio: solo cuenta la última. */
  request: number;
  loading: Promise<void>;
  warned: Set<string>;
}

// En `globalThis` por lo mismo que el registro de extensiones: todas las copias, el mismo idioma.
const KEY = Symbol.for('ux-driven-viewer.i18n');
const state: State = ((globalThis as Record<symbol, unknown>)[KEY] ??= {
  view: reactive({ locale: '', version: 0 }),
  config: {},
  texts: { tables: {} },
  shown: { tables: {} },
  request: 0,
  loading: Promise.resolve(),
  warned: new Set(),
} satisfies State) as State;

const BUILT_IN = { es: { ux: es } };
const RIGHT_TO_LEFT = ['Arab', 'Hebr', 'Thaa', 'Syrc', 'Nkoo', 'Adlm', 'Rohg'];

/** Dónde buscar: `es-MX` usa también los textos de `es`. */
const chain = (locale = ''): string[] => locale.split('-').map((_, i, parts) => parts.slice(0, parts.length - i).join('-'));

function find(tables: Record<string, Messages>, locales: string[], key: string, params: Record<string, unknown> = {}): string | undefined {
  for (const locale of locales) {
    const found = valueAt(tables[locale], key) as string | PluralText | undefined;
    const text = typeof found === 'object' ? (found[new Intl.PluralRules(locale).select(Number(params['n']))] ?? found.other) : found;
    if (typeof text === 'string') return text.replace(/\{([^{}\s]+)\}/g, (whole, name) => String(params[name] ?? whole));
  }
  return undefined;
}

function warnOnce(id: string, message: string): void {
  if (state.warned.has(id)) return;
  state.warned.add(id);
  console.warn(`[i18n] ${message}`);
}

function missing(key: string, locale: string): string {
  warnOnce(`${locale}:${key}`, `Falta el texto "${key}" en "${locale}". Se muestra su clave.`);
  return key;
}

/** Cambia cada vez que lo ya pintado queda en otro idioma. Es observable. */
export const languageVersion = (): number => state.view.version;

/** El texto en el idioma actual. Es texto: `html` lo escapa como a cualquier dato. */
export const t: Translate = (key, params) => {
  const { locale } = state.view;
  languageVersion();
  const { tables, fallback } = state.shown;
  const text = find(tables, [...chain(locale), ...chain(fallback)], key, params);
  if (text !== undefined) return text;
  const own = find(BUILT_IN, ['es'], key, params);
  if (own === undefined) return missing(key, i18n.locale);
  if (locale && !chain(locale).includes('es')) {
    warnOnce(locale, `A "${locale}" le faltan textos del framework, como "${key}": se ven en español. Agrégalos en "ux" (docs/i18n.md).`);
  }
  return own;
};

/** Un texto del framework. */
export const text = (key: FrameworkKey, params?: Record<string, unknown>): string => t(`ux.${key}`, params);

/**
 * Un `t` independiente del idioma de la página. En un servidor, crea uno por
 * petición y pásalo a la plantilla: dos personas pueden usar idiomas distintos.
 */
export function createT({ locale, messages, fallback }: { locale: string; messages: Record<string, Messages>; fallback?: string }): Translate {
  const locales = [...chain(locale), ...chain(fallback)];
  return (key, params) => find(messages, locales, key, params) ?? missing(key, locale);
}

const canonical = (locale: string): string | undefined => {
  try {
    return Intl.getCanonicalLocales(locale)[0];
  } catch {
    return undefined;
  }
};

const isAvailable = (locale: string): boolean => !!canonical(locale) && chain(locale).some((name) => Object.hasOwn(state.config.messages ?? {}, name));
const pageLanguage = (): string => globalThis.document?.documentElement.lang || 'es';

/** El idioma de la app: `i18n.locale = 'en'` lo cambia sin recargar. Se configura en `createApp({ i18n })`. */
export const i18n: I18n = {
  get locale() {
    return state.view.locale || pageLanguage();
  },
  set locale(locale) {
    change(locale, true);
  },
  configure(config) {
    const { locale, messages = {}, fallback, remember } = config;
    state.config = config;
    state.texts = { tables: Object.fromEntries(Object.entries(messages).filter(([, source]) => typeof source !== 'function')) as Texts['tables'], fallback };
    if (!state.view.locale) state.shown = state.texts;
    state.warned.clear();
    const saved = remember && storage((store) => store.getItem(remember));
    if (saved && isAvailable(saved)) change(saved);
    else if (locale === 'auto') change(globalThis.navigator?.languages?.find(isAvailable) ?? fallback ?? Object.keys(messages)[0] ?? pageLanguage());
    else change(locale ?? pageLanguage());
    return state.loading;
  },
};

/** El navegador puede no dejar usar el almacén. */
function storage<T>(use: (store: Storage) => T): T | undefined {
  try {
    return use(localStorage);
  } catch {
    return undefined;
  }
}

/** `isChoice`: lo eligió el usuario. Si no se puede, sigue con el que tenía; al empezar no hay ninguno, y se usa `fallback` o el primero que haya. */
function change(wanted: string, isChoice = false): void {
  const locale = canonical(wanted);
  if (!locale) throw new Error(`"${wanted}" no es un idioma. Se escribe como "es", "en-US" o "ar".`);
  const { texts, config } = state;
  const { tables, fallback } = texts;
  const { messages = {}, remember } = config;
  const mine = ++state.request;
  const failed = new Set<string>();
  const load = async (name: string) => {
    try {
      const loaded = await (messages[name] as () => Loaded | Promise<Loaded>)();
      tables[name] = ('default' in loaded ? loaded.default : loaded) as Messages;
    } catch (error) {
      failed.add(name);
      console.error(`[i18n] No se pudieron cargar los textos de "${name}".`, error);
    }
  };
  const hasTexts = (name?: string) => !!name && !chain(name).some((part) => failed.has(part));
  const apply = () => {
    if (texts !== state.texts) return; // se volvió a configurar mientras se descargaban
    // Cuenta el último que se pidió, salvo que aún no haya ninguno: sin textos se verían las claves.
    if (mine !== state.request && state.view.locale && state.shown === texts) return;
    if (isChoice && !hasTexts(locale)) return;
    if (Object.keys(messages).length > 0 && !isAvailable(locale)) warnOnce(`no:${locale}`, `No hay textos en "${locale}": falta en "messages".`);
    const found = [locale, fallback, Object.keys(tables)[0]].find(hasTexts);
    if (!found && state.view.locale) return; // no llegó ninguno: siguen los de antes
    show(found ?? locale);
    if (remember && isChoice) storage((store) => store.setItem(remember, locale));
  };

  const pending = [...new Set([...chain(locale), ...chain(fallback)])].filter((name) => typeof messages[name] === 'function' && !tables[name]);
  state.loading = pending.length > 0 ? Promise.all(pending.map(load)).then(apply) : Promise.resolve();
  if (pending.length === 0) apply();
}

function show(locale: string): void {
  state.shown = state.texts;
  state.view.locale = locale;
  state.view.version++;
  if (typeof document === 'undefined') return;
  const page = document.documentElement;
  page.lang = locale;
  page.dir = RIGHT_TO_LEFT.includes(new Intl.Locale(locale).maximize().script ?? '') ? 'rtl' : 'ltr';
  document.querySelectorAll<HTMLElement>('[data-ux-text], [data-ux-label]').forEach(paint);
}

function paint(element: HTMLElement): void {
  const { uxText, uxLabel } = element.dataset;
  if (uxText) element.textContent = text(uxText as FrameworkKey);
  if (uxLabel) element.setAttribute('aria-label', text(uxLabel as FrameworkKey));
}

/** Escribe un texto del framework en un elemento que está fuera de las pantallas. Al cambiar de idioma se actualiza solo. */
export function localize<T extends HTMLElement>(element: T, key: FrameworkKey, target: 'uxText' | 'uxLabel' = 'uxText'): T {
  element.dataset[target] = key;
  paint(element);
  return element;
}
