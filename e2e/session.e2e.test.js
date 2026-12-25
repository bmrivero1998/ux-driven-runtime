/**
 * Pruebas e2e de `http`, `session` y las rutas privadas, contra servidores
 * locales de verdad: la app de `app/` con la API de demostración, y apps
 * mínimas contra una API que cada prueba programa. Hay un segundo origen, que
 * nunca debe recibir la credencial.
 */
const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { chromium } = require('playwright');
const { createServer: createDemoApi } = require('../scripts/mock-api');
const { serveApp } = require('../scripts/lib/http');

const APP = path.resolve(__dirname, '..', 'dist', 'app');
const WIDGET = path.resolve(__dirname, '..', 'dist', 'elements', 'ux-driven-viewer.js');
const HOST = '<!DOCTYPE html><meta charset="utf-8"><link rel="icon" href="data:,"><script src="/ux-driven-viewer.js"></script><nav><b data-text="session.user.nombre"></b></nav><div id="app"></div><script type="module" src="/index.js"></script>';

let servers, browser, templateUrl, baseUrl, otherUrl, context, page, errors;
/** Lo que programa cada prueba: el `index.js` de la app y su API. */
let index, api;
/** Lo que recibió cada servidor: `{ method, url, headers, body }`. */
let calls, otherCalls;

const listen = (handler) =>
  new Promise((resolve) => {
    const server = http.createServer(handler);
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
const urlOf = (server) => `http://127.0.0.1:${server.address().port}`;
const deferred = () => {
  let resolve;
  const promise = new Promise((done) => (resolve = done));
  return { promise, resolve };
};

before(async () => {
  assert.ok(fs.existsSync(path.join(APP, 'index.html')), 'Falta dist/app: ejecuta `npm run build`.');
  const demoApi = createDemoApi().listeners('request')[0];
  const template = await listen((req, res) => (req.url.startsWith('/api/') ? demoApi(req, res) : serveApp(APP, req, res)));

  const record = async (list, req) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    const call = { method: req.method, url: req.url, headers: req.headers, body };
    list.push(call);
    return call;
  };
  const app = await listen(async (req, res) => {
    const { pathname } = new URL(req.url, 'http://x');
    const js = (text) => res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' }).end(text);
    if (pathname === '/ux-driven-viewer.js') return js(fs.readFileSync(WIDGET));
    if (pathname === '/index.js') return js(index);
    if (pathname.startsWith('/screens/')) {
      calls.push({ method: 'GET', url: req.url, headers: req.headers });
      const name = path.basename(pathname, '.js');
      return js(`export const title = '${name}'; export const template = '<h1>${name}</h1><p>{{ session.user.nombre }}</p>';`);
    }
    if (!pathname.startsWith('/api/')) return res.writeHead(200, { 'Content-Type': 'text/html' }).end(HOST);

    const { status = 200, headers = {}, ...rest } = (await api(await record(calls, req))) ?? { status: 404 };
    res.writeHead(status, { 'Content-Type': 'application/json', ...headers }).end('json' in rest ? JSON.stringify(rest.json) : '');
  });
  const other = await listen(async (req, res) => {
    await record(otherCalls, req);
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, X-Api-Key, Content-Type' };
    res.writeHead(req.method === 'OPTIONS' ? 204 : req.url === '/redirigido' ? 200 : 401, { ...cors, 'Content-Type': 'application/json' }).end(req.method === 'OPTIONS' ? '' : '[]');
  });
  servers = [template, app, other];
  [templateUrl, baseUrl, otherUrl] = servers.map(urlOf);
  browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined, args: ['--no-sandbox'] });
});
after(async () => {
  await browser?.close();
  servers?.forEach((server) => (server.close(), server.closeAllConnections()));
});
beforeEach(async () => {
  calls = [];
  otherCalls = [];
  context = await browser.newContext();
  context.setDefaultTimeout(5000);
  page = await newPage();
  errors = [];
});
afterEach(async () => {
  await context.close();
  assert.deepEqual(errors, []);
});

