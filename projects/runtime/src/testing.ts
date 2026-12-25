/**
 * Herramientas para probar una app con cualquier ejecutor (node:test, Vitest,
 * Jest...). Las acciones, los stores y los servicios se prueban sin navegador;
 * `renderScreen` necesita un DOM con el widget cargado. Guía: docs/testing.md
 *
 * No forma parte del widget: se publica como `@uxdriven/runtime/testing`.
 */
import * as authoring from '@uxdriven/engine/authoring';
import type { ActionContext, ClientConfig, FieldErrors, FormValues, Http, HttpConfig, HttpWithSession, I18nConfig, ScreenModule, ScreenRoute, SessionConfig } from '@uxdriven/engine/authoring';
import { copyData, withData } from '../../engine/src/lib/reactive/reactive';
import type * as api from './api';
import { isSubmitAction } from './lib/actions/action-names';
import { state as dialogState } from './lib/dialogs/state';
import type { UXDrivenViewerElement } from './lib/widget/viewer-element';

type Api = typeof api;

// Algún entorno (el de jsdom para Jest) quita lo que Node y los navegadores traen, y sin eso los datos pasarían de una prueba a otra.
for (const name of ['structuredClone', 'Response', 'Headers']) {
  if (!(name in globalThis)) throw new Error(`Este entorno de pruebas no tiene "${name}". Con Jest, usa jest-fixed-jsdom. Ver docs/testing.md.`);
}

/** Cómo deshacer lo que hizo la prueba en curso. */
const cleanups: Array<() => void> = [];
/** Cómo devolver cada `store` a como se creó. Viven lo que sus módulos: varias pruebas. */
const stores: Array<() => void> = [];
/** Los clientes de `createHttp`, que también viven lo que sus módulos. */
const clients: Array<{ client: Http; config: ClientConfig }> = [];
/** Lo que hace `mockHttp` con cada uno, mientras dura la prueba. */
let intercept: ((client: Http) => void) | null = null;
/** Los `fetch` de `mockHttp`: el siguiente los sustituye; el que puso la app, no. */
const mocks = new WeakSet<object>();

// --- El global `UXDriven` -----------------------------------------------------

const missing = (name: string) => (): never => {
  throw new Error(`UXDriven.${name} necesita un navegador. En una prueba de lógica usa mockDialogs(), o carga el widget en un DOM.`);
};

/**
 * Lo que usan los archivos de la app. Sin el widget, lo que funciona sin
 * navegador; con él, el de verdad. En los dos casos se anota lo que hay que
 * deshacer entre pruebas.
 */
function prepare(widget?: Api): Api {
  const { createHttp, store, toast, confirm, modal } = widget ?? { ...authoring, toast: () => () => undefined, confirm: missing('confirm'), modal: missing('modal') };
  return {
    ...authoring,
    createApp: missing('createApp'),
    ...widget,
    store(initial, options) {
      const names = Object.keys(initial);
      const clean = copyData(dataOf(initial));
      const created = store(initial, options);
      stores.push(() => {
        const data = created as Record<string, unknown>;
        for (const name of Object.keys(data)) if (!names.includes(name)) delete data[name];
        Object.assign(data, copyData(clean));
      });
      return created;
    },
    createHttp(config: ClientConfig = {}) {
      const client = createHttp(config);
      clients.push({ client, config });
      forgetSession(client, config); // no se intenta recuperar: en una prueba no hay a quién preguntar
      intercept?.(client);
      return client as HttpWithSession;
    },
    toast: (text, options) => {
      if (!dialogs) return toast(text, options);
      dialogs.log.toasts.push({ text, ...options });
      return () => undefined;
    },
    confirm: async (text, options) => {
      if (!dialogs) return confirm(text, options);
      dialogs.log.confirms.push({ text, ...options });
      const { confirm: answer = false } = dialogs.answers;
      return typeof answer === 'function' ? answer(text, options) : answer;
    },
    modal: async (source, options) => {
      if (!dialogs) return modal(source, options);
      const { modal: answer } = dialogs.answers;
      return typeof answer === 'function' ? answer(source, options) : answer;
    },
  };
}

