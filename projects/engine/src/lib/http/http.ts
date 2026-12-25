/**
 * Cliente HTTP sobre `fetch`, para los servicios de una app. No supone nada del
 * backend: lo que cambia de uno a otro (URL, cabeceras, forma de la respuesta,
 * dónde viene el mensaje de error...) se configura. Ver `docs/http.md`.
 *
 * No usa el DOM: también funciona en Node.
 */

import { text as uxText } from '../i18n/i18n';

/** La petición antes de salir. Una función de la configuración puede cambiar `url` y `headers`. */
export interface OutgoingRequest {
  url: URL;
  readonly method: string;
  readonly headers: Headers;
  readonly body: unknown;
}

export type HttpHeaders = Record<string, string | null | undefined>;

export interface HttpConfig {
  /** Lo que va delante de cada URL relativa: `/api` o `https://api.ejemplo.com/v1`. */
  baseUrl?: string;
  /**
   * Otros orígenes que también son tuyos (`https://archivos.ejemplo.com`). Las
   * cabeceras configuradas, la sesión y el CSRF solo se envían a estos y al de `baseUrl`.
   */
  origins?: string[];
  /** Cabeceras de cada petición a tu API: un objeto, o una función que se llama en cada una. */
  headers?: HttpHeaders | ((request: OutgoingRequest) => HttpHeaders | Promise<HttpHeaders>);
  /** Milisegundos por intento. Por defecto 30000; con 0, sin límite. */
  timeout?: number;
  /** Cuántas veces repetir GET, PUT, DELETE... si falla la red o el servidor está saturado. Por defecto 2. */
  retries?: number;
  /** Si se envían cookies. `include` para una API en otro origen que las use. */
  credentials?: RequestCredentials;
  /**
   * Devuelve al servidor, en una cabecera, el valor de una cookie suya. Solo en peticiones que modifican.
   * Sustituye a los nombres que usa el widget por defecto (`XSRF-TOKEN`); con `false`, tampoco se usan esos.
   */
  csrf?: { cookie: string; header: string } | false;
  /** Escribe `params` en la URL. Por defecto `a=1&b=2&b=3`, sin los vacíos. */
  serializeQuery?: (params: Record<string, unknown>) => string | URLSearchParams;
  /** Convierte el cuerpo en lo que se envía. Por defecto, JSON. No se llama con `FormData`, `Blob`, texto... */
  serializeBody?: (body: unknown) => BodyInit;
  /**
   * Qué parte de una respuesta correcta interesa: su ruta (`'data'`) o una función.
   * Si la función lanza un `Error`, la petición falla con ese mensaje, aunque haya `errorMessage`. La de la
   * configuración no se llama con una respuesta vacía.
   */
  parse?: string | ((body: any, response: Response) => unknown);
  /** El mensaje para el usuario: su ruta en el cuerpo del error (`'error.mensaje'`) o una función. */
  errorMessage?: string | ((error: HttpError) => string | null | undefined);
  /** Sustituye a `fetch`: para pruebas, datos de ejemplo u otro transporte. */
  fetch?: (url: string, init: RequestInit) => Promise<Response>;
}

/** Opciones de una petición. Admite también las de la configuración, solo para ella. */
export interface HttpOptions extends Omit<HttpConfig, 'baseUrl' | 'origins' | 'headers' | 'csrf'> {
  /** Lo que va tras `?`. Se omiten `null` y `undefined`; un arreglo repite el nombre. */
  params?: Record<string, unknown>;
  /** Cabeceras de esta petición. */
  headers?: HttpHeaders;
  /** Para cancelarla, con un `AbortController`. */
  signal?: AbortSignal;
  /** Qué devolver en lugar del cuerpo interpretado. Con esto no se aplica `parse`. */
  as?: 'blob' | 'text' | 'response';
  /** `false`: sin la sesión, y sin esperar a que se recupere. */
  auth?: boolean;
}