async function newPage() {
  const created = await context.newPage();
  created.on('pageerror', (error) => errors.push(error.message));
  return created;
}
const heading = (name, target = page) => target.getByRole('heading', { level: 1, name, exact: true }).waitFor();
const where = (target = page) => target.url().replace(/^https?:\/\/[^/]+/, '');
const to = (url) => calls.filter((call) => call.url === url);
const cookieOf = ({ headers }, name) => new RegExp(`(?:^|; )${name}=([^;]*)`).exec(headers.cookie || '')?.[1];

/** Una app con una pantalla pública, una de entrar y dos privadas. */
const program = (session, extra = '') => `
  const { http, session } = UXDriven;
  const heading = (name) => ({ title: name, template: '<h1>' + name + '</h1>' });
  window.app = UXDriven.createApp({
    title: 'Prueba',
    http: { baseUrl: '/api', retries: 0 },
    session: ${session},
    routes: {
      '/': heading('Inicio'),
      '/login': heading('Entrar'),
      '/privada': { screen: () => import('/screens/privada.js'), auth: true },
      '/otra': { screen: () => import('/screens/otra.js'), auth: true },
      ${extra}
    },
  });
  // Los resultados se leen después: así la página puede cambiar de pantalla mientras tanto.
  window.results = {};
  window.ask = (name, promise) => { promise.then((value) => { results[name] = { value }; }, (e) => { results[name] = { kind: e.kind, status: e.status, message: e.message }; }); };
  window.ready = true;
`;
const JWT = `{ login: '/login', logout: '/logout', refresh: '/refresh' }`;
const started = (target = page) => target.waitForFunction(() => window.ready && UXDriven.session.ready);
const result = async (name, target = page) => {
  await target.waitForFunction((key) => window.results[key], name);
  return target.evaluate((key) => window.results[key], name);
};
const login = (who, target = page) => target.evaluate((name) => UXDriven.session.login({ nombre: name }), who);

/** Una API con JWT en JSON y el token de renovación en una cookie httpOnly. */
function jwtApi() {
  const state = { valid: new Map(), refresh: new Map(), count: 0, refuse: false, hold: null };
  const issue = (nombre) => {
    const id = ++state.count;
    state.valid.set(`access-${id}`, nombre);
    state.refresh.set(`refresh-${id}`, nombre);
    return {
      json: { token: `access-${id}`, user: { nombre } },
      headers: { 'Set-Cookie': `rt=refresh-${id}; HttpOnly; Path=/; SameSite=Lax` },
    };
  };
  api = async (call) => {
    const token = (call.headers.authorization || '').replace('Bearer ', '');
    if (call.url === '/api/login') return issue(JSON.parse(call.body).nombre);
    if (call.url === '/api/logout') {
      state.valid.delete(token);
      state.refresh.delete(cookieOf(call, 'rt'));
      return { status: 204, headers: { 'Set-Cookie': 'rt=; Path=/; Max-Age=0' } };
    }
    if (call.url === '/api/refresh') {
      if (state.hold) await state.hold.promise;
      const cookie = cookieOf(call, 'rt');
      const nombre = state.refresh.get(cookie);
      if (!nombre || state.refuse) return { status: 401, json: null };
      state.refresh.delete(cookie); // de un solo uso
      return issue(nombre);
    }
    const nombre = state.valid.get(token);
    if (state[call.url]) await state[call.url].promise;
    return nombre ? { json: { de: nombre, url: call.url } } : { status: 401, json: null };
  };
  return state;
}