/** Cierra la sesión de un cliente y borra lo guardado, sin ninguna petición. Queda como se creó. */
function forgetSession(client: Http, { session: config }: ClientConfig): void {
  if (!config) return;
  const { session } = client as HttpWithSession;
  const { logout, ...rest } = config;
  const live: SessionConfig = rest;
  session.configure(live);
  void session.logout(); // interrumpe también la recuperación, que aún no ha pedido nada
  live.logout = logout;
}

let current = prepare((globalThis as { UXDriven?: Api }).UXDriven);
// El widget publica su `UXDriven` al cargarse, que puede ser después.
Object.defineProperty(globalThis, 'UXDriven', { configurable: true, get: () => current, set: (widget: Api) => (current = prepare(widget)) });

// --- Lógica -------------------------------------------------------------------

export interface TestContext<D extends object, F extends object> extends ActionContext<D, F> {
  /** Las rutas que pidió la acción con `go`. */
  visited: string[];
  /** Lo que la acción pasó a `close`. */
  closedWith: unknown[];
  /** El último `setErrors` de la acción: `{ correo: 'Ya está registrado.' }`. */
  fieldErrors: FieldErrors<F>;
  /** Lo que la acción escribió con `setValues`: `{ nombre: 'Ana' }`. */
  fieldValues: Partial<FormValues<F>>;
  /** Un elemento por cada `reset`, con sus valores (o `{}`). */
  resets: Array<Partial<FormValues<F>>>;
}

export type ContextInit<D extends object, F extends object> = Partial<Omit<ActionContext<D, F>, 'route'>> & { route?: Partial<ScreenRoute> };

/**
 * Lo que recibe una acción, para llamarla directamente: `await submit(createContext({ data: pantalla.data, values }))`.
 * `data` se copia: la pantalla no cambia de una prueba a otra.
 */
export function createContext<D extends object = Record<string, any>, F extends object = Record<string, any>>(
  init: ContextInit<D, F> = {},
): TestContext<D, F> {
  noShared(init);
  const visited: string[] = [];
  const closedWith: unknown[] = [];
  const resets: unknown[] = [];
  const context = {
    action: '',
    params: {},
    values: {},
    valid: true,
    viewer: { updateSections: () => undefined, refresh: () => undefined },
    go: (path: string) => void visited.push(path),
    close: (result?: unknown) => void closedWith.push(result),
    setErrors: (errors: object) => void (context.fieldErrors = errors),
    setValues: (values: object) => void Object.assign(context.fieldValues, values),
    reset: (values: object = {}) => void resets.push(values),
    signal: new AbortController().signal,
    updateSections: () => undefined,
    ...init,
    route: routeOf(init.route),
    data: authoring.store(copyData(init.data ?? {})),
    visited,
    closedWith,
    fieldErrors: {},
    fieldValues: {},
    resets,
  };
  return context as unknown as TestContext<D, F>;
}

export interface MockRequest {
  method: string;
  url: URL;
  /** Los `:param` de la ruta. */
  params: Record<string, string>;
  /** Lo que va tras `?`. */
  query: Record<string, string>;
  headers: Headers;
  /** El cuerpo: si era JSON, ya interpretado. */
  body: any;
}

/** Un dato (se responde como JSON), una `Response`, o una función que devuelve cualquiera de los dos. */
export type MockReply = ((request: MockRequest) => unknown) | object | string | number | boolean | null | undefined;

