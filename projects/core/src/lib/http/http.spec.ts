import { DEFAULT_XSRF, HTTP_INTERCEPTORS, HttpClient, HttpErrorResponse, HttpEventType, HttpInterceptor, HttpRequest, Injector } from '@ux-driven-viewer/core';

/** Un XMLHttpRequest que responde lo que diga la prueba. */
class FakeXhr {
  static readonly DONE = 4;
  static last: FakeXhr;
  readonly upload: any = {};
  readonly headers: Record<string, string> = {};
  method = '';
  url = '';
  body: any;
  status = 0;
  statusText = '';
  response: any = '';
  responseURL = '';
  readyState = 1;
  aborted = false;
  onload!: () => void;
  onerror!: (event: any) => void;

  constructor() {
    FakeXhr.last = this;
  }
  open(method: string, url: string) {
    this.method = method;
    this.url = url;
  }
  setRequestHeader(name: string, value: string) {
    this.headers[name.toLowerCase()] = value;
  }
  send(body: any) {
    this.body = body;
  }
  abort() {
    this.aborted = true;
  }
  respond(status: number, response: string, statusText = '') {
    Object.assign(this, { status, response, statusText, readyState: 4 });
    this.onload();
  }
}

describe('HttpClient', () => {
  const realXhr = window.XMLHttpRequest;
  let http: HttpClient;

  beforeEach(() => {
    (window as any).XMLHttpRequest = FakeXhr;
    http = new Injector().get(HttpClient);
  });
  afterEach(() => {
    window.XMLHttpRequest = realXhr;
    document.cookie = 'XSRF-TOKEN=; max-age=0';
  });

  const failure = (respond: () => void, method = 'GET', url = '/api'): HttpErrorResponse => {
    let error!: HttpErrorResponse;
    http.request(method, url).subscribe({ error: (e) => (error = e) });
    respond();
    return error;
  };

  it('interpreta JSON, quita el prefijo XSSI y trata el cuerpo vacío como null', () => {
    const bodies: unknown[] = [];
    http.get('/api').subscribe((body) => bodies.push(body));
    FakeXhr.last.respond(200, `)]}',\n{"a":1}`);
    http.get('/api').subscribe((body) => bodies.push(body));
    FakeXhr.last.respond(204, '');
    expect(bodies).toEqual([{ a: 1 }, null]);
    expect(FakeXhr.last.headers['accept']).toBe('application/json, text/plain, */*');
  });

  it('agrega los params a la url', () => {
    http.get('/api?x=1', { params: { q: 'a&b c', n: 2 } }).subscribe();
    expect(FakeXhr.last.url).toBe('/api?x=1&q=a%26b%20c&n=2');
  });

  it('elige el Content-Type según el cuerpo y respeta el que se indique', () => {
    http.post('/api', { a: 1 }).subscribe();
    expect([FakeXhr.last.body, FakeXhr.last.headers['content-type']]).toEqual(['{"a":1}', 'application/json']);
    http.post('/api', new FormData()).subscribe();
    expect(FakeXhr.last.headers['content-type']).toBeUndefined();
    http.post('/api', '<a/>', { headers: { 'Content-Type': 'text/xml' } }).subscribe();
    expect(FakeXhr.last.headers['content-type']).toBe('text/xml');
  });

  it('un código de error, un JSON inválido y un fallo de red llegan como HttpErrorResponse', () => {
    const notFound = failure(() => FakeXhr.last.respond(404, '<h1>No</h1>', 'Not Found'));
    expect(notFound).toBeInstanceOf(HttpErrorResponse);
    expect([notFound.status, notFound.error, notFound.message]).toEqual([404, '<h1>No</h1>', 'Http failure response for /api: 404 Not Found']);

    const badJson = failure(() => FakeXhr.last.respond(200, '{mal'));
    expect([badJson.status, badJson.error.text]).toEqual([200, '{mal']);

    const offline = failure(() => FakeXhr.last.onerror(new ProgressEvent('error')));
    expect([offline.status, offline.statusText]).toEqual([0, 'Unknown Error']);
  });

  it('informa del avance de la subida y termina con la respuesta', () => {
    const events: any[] = [];
    http.request('POST', '/api', { body: 'x', observe: 'events', reportProgress: true, responseType: 'text' }).subscribe((e) => events.push(e));
    FakeXhr.last.upload.onprogress({ loaded: 1, total: 2, lengthComputable: true });
    FakeXhr.last.respond(201, 'listo');
    expect(events.map((e) => e.type)).toEqual([HttpEventType.Sent, HttpEventType.UploadProgress, HttpEventType.Response]);
    expect([events[1].total, events[2].body]).toEqual([2, 'listo']);
  });

  it('cancelar la suscripción aborta la petición en curso', () => {
    http.get('/api').subscribe().unsubscribe();
    expect(FakeXhr.last.aborted).toBeTrue();
  });

  it('envía el token XSRF solo al modificar datos en una URL relativa', () => {
    document.cookie = 'XSRF-TOKEN=abc%3D';
    http.post('/api', {}).subscribe();
    expect(FakeXhr.last.headers['x-xsrf-token']).toBe('abc=');
    http.get('/api').subscribe();
    expect(FakeXhr.last.headers['x-xsrf-token']).toBeUndefined();
    http.post('https://otro.com/api', {}).subscribe();
    expect(FakeXhr.last.headers['x-xsrf-token']).toBeUndefined();
    for (const url of ['//otro.com/api', '/\\otro.com/api', '/\n/otro.com/api']) {
      http.post(url, {}).subscribe();
      expect(FakeXhr.last.headers['x-xsrf-token']).withContext(url).toBeUndefined();
    }
  });

  it('la protección XSRF por defecto se puede quitar', () => {
    document.cookie = 'XSRF-TOKEN=abc';
    let enabled = false;
    http = new Injector([{ provide: DEFAULT_XSRF, useValue: () => enabled }]).get(HttpClient);
    http.post('/api', {}).subscribe();
    expect(FakeXhr.last.headers['x-xsrf-token']).toBeUndefined();
    enabled = true;
    http.post('/api', {}).subscribe();
    expect(FakeXhr.last.headers['x-xsrf-token']).toBe('abc');
  });

  it('envía las cookies de otro origen solo si se pide', () => {
    http.get('https://otro.com/api').subscribe();
    expect((FakeXhr.last as any).withCredentials).toBeFalsy();
    http.get('https://otro.com/api', { withCredentials: true }).subscribe();
    expect((FakeXhr.last as any).withCredentials).toBeTrue();
  });

  it('los interceptores pueden agregar cabeceras', () => {
    const auth: HttpInterceptor = (request: HttpRequest, next) => {
      request.headers.set('Authorization', 'Bearer 1');
      return next(request);
    };
    http = new Injector([{ provide: HTTP_INTERCEPTORS, useValue: [auth] }]).get(HttpClient);
    http.get('/api').subscribe();
    expect(FakeXhr.last.headers['authorization']).toBe('Bearer 1');
  });
});