test('la plantilla: entrar, volver a donde se iba, recargar y salir, con la API de demostración', async () => {
  const requested = [];
  page.on('request', (request) => requested.push(new URL(request.url()).pathname));
  const downloaded = (screen) => requested.some((url) => url.startsWith(`/immutable/${screen}-`));
  await page.goto(`${templateUrl}/`);
  await page.getByRole('link', { name: 'Mi cuenta' }).click();
  await heading('Entrar');
  assert.equal(where(), '/entrar?next=%2Fcuenta');
  assert.deepEqual([downloaded('entrar'), downloaded('cuenta')], [true, false], 'la pantalla privada no se descarga');

  await page.getByLabel('Contraseña').fill('mal');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.getByText('El correo o la contraseña no son correctos.').waitFor();
  await page.getByLabel('Contraseña').fill('demo');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await heading('Hola, Ana Demo');
  await page.getByText('A-102').waitFor();
  assert.equal(where(), '/cuenta');

  requested.length = 0;
  await page.reload();
  await heading('Hola, Ana Demo');
  assert.deepEqual([downloaded('entrar'), downloaded('cuenta')], [false, true], 'al recargar no pasa por la pantalla de entrar');
  await page.goto(`${templateUrl}/entrar`);
  await heading('Productos');
  await page.getByRole('link', { name: 'Mi cuenta' }).click();
  await page.getByRole('button', { name: 'Salir' }).click();
  await heading('Entrar');
  await page.goBack();
  await heading('Productos');
});

test('la plantilla sin ningún backend: lo público funciona y lo privado pide entrar', async (t) => {
  const alone = await listen((req, res) => serveApp(APP, req, res));
  t.after(() => (alone.close(), alone.closeAllConnections()));
  await page.goto(`${urlOf(alone)}/cuenta`);
  await heading('Entrar');
  await page.getByLabel('Contraseña').fill('demo');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.getByText('No encontramos lo que buscas.').waitFor();
  await page.getByRole('link', { name: 'Inicio' }).click();
  await page.getByText('Café').waitFor();
});

test('varios 401 a la vez: una sola renovación, y cada petición se repite una vez', async () => {
  const state = jwtApi();
  index = program(JWT);
  await page.goto(baseUrl);
  await started();
  await login('Ana');
  state.valid.clear();
  calls.length = 0;
  const values = await page.evaluate(() => Promise.all(['/a', '/b', '/c', '/d'].map((url) => UXDriven.http.get(url))));
  assert.deepEqual(values.map((value) => value.de), ['Ana', 'Ana', 'Ana', 'Ana']);
  assert.equal(to('/api/refresh').length, 1);
  assert.deepEqual(to('/api/a').map((call) => call.headers.authorization), ['Bearer access-1', 'Bearer access-2']);
  assert.equal(await page.evaluate(() => localStorage.length + sessionStorage.length), 0);

  // Al recargar, la sesión vuelve con la cookie httpOnly.
  await page.goto(`${baseUrl}/privada`);
  await heading('privada');
  await page.locator('nav').getByText('Ana').waitFor();
});

test('si la renovación falla: se cierra la sesión y, al entrar, se vuelve a la misma pantalla', async () => {
  const state = jwtApi();
  index = program(JWT);
  await page.goto(baseUrl);
  await started();
  await login('Ana');
  await page.evaluate(() => window.app.go('/privada?pagina=2#final'));
  await heading('privada');
  state.valid.clear();
  state.refuse = true;
  calls.length = 0;
  await page.evaluate(() => ['/a', '/b'].forEach((url) => window.ask(url, UXDriven.http.get(url))));
  await heading('Entrar');
  assert.equal(new URL(page.url()).searchParams.get('next'), '/privada?pagina=2#final');
  assert.deepEqual([(await result('/a')).status, (await result('/b')).status], [401, 401]);
  assert.equal(to('/api/refresh').length, 1);
  await login('Ana');
  await heading('privada');
  assert.equal(where(), '/privada?pagina=2#final');
});

test('carrera: lo que pidió Ana no le llega a Beto, ni su 401 le cierra la sesión', async () => {
  const state = jwtApi();
  index = program(JWT);
  await page.goto(baseUrl);
  await started();
  await login('Ana');
  state['/api/datos'] = deferred();
  state['/api/viejo'] = deferred();
  await page.evaluate(() => window.ask('datos', UXDriven.http.get('/datos')));
  await page.evaluate(() => window.ask('viejo', UXDriven.http.get('/viejo')));
  while (to('/api/datos').length + to('/api/viejo').length < 2) await page.waitForTimeout(10);
  await page.evaluate(() => UXDriven.session.logout());
  await login('Beto');
  state['/api/datos'].resolve();
  state['/api/viejo'].resolve();
  assert.equal((await result('datos')).kind, 'aborted');
  assert.ok((await result('viejo')).kind);
  assert.equal(await page.evaluate(() => UXDriven.session.user.nombre), 'Beto');
  assert.equal((await page.evaluate(() => UXDriven.http.get('/x'))).de, 'Beto');
});