/**
 * Responde a las peticiones de `UXDriven.http` sin red:
 *
 *     const { requests } = mockHttp({
 *       'GET /productos': [{ id: '1' }],
 *       'POST /productos': ({ body }) => ({ id: '2', ...body }),
 *       'GET /productos/:id': () => Response.json({ message: 'No existe.' }, { status: 404 }),
 *     });
 *
 * Las rutas se escriben como en los servicios, sin `baseUrl`; `*` vale por
 * cualquier texto. `config` es la de tu app, si los servicios dependen de ella (`parse`...).
 *
 * Responde también a los clientes de `UXDriven.createHttp`, salvo a los que tienen su
 * propio `fetch`. Sus rutas llevan su `baseUrl`: `GET https://pagos.ejemplo.com/saldo`.
 */
export function mockHttp(routes: Record<string, MockReply>, config: HttpConfig = {}): { requests: MockRequest[] } {
  const { http } = authoring;
  const requests: MockRequest[] = [];
  const page = globalThis.location?.origin;
  const site = page?.startsWith('http') ? page : 'http://localhost';
  const resolve = (base = '/') => new URL(base, site).href.replace(/\/$/, '');
  const baseUrl = resolve(config.baseUrl);
  const table = Object.entries(routes).map(([route, reply]) => {
    const [, method, path] = /^([A-Z]+) (\S+)$/.exec(route) ?? [];
    if (!method) throw new Error(`mockHttp: "${route}" debe ser un método y una ruta, como "GET /productos".`);
    // Como la escribe la URL: `/categorías` llega como `/categor%C3%ADas`.
    const pattern = path.replace(/[^\x00-\x7f]+/g, encodeURI).replace(/[.+?^${}()|[\]\\]/g, '\\$&').replaceAll('*', '.*').replace(/:([A-Za-z_]\w*)/g, '(?<$1>[^/]+)');
    return { method, pattern: new RegExp(`^${pattern}$`), reply };
  });

  /** Un `fetch` para quien escribe sus rutas a partir de `base`. */
  const respondFrom = (base: string) => {
    const respond: NonNullable<HttpConfig['fetch']> = async (address, init) => {
      const url = new URL(address);
      const full = url.origin === 'null' ? url.protocol + url.pathname : url.origin + url.pathname;
      const path = full.startsWith(`${base}/`) || full === base ? full.slice(base.length) || '/' : full;
      const method = init.method ?? 'GET';
      const headers = new Headers(init.headers);
      const isJson = typeof init.body === 'string' && headers.get('Content-Type')?.includes('json');
      const request: MockRequest = {
        method,
        url,
        params: {},
        query: Object.fromEntries(url.searchParams),
        headers,
        body: isJson ? JSON.parse(init.body as string) : init.body,
      };
      requests.push(request);
      const found = table.find((entry) => entry.method === method && entry.pattern.test(path));
      if (!found) {
        const message = `mockHttp: nadie responde a "${method} ${path}". Hay: ${Object.keys(routes).join(', ') || 'ninguna ruta'}.`;
        console.error(message); // la app solo vería "No se pudo conectar con el servidor"
        throw new Error(message);
      }
      for (const [name, value] of Object.entries(found.pattern.exec(path)!.groups ?? {})) request.params[name] = decodeURIComponent(value);
      // Como la red: una petición cancelada deja de esperar su respuesta.
      const aborted = new Promise<never>((_, reject) => init.signal?.addEventListener('abort', () => reject(init.signal!.reason)));
      const reply = typeof found.reply === 'function' ? await Promise.race([found.reply(request), aborted]) : found.reply;
      if (reply instanceof Response) return reply.clone();
      return reply === undefined ? new Response(null, { status: 204 }) : Response.json(reply);
    };
    mocks.add(respond);
    return respond;
  };

  const replace = (client: Http, next: HttpConfig) => {
    const previous = client.config;
    cleanups.push(() => (client.config = previous));
    client.config = next;
  };
  replace(http, { retries: 0, ...config, baseUrl, fetch: respondFrom(baseUrl) });
  intercept = (client) => {
    const own = client.config;
    if (!own.fetch || mocks.has(own.fetch)) replace(client, { retries: 0, ...own, baseUrl: resolve(own.baseUrl), fetch: respondFrom(site) });
  };
  clients.forEach(({ client }) => intercept!(client));
  return { requests };
}

