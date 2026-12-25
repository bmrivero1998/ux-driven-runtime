/**
 * Pruebas e2e de una app con varias APIs, cada una con su login: `/api/ventas`
 * (la de la app) y `/api/rh` en el mismo dominio, y `pagos` en otro servidor.
 * Al terminar cada prueba se comprueba que ninguna API recibió la credencial de otra.
 */
const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { chromium } = require('playwright');

const DIST = path.resolve(__dirname, '..', 'dist');
const HTML = `<!DOCTYPE html><meta charset="utf-8"><link rel="icon" href="data:,"><script src="/ux-driven-viewer.js"></script>
<nav><b id="ventas" data-text="session.user.nombre"></b><b id="pagos" data-text="pagos.user.nombre"></b></nav><div id="app"></div><script type="module" src="/index.js"></script>`;

/** Una API con su login. `cookie`: el token de renovación va en una cookie httpOnly; si no, en el JSON. */
function createApi(name, base, { cookie = false } = {}) {
  const api = { name, base, calls: [], valid: new Map(), refresh: new Map(), count: 0 };
  const issue = (nombre) => {
    const id = ++api.count;
    const [access, refresh] = [`${name}-access-${id}`, `${name}-refresh-${id}`];
    api.valid.set(access, nombre);
    api.refresh.set(refresh, nombre);
    return {
      json: { token: access, user: { nombre }, ...(cookie ? {} : { refresh_token: refresh }) },
      headers: cookie ? { 'Set-Cookie': `rt_${name}=${refresh}; HttpOnly; Path=${base}; SameSite=Lax` } : {},
    };
  };
  api.answer = (call) => {
    api.calls.push(call);
    const url = call.url.slice(base.length);
    const token = (call.headers.authorization || '').replace('Bearer ', '');
    const sent = () => (cookie ? new RegExp(`rt_${name}=([^;]*)`).exec(call.headers.cookie || '')?.[1] : JSON.parse(call.body || '{}').refresh_token);
    if (url === '/entrar') return issue(JSON.parse(call.body).nombre);
    if (url === '/renovar') {
      const nombre = api.refresh.get(sent());
      api.refresh.delete(sent()); // de un solo uso
      return nombre ? issue(nombre) : { status: 401 };
    }
    if (url === '/salir') {
      api.valid.delete(token);
      api.refresh.delete(sent());
      return { status: 204, headers: cookie ? { 'Set-Cookie': `rt_${name}=; Path=${base}; Max-Age=0` } : {} };
    }
    const nombre = api.valid.get(token);
    return nombre ? { json: { api: name, de: nombre } } : { status: 401 };
  };
  /** Retiene las respuestas de `url` hasta que se llame a lo que devuelve. */
  api.hold = (url) => {
    let release;
    const open = new Promise((resolve) => (release = resolve));
    api.held = { url: base + url, open };
    return release;
  };
  api.to = (url) => api.calls.filter((call) => call.url === base + url);
  return api;
}

let app, pagosServer, browser, baseUrl, pagosUrl, context, page, errors;
let ventas, rh, pagos;

