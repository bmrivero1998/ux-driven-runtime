import { Observable, defer, filter, map } from 'rxjs';
import { InjectionToken, inject } from '../di/injector';

export type ResponseType = 'json' | 'text' | 'blob' | 'arraybuffer';
type Params = Record<string, string | number | boolean>;

export enum HttpEventType {
  Sent = 'sent',
  UploadProgress = 'uploadProgress',
  Response = 'response',
}

export interface HttpProgressEvent {
  type: HttpEventType.UploadProgress;
  loaded: number;
  /** Falta si el navegador no conoce el tamaño. */
  total?: number;
}

export interface HttpResponse<T> {
  type: HttpEventType.Response;
  body: T | null;
  status: number;
  url: string | null;
}

export type HttpEvent<T> = { type: HttpEventType.Sent } | HttpProgressEvent | HttpResponse<T>;

/** La petición falló: sin conexión (`status` 0), un código que no es 2xx, o un JSON que no se pudo leer. */
export class HttpErrorResponse {
  readonly name = 'HttpErrorResponse';
  readonly ok = false;
  readonly message: string;
  readonly status: number;
  readonly statusText: string;
  readonly url: string | null;
  /** El cuerpo de la respuesta, o el evento de error si no hubo respuesta. */
  readonly error: any;

  constructor(init: { error?: any; status?: number; statusText?: string; url?: string | null }) {
    const { error = null, status = 0, statusText = 'Unknown Error', url = null } = init;
    this.message =
      status >= 200 && status < 300
        ? `Http failure during parsing for ${url}`
        : `Http failure response for ${url}: ${status} ${statusText}`;
    this.error = error;
    this.status = status;
    this.statusText = statusText;
    this.url = url;
  }
}

export interface HttpRequestInit {
  method: string;
  url: string;
  body?: unknown;
  params?: Params;
  headers?: HeadersInit;
  responseType?: ResponseType;
  reportProgress?: boolean;
  /** Envía también las cookies de otro origen. */
  withCredentials?: boolean;
}

export class HttpRequest {
  readonly method: string;
  readonly url: string;
  readonly body: unknown;
  readonly params: URLSearchParams;
  readonly headers: Headers;
  readonly responseType: ResponseType;
  readonly reportProgress: boolean;
  readonly withCredentials: boolean;
  /** `url` con los `params` agregados. */
  readonly urlWithParams: string;

  constructor(init: HttpRequestInit) {
    this.method = init.method.toUpperCase();
    this.url = init.url;
    this.body = init.body ?? null;
    this.headers = new Headers(init.headers);
    this.responseType = init.responseType ?? 'json';
    this.reportProgress = init.reportProgress ?? false;
    this.withCredentials = init.withCredentials ?? false;

    const params = Object.entries(init.params ?? {}).map(([name, value]) => [name, String(value)]);
    this.params = new URLSearchParams(params);
    const query = params.map((pair) => pair.map(encodeParam).join('=')).join('&');
    const separator = !this.url.includes('?') ? '?' : /[?&]$/.test(this.url) ? '' : '&';
    this.urlWithParams = query ? this.url + separator + query : this.url;
  }
}

/** Como `encodeURIComponent`, pero deja legibles los caracteres que una query admite. */
function encodeParam(value: string): string {
  return encodeURIComponent(value).replace(/%(40|3A|24|2C|3B|3D|3F|2F)/g, (code) => decodeURIComponent(code));
}

export type HttpHandler = (request: HttpRequest) => Observable<HttpEvent<any>>;
/** Intercepta cada petición; por ejemplo, para agregar una cabecera: `(req, next) => { req.headers.set(...); return next(req); }`. */
export type HttpInterceptor = (request: HttpRequest, next: HttpHandler) => Observable<HttpEvent<any>>;
export const HTTP_INTERCEPTORS = new InjectionToken<HttpInterceptor[]>('HTTP_INTERCEPTORS');
/** Si se aplica la protección XSRF por defecto. Se consulta en cada petición. */
export const DEFAULT_XSRF = new InjectionToken<() => boolean>('DEFAULT_XSRF');