export interface DialogAnswers {
  /** Lo que responde el usuario. Por defecto `false`: cancela. */
  confirm?: boolean | Api['confirm'];
  /** Lo que devuelve la ventana. Por defecto `undefined`: la cierra sin terminar. */
  modal?: unknown;
}

export interface DialogLog {
  toasts: Array<{ text: string } & api.ToastOptions>;
  confirms: Array<{ text: string } & api.ConfirmOptions>;
}

let dialogs: { answers: DialogAnswers; log: DialogLog } | null = null;

/** Responde por el usuario a `UXDriven.confirm` y `modal`, y anota los avisos de `toast`: `const { toasts } = mockDialogs({ confirm: true })`. */
export function mockDialogs(answers: DialogAnswers = {}): DialogLog {
  const log: DialogLog = { toasts: [], confirms: [] };
  dialogs = { answers, log };
  return log;
}

/**
 * Espera a que `check` devuelva algo verdadero, y lo devuelve. Si lanza un error
 * se repite, y pasado el tiempo se lanza el último. Con aserciones, termina con `return true`.
 */
export async function waitFor<T>(check: () => T | Promise<T>, { timeout = 1000 } = {}): Promise<Exclude<T, false | 0 | '' | null | undefined>> {
  const end = Date.now() + timeout;
  for (;;) {
    let failure: unknown;
    try {
      const value = await check();
      if (value) return value as Exclude<T, false | 0 | '' | null | undefined>;
      failure = new Error(`waitFor: en ${timeout} ms solo devolvió ${JSON.stringify(value)}: ${check}`);
    } catch (error) {
      failure = error;
    }
    if (Date.now() > end) throw failure;
    await pause(10);
  }
}

/** Deja todo como al empezar: stores, sesiones, `http`, idioma, ventanas y pantallas. Ponlo en `afterEach(reset)`: la promesa espera a los textos del idioma. */
export function reset(): Promise<void> {
  cleanups.splice(0).reverse().forEach((undo) => undo());
  intercept = null;
  dialogs = null;
  stores.forEach((restore) => restore());
  clients.forEach(({ client, config }) => forgetSession(client, config));
  closeDialogs();
  const { session } = authoring;
  const http = (globalThis as Record<symbol, unknown>)[Symbol.for('ux-driven-viewer.http')] as { hook: { config: SessionConfig } | null };
  if (http.hook) {
    // Se borra también lo guardado, sin avisar al servidor: por eso queda solo el almacén.
    const { storage, key } = http.hook.config;
    session.configure({ storage, key });
    void session.logout();
    session.configure({});
    http.hook = null; // como si nunca se hubiera configurado
  } else void session.logout();
  return resetLanguage();
}

/** Vuelve al idioma con el que se configuró, y olvida el que eligió el usuario. */
async function resetLanguage(): Promise<void> {
  const { view, config } = (globalThis as Record<symbol, unknown>)[Symbol.for('ux-driven-viewer.i18n')] as { view: { locale: string }; config: I18nConfig };
  if (!view.locale) return;
  if (config.remember) globalThis.localStorage?.removeItem(config.remember);
  await authoring.i18n.configure(config);
}

/** Las ventanas y los avisos de verdad que dejó abiertos la prueba, si no usó `mockDialogs`. */
function closeDialogs(): void {
  const { open, toasts } = dialogState;
  open.forEach((cancel) => cancel()); // cada una deja sus avisos en la página
  toasts.forEach(({ timer }) => clearTimeout(timer));
  toasts.clear();
  dialogState.region?.remove();
  dialogState.region = dialogState.returnFocus = dialogState.hovering = undefined;
}

// --- Pantallas ----------------------------------------------------------------