const listen = (handler) =>
  new Promise((resolve) => {
    const server = http.createServer(handler);
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
const urlOf = (server) => `http://127.0.0.1:${server.address().port}`;
async function respond(api, req, res, extra = {}) {
  let body = '';
  for await (const chunk of req) body += chunk;
  const call = { method: req.method, url: req.url, headers: req.headers, body, cancelled: false };
  res.on('close', () => (call.cancelled = !res.writableEnded));
  const { status = 200, headers = {}, json = null } = api.answer(call);
  if (api.held?.url === req.url) await api.held.open;
  res.writeHead(status, { 'Content-Type': 'application/json', ...extra, ...headers }).end(status === 204 ? '' : JSON.stringify(json));
}

before(async () => {
  assert.ok(fs.existsSync(path.join(DIST, 'elements/ux-driven-viewer.js')), 'Falta dist: ejecuta `npm run build`.');
  app = await listen((req, res) => {
    const file = (name) => res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' }).end(name);
    const api = [ventas, rh].find(({ base }) => req.url.startsWith(`${base}/`));
    if (api) return respond(api, req, res);
    if (req.url === '/ux-driven-viewer.js') return file(fs.readFileSync(path.join(DIST, 'elements/ux-driven-viewer.js')));
    if (req.url === '/copia.js') return file(fs.readFileSync(path.join(DIST, 'engine/authoring.js')));
    if (req.url === '/index.js') return file(program());
    return res.writeHead(200, { 'Content-Type': 'text/html' }).end(HTML);
  });
  pagosServer = await listen((req, res) => {
    // Sin `Access-Control-Allow-Credentials`: una petición con cookies de más fallaría.
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type' };
    return req.method === 'OPTIONS' ? res.writeHead(204, cors).end() : respond(pagos, req, res, cors);
  });
  [baseUrl, pagosUrl] = [app, pagosServer].map(urlOf);
  browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined, args: ['--no-sandbox'] });
});
after(async () => {
  await browser?.close();
  [app, pagosServer].forEach((server) => (server?.close(), server?.closeAllConnections()));
});
beforeEach(async () => {
  ventas = createApi('ventas', '/api/ventas', { cookie: true });
  rh = createApi('rh', '/api/rh', { cookie: true });
  pagos = createApi('pagos', '/v1');
  errors = [];
  context = await browser.newContext();
  context.setDefaultTimeout(5000);
  page = await newPage();
});
afterEach(async () => {
  await context.close();
  assert.deepEqual(errors, []);
  for (const { name, calls } of [ventas, rh, pagos]) {
    for (const { url, headers, body } of calls) {
      const others = ['ventas', 'rh', 'pagos'].filter((other) => other !== name).flatMap((other) => [`${other}-access`, `${other}-refresh`]);
      for (const secret of others) assert.ok(!JSON.stringify([headers, body, url]).includes(secret), `${name} recibió "${secret}" en ${url}`);
    }
  }
});

async function newPage() {
  const created = await context.newPage();
  created.on('pageerror', (error) => errors.push(error.message));
  created.on('console', (message) => message.type() === 'warning' && errors.push(message.text()));
  return created;
}

const program = () => `
  const steps = { login: '/entrar', logout: '/salir', refresh: '/renovar' };
  const retries = 0;
  window.pagos = UXDriven.createHttp({ baseUrl: '${pagosUrl}/v1', retries, session: { ...steps, storage: 'local' } });
  window.rh = UXDriven.createHttp({ baseUrl: '/api/rh', retries, session: steps });
  const { session } = pagos;
  const dentro = async () => { await session.whenReady(); return session.isLoggedIn || '/entrar-pagos'; };
  window.failures = [];
  const pagar = {
    fields: { monto: { label: 'Monto' } },
    template: ({ fields }) => UXDriven.html\`<h1>Pagar</h1>\${fields.monto}<button type="submit">Pagar</button><button type="button" data-dynamic-action="saldo">Saldo</button>\`,
    validate: ({ pagos }) => ({ monto: !pagos.isLoggedIn && 'Entra a pagos.' }),
    actions: {
      submit: async ({ values, reset }) => { await pagos.post('/cobro', values); reset(); },
      saldo: ({ signal }) => pagos.get('/saldo', { signal }),
    },
  };
  window.abrir = () => UXDriven.modal(pagar);
  window.app = UXDriven.createApp({
    http: { baseUrl: '/api/ventas', retries },
    session: steps,
    stores: { pagos: session },
    routes: {
      '/': { template: '<h1>Inicio</h1><p>Pagos: {{ pagos.user.nombre }}</p><button type="button" data-dynamic-action="cobrar">Cobrar</button>', actions: { cobrar: () => pagos.get('/cobro') } },
      '/login': { template: '<h1>Entrar</h1>' },
      '/pedidos': { screen: { template: '<h1>Pedidos</h1>' }, auth: true },
      '/pagar': { screen: pagar, auth: true },
      '/pagos': { screen: { template: '<h1>Pagos</h1>' }, guard: dentro },
      '/entrar-pagos': { template: '<h1>Entrar a pagos</h1>' },
    },
  });
  app.viewer.addEventListener('errorOccurred', ({ detail }) => failures.push(detail));
  window.clients = { ventas: UXDriven.http, pagos, rh };
  window.sessions = { ventas: UXDriven.session, pagos: session, rh: rh.session };
`;
const started = async (target = page) => {
  await target.waitForFunction(() => window.sessions);
  await target.evaluate(() => Promise.all(Object.values(sessions).map((session) => session.whenReady())));
};
const open = async (url = '/', target = page) => {
  await target.goto(baseUrl + url);
  await started(target);
};
const login = (name, nombre, target = page) => target.evaluate(([key, who]) => sessions[key].login({ nombre: who }), [name, nombre]);
const logout = (name, target = page) => target.evaluate((key) => sessions[key].logout(), name);
const inside = (target = page) => target.evaluate(() => Object.fromEntries(Object.entries(sessions).map(([name, { user }]) => [name, user?.nombre ?? null])));
const until = (expected, target = page) => target.waitForFunction((json) => JSON.stringify(Object.values(sessions).map(({ user }) => user?.nombre ?? null)) === json, JSON.stringify(expected));
const heading = (name, target = page) => target.getByRole('heading', { level: 1, name, exact: true }).waitFor();
const get = (name, url, target = page) => target.evaluate(([key, to]) => clients[key].get(to).then((value) => value, ({ status, kind }) => ({ status, kind })), [name, url]);
const ended = (target = page) => target.getByRole('alert').getByText('Tu sesión terminó. Vuelve a entrar.');
const button = (name) => page.getByRole('button', { name, exact: true });
const eventually = async (check) => {
  for (let i = 0; i < 100; i++) if (await check()) return; else await new Promise((resolve) => setTimeout(resolve, 20));
  assert.fail(`No ocurrió: ${check}`);
};
const isBusy = async (name) => (await button(name).getAttribute('aria-busy')) === 'true';
const enterAll = async () => {
  await login('ventas', 'Ana');
  await login('pagos', 'Beto');
  await login('rh', 'Rita');
};