/** Hace las peticiones de verdad, con `XMLHttpRequest` (`fetch` no informa del avance de una subida). */
export class HttpBackend {
  handle(request: HttpRequest): Observable<HttpEvent<any>> {
    return new Observable((observer) => {
      const xhr = new XMLHttpRequest();
      xhr.open(request.method, request.urlWithParams);
      if (request.withCredentials) xhr.withCredentials = true;

      const { body, contentType } = serializeBody(request.body);
      request.headers.forEach((value, name) => xhr.setRequestHeader(name, value));
      if (!request.headers.has('Accept')) xhr.setRequestHeader('Accept', 'application/json, text/plain, */*');
      if (contentType && !request.headers.has('Content-Type')) xhr.setRequestHeader('Content-Type', contentType);

      // El JSON se pide como texto: así, si está mal formado, el error incluye lo que llegó.
      xhr.responseType = request.responseType === 'json' ? 'text' : request.responseType;

      xhr.onload = () => {
        const url = xhr.responseURL || request.url;
        const { statusText } = xhr;
        let received = xhr.status === 204 ? null : xhr.response;
        // Con `file://` el estado es 0 aunque el archivo se haya leído.
        const status = xhr.status || (received ? 200 : 0);
        let ok = status >= 200 && status < 300;

        if (request.responseType === 'json' && typeof received === 'string') {
          try {
            received = received === '' ? null : JSON.parse(received.replace(/^\)\]\}',?\n/, ''));
          } catch (error) {
            // En una respuesta de error el cuerpo suele ser HTML o texto: se deja tal cual.
            if (ok) received = { error, text: received };
            ok = false;
          }
        }

        if (ok) {
          observer.next({ type: HttpEventType.Response, body: received, status, url });
          observer.complete();
        } else {
          observer.error(new HttpErrorResponse({ error: received, status, statusText: statusText || 'OK', url }));
        }
      };

      const fail = (error: ProgressEvent) => observer.error(new HttpErrorResponse({ error, url: request.url }));
      xhr.onerror = fail;
      xhr.ontimeout = fail;
      xhr.onabort = fail;

      if (request.reportProgress && body !== null) {
        xhr.upload.onprogress = (event) =>
          observer.next({
            type: HttpEventType.UploadProgress,
            loaded: event.loaded,
            ...(event.lengthComputable ? { total: event.total } : {}),
          });
      }

      xhr.send(body);
      observer.next({ type: HttpEventType.Sent });

      return () => {
        xhr.onload = xhr.onerror = xhr.ontimeout = xhr.onabort = xhr.upload.onprogress = null;
        if (xhr.readyState !== XMLHttpRequest.DONE) xhr.abort();
      };
    });
  }
}

function serializeBody(body: unknown): { body: XMLHttpRequestBodyInit | null; contentType: string | null } {
  if (body === null) return { body: null, contentType: null };
  if (body instanceof FormData || body instanceof ArrayBuffer) return { body, contentType: null };
  if (body instanceof Blob) return { body, contentType: body.type || null };
  if (body instanceof URLSearchParams) return { body, contentType: null };
  if (typeof body === 'string') return { body, contentType: 'text/plain' };
  return { body: JSON.stringify(body), contentType: 'application/json' };
}

/**
 * Protección XSRF por cookie: si el backend dejó una cookie `XSRF-TOKEN`, se
 * devuelve en la cabecera `X-XSRF-TOKEN` de las peticiones que modifican datos.
 * Solo en URLs relativas: el token no debe llegar a otro origen.
 */
const xsrfInterceptor: HttpInterceptor = (request, next) => {
  const isMutation = request.method !== 'GET' && request.method !== 'HEAD';
  // El navegador lee "/\host" como "//host", y no hace caso de los saltos de línea.
  const isAbsolute = /^(https?:|[\\/]{2})/i.test(request.url.trim().replace(/[\t\n\r]/g, ''));
  if (isMutation && !isAbsolute && !request.headers.has('X-XSRF-TOKEN')) {
    const cookie = document.cookie.split(';').find((entry) => entry.trim().startsWith('XSRF-TOKEN='));
    if (cookie) request.headers.set('X-XSRF-TOKEN', decodeURIComponent(cookie.slice(cookie.indexOf('=') + 1)));
  }
  return next(request);
};

type RequestOptions = Omit<HttpRequestInit, 'method' | 'url'>;

/**
 * Cliente HTTP. Cada suscripción hace una petición, y cancelarla la aborta.
 * Por defecto interpreta la respuesta como JSON.
 */
export class HttpClient {
  private readonly backend = inject(HttpBackend);
  private readonly interceptors = inject(HTTP_INTERCEPTORS, { optional: true }) ?? [];
  private readonly defaultXsrf = inject(DEFAULT_XSRF, { optional: true }) ?? (() => true);

  get<T>(url: string, options?: RequestOptions): Observable<T> {
    return this.request('GET', url, options);
  }

  post<T>(url: string, body: unknown, options?: RequestOptions): Observable<T> {
    return this.request('POST', url, { ...options, body });
  }

  /** Con `observe: 'events'` emite también el avance; si no, solo el cuerpo de la respuesta. */
  request<T = string>(method: string, url: string, options: RequestOptions & { observe: 'events' }): Observable<HttpEvent<T>>;
  request<T>(method: string, url: string, options?: RequestOptions): Observable<T>;
  request(method: string, url: string, options: RequestOptions & { observe?: 'events' } = {}): Observable<any> {
    const events = defer(() => {
      const interceptors = this.defaultXsrf() ? [xsrfInterceptor, ...this.interceptors] : this.interceptors;
      const send = interceptors.reduceRight<HttpHandler>(
        (next, intercept) => (request) => intercept(request, next),
        (request) => this.backend.handle(request),
      );
      return send(new HttpRequest({ ...options, method, url }));
    });
    if (options.observe === 'events') return events;
    return events.pipe(
      filter((event): event is HttpResponse<any> => event.type === HttpEventType.Response),
      map((response) => response.body),
    );
  }
}
