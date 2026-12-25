import { HttpErrorResponse, HttpEvent, HttpEventType, HttpInterceptor, HttpRequest } from '@ux-driven-viewer/core';
import { Observable, catchError, defer, from, of, switchMap, tap, throwError } from 'rxjs';
import { HttpError, OutgoingRequest, Pass, SessionHook, addOwnHeaders, http, isOwn, setHeaders, shared } from '../http/http';

/**
 * Las peticiones que hace el propio widget (contenido, validadores, sugerencias,
 * subidas) llevan la sesión, y lo que se configuró para tu API, con las mismas
 * reglas que `http`. Sin configurar nada, o hacia otro origen, no cambian.
 */
export const sessionInterceptor: HttpInterceptor = (request, next) => {
  const { hook } = shared;
  const { headers, csrf, credentials } = http.config;
  if (!hook && !headers && !csrf && !credentials) return next(request);
  const url = new URL(request.urlWithParams, document.baseURI);
  if (!hook) return isOwn(http.config, url) ? from(authorize(null, null, request, url)).pipe(switchMap(next)) : next(request);

  const sendWith = (pass: Pass): Observable<HttpEvent<any>> =>
    from(authorize(hook, pass, request, url)).pipe(
      switchMap(next),
      tap((event) => {
        if (event.type === HttpEventType.Response) hook.check(pass);
      }),
      // La URL original: la enviada puede llevar la credencial.
      catchError((error) => throwError(() => (error instanceof HttpErrorResponse ? withUrl(error, request) : error))),
    );

  return defer(() => {
    const pass = hook.begin(url);
    return pass instanceof Promise ? from(pass) : of(pass);
  }).pipe(
    switchMap((pass) => {
      if (!pass) return next(request);
      return sendWith(pass).pipe(
        catchError((error) => {
          if (!(error instanceof HttpErrorResponse) || !error.status) return throwError(() => error);
          const seen = new HttpError({ kind: 'http', status: error.status, data: parsed(error.error), url: url.href });
          // Si renovar falla por la red, cuenta el error original.
          return from(hook.recover(pass, seen).catch(() => null)).pipe(switchMap((again) => (again ? sendWith(again) : throwError(() => error))));
        }),
      );
    }),
  );
};

async function authorize(hook: SessionHook | null, pass: Pass | null, request: HttpRequest, url: URL): Promise<HttpRequest> {
  const { method, body, responseType, reportProgress } = request;
  const outgoing: OutgoingRequest = { url: new URL(url), method, headers: new Headers(), body };
  await addOwnHeaders(http.config, outgoing);
  setHeaders(outgoing.headers, Object.fromEntries(request.headers));
  if (hook && pass) await hook.attach(pass, outgoing);
  const { credentials = hook?.cookies ? 'include' : undefined } = http.config;
  return new HttpRequest({
    method,
    url: outgoing.url.href,
    body,
    headers: outgoing.headers,
    responseType,
    reportProgress,
    withCredentials: credentials === 'include',
  });
}

const withUrl = ({ error, status, statusText }: HttpErrorResponse, request: HttpRequest): HttpErrorResponse =>
  new HttpErrorResponse({ error, status, statusText, url: request.urlWithParams });

/** Una subida pide la respuesta como texto. */
function parsed(body: unknown): unknown {
  if (typeof body !== 'string') return body;
  try {
    return JSON.parse(body);
  } catch {
    return body;
  }
}
