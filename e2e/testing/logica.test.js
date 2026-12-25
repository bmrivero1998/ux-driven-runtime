/** `@uxdriven/runtime/testing` sin navegador. La ejecuta `testing.test.js` en un proyecto nuevo. */
import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { createContext, mockDialogs, mockHttp, renderScreen, reset, waitFor } from '@uxdriven/runtime/testing';

const { http, session, store } = UXDriven;
const { confirm, toast } = UXDriven; // quien lo guarda al importar usa también las respuestas de mockDialogs
const lista = store({ items: [{ n: 1 }], nota: undefined, get total() { return this.items.length; }, agregar(n) { this.items.push({ n }); } });

afterEach(reset);

test('mockHttp: parámetros, consulta, cuerpo, estados y peticiones hechas', async () => {
  const { requests } = mockHttp({
    'GET /productos/:id': ({ params, query }) => ({ ...params, ...query }),
    'GET /productos/nuevo': 'gana la primera que coincide',
    'POST /productos': async ({ body, headers }) => ({ ...body, tipo: headers.get('Content-Type') }),
    'DELETE /productos/:id': undefined,
    'GET /roto': () => Response.json({ message: 'Hoy no hay.' }, { status: 409 }),
    'GET /texto': new Response('hola'),
    'GET https://otra.com/v1/*': [1],
  });
  assert.deepEqual(await http.get('/productos/caf%C3%A9', { params: { pagina: 2 } }), { id: 'café', pagina: '2' });
  assert.deepEqual(await http.get('productos/nuevo'), { id: 'nuevo' });
  assert.deepEqual(await http.post('/productos', { nombre: 'Té' }), { nombre: 'Té', tipo: 'application/json' });
  assert.equal(await http.delete('/productos/1'), null);
  await assert.rejects(http.get('/roto'), { status: 409, message: 'Hoy no hay.' });
  assert.equal(await http.get('/texto'), 'hola');
  assert.equal(await http.get('/texto'), 'hola'); // la misma respuesta sirve otra vez
  assert.deepEqual(await http.get('https://otra.com/v1/a/b'), [1]);
  assert.deepEqual(requests.map(({ method }) => method).join(), 'GET,GET,POST,DELETE,GET,GET,GET,GET');
  assert.throws(() => mockHttp({ '/sin-metodo': 1 }), /"GET \/productos"/);
});

test('mockHttp: acentos, sin conexión, y una petición que se cancela', async () => {
  mockHttp({ 'GET /categorías/:id': ({ params }) => params, 'GET /caída': () => { throw new Error('sin red'); }, 'GET /lento': () => new Promise(() => {}) });
  assert.deepEqual(await http.get('/categorías/té verde'), { id: 'té verde' });
  await assert.rejects(http.get('/caída'), { kind: 'network' });
  await assert.rejects(http.get('/lento', { timeout: 10 }), { kind: 'timeout' });
  const cancelada = () => {
    const controller = new AbortController();
    setTimeout(() => controller.abort(), 10);
    return controller.signal;
  };
  await assert.rejects(http.get('/lento', { signal: cancelada() }), { kind: 'aborted' });
  // Como la red, deja de esperar: si no, Node tardaría en terminar lo que dure el tiempo límite.
  await assert.rejects(http.config.fetch('http://localhost/lento', { signal: cancelada() }), { name: 'AbortError' });
});