test('carrera: salir mientras se renueva no revive la sesión, tampoco al recargar', async () => {
  const state = jwtApi();
  index = program(JWT);
  await page.goto(baseUrl);
  await started();
  await login('Ana');
  state.valid.clear();
  state.hold = deferred();
  await page.evaluate(() => window.ask('x', UXDriven.http.get('/x')));
  while (!to('/api/refresh').some((call) => cookieOf(call, 'rt') === 'refresh-1')) await page.waitForTimeout(10);
  await page.evaluate(() => window.ask('salir', UXDriven.session.logout()));
  assert.equal(await page.evaluate(() => UXDriven.session.isLoggedIn), false);
  state.hold.resolve();
  await result('salir');
  assert.equal((await result('x')).status, 401);
  assert.equal(await page.evaluate(() => UXDriven.session.isLoggedIn), false);
  await page.reload();
  await started();
  assert.equal(await page.evaluate(() => UXDriven.session.isLoggedIn), false);
});

test('dos pestañas: entrar y salir se propagan, y los tokens no viajan entre ellas', async () => {
  jwtApi();
  index = `
    const seen = new BroadcastChannel('ux-session');
    window.messages = [];
    seen.onmessage = ({ data }) => window.messages.push(data);
    ${program(JWT)}`;
  const second = await newPage();
  await page.goto(`${baseUrl}/privada`);
  await second.goto(`${baseUrl}/otra`);
  await heading('Entrar', page);
  await heading('Entrar', second);
  await login('Ana');
  await heading('privada', page);
  await heading('otra', second);
  assert.equal((await second.evaluate(() => UXDriven.http.get('/x'))).de, 'Ana');
  await second.evaluate(() => UXDriven.session.logout());
  await heading('Entrar', second);
  await heading('Entrar', page);
  assert.deepEqual(await page.evaluate(() => window.messages), ['login', 'logout']);
});

test('dos pestañas con el token en localStorage: no gastan dos veces el token de renovación', async () => {
  const valid = new Set();
  const refresh = new Set();
  let count = 0;
  const issue = () => {
    valid.add(`a${++count}`);
    refresh.add(`r${count}`);
    return { json: { access_token: `a${count}`, refresh_token: `r${count}`, user: { nombre: 'Ana' } } };
  };
  api = async ({ url, headers, body }) => {
    if (url === '/api/login') return issue();
    if (url === '/api/refresh') {
      const { refresh_token } = JSON.parse(body || '{}');
      await new Promise((resolve) => setTimeout(resolve, 100));
      return refresh.delete(refresh_token) ? issue() : { status: 401, json: null };
    }
    return valid.has((headers.authorization || '').slice(7)) ? { json: 'ok' } : { status: 401, json: null };
  };
  index = program(`{ login: '/login', refresh: '/refresh', storage: 'local' }`);
  const second = await newPage();
  await page.goto(baseUrl);
  await started();
  await login('Ana');
  await second.goto(`${baseUrl}/privada`);
  await heading('privada', second);
  valid.clear();
  calls.length = 0;
  const ask = (target) => target.evaluate(() => UXDriven.http.get('/x'));
  assert.deepEqual(await Promise.all([ask(page), ask(second)]), ['ok', 'ok']);
  assert.equal(to('/api/refresh').length, 1);
});