test('tres logins a la vez: cada API recibe solo lo suyo, y las plantillas y el menú ven quién entró en cada una', async () => {
  await open();
  await enterAll();
  assert.deepEqual(await inside(), { ventas: 'Ana', pagos: 'Beto', rh: 'Rita' });
  await page.getByText('Pagos: Beto').waitFor();
  assert.deepEqual([await page.locator('#ventas').textContent(), await page.locator('#pagos').textContent()], ['Ana', 'Beto']);
  assert.deepEqual([(await get('ventas', '/x')).de, (await get('pagos', '/x')).de, (await get('rh', '/x')).de], ['Ana', 'Beto', 'Rita']);
});

test('una credencial no sale por otro cliente ni hacia otra API', async () => {
  await open();
  await enterAll();
  // Hacia un origen que no es suyo, ninguno manda la suya ni la de la app.
  assert.equal((await get('ventas', `${pagosUrl}/v1/x`)).status, 401);
  assert.equal((await get('rh', `${pagosUrl}/v1/x`)).status, 401);
  const crossed = await page.evaluate((url) => {
    const plain = (config) => UXDriven.createHttp({ retries: 0, ...config }).get('/x').then((value) => value.de, ({ status }) => status);
    return Promise.all([plain({ baseUrl: '/api/ventas' }), plain({ baseUrl: '/api/ventas', session: false }), plain({ baseUrl: `${url}/v1` })]);
  }, pagosUrl);
  assert.deepEqual(crossed, ['Ana', 401, 401], 'sin `session`, la de la app en sus orígenes; con `false`, ninguna');
  assert.deepEqual(pagos.to('/x').map(({ headers }) => headers.authorization), [undefined, undefined, undefined]);
  assert.deepEqual(await inside(), { ventas: 'Ana', pagos: 'Beto', rh: 'Rita' }, 'el 401 de otra API no cierra nada');
});

test('varios 401 a la vez en todas: una renovación en cada una', async () => {
  await open();
  await enterAll();
  for (const api of [ventas, rh, pagos]) (api.valid.clear(), (api.calls.length = 0));
  const values = await page.evaluate(() => Promise.all(['ventas', 'pagos', 'rh', 'pagos', 'ventas', 'rh'].map((name, i) => clients[name].get(`/${i}`))));
  assert.deepEqual(values.map(({ de }) => de), ['Ana', 'Beto', 'Rita', 'Beto', 'Ana', 'Rita']);
  assert.deepEqual([ventas, rh, pagos].map((api) => api.to('/renovar').length), [1, 1, 1]);
});

