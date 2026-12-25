import { failure, fakeServer, json } from '../../../testing/fake-server';
import { createHttp } from '../session/create-http';
import { HttpError } from './http';

describe('http', () => {
  it('une la URL y los params, y envía e interpreta JSON', async () => {
    const { fetch, calls } = fakeServer(({ method }) => (method === 'DELETE' ? new Response(null, { status: 204 }) : json({ a: 1 }, 200)));
    const http = createHttp({ baseUrl: 'https://api.test/v1/', fetch });

    expect(await http.get('/productos', { params: { q: 'té & más', pagina: 0, vacio: null, nada: undefined, tag: ['a', 'b'] } })).toEqual({ a: 1 });
    expect(calls[0].url).toBe('https://api.test/v1/productos?q=t%C3%A9+%26+m%C3%A1s&pagina=0&tag=a&tag=b');
    await http.post('productos?x=1', { nombre: 'Té' }, { params: { y: 2 } });
    expect(calls[1].path).toBe('/v1/productos?x=1&y=2');
    expect(calls[1].body).toEqual({ nombre: 'Té' });
    expect(await http.delete('/productos/1')).toBeNull();
    await http.request('report', 'https://otro.test/x');
    expect([calls[3].method, calls[3].url]).toEqual(['REPORT', 'https://otro.test/x']);
  });

  it('una API de una sola URL: la vacía es la propia baseUrl', async () => {
    const { fetch, calls } = fakeServer(() => json({}));
    await createHttp({ baseUrl: 'https://api.test/graphql', fetch }).post('', {});
    expect(calls[0].url).toBe('https://api.test/graphql');
  });

  it('lee la configuración al hacer la petición, no al crear el cliente', async () => {
    const { fetch, calls } = fakeServer(() => json(null));
    const http = createHttp();
    const { get } = http;
    http.config = { baseUrl: 'https://api.test', fetch };
    await get('/x');
    expect(calls[0].url).toBe('https://api.test/x');
  });

  it('no toca FormData, URLSearchParams, Blob ni texto; una respuesta que no es JSON llega como texto', async () => {
    const { fetch, calls } = fakeServer(() => new Response('hola'));
    const http = createHttp({ baseUrl: 'https://api.test', fetch });
    for (const body of [new FormData(), new URLSearchParams('a=1'), new Blob(['x']), 'texto']) {
      expect(await http.post('/x', body)).toBe('hola');
      expect(calls.at(-1)!.body).toBe(body);
      expect(calls.at(-1)!.headers.has('Content-Type')).toBe(false);
    }
    expect(await (await http.get<Blob>('/x', { as: 'blob' })).text()).toBe('hola');
    expect((await http.get<Response>('/x', { as: 'response' })).status).toBe(200);
  });

  it('cabeceras: las configuradas (también con una función async) solo van a tu API', async () => {
    const { fetch, calls } = fakeServer(() => json(null));
    const http = createHttp({
      baseUrl: 'https://api.test',
      origins: ['https://archivos.test'],
      headers: async ({ method }) => ({ 'X-Api-Key': 'k1', 'X-Metodo': method, 'X-Nada': null }),
      credentials: 'include',
      fetch,
    });
    await http.get('/x', { headers: { 'X-Propia': '1' } });
    expect(Object.fromEntries(calls[0].headers)).toEqual(jasmine.objectContaining({ 'x-api-key': 'k1', 'x-metodo': 'GET', 'x-propia': '1' }));
    expect(calls[0].headers.has('X-Nada')).toBe(false);
    expect(calls[0].init.credentials).toBe('include');
    await http.get('https://archivos.test/x');
    expect(calls[1].headers.get('X-Api-Key')).toBe('k1');
    for (const url of ['https://otro.test/x', '//otro.test/x', 'http://api.test/x', 'https://api.test.otro.test/x', 'https://api.test@otro.test/x']) {
      await http.get(url);
      expect(calls.at(-1)!.headers.has('X-Api-Key')).withContext(url).toBe(false);
      expect(calls.at(-1)!.init.credentials).withContext(url).toBeUndefined();
    }
  });

  it('reintenta lo que se puede repetir, respeta Retry-After y no repite un POST', async () => {
    let fails = 2;
    const { fetch, calls } = fakeServer(() => (fails-- > 0 ? json(null, 503, { 'Retry-After': '0' }) : json('ok')));
    const http = createHttp({ baseUrl: 'https://api.test', fetch });
    expect(await http.get('/x')).toBe('ok');
    expect(calls.length).toBe(3);

    fails = 9;
    expect((await failure(http.post('/x', {}, { retries: 5 }))).status).toBe(503);
    expect(calls.length).toBe(4);
    expect((await failure(http.put('/x', {}, { retries: 1 }))).status).toBe(503);
    expect(calls.length).toBe(6);
    expect((await failure(http.get('/x', { retries: 0 }))).status).toBe(503);
    expect(calls.length).toBe(7);
  });

  it('un 4xx no se reintenta', async () => {
    const { fetch, calls } = fakeServer(() => json(null, 404));
    await failure(createHttp({ baseUrl: 'https://api.test', fetch }).get('/x'));
    expect(calls.length).toBe(1);
  });

  it('distingue red, tiempo agotado y cancelación; cancelar corta también la espera entre intentos', async () => {
    const offline = createHttp({ baseUrl: 'https://api.test', retries: 0, fetch: () => Promise.reject(new TypeError('Failed to fetch')) });
    const network = await failure(offline.get('/x'));
    expect(network instanceof HttpError).toBe(true);
    expect([network.kind, network.status, network.url]).toEqual(['network', 0, 'https://api.test/x']);
    expect(network.message).toContain('conectar');

    // Un transporte que no hace caso de `signal`.
    const slow = createHttp({ baseUrl: 'https://api.test', timeout: 10, retries: 0, fetch: () => new Promise(() => undefined) });
    expect((await failure(slow.get('/x'))).kind).toBe('timeout');
    const controller = new AbortController();
    const pending = failure(slow.get('/x', { timeout: 0, signal: controller.signal }));
    controller.abort();
    expect((await pending).kind).toBe('aborted');

    const { fetch, calls } = fakeServer(() => json(null, 503, { 'Retry-After': '5' }));
    const other = new AbortController();
    const waiting = failure(createHttp({ baseUrl: 'https://api.test', fetch }).get('/x', { signal: other.signal }));
    await new Promise((resolve) => setTimeout(resolve, 10));
    other.abort();
    expect((await waiting).kind).toBe('aborted');
    expect(calls.length).toBe(1);
    expect((await failure(createHttp({ fetch }).get('https://api.test/x', { signal: other.signal }))).kind).toBe('aborted');
    expect(calls.length).toBe(1);
  });

  it('con `as: response`, cancelar corta también la lectura del cuerpo', async () => {
    const { fetch, calls } = fakeServer(() => new Response('hola'));
    const controller = new AbortController();
    await createHttp({ baseUrl: 'https://api.test', fetch }).get('/x', { as: 'response', signal: controller.signal });
    controller.abort();
    expect(calls[0].init.signal!.aborted).toBe(true);
  });

  it('una cabecera Content-Type para toda la app no estropea un FormData', async () => {
    const { fetch, calls } = fakeServer(() => json(null));
    const http = createHttp({ baseUrl: 'https://api.test', fetch, headers: { 'Content-Type': 'application/vnd.api+json' } });
    await http.post('/x', new FormData());
    await http.post('/x', {});
    expect(calls.map((call) => call.headers.get('Content-Type'))).toEqual([null, 'application/vnd.api+json']);
  });

  it('CSRF: devuelve la cookie en la cabecera, solo a tu API y al modificar', async () => {
    document.cookie = 'mi_csrf=a%20b';
    const { fetch, calls } = fakeServer(() => json(null));
    const http = createHttp({ csrf: { cookie: 'mi_csrf', header: 'X-Mi-Csrf' }, fetch });
    await http.post('/x', {});
    await http.get('/x');
    await http.post('https://otro.test/x', {});
    document.cookie = 'mi_csrf=; max-age=0';
    expect(calls.map((call) => call.headers.get('X-Mi-Csrf'))).toEqual(['a b', null, null]);
  });

  describe('mensaje de error', () => {
    const messageOf = async (response: Response, config = {}) =>
      (await failure(createHttp({ baseUrl: 'https://api.test', retries: 0, fetch: async () => response, ...config }).get('/x'))).message;

    it('usa la frase del servidor si la hay, y si no una propia', async () => {
      expect(await messageOf(json({ message: 'El correo ya existe' }, 422))).toBe('El correo ya existe');
      expect(await messageOf(json({ error: { message: 'Sin existencias hoy' } }, 409))).toBe('Sin existencias hoy');
      expect(await messageOf(json({ type: 'about:blank', title: 'Bad', detail: 'Falta el nombre' }, 400))).toBe('Falta el nombre');
      expect(await messageOf(json({ error: 'invalid_grant' }, 400))).toBe('No se pudo completar la petición.');
      expect(await messageOf(new Response('<h1>Not found here</h1>', { status: 404 }))).toBe('No encontramos lo que buscas.');
      expect(await messageOf(json({ message: 'NullPointer at Foo.java:12' }, 500))).toContain('no está disponible');
    });

    it('se puede decir dónde está, o escribirlo', async () => {
      expect(await messageOf(json({ fallo: { texto: 'Ay' } }, 500), { errorMessage: 'fallo.texto' })).toBe('Ay');
      expect(await messageOf(json({ codigo: 7 }, 400), { errorMessage: (e: HttpError) => (e.data?.codigo === 7 ? 'Código siete' : null) })).toBe('Código siete');
      expect(await messageOf(json({}, 404), { errorMessage: (e: HttpError) => (e.data?.codigo === 7 ? 'Código siete' : null) })).toContain('No encontramos');
    });

    it('el error que lanza `parse` gana a `errorMessage`; si no trae texto, no', async () => {
      const failWith = (message: string) => ({
        errorMessage: ({ status }: HttpError) => `Error al consultar: ${status}`,
        parse: () => {
          throw new Error(message);
        },
      });
      expect(await messageOf(json({ success: false }), failWith('No hay cupo.'))).toBe('No hay cupo.');
      expect(await messageOf(json({ success: false }), failWith(''))).toBe('Error al consultar: 200');
    });
  });

  it('una función `errorMessage` que falla deja el mensaje por defecto, también sin respuesta', async () => {
    const log = spyOn(console, 'error');
    const http = createHttp({ baseUrl: 'https://api.test', timeout: 10, retries: 0, fetch: () => new Promise(() => undefined), errorMessage: (error) => error.data.mensaje });
    const error = await failure(http.get('/x'));
    expect([error.kind, error.message]).toEqual(['timeout', 'El servidor tardó demasiado en responder.']);
    expect(log).toHaveBeenCalled();
  });

  describe('se adapta a cada backend', () => {
    it('sobre { ok, data, error } con 200 siempre', async () => {
      const { fetch } = fakeServer(({ path }) => json(path === '/bien' ? { ok: true, data: [1] } : { ok: false, error: 'Sin saldo' }));
      const http = createHttp({
        baseUrl: 'https://api.test',
        fetch,
        parse: (body) => {
          if (!body.ok) throw new Error(body.error);
          return body.data;
        },
      });
      expect(await http.get('/bien')).toEqual([1]);
      const error = await failure(http.get('/mal'));
      expect(error instanceof HttpError).toBe(true);
      expect([error.kind, error.status, error.message, error.data.ok]).toEqual(['http', 200, 'Sin saldo', false]);
    });

    it('una respuesta vacía no trae sobre: es `null`, y solo la ve el `parse` de esa petición', async () => {
      const fetch = async () => new Response(null, { status: 204, headers: { 'X-Id': '7' } });
      for (const parse of ['data', (body: any) => body.data]) expect(await createHttp({ baseUrl: 'https://api.test', fetch, parse }).delete('/x')).toBeNull();
      expect(await createHttp({ baseUrl: 'https://api.test', fetch }).get('/x', { parse: (_, response) => response.headers.get('X-Id') })).toBe('7');
    });

    it('sobre que solo envuelve: basta la ruta', async () => {
      const { fetch } = fakeServer(() => json({ resultado: { items: [1, 2] } }));
      expect(await createHttp({ baseUrl: 'https://api.test', fetch, parse: 'resultado.items' }).get('/x')).toEqual([1, 2]);
    });

    it('GraphQL', async () => {
      const { fetch, calls } = fakeServer(({ body }) => json(body.query.includes('mal') ? { errors: [{ message: 'No existe el campo' }] } : { data: { yo: 'Ana' } }));
      const http = createHttp({
        baseUrl: 'https://api.test/graphql',
        fetch,
        parse: ({ data, errors }) => {
          if (errors) throw new Error(errors[0].message);
          return data;
        },
      });
      expect(await http.post('', { query: '{ yo }' })).toEqual({ yo: 'Ana' });
      expect(calls[0].path).toBe('/graphql');
      expect((await failure(http.post('', { query: '{ mal }' }))).message).toBe('No existe el campo');
    });

    it('total de páginas en una cabecera, solo en una petición', async () => {
      const { fetch } = fakeServer(() => json([1], 200, { 'X-Total': '40' }));
      const http = createHttp({ baseUrl: 'https://api.test', fetch });
      expect(await http.get('/x', { parse: (items, response) => ({ items, total: Number(response.headers.get('X-Total')) }) })).toEqual({ items: [1], total: 40 });
    });

    it('cuerpos de formulario y arreglos con corchetes', async () => {
      const { fetch, calls } = fakeServer(() => json(null));
      const http = createHttp({
        baseUrl: 'https://api.test',
        fetch,
        serializeBody: (body) => new URLSearchParams(body as Record<string, string>),
        serializeQuery: (params) => Object.entries(params).map(([name, value]) => `${name}[]=${value}`).join('&'),
      });
      await http.post('/x', { a: 1, b: 'dos' }, { params: { id: 3 } });
      expect(String(calls[0].body)).toBe('a=1&b=dos');
      expect(calls[0].headers.has('Content-Type')).toBe(false); // lo pone fetch
      expect(calls[0].path).toBe('/x?id[]=3');
    });

    it('un fallo de programación en `parse` no se disfraza de error del servidor', async () => {
      const { fetch } = fakeServer(() => json(null));
      expect(await failure(createHttp({ baseUrl: 'https://api.test', fetch, parse: (body) => body.data }).get('/x'))).toBeInstanceOf(TypeError);
    });

    it('un JSON roto falla sin citar la respuesta', async () => {
      const fetch = async () => new Response('SECRETO{', { headers: { 'Content-Type': 'application/json' } });
      expect((await failure(createHttp({ baseUrl: 'https://api.test', fetch }).get('/x'))).message).toBe('La respuesta del servidor no es válida.');
    });
  });
});