test('cookies: sin token en la página, con CSRF, y la sesión se recupera con `me`', async () => {
  let session = null;
  api = ({ url, headers, method }) => {
    if (url === '/api/entrar') return (session = 's1'), { status: 204, headers: { 'Set-Cookie': [`sid=s1; HttpOnly; Path=/`, 'csrf=c%201; Path=/'] } };
    const known = session && cookieOf({ headers }, 'sid') === session;
    if (url === '/api/yo') return known ? { json: { user: { nombre: 'Ana' } } } : { status: 401, json: null };
    if (method !== 'GET' && headers['x-csrf'] !== 'c 1') return { status: 403, json: null };
    if (url === '/api/salir') return (session = null), { status: 204 };
    return known ? { json: 'ok' } : { status: 401, json: null };
  };
  index = program(`{ mode: 'cookie', login: '/entrar', logout: '/salir', me: '/yo' }`).replace("baseUrl: '/api',", "baseUrl: '/api', csrf: { cookie: 'csrf', header: 'X-Csrf' },");
  await page.goto(`${baseUrl}/privada`);
  await heading('Entrar');
  await login('Ana');
  await heading('privada');
  assert.equal(await page.evaluate(() => UXDriven.http.post('/guardar', { a: 1 })), 'ok');
  assert.ok(calls.every((call) => !call.headers.authorization));
  await page.reload();
  await heading('privada');

  // El servidor la cierra por su cuenta: no hay renovación, así que hay que volver a entrar.
  session = null;
  await page.evaluate(() => window.ask('x', UXDriven.http.get('/x')));
  await heading('Entrar');
  assert.equal(where(), '/login?next=%2Fprivada');
});

test('otro origen nunca recibe la credencial: ni `http`, ni el widget, ni una redirección', async () => {
  const state = jwtApi();
  const jwt = api;
  api = (call) => (call.url === '/api/redirige' ? { status: 302, headers: { Location: `${otherUrl}/redirigido` } } : jwt(call));
  index = program(JWT).replace("baseUrl: '/api',", "baseUrl: '/api', headers: { 'X-Api-Key': 'clave' },");
  await page.goto(baseUrl);
  await started();
  await login('Ana');
  await page.evaluate(async (other) => {
    const { http } = UXDriven;
    const host = other.replace('http:', '');
    for (const url of [`${other}/absoluta`, `${host}/sin-esquema`, host.replace('//', '/\\') + '/barra', '/redirige']) await http.get(url).catch(() => {});
    const loaded = (apiUrl) => new Promise((resolve) => {
      const viewer = document.createElement('ux-driven-viewer');
      viewer.apiUrl = apiUrl;
      viewer.addEventListener('ready', resolve);
      document.body.append(viewer);
    });
    await loaded(`${other}/widget`);
    await loaded('/api/widget');
  }, otherUrl);
  const urls = otherCalls.filter((call) => call.method === 'GET').map((call) => call.url);
  assert.ok(['/absoluta', '/sin-esquema', '/widget'].every((url) => urls.includes(url)), urls.join());
  for (const { url, headers } of otherCalls) {
    assert.equal(headers.authorization, undefined, url);
    if (url !== '/redirigido') assert.equal(headers['x-api-key'], undefined, url);
  }
  assert.equal(to('/api/widget')[0].headers.authorization, 'Bearer access-1');
  assert.equal(state.count, 1, 'un 401 de otro origen no renueva la sesión');
  assert.equal(await page.evaluate(() => UXDriven.session.isLoggedIn), true);
});

test('las peticiones del widget llevan la sesión y se repiten tras renovarla: sugerencias y subidas', async () => {
  const state = jwtApi();
  const jwt = api;
  api = async (call) => {
    const response = await jwt(call);
    if (response.status) return response;
    if (call.url.startsWith('/api/ciudades')) return { json: ['Córdoba'] };
    return response;
  };
  index = program(JWT);
  await page.goto(baseUrl);
  await started();
  await login('Ana');
  const schemas = ['autocompletado', 'archivos'].map((name) => JSON.parse(fs.readFileSync(path.join(__dirname, '../examples/schemas', `${name}.json`), 'utf8')));
  await page.evaluate((sections) => {
    const viewer = document.createElement('ux-driven-viewer');
    viewer.localSchema = sections;
    document.body.append(viewer);
  }, schemas.flat());

  state.valid.clear();
  await page.locator('#ciudad').pressSequentially('cor');
  await page.waitForFunction(() => document.querySelector('#datalist-ciudad option')?.value === 'Córdoba');
  state.valid.clear();
  await page.locator('#contrato').setInputFiles({ name: 'a.pdf', mimeType: 'application/pdf', buffer: Buffer.from('hola') });
  await page.waitForFunction(() => Number(document.querySelector('#avance_contrato')?.value) === 100);
  const uploads = to('/api/archivos');
  assert.deepEqual(uploads.map((call) => call.headers.authorization), ['Bearer access-2', 'Bearer access-3']);
  assert.ok(uploads[1].body.includes('hola'));
});