test('salir de una no cierra las demás, y cada una guarda lo suyo', async () => {
  await open('/pedidos');
  await heading('Entrar');
  await login('ventas', 'Ana');
  await heading('Pedidos');
  await login('pagos', 'Beto');
  await login('rh', 'Rita');
  assert.deepEqual(await page.evaluate(() => Object.keys(localStorage)), [`ux-session:${pagosUrl}/v1`]);

  await logout('pagos');
  assert.deepEqual(await inside(), { ventas: 'Ana', pagos: null, rh: 'Rita' });
  assert.equal(await page.evaluate(() => localStorage.length), 0);
  await heading('Pedidos'); // la pantalla privada es de la otra sesión
  assert.equal((await get('pagos', '/x')).status, 401);
  assert.equal((await get('ventas', '/x')).de, 'Ana');

  await login('pagos', 'Berta');
  await logout('ventas');
  await heading('Entrar');
  assert.deepEqual(await inside(), { ventas: null, pagos: 'Berta', rh: 'Rita' });
  assert.deepEqual([ventas, rh, pagos].map((api) => api.to('/salir').length), [1, 0, 1]);
});

test('al recargar se recupera cada una, y un `guard` espera a la suya', async () => {
  await open('/pagos');
  await heading('Entrar a pagos');
  await enterAll();
  await open('/pagos');
  await heading('Pagos');
  assert.deepEqual(await inside(), { ventas: 'Ana', pagos: 'Beto', rh: 'Rita' });
  await logout('rh');
  await page.reload();
  await started();
  assert.deepEqual(await inside(), { ventas: 'Ana', pagos: 'Beto', rh: null });
});