test('createContext: errores por campo, formulario vaciado y una petición que se cancela al salir', async () => {
  mockHttp({ 'POST /gastos': () => Response.json({ detalle: 'Supera el límite.' }, { status: 422 }), 'GET /lento': () => new Promise(() => {}) });
  const submit = async ({ values, setErrors, reset }) => {
    try {
      await http.post('/gastos', values);
      reset({ fecha: values.fecha });
    } catch (error) {
      if (error.status === 422) return setErrors({ monto: error.data?.detalle });
      throw error;
    }
  };
  const context = createContext({ values: { monto: '50', fecha: 'hoy' } });
  await submit(context);
  assert.deepEqual([context.fieldErrors, context.resets], [{ monto: 'Supera el límite.' }, []]);
  mockHttp({ 'POST /gastos': null });
  await submit(context);
  assert.deepEqual(context.resets, [{ fecha: 'hoy' }]);
  assert.equal(context.signal.aborted, false);

  const salir = new AbortController();
  const load = ({ signal }) => http.get('/lento', { signal });
  const cargando = load(createContext({ signal: salir.signal }));
  salir.abort();
  await assert.rejects(cargando, { kind: 'aborted' });
});

test('mockHttp: una petición sin respuesta dice cuál es', async (t) => {
  const { mock } = t.mock.method(console, 'error', () => {});
  mockHttp({ 'GET /a': 1 });
  await assert.rejects(http.post('/b'), { kind: 'network' });
  assert.match(mock.calls[0].arguments[0], /"POST \/b".*GET \/a/);
});

test('mockHttp usa la configuración de la app, y reset la devuelve', async () => {
  const antes = http.config;
  mockHttp({ 'GET /x': { data: 7 } }, { baseUrl: '/api', parse: 'data', headers: { 'X-Clave': 'a' } });
  assert.equal(await http.get('/x'), 7);
  reset();
  assert.equal(http.config, antes);
});

test('reset devuelve los stores a como se crearon', () => {
  lista.items[0].n = 5;
  lista.agregar(2);
  lista.nota = 'x';
  lista.sobra = true;
  reset();
  assert.deepEqual(lista.items, [{ n: 1 }]);
  assert.equal(lista.nota, undefined);
  assert.equal('sobra' in lista, false);
  lista.agregar(3); // las funciones siguen
  reset();
  assert.equal(lista.total, 1);
});

test('createContext: lo que escribe setValues', () => {
  const context = createContext();
  context.setValues({ nombre: 'Ana' });
  context.setValues({ edad: 3 });
  assert.deepEqual(context.fieldValues, { nombre: 'Ana', edad: 3 });
});

test('createContext copia los datos, y reúne lo que hizo la acción', () => {
  const data = { cliente: { nombre: 'Ana' }, lista };
  const context = createContext({ data, params: { id: '1' }, route: { query: { q: 'a' } } });
  context.data.cliente.nombre = 'Eva';
  context.go('/a');
  context.close(3);
  assert.equal(data.cliente.nombre, 'Ana');
  assert.equal(context.data.lista, lista); // un store se comparte
  assert.deepEqual([context.visited, context.closedWith, context.route.path, context.route.query], [['/a'], [3], '/', { q: 'a' }]);
});

test('los datos del contexto se observan como en la pantalla', async () => {
  const { data } = createContext({ data: { n: 0 } });
  const vistos = [];
  const parar = UXDriven.watch(() => data.n, (n) => vistos.push(n));
  setTimeout(() => data.n++, 20);
  await waitFor(() => vistos.length === 1);
  parar();
});

test('mockDialogs: respuestas fijas, con una función y por defecto', async () => {
  await assert.rejects(confirm('¿Sí?'), /mockDialogs/);
  toast('sin efecto');
  assert.equal(await (mockDialogs(), confirm('¿Sí?')), false);
  const { toasts, confirms } = mockDialogs({ confirm: (text) => text.includes('uno'), modal: { pago: 'Tarjeta' } });
  assert.deepEqual([await confirm('uno', { danger: true }), await confirm('dos')], [true, false]);
  assert.deepEqual(await UXDriven.modal(() => assert.fail('no se descarga')), { pago: 'Tarjeta' });
  toast('Listo', { type: 'success' });
  assert.deepEqual(toasts, [{ text: 'Listo', type: 'success' }]);
  assert.deepEqual(confirms, [{ text: 'uno', danger: true }, { text: 'dos' }]);
});