export interface Http {
  /** Se lee en cada petición, así que se puede cambiar en cualquier momento. */
  config: HttpConfig;
  /** Pide un dato y devuelve la respuesta ya interpretada: `http.get('/productos', { params: { pagina: 2 } })`. */
  get<T = unknown>(url: string, options?: HttpOptions): Promise<T>;
  delete<T = unknown>(url: string, options?: HttpOptions): Promise<T>;
  /** Envía `body`: un objeto va como JSON; `FormData`, `Blob` y texto, tal cual. */
  post<T = unknown>(url: string, body?: unknown, options?: HttpOptions): Promise<T>;
  put<T = unknown>(url: string, body?: unknown, options?: HttpOptions): Promise<T>;
  patch<T = unknown>(url: string, body?: unknown, options?: HttpOptions): Promise<T>;
  /** Cualquier otro método, o un `DELETE` con cuerpo. */
  request<T = unknown>(method: string, url: string, options?: HttpOptions & { body?: unknown }): Promise<T>;
}

export interface HttpErrorInit {
  /** `http`: respondió con un error. Los demás: no hubo respuesta. */
  kind: 'http' | 'network' | 'timeout' | 'aborted';
  /** 0 si no hubo respuesta. */
  status?: number;
  /** El cuerpo de la respuesta, interpretado. */
  data?: unknown;
  url?: string;
  response?: Response;
  message?: string;
  /** Lo que lanzó `fetch`. */
  cause?: unknown;
}

/** Una petición que falló. `message` se puede mostrar al usuario. */
export class HttpError extends Error {
  /** `http` (respondió con un error), `network`, `timeout` o `aborted`. */
  readonly kind: HttpErrorInit['kind'];
  /** El estado HTTP, o 0 si no hubo respuesta. */
  readonly status: number;
  /** El cuerpo de la respuesta, interpretado. */
  readonly data: any;
  readonly url: string;
  readonly response?: Response;

  constructor(init: HttpErrorInit) {
    super(init.message, 'cause' in init ? { cause: init.cause } : undefined);
    this.name = 'HttpError';
    this.kind = init.kind;
    this.status = init.status ?? 0;
    this.data = init.data ?? null;
    this.url = init.url ?? '';
    this.response = init.response;
    if (init.message === undefined) this.message = defaultMessage(this);
  }

  // El script del widget y el paquete npm pueden traer cada uno su copia de la clase.
  static override [Symbol.hasInstance](value: unknown): boolean {
    return (value as Error | null)?.name === 'HttpError';
  }
}

/** Con qué sesión salió una petición. */
export interface Pass {
  readonly active: boolean;
}

/** Lo que la sesión hace con cada petición a tu API. La de la app la registra `session.ts`. */
export interface SessionHook {
  /** ¿Es una URL de los orígenes de esta sesión? A las demás no se les envía nada suyo. */
  covers(url: URL): boolean;
  /** El pase de una petición. Es síncrono si no hay que esperar. */
  begin(): Pass | Promise<Pass>;
  attach(pass: Pass, request: OutgoingRequest): unknown;
  /** Falla si la sesión con la que salió ya terminó: su respuesta no es para la actual. */
  check(pass: Pass | null): void;
  /** Tras un error: renueva la sesión si caducó. Devuelve el pase para repetir, o `null`. */
  recover(pass: Pass | null, error: HttpError): Promise<Pass | null>;
  cookies: boolean;
}

interface Shared {
  /** La sesión de la app. La de un cliente con la suya no está aquí. */
  hook: SessionHook | null;
  http?: Http;
  session?: unknown;
  /** Todas las sesiones de la página, con la clave que usa cada una. */
  sessions?: Set<{ key: string }>;
}
// En `globalThis` por lo mismo que el registro de extensiones.
const KEY = Symbol.for('ux-driven-viewer.http');
export const shared: Shared = ((globalThis as Record<symbol, unknown>)[KEY] ??= { hook: null } satisfies Shared) as Shared;

const IDEMPOTENT = ['GET', 'HEAD', 'OPTIONS', 'PUT', 'DELETE'];
const BUSY = [429, 502, 503, 504];
const MAX_WAIT = 10_000;