test('`next` solo puede llevar a la propia app', async () => {
  jwtApi();
  index = program(JWT);
  const outside = [];
  page.on('request', (request) => { if (!request.url().startsWith(baseUrl)) outside.push(request.url()); });
  const evil = ['//evil.test', '/\\evil.test', '\\\\evil.test', 'https://evil.test', 'javascript:alert(1)', '/\t/evil.test', '/.//evil.test', '/%09/evil.test/..//evil.test', 'privada', '///evil.test'];
  await page.goto(baseUrl);
  await started();
  for (const next of evil) {
    await page.goto(`${baseUrl}/login?next=${encodeURIComponent(next)}`);
    await started();
    if (!(await page.evaluate(() => UXDriven.session.isLoggedIn))) await login('Ana');
    await page.waitForFunction(() => location.pathname !== '/login');
    assert.equal(new URL(page.url()).origin, baseUrl, next);
    assert.ok(!where().startsWith('//'), next);
    if (!next.includes('%09')) assert.equal(where(), '/', next);
  }
  assert.deepEqual(outside, []);
  await page.goto(`${baseUrl}/login?next=${encodeURIComponent('/privada?a=1')}`);
  await heading('privada');
  assert.equal(where(), '/privada?a=1');
});

test('roles y guard: sin permiso no se descarga la pantalla; la de "sin permiso" se puede cambiar', async () => {
  jwtApi();
  const routes = `
    '/admin': { screen: () => import('/screens/admin.js'), roles: ['admin'] },
    '/ventas': { screen: () => import('/screens/ventas.js'), roles: ['admin', 'ventas'] },
    '/guard/:respuesta': { screen: () => import('/screens/guard.js'), guard: async ({ route, session, shared }) => {
      await new Promise((resolve) => setTimeout(resolve, 10));
      return { si: true, no: false, otra: '/', nada: undefined, sesion: session.isLoggedIn }[route.params.respuesta];
    } },
    '/bucle-a': { screen: heading('A'), guard: () => '/bucle-b' },
    '/bucle-b': { screen: heading('B'), guard: () => '/bucle-a' },`;
  const session = `{ login: '/login', refresh: '/refresh', roles: () => ['ventas'] }`;
  index = program(session, routes);
  await page.goto(`${baseUrl}/admin?x=1`);
  await heading('Entrar');
  assert.equal(where(), '/login?next=%2Fadmin%3Fx%3D1');
  await login('Ana');
  await heading('No tienes permiso para ver esta página');
  assert.equal(where(), '/admin?x=1');
  const go = (url) => page.evaluate((target) => window.app.go(target), url);
  await go('/ventas');
  await heading('ventas');
  for (const answer of ['no', 'nada']) {
    await go(`/guard/${answer}`);
    await heading('No tienes permiso para ver esta página');
  }
  await go('/guard/otra');
  await heading('Inicio');
  assert.equal(where(), '/');
  assert.deepEqual(calls.filter((call) => /screens\/(admin|guard)/.test(call.url)), []);
  await go('/guard/sesion');
  await heading('guard');
  await go('/bucle-a');
  await heading('No se pudo abrir la página');

  index = program(session, `${routes} '403': heading('Prohibido'),`);
  await page.goto(`${baseUrl}/admin`);
  await heading('Prohibido');
});