export interface RenderOptions {
  /** Cambia algunos de los datos de la pantalla. */
  data?: Record<string, any>;
  route?: Partial<ScreenRoute>;
  /** Los que usa la plantilla, por su nombre: `{ carrito }`. `session` ya está. */
  stores?: Record<string, object>;
}

export interface RenderedScreen {
  /** El `<ux-driven-viewer>`, en la página. Para buscar en él: `querySelector`, o Testing Library con `within(element)`. */
  element: UXDrivenViewerElement;
  /** Las rutas que pidió la pantalla con `go`. */
  visited: string[];
  /** Lo que pasó a `close`, si es de las que se abren en una ventana. */
  closedWith: unknown[];
  /** Lo que informó `errorOccurred`: una acción que falla, un formulario inválido, un `{{ }}` mal escrito... */
  errors: string[];
  /**
   * Rellena los campos como lo haría el usuario, en orden: `await fill({ nombre: 'Ana', acepto: true })`.
   * Con varios formularios, di cuál por su `@submit`: `await fill({ titulo: 'Uno' }, 'guardar', [2])`.
   */
  fill(values: Record<string, unknown>, form?: string, params?: Params): Promise<void>;
  /** Pulsa el botón de esa acción; con `submit` o el nombre de un `<form @submit>`, el que lo envía. Entre varios elige con sus argumentos, `click('quitar', [2])`, o con sus `data-*`, `click('quitar', { id: 2 })`. */
  click(action: string, params?: Params): Promise<void>;
}

/** Los argumentos de la acción o los `data-*` de su elemento. */
type Params = Array<string | number | boolean | null> | Record<string, string | number>;

/** Abre una pantalla en la página, como `createApp` pero sin rutas: `await renderScreen(contacto, { stores: { carrito } })`. */
export async function renderScreen(module: ScreenModule, options: RenderOptions = {}): Promise<RenderedScreen> {
  if (!globalThis.customElements?.get('ux-driven-viewer')) {
    throw new Error('renderScreen necesita un DOM (un navegador o jsdom) con ux-driven-viewer.js cargado.');
  }
  noShared(options);
  const visited: string[] = [];
  const closedWith: unknown[] = [];
  const errors: string[] = [];
  const element = document.createElement('ux-driven-viewer') as UXDrivenViewerElement;
  element.addEventListener('errorOccurred', ({ detail }) => errors.push(detail));
  element.screenContext = {
    route: routeOf(options.route),
    stores: { session: authoring.session, ...options.stores },
    go: (path) => void visited.push(path),
    close: (result) => void closedWith.push(result),
  };
  element.screen = { ...module, data: withData(module.data, options.data) };
  cleanups.push(() => element.remove());
  document.body.append(element);
  await pause();

  const all = <T extends Element>(selector: string): T[] => [...element.querySelectorAll<T>(selector)];
  return {
    element,
    visited,
    closedWith,
    errors,
    async fill(values, action, params = {}) {
      for (const [name, value] of Object.entries(values)) {
        const input = await find(() => {
          const isInForm = (input: Element) => {
            const form = input.closest<HTMLElement>('form');
            return !action || (form?.dataset['dynamicSubmit'] === action && matches(form, 'submit', params));
          };
          const inputs = all<HTMLInputElement>('input, select, textarea').filter(isInForm).filter((input) => [name, `${module.id || 'screen'}-${name}`].includes(input.name));
          if (inputs.length === 0) throw new Error(`${action ? `El formulario de "${action}"` : 'La pantalla'} no tiene el campo "${name}".`);
          const input = inputs[0].type === 'radio' ? inputs.find((option) => option.value === String(value)) : inputs[0];
          if (!input) throw new Error(`"${name}" no tiene la opción "${value}".`);
          if (input.disabled) throw new Error(`El campo "${name}" está oculto o desactivado.`);
          return input;
        });
        if (Array.isArray(value) && input.type === 'checkbox') {
          for (const box of (input.form ?? element).querySelectorAll<HTMLInputElement>('input[type="checkbox"]')) if (box.name === input.name && box.checked !== value.includes(box.value)) box.click();
        } else if (input.type === 'radio' || input.type === 'checkbox') {
          if (input.checked !== (input.type === 'radio' || value)) input.click();
        } else {
          if (input.type === 'file') Object.defineProperty(input, 'files', { configurable: true, value: [value].flat() });
          else {
            const text = String(value ?? '');
            input.value = text;
            // El navegador deja vacío lo que no admite: una opción que no existe, una fecha mal escrita...
            if (text && !input.value) throw new Error(`"${name}" no admite "${text}".`);
          }
          for (const type of ['input', 'change', 'blur']) input.dispatchEvent(new Event(type, { bubbles: type !== 'blur' }));
        }
        await pause();
      }
    },
    async click(action, params = {}) {
      const button = await find(() => {
        const buttons = all<HTMLButtonElement>('button, input[type="submit"], [data-dynamic-action]').filter((button) => nameOf(button));
        const isIt = (candidate: HTMLButtonElement) => {
          const form = formOf(candidate);
          return form ? matches(form, 'submit', params) : matches(candidate, 'click', params);
        };
        const button =
          buttons.find((candidate) => candidate.dataset['dynamicAction'] === action && isIt(candidate)) ??
          buttons.find((candidate) => nameOf(candidate) === (formOf(candidate) ? action : nameOfAction(action)) && isIt(candidate));
        if (!button) throw new Error(`La pantalla no tiene ese botón: "${action}" ${JSON.stringify(params)}. Hay: ${buttons.map(nameOf).join(', ') || 'ninguno'}.`);
        if (button.disabled) throw new Error(`El botón de "${action}" está desactivado.`);
        return button;
      });
      button.click();
      await pause();
    },
  };
}