const pageUrl = (): string | undefined => globalThis.location?.href;

/** El dato en `ruta.al.dato`, o `undefined`. */
export const at = (path: string, value: any): any => path.split('.').reduce((inner, key) => inner?.[key], value);

/** ¿La URL es de tu API? Se mira el origen (esquema, dominio y puerto) de la URL ya resuelta. */
export function isOwn({ baseUrl = '', origins = [] }: HttpConfig, url: URL): boolean {
  const same = (value: string, base?: string) => {
    try {
      return /^https?:/.test(url.protocol) && new URL(value, base).origin === url.origin;
    } catch {
      return false;
    }
  };
  return same(baseUrl, pageUrl()) || origins.some((origin) => same(origin));
}

export function setHeaders(target: Headers, headers: HttpHeaders = {}): void {
  for (const [name, value] of Object.entries(headers)) if (value !== null && value !== undefined) target.set(name, value);
}

/** Agrega lo configurado para tu API: sus cabeceras y, si toca, la de CSRF. */
export async function addOwnHeaders(config: HttpConfig, request: OutgoingRequest): Promise<void> {
  const { method, headers } = request;
  setHeaders(headers, typeof config.headers === 'function' ? await config.headers(request) : config.headers);
  if (request.body instanceof FormData) headers.delete('Content-Type'); // la pone el navegador, con su separador
  const { csrf } = config;
  if (!csrf || headers.has(csrf.header) || ['GET', 'HEAD', 'OPTIONS'].includes(method) || typeof document === 'undefined') return;
  const cookie = document.cookie.split('; ').find((entry) => entry.startsWith(`${csrf.cookie}=`));
  if (cookie) headers.set(csrf.header, decodeURIComponent(cookie.slice(csrf.cookie.length + 1)));
}

/**
 * Un cliente. `hookOf` da la única sesión que pueden llevar sus peticiones: por
 * defecto, la de la app. El público es `createHttp`, en `session/create-http.ts`.
 */
export function createClient(config: HttpConfig = {}, hookOf = (): SessionHook | null => shared.hook): Http {
  const request: Http['request'] = (method, url, options = {}) => send(client.config, hookOf(), method.toUpperCase(), url, options) as Promise<any>;
  const client: Http = {
    config,
    request,
    get: (url, options) => request('GET', url, options),
    delete: (url, options) => request('DELETE', url, options),
    post: (url, body, options) => request('POST', url, { ...options, body }),
    put: (url, body, options) => request('PUT', url, { ...options, body }),
    patch: (url, body, options) => request('PATCH', url, { ...options, body }),
  };
  return client;
}

/** El cliente HTTP de la app. Se configura en `createApp({ http })`. */
export const http: Http = (shared.http ??= createClient());

type SendOptions = HttpOptions & { body?: unknown };

// Síncrona hasta `begin`: así una petición sale con la sesión del momento en que se hizo.
async function send(config: HttpConfig, session: SessionHook | null, method: string, path: string, options: SendOptions): Promise<unknown> {
  const { signal } = options;
  const url = resolveUrl(config, path, options);
  const hook = session?.covers(url) ? session : null;
  const fail = (init: HttpErrorInit): HttpError => {
    const error = new HttpError({ ...init, url: url.href });
    const { errorMessage } = { ...config, ...options };
    try {
      const message = typeof errorMessage === 'function' ? errorMessage(error) : errorMessage && at(errorMessage, error.data);
      if (typeof message === 'string' && message) error.message = message;
    } catch (cause) {
      console.error('"errorMessage" falló; se usa el mensaje por defecto.', cause); // p. ej. `error.data` es `null` sin conexión
    }
    return error;
  };

  const run = async (): Promise<unknown> => {
    let pass = hook && options.auth !== false ? hook.begin() : null;
    if (pass instanceof Promise) pass = await pass;
    try {
      const result = await sendWithRetries(config, hook, method, url, options, pass, fail);
      hook?.check(pass);
      return result;
    } catch (error) {
      const again = error instanceof HttpError && hook ? await hook.recover(pass, error) : null;
      if (!again) throw error;
      const result = await sendWithRetries(config, hook, method, url, options, again, fail);
      hook!.check(again);
      return result;
    }
  };

  if (!signal) return run();
  let stop!: () => void;
  const aborted = new Promise<never>((_, reject) => {
    stop = () => reject(fail({ kind: 'aborted' }));
  });
  if (signal.aborted) stop();
  signal.addEventListener('abort', stop);
  try {
    return await Promise.race(signal.aborted ? [aborted] : [aborted, run()]);
  } finally {
    signal.removeEventListener('abort', stop);
  }
}