test('una sesión abierta en una prueba no llega a la siguiente', async () => {
  await session.set({ access: 'a', user: { nombre: 'Ana', roles: ['admin'] } });
  assert.equal(session.hasRole('admin'), true);
  reset();
  assert.equal(session.isLoggedIn, false);

  const { requests } = mockHttp({ 'POST /login': { token: 't', user: { nombre: 'Eva' } }, 'GET /yo': {} });
  session.configure({ login: '/login' });
  await session.login({ clave: 'x' });
  await http.get('/yo');
  assert.equal(requests[1].headers.get('Authorization'), 'Bearer t');
  reset();
  assert.equal(session.user, null);
  const despues = mockHttp({ 'GET /yo': {} });
  await http.get('/yo');
  assert.equal(despues.requests[0].headers.get('Authorization'), null);
});

test('reset borra también la sesión guardada, sin avisar al servidor', async () => {
  const guardado = new Map();
  const storage = { get: () => guardado.get('s'), set: (texto) => guardado.set('s', texto), remove: () => guardado.delete('s') };
  const { requests } = mockHttp({ 'POST /login': { token: 't' }, 'POST /logout': null });
  session.configure({ login: '/login', logout: '/logout', storage });
  await session.login({ clave: 'x' });
  assert.equal(guardado.size, 1);
  reset();
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(guardado.size, 0);
  assert.equal(requests.length, 1);
});

// Al importar un servicio aún no hay respuestas: crear el cliente no debe pedir nada.
const pagos = UXDriven.createHttp({ baseUrl: 'https://pagos.ejemplo.com/v1', session: { login: '/entrar', logout: '/salir', refresh: '/renovar', me: '/yo' } });
const rh = UXDriven.createHttp({ baseUrl: '/api/rh', session: { mode: 'cookie', login: '/entrar', logout: '/salir', me: '/yo' } });

test('los clientes de createHttp: mockHttp les responde, y su sesión no llega a la prueba siguiente', async () => {
  for (const intento of [1, 2]) {
    const { requests } = mockHttp({
      'POST https://pagos.ejemplo.com/v1/entrar': { token: 'p' },
      'GET https://pagos.ejemplo.com/v1/yo': { nombre: 'Beto' },
      'GET https://pagos.ejemplo.com/v1/saldo': ({ headers }) => headers.get('Authorization'),
      'POST /api/rh/entrar': null,
      'GET /api/rh/yo': { nombre: 'Rita' },
      'GET /pedidos': ({ headers }) => headers.get('Authorization'),
    }, { baseUrl: '/api/ventas' });
    assert.deepEqual([pagos.session.ready, pagos.session.isLoggedIn, rh.session.isLoggedIn], [true, false, false], `intento ${intento}`);
    await pagos.session.login({ pin: 1 });
    await rh.session.login({ pin: 2 });
    assert.deepEqual([pagos.session.user.nombre, rh.session.user.nombre], ['Beto', 'Rita']);
    assert.deepEqual([await pagos.get('/saldo'), await http.get('/pedidos')], ['Bearer p', null]);
    reset();
    assert.deepEqual([pagos.session.isLoggedIn, rh.session.isLoggedIn, pagos.config.baseUrl], [false, false, 'https://pagos.ejemplo.com/v1']);
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(requests.length, 6, 'ni al cerrar ni al empezar otra vez se pide nada');
  }
});