// --- Utilidades ---------------------------------------------------------------

/** Con un margen: lo que depende de otro campo (`showIf`) tarda un momento en aparecer. */
const find = <T>(check: () => T): Promise<T> => waitFor(check, { timeout: 200 });
const pause = (ms = 0) => new Promise<void>((resolve) => setTimeout(resolve, ms));
/** Todas las acciones que envían el formulario (`submit_form`...) son `submit`, como para la pantalla. */
const nameOfAction = (action: string) => (isSubmitAction(action) ? 'submit' : action);
/** El `<form @submit>` que envía ese botón. */
const formOf = (button: HTMLButtonElement) => (!button.dataset['dynamicAction'] && button.type === 'submit' ? button.closest<HTMLElement>('form[data-dynamic-submit]') : null);
const nameOf = (button: HTMLButtonElement) => formOf(button)?.dataset['dynamicSubmit'] ?? nameOfAction(button.dataset['dynamicAction'] ?? (button.type === 'submit' ? button.type : ''));
const matches = ({ dataset }: HTMLElement, event: 'click' | 'submit', params: Params) =>
  Array.isArray(params)
    ? JSON.stringify(JSON.parse(dataset['dynamicArgs'] ?? '{}')[event] ?? []) === JSON.stringify(params)
    : Object.entries(params).every(([name, value]) => dataset[name] === String(value));
const routeOf = (route?: Partial<ScreenRoute>): ScreenRoute => ({ path: '/', params: {}, query: {}, ...route });

/** Los datos de un `store`, sin sus funciones ni sus valores calculados. */
const dataOf = (store: object): object =>
  Object.fromEntries(Object.entries(Object.getOwnPropertyDescriptors(store)).flatMap(([name, property]) => ('value' in property && typeof property.value !== 'function' ? [[name, property.value]] : [])));

function noShared(options: object): void {
  if ('shared' in options) throw new Error('"shared" ya no existe: para datos de varias pantallas usa un store. Las acciones lo importan, y a la plantilla se le pasa con renderScreen(pantalla, { stores: { visita } }).');
}
