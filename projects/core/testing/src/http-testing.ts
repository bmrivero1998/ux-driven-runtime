import { HttpBackend, HttpErrorResponse, HttpEvent, HttpEventType, HttpRequest, Provider } from '@ux-driven-viewer/core';
import { Observable, Subscriber } from 'rxjs';

/** Una petición capturada, a la espera de que la prueba la responda. */
export class TestRequest {
  constructor(readonly request: HttpRequest, private readonly observer: Subscriber<HttpEvent<any>>) {}

  get cancelled(): boolean {
    return this.observer.closed;
  }

  flush(body: any, options: { status?: number; statusText?: string } = {}): void {
    this.assertOpen();
    const { status = 200, statusText = 'OK' } = options;
    const url = this.request.urlWithParams;
    if (status >= 200 && status < 300) {
      this.observer.next({ type: HttpEventType.Response, body, status, url });
      this.observer.complete();
    } else {
      this.observer.error(new HttpErrorResponse({ error: body, status, statusText, url }));
    }
  }

  error(error: ProgressEvent, options: { status?: number; statusText?: string } = {}): void {
    this.assertOpen();
    this.observer.error(new HttpErrorResponse({ error, ...options, url: this.request.urlWithParams }));
  }

  event(event: HttpEvent<any>): void {
    this.assertOpen();
    this.observer.next(event);
  }

  private assertOpen(): void {
    if (this.cancelled) throw new Error('La petición ya se canceló o se respondió.');
  }
}

type Match = string | ((request: HttpRequest) => boolean) | { method?: string; url?: string };

/** Sustituye al backend HTTP: captura las peticiones en vez de enviarlas. */
export class HttpTestingController {
  private open: TestRequest[] = [];

  handle(request: HttpRequest): Observable<HttpEvent<any>> {
    return new Observable((observer) => {
      this.open.push(new TestRequest(request, observer));
      observer.next({ type: HttpEventType.Sent });
    });
  }

  match(match: Match): TestRequest[] {
    const found = this.open.filter(({ request }) => {
      if (typeof match === 'string') return request.urlWithParams === match;
      if (typeof match === 'function') return match(request);
      return (!match.method || match.method === request.method) && (!match.url || match.url === request.urlWithParams);
    });
    this.open = this.open.filter((request) => !found.includes(request));
    return found;
  }

  expectOne(match: Match): TestRequest {
    const found = this.match(match);
    if (found.length !== 1) throw new Error(`Se esperaba una petición a ${describe_(match)} y hubo ${found.length}.`);
    return found[0];
  }

  expectNone(match: Match): void {
    const found = this.match(match);
    if (found.length > 0) throw new Error(`No se esperaba ninguna petición a ${describe_(match)} y hubo ${found.length}.`);
  }

  verify(): void {
    if (this.open.length === 0) return;
    throw new Error(`Quedaron peticiones sin responder: ${this.open.map(({ request: r }) => `${r.method} ${r.urlWithParams}`).join(', ')}`);
  }
}

const describe_ = (match: Match) => (typeof match === 'function' ? 'la condición' : JSON.stringify(match));

export function provideHttpClientTesting(): Provider {
  const controller = new HttpTestingController();
  return [
    { provide: HttpTestingController, useValue: controller },
    { provide: HttpBackend, useValue: controller },
  ];
}