test('una acción que usa otra API: el error en su campo, y su sesión caduca sin tocar la de la app', async () => {
  let respuesta = Response.json({ detalle: 'Sin saldo.' }, { status: 422 });
  mockHttp({ 'POST https://pagos.ejemplo.com/v1/cobros': () => respuesta, 'POST https://pagos.ejemplo.com/v1/renovar': () => new Response(null, { status: 401 }), 'GET https://pagos.ejemplo.com/v1/yo': { nombre: 'Beto' } });
  const cobrar = async ({ values, setErrors, signal }) => {
    try {
      await pagos.post('/cobros', values, { signal });
    } catch (error) {
      if (error.status === 422) return setErrors({ monto: error.data?.detalle });
      throw error;
    }
  };
  session.configure({});
  await session.set({ access: 'a', user: { nombre: 'Ana' } });
  await pagos.session.set({ access: 'p' });
  const context = createContext({ values: { monto: 5 } });
  await cobrar(context);
  assert.deepEqual(context.fieldErrors, { monto: 'Sin saldo.' });
  assert.equal(pagos.session.user.nombre, 'Beto');

  respuesta = Response.json(null, { status: 401 });
  await assert.rejects(cobrar(context), { status: 401, message: 'Tu sesión terminó. Vuelve a entrar.' });
  assert.deepEqual([pagos.session.isLoggedIn, session.user.nombre], [false, 'Ana']);
});

test('mockHttp y createHttp: vale el último, también con uno que se crea después, y manda su propio `fetch`', async () => {
  mockHttp({ 'GET /api/rh/a': 1 });
  mockHttp({ 'GET /api/rh/a': 2, 'GET /api/otra/a': 3 });
  assert.equal(await rh.get('/a'), 2);
  assert.equal(await UXDriven.createHttp({ baseUrl: '/api/otra' }).get('/a'), 3);
  assert.equal(await UXDriven.createHttp({ baseUrl: 'https://x.com', fetch: async () => Response.json(4) }).get('/a'), 4);
});

test('registrar una pieza en Node no hace nada', () => {
  UXDriven.piece('mapa', () => assert.fail('no hay página'));
  assert.throws(() => UXDriven.piece('mapa'), /un nombre y una función/);
});

test('en un servidor, un cliente por petición: son independientes y no se avisa de claves repetidas', async () => {
  const { warn } = console;
  const warnings = [];
  console.warn = (...parts) => warnings.push(parts.join(' '));
  try {
    const [uno, dos] = [1, 2].map(() => UXDriven.createHttp({ baseUrl: 'https://x.com', session: {} }));
    await uno.session.set({ access: 'a' });
    assert.deepEqual([uno.session.isLoggedIn, dos.session.isLoggedIn, warnings], [true, false, []]);
  } finally {
    console.warn = warn;
  }
});

test('un store con un almacén propio funciona en Node, y uno async lo explica', async () => {
  let guardado = '{"n":3}';
  const conteo = store({ n: 0 }, { save: { key: 'conteo', storage: { get: () => guardado, set: (texto) => (guardado = texto), remove: () => {} } } });
  assert.equal(conteo.n, 3);
  conteo.n = 4;
  await waitFor(() => guardado === '{"n":4}');
  assert.throws(() => store({ n: 0 }, { save: { key: 'conteo', storage: { get: async () => guardado, set() {}, remove() {} } } }), /promesa/);
});

test('reset vuelve al idioma con el que se configuró', async () => {
  const messages = { es: { hola: 'Hola' }, en: async () => ({ default: { hola: 'Hello' } }) };
  await UXDriven.i18n.configure({ locale: 'es', messages });
  UXDriven.i18n.locale = 'en';
  await waitFor(() => UXDriven.t('hola') === 'Hello');
  await reset();
  assert.equal(UXDriven.t('hola'), 'Hola');
});

test('waitFor lanza el último error, y renderScreen explica que necesita un DOM', async () => {
  await assert.rejects(waitFor(() => assert.equal(1, 2), { timeout: 30 }), assert.AssertionError);
  await assert.rejects(waitFor(() => false, { timeout: 30 }), /en 30 ms solo devolvió false/);
  await assert.rejects(renderScreen({ template: '' }), /necesita un DOM/);
  assert.throws(() => UXDriven.createApp({ routes: {} }), /necesita un navegador/);
});