test('si termina una sesión que no es la de la app: su petición falla y se informa, sin cambiar de pantalla', async () => {
  await open();
  await enterAll();
  pagos.valid.clear();
  pagos.refresh.clear();
  await page.getByRole('button', { name: 'Cobrar' }).click();
  await page.waitForFunction(() => failures.length);
  assert.match((await page.evaluate(() => failures)).join(), /"cobrar" falló/);
  assert.match(errors.splice(0).join(), /^\[app\] La acción "cobrar" falló[^[]*$/); // el único aviso
  await ended().waitFor();
  assert.deepEqual(await inside(), { ventas: 'Ana', pagos: null, rh: 'Rita' });
  assert.equal(new URL(page.url()).pathname, '/');
  await heading('Inicio');
});

test('la sesión de otra API termina durante un envío: el botón queda libre, se avisa y se conserva lo escrito', async () => {
  await open('/login');
  await enterAll();
  await page.evaluate(() => app.go('/pagar'));
  const monto = page.getByRole('textbox', { name: 'Monto' });
  await monto.fill('50');
  const release = pagos.hold('/cobro');
  pagos.valid.clear();
  pagos.refresh.clear();
  await button('Pagar').click();
  await eventually(() => isBusy('Pagar'));
  await monto.press('Enter'); // no se repite
  release();
  await ended().waitFor();
  await eventually(async () => !(await isBusy('Pagar')));
  assert.equal(pagos.to('/cobro').length, 1);
  assert.deepEqual(await inside(), { ventas: 'Ana', pagos: null, rh: 'Rita' });
  assert.equal(await monto.inputValue(), '50');
  assert.match(errors.splice(0).join(), /^\[app\] La acción "submit" falló[^[]*$/);

  // `validate` lee esa sesión como un store: se entera de que terminó y de que se volvió a entrar.
  const warning = page.getByText('Entra a pagos.');
  await warning.waitFor();
  await button('Pagar').click();
  await login('pagos', 'Berta');
  await warning.waitFor({ state: 'detached' });
  await button('Pagar').click();
  await eventually(async () => (await monto.inputValue()) === '');
  assert.deepEqual(pagos.to('/cobro').map(({ body }) => JSON.parse(body)), [{ monto: '50' }, { monto: '50' }]);
  await heading('Pagar');
});

test('salir de la pantalla cancela la petición, pero no la renovación que la espera: esa sesión sigue', async () => {
  await open('/login');
  await enterAll();
  await page.evaluate(() => app.go('/pagar'));
  pagos.valid.clear();
  pagos.calls.length = 0;
  const release = pagos.hold('/renovar');
  await button('Saldo').click();
  await eventually(() => pagos.to('/renovar').length);
  await page.evaluate(() => app.go('/'));
  await heading('Inicio');
  release();
  assert.equal((await get('pagos', '/x')).de, 'Beto');
  assert.deepEqual([pagos.to('/renovar').length, pagos.to('/saldo').length, await ended().count()], [1, 1, 0]);
  assert.deepEqual(await inside(), { ventas: 'Ana', pagos: 'Beto', rh: 'Rita' });
});

test('salir de la app durante una acción de otra API: se cancela sin avisar, y la otra sesión sigue', async () => {
  await open('/login');
  await enterAll();
  await page.evaluate(() => app.go('/pagar'));
  const release = pagos.hold('/saldo');
  await button('Saldo').click();
  await eventually(() => pagos.to('/saldo').length);
  await logout('ventas');
  await heading('Entrar');
  await eventually(() => pagos.to('/saldo')[0].cancelled);
  release();
  assert.deepEqual(await inside(), { ventas: null, pagos: 'Beto', rh: 'Rita' });
  assert.deepEqual([await page.evaluate(() => failures), await page.locator('.ux-toast').count()], [[], 0]);
});

test('en una ventana, y yendo a entrar cuando termina: se cierra, y el aviso sigue en la otra pantalla', async () => {
  await open('/pagos');
  await heading('Entrar a pagos');
  await enterAll();
  await page.evaluate(() => {
    // Es el ejemplo de docs/session.md.
    UXDriven.watch(() => pagos.session.isLoggedIn, (dentro) => { if (!dentro) app.go('/entrar-pagos'); });
    app.go('/pagos');
  });
  await heading('Pagos');
  await page.evaluate(() => void abrir());
  const dialog = page.getByRole('dialog');
  pagos.valid.clear();
  pagos.refresh.clear();
  await dialog.getByRole('button', { name: 'Saldo' }).click();
  await heading('Entrar a pagos');
  await dialog.waitFor({ state: 'detached' });
  await ended().waitFor();
  assert.deepEqual(await inside(), { ventas: 'Ana', pagos: null, rh: 'Rita' });
});

test('dos pestañas: entrar y salir se propagan solo a la misma API', async () => {
  const second = await newPage();
  await open();
  await open('/', second);
  await login('pagos', 'Beto');
  await until([null, 'Beto', null], second);
  assert.equal((await get('pagos', '/x', second)).de, 'Beto');
  await login('ventas', 'Ana', second);
  await until(['Ana', 'Beto', null]);
  await login('rh', 'Rita');
  await until(['Ana', 'Beto', 'Rita'], second);
  await logout('pagos', second);
  await until(['Ana', null, 'Rita']);
  await logout('ventas');
  await until([null, null, 'Rita'], second);
});

test('con otra copia del código en la página: comparten la sesión de la app, y los clientes siguen aparte', async () => {
  await open();
  await enterAll();
  const seen = await page.evaluate(async (url) => {
    const copy = await import('/copia.js');
    const own = copy.createHttp({ baseUrl: '/api/rh', retries: 0, session: { login: '/entrar', key: 'copia' } });
    await own.session.login({ nombre: 'Raúl' });
    const ask = (config) => copy.createHttp({ retries: 0, ...config }).get('/x').then(({ de }) => de, ({ status }) => status);
    const warnings = [];
    const { warn } = console;
    console.warn = (message) => warnings.push(message);
    copy.createHttp({ baseUrl: '/api/x', session: { key: `ux-session:${url}/v1` } });
    console.warn = warn;
    return { own: (await own.get('/x')).de, main: await ask({ baseUrl: '/api/ventas' }), pagos: await ask({ baseUrl: `${url}/v1` }), warnings };
  }, pagosUrl);
  assert.deepEqual([seen.own, seen.main, seen.pagos], ['Raúl', 'Ana', 401]);
  assert.match(seen.warnings.join(), /"session\.key" está repetida/);
  assert.equal((await inside()).rh, 'Rita');
});

test('un store guardado en `session` sigue al recargar y no llega a otra pestaña', async () => {
  const make = (target) => target.evaluate(() => (window.asistente = UXDriven.store({ paso: 1 }, { save: { key: 'asistente', storage: 'session' } })).paso);
  await open();
  assert.equal(await make(page), 1);
  await page.evaluate(() => { asistente.paso = 3; });
  await page.reload();
  await started();
  assert.equal(await make(page), 3);
  const second = await newPage();
  await open('/', second);
  assert.equal(await make(second), 1);
});