function resolveUrl({ baseUrl, serializeQuery }: HttpConfig, path: string, options: SendOptions): URL {
  const isAbsolute = /^([a-z][a-z\d+.-]*:)?\/\//i.test(path);
  // `''` y `?a=1` son la propia baseUrl: útil si la API es una sola URL (GraphQL).
  const joined = isAbsolute || !baseUrl ? path : /^(\?|$)/.test(path) ? baseUrl + path : `${baseUrl.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`;
  let url: URL;
  try {
    url = new URL(joined, pageUrl());
  } catch {
    throw new Error(`La URL "${joined}" no es válida. Fuera del navegador, "http.baseUrl" debe ser una URL completa.`);
  }
  if (options.params) {
    const query = String((options.serializeQuery ?? serializeQuery ?? defaultQuery)(options.params));
    if (query) url.search += (url.search ? '&' : '') + query;
  }
  return url;
}

function defaultQuery(params: Record<string, unknown>): URLSearchParams {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(params)) {
    for (const item of Array.isArray(value) ? value : [value]) {
      if (item !== null && item !== undefined) query.append(name, item instanceof Date ? item.toISOString() : String(item));
    }
  }
  return query;
}

type Fail = (init: HttpErrorInit) => HttpError;

async function sendWithRetries(config: HttpConfig, hook: SessionHook | null, method: string, url: URL, options: SendOptions, pass: Pass | null, fail: Fail) {
  const retries = IDEMPOTENT.includes(method) ? (options.retries ?? config.retries ?? 2) : 0;
  for (let attempt = 0; ; attempt++) {
    // Pudo pasar mientras se esperaba: a la sesión, a otro intento...
    if (options.signal?.aborted) throw fail({ kind: 'aborted' });
    hook?.check(pass);
    try {
      return await sendOnce(config, hook, method, url, options, pass, fail);
    } catch (error) {
      const canRetry = error instanceof HttpError && (error.kind === 'network' || error.kind === 'timeout' || BUSY.includes(error.status));
      if (!canRetry || attempt >= retries) throw error;
      const wait = retryAfter(error.response) ?? 300 * 2 ** attempt * (1 + Math.random() / 4);
      await new Promise((resolve) => setTimeout(resolve, Math.min(wait, MAX_WAIT)));
    }
  }
}

/** `Retry-After` en milisegundos: llega como segundos o como fecha. */
function retryAfter(response?: Response): number | null {
  const value = response?.headers.get('Retry-After');
  if (!value) return null;
  const wait = Number.isNaN(Number(value)) ? Date.parse(value) - Date.now() : Number(value) * 1000;
  return Number.isNaN(wait) ? null : Math.max(0, wait);
}