test('la primera pantalla privada espera a saber si hay sesión, sin enseñar la de entrar', async () => {
  const state = jwtApi();
  index = program(JWT);
  await page.goto(baseUrl);
  await started();
  await login('Ana');
  state.hold = deferred();
  await page.goto(`${baseUrl}/privada`);
  await page.waitForFunction(() => window.ready);
  await page.waitForTimeout(100);
  assert.equal(where(), '/privada');
  assert.equal(await page.locator('h1').count(), 0);
  assert.equal(calls.filter((call) => call.url.startsWith('/screens/')).length, 0);
  state.hold.resolve();
  await heading('privada');
});

test('publicada en una carpeta: vuelve a la pantalla que se pedía', async () => {
  jwtApi();
  index = program(JWT).replace("title: 'Prueba',", "title: 'Prueba', base: '/sub',");
  await page.goto(`${baseUrl}/sub/privada`);
  await heading('Entrar');
  assert.equal(where(), '/sub/login?next=%2Fsub%2Fprivada');
  await login('Ana');
  await heading('privada');
  assert.equal(where(), '/sub/privada');
  await page.evaluate(() => UXDriven.session.logout());
  await heading('Entrar');
  assert.equal(where(), '/sub/login');
});

test('la pantalla de entrar puede ser del servidor (OAuth detrás de cookies)', async () => {
  api = (call) => {
    const { pathname, searchParams } = new URL(call.url, baseUrl);
    if (pathname === '/api/auth/start') return { status: 302, headers: { 'Set-Cookie': 'sid=1; HttpOnly; Path=/', Location: searchParams.get('returnTo') } };
    if (pathname === '/api/me') return { json: cookieOf(call, 'sid') ? { nombre: 'Ana' } : null };
  };
  index = program(`{ mode: 'cookie', me: '/me', loginRoute: '/api/auth/start', nextParam: 'returnTo' }`);
  await page.goto(`${baseUrl}/privada?a=1`);
  await heading('privada');
  assert.equal(where(), '/privada?a=1');
  await page.locator('nav').getByText('Ana').waitFor();
  assert.equal(calls.filter((call) => call.url.startsWith('/api/auth')).length, 1);
});

test('`loginRoute` puede llevar parámetros, y `roles` ser un solo texto', async () => {
  jwtApi();
  index = program(`{ login: '/login', refresh: '/refresh', loginRoute: '/login/?via=app', roles: () => ['admin'] }`, `'/admin': { screen: () => import('/screens/admin.js'), roles: 'admin' },`);
  await page.goto(`${baseUrl}/admin`);
  await heading('Entrar');
  assert.equal(where(), '/login/?via=app&next=%2Fadmin');
  await login('Ana');
  await heading('admin');
  await page.goto(`${baseUrl}/login`);
  await heading('Inicio');
});

test('una ruta sin pantalla: el error dice cuál', async () => {
  index = `try { UXDriven.createApp({ routes: { '/': { template: 'x' }, '/rota': undefined } }); } catch (error) { window.failure = error.message; }`;
  await page.goto(baseUrl);
  await page.waitForFunction(() => window.failure);
  assert.match(await page.evaluate(() => window.failure), /la ruta "\/rota" necesita una pantalla/);
});

test('rutas con "auth" sin configurar la sesión: el error lo dice', async () => {
  index = `try { UXDriven.createApp({ routes: { '/': { screen: { template: 'x' }, auth: true } } }); } catch (error) { window.failure = error.message; }`;
  await page.goto(baseUrl);
  await page.waitForFunction(() => window.failure);
  assert.match(await page.evaluate(() => window.failure), /falta configurar "session"/);
});

test('en Node: el paquete funciona sin navegador', async () => {
  api = ({ url, headers }) => ({ json: { url, auth: headers.authorization } });
  const { createHttp, session, http: client } = await import('../dist/engine/authoring.js');
  assert.deepEqual(await createHttp({ baseUrl: `${baseUrl}/api` }).get('/x', { params: { a: 1 } }), { url: '/api/x?a=1' });
  await assert.rejects(client.get('/x'), /baseUrl/);
  client.config = { baseUrl: `${baseUrl}/api` };
  session.configure({ storage: 'local' });
  await session.set({ access: 'servicio' });
  assert.equal((await client.get('/y')).auth, 'Bearer servicio');
});