async function sendOnce(config: HttpConfig, hook: SessionHook | null, method: string, url: URL, options: SendOptions, pass: Pass | null, fail: Fail): Promise<unknown> {
  const settings = { ...config, ...options };
  const { signal, timeout = 30_000, parse } = settings;
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener('abort', abort);
  let timer: ReturnType<typeof setTimeout> | undefined;
  // Se compite con un transporte propio, que puede no hacer caso de `signal`.
  const timedOut = new Promise<never>((_, reject) => {
    if (timeout > 0) timer = setTimeout(() => (reject(fail({ kind: 'timeout' })), abort()), timeout);
  });

  const exchange = async (): Promise<unknown> => {
    const own = isOwn(config, url);
    const request: OutgoingRequest = { url: new URL(url), method, headers: new Headers({ Accept: 'application/json, text/plain, */*' }), body: options.body };
    let body: BodyInit | undefined;
    if (options.body !== null && options.body !== undefined) {
      const isNative = isNativeBody(options.body);
      body = isNative ? (options.body as BodyInit) : (settings.serializeBody ?? JSON.stringify)(options.body);
      if (!isNative && typeof body === 'string') request.headers.set('Content-Type', 'application/json');
    }
    if (own) await addOwnHeaders(config, request);
    setHeaders(request.headers, options.headers);
    if (pass) await hook?.attach(pass, request);

    const credentials = (own ? settings : options).credentials ?? (hook?.cookies ? 'include' : undefined);
    const init: RequestInit = { method, headers: request.headers, body, signal: controller.signal, ...(credentials ? { credentials } : {}) };
    let response: Response;
    let text = '';
    const as = settings.as;
    try {
      response = await (settings.fetch ?? fetch)(request.url.href, init);
      if (response.ok && as === 'response') return response;
      if (response.ok && as === 'blob') return await response.blob();
      text = await response.text();
    } catch (cause) {
      throw fail({ kind: 'network', cause });
    }
    if (response.ok && as === 'text') return text;

    const { status, ok } = response;
    let data: unknown = text || null;
    if (text && /[/+]json/i.test(response.headers.get('Content-Type') ?? '')) {
      try {
        data = JSON.parse(text);
      } catch {
        // Sin el motivo de JSON.parse: cita un trozo de la respuesta, que puede traer un token.
        if (ok) throw fail({ kind: 'http', status, data, response, message: uxText('http.badResponse') });
      }
    }
    if (!ok) throw fail({ kind: 'http', status, data, response });
    // Una respuesta vacía no trae el sobre que espera el `parse` de toda la app.
    if (!parse || (!text && !options.parse)) return data;
    if (typeof parse === 'string') return at(parse, data);
    try {
      return await parse(data, response);
    } catch (error) {
      // Un `Error` es un aviso de `parse`; un TypeError y similares, un fallo suyo.
      if (!(error instanceof Error) || error.name !== 'Error') throw error;
      const failure = fail({ kind: 'http', status, data, response });
      if (error.message) failure.message = error.message; // dice qué pasó mejor que `errorMessage`
      throw failure;
    }
  };

  try {
    return await Promise.race([exchange(), timedOut]);
  } finally {
    clearTimeout(timer);
    // Con `response` el cuerpo aún se está leyendo: se puede cancelar.
    if (settings.as !== 'response') signal?.removeEventListener('abort', abort);
  }
}

function isNativeBody(body: unknown): boolean {
  return (
    typeof body === 'string' ||
    body instanceof FormData ||
    body instanceof URLSearchParams ||
    body instanceof Blob ||
    body instanceof ArrayBuffer ||
    ArrayBuffer.isView(body) ||
    body instanceof ReadableStream
  );
}

function defaultMessage({ kind, status, data }: HttpError): string {
  if (kind === 'network') return uxText('http.network');
  if (kind === 'timeout') return uxText('http.timeout');
  if (kind === 'aborted') return uxText('http.aborted');
  // De un 5xx no se muestra lo que diga el servidor: suele ser un detalle interno.
  if (status < 500) {
    const found = ['message', 'error.message', 'error_description', 'detail', 'error', 'title']
      .map((path) => at(path, data))
      .find((value) => typeof value === 'string' && value.includes(' ')); // una frase, no un código como "invalid_grant"
    if (found) return found;
  }
  if (status === 401) return uxText('http.unauthorized');
  if (status === 403) return uxText('http.forbidden');
  if (status === 404) return uxText('http.notFound');
  if (status === 409) return uxText('http.conflict');
  if (status === 429) return uxText('http.tooMany');
  if (status >= 500) return uxText('http.unavailable');
  return uxText('http.failed');
}
