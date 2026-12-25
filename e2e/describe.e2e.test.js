/**
 * "Tú describes la pantalla, él la pinta": pantallas con `components`, en un archivo o desde un servidor (`from`).
 * Con `npm start` y con lo compilado, contra un servidor de verdad.
 */
const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { launchBrowser } = require('../scripts/browser');
const { buildApp } = require('../scripts/lib/build-app');
const { startDevServer } = require('../scripts/lib/dev-server');
const { startPreview } = require('../scripts/lib/preview');
const { replaceText } = require('./typing');

const ROOT = path.resolve(__dirname, '..');
const WIDGET = path.join(ROOT, 'dist/elements/ux-driven-viewer.js');
const DEV = path.join(ROOT, 'dist/elements/ux-driven-viewer.dev.js');
const HTML = '<!doctype html><html lang="es"><head><meta charset="utf-8"><title>App</title><link rel="icon" href="data:,"><script src="/ux-driven-viewer.js" defer></script><script type="module" src="/index.js"></script></head><body><nav><a href="/">Inicio</a> <a href="/promo">Promo</a> <a href="/producto/7">Siete</a></nav><main id="app"></main></body></html>';

let browser, context, page, work, logs, crashes, api, asked;
const servers = [];
before(async () => {
  work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ux-describe-')));
  browser = await launchBrowser();
});
after(async () => {
  await browser?.close();
  fs.rmSync(work, { recursive: true, force: true });
});
beforeEach(async () => {
  context = await browser.newContext();
  context.setDefaultTimeout(6000);
  page = await context.newPage();
  [logs, crashes, asked, api] = [[], [], [], {}];
  page.on('pageerror', (error) => crashes.push(String(error)));
  page.on('console', (message) => ['warning', 'error'].includes(message.type()) && logs.push(message.text()));
});
afterEach(async () => {
  await context.close();
  await Promise.all(servers.splice(0).map((server) => server.close()));
  assert.deepEqual(crashes, []);
});

/** Lo que responde la API: `api['/screens/promo']`, un dato o una función. */
async function answer(req, res) {
  const url = req.url.replace(/^\/api/, '');
  let body = '';
  for await (const chunk of req.setEncoding('utf8')) body += chunk;
  asked.push(`${req.method} ${url}${body && ` ${body}`}`);
  const found = api[`${req.method} ${url}`] ?? api[url];
  const reply = typeof found === 'function' ? await found(req) : found;
  const { status = reply === undefined ? 404 : 200, json = reply ?? {} } = reply?.status ? reply : {};
  res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(json));
}

function write(files) {
  const app = fs.mkdtempSync(path.join(work, 'app-'));
  for (const [name, content] of Object.entries({ 'index.html': HTML, ...files })) {
    fs.mkdirSync(path.dirname(path.join(app, name)), { recursive: true });
    fs.writeFileSync(path.join(app, name), content);
  }
  return { app, out: path.join(app, '../out', path.basename(app)), widget: DEV, port: 0, proxy: { '/api': answer }, log: () => {} };
}
async function open(files, at = '/') {
  const server = await startDevServer(write(files));
  servers.push(server);
  await page.goto(new URL(at, server.url).href);
  return server.url;
}
const heading = (name) => page.getByRole('heading', { name, exact: true }).waitFor();
const button = (name) => page.getByRole('button', { name, exact: true });
const link = (name) => page.getByRole('link', { name, exact: true });
const screens = (...names) => `UXDriven.createApp({ title: 'Tienda', http: { baseUrl: '/api', retries: 0 }, routes: { '/': () => import('./inicio.js'), ${names.join(', ')} } });`;
const HOME = `export const title = 'Inicio'; export const components = [{ type: 'text', as: 'h1', text: 'Inicio' }];`;

const CONTACT = `
export const title = 'Contacto de {{ quien }}';
export const data = { quien: 'Ana', enviados: 0 };
export const components = [
  { type: 'text', as: 'h1', text: 'Contacto' },
  { type: 'text', text: 'Enviados: {{ enviados }}' },
  { type: 'input', name: 'correo', label: 'Correo', inputType: 'email', required: true },
  { type: 'button', text: 'Enviar' },
];
export const validate = ({ values }) => ({ correo: values.correo.endsWith('.mal') && 'Ese dominio no.' });
export const actions = {
  load({ data }) { data.quien = 'Luis'; },
  async submit({ data, values, setErrors, reset }) {
    try { await UXDriven.http.post('/mensajes', values); } catch (error) { return setErrors({ correo: error.data.message }); }
    data.enviados++;
    reset();
  },
};`;

test('un archivo con components: título, load, validate, submit, setErrors y reset', async () => {
  await open({ 'index.js': screens(), 'inicio.js': CONTACT });
  await heading('Contacto');
  await page.waitForFunction(() => document.title === 'Contacto de Luis · Tienda');
  const field = page.getByLabel('Correo');
  await button('Enviar').click();
  await page.locator('.ux-field-error').filter({ hasText: /./ }).waitFor();
  assert.equal(await field.evaluate((element) => element === document.activeElement), true);
  await replaceText(field, 'ana@x.mal');
  await button('Enviar').click();
  await page.getByText('Ese dominio no.').waitFor();
  assert.deepEqual(asked, []);

  api['/mensajes'] = { status: 422, json: { message: 'Ya nos escribiste.' } };
  await replaceText(field, 'ana@ejemplo.com');
  await field.press('Enter');
  await page.getByText('Ya nos escribiste.').waitFor();
  api['/mensajes'] = {};
  await button('Enviar').click();
  await page.getByText('Enviados: 1', { exact: true }).waitFor();
  assert.equal(await field.inputValue(), '');
  assert.deepEqual(asked, Array(2).fill('POST /mensajes {"correo":"ana@ejemplo.com"}'));
  assert.deepEqual(logs.filter((text) => !/422/.test(text)), []);
});

test('components como función: listas y condiciones, sin perder lo escrito ni rehacer lo demás', async () => {
  await open({ 'index.js': screens(), 'inicio.js': `
    export const data = { tareas: [], n: 1 };
    export const components = ({ tareas, values }) => [
      { type: 'input', name: 'texto', label: 'Tarea' },
      { type: 'button', text: 'Agregar', action: 'agregar' },
      { type: 'input', name: 'buscar', label: 'Buscar' },
      tareas.length === 0 && { type: 'text', text: 'Nada' },
      { type: 'table', columns: [{ key: 'texto', label: 'Texto' }], rows: tareas.filter((t) => t.texto.includes(values.buscar)), actions: [{ text: 'Quitar', action: 'quitar' }] },
    ];
    export const actions = {
      agregar({ data, values }) { data.tareas.push({ id: data.n++, texto: values.texto }); },
      quitar({ data, params }) { data.tareas = data.tareas.filter((t) => String(t.id) !== params.id); },
    };` });
  await page.getByText('Nada', { exact: true }).waitFor();
  await page.getByLabel('Tarea').fill('<b>Pan</b>');
  await page.evaluate(() => (document.querySelector('input').mark = 1));
  await button('Agregar').click();
  await page.getByRole('rowheader', { name: '<b>Pan</b>' }).waitFor();
  assert.equal(await page.getByText('Nada', { exact: true }).count(), 0);
  assert.deepEqual(await page.evaluate(() => [document.querySelector('input').mark, document.querySelector('input').value]), [1, '<b>Pan</b>']);
  await page.getByLabel('Buscar').fill('sal');
  await page.getByText('No hay datos.').waitFor();
  await page.getByLabel('Buscar').fill('Pan');
  await button('Quitar <b>Pan</b>').click();
  await page.getByText('Nada', { exact: true }).waitFor();
  assert.deepEqual(logs, []);
});

test('lo mal escrito se dice; con template y components, la pantalla no se abre', async () => {
  await open({ 'index.js': screens(`'/dos': { components: [], template: 'x' }`), 'inicio.js': `export const components = [{ type: 'text', as: 'h1', text: 'Sigue' }, { type: 'imput', name: 'a' }];` });
  await heading('Sigue');
  assert.match(logs.join('\n'), /components\[1\]\.type: Componente desconocido "imput".*Los válidos son: text, input/);
  await page.evaluate(() => UXDriven.createApp({ components: [], template: 'x' }));
  assert.match(logs.join('\n'), /"components" y "template": deja solo uno/);
});

const PRODUCT = (id) => ({
  title: 'Producto {{ nombre }}',
  data: { id, nombre: `Café ${id}`, tallas: ['S', 'M'] },
  components: [
    { type: 'text', as: 'h1', text: '{{ nombre }}' },
    { type: 'text', text: 'Ruta {{ route.params.id }}' },
    { type: 'select', name: 'talla', label: 'Talla', options: '{{ tallas }}', required: true },
    { type: 'button', text: 'Avisar', action: 'avisar', params: { id: '{{ id }}' } },
    { type: 'button', text: 'General', action: 'general' },
    { type: 'button', text: 'Comprar' },
  ],
});
const PRODUCT_ROUTE = `'/producto/:id': { from: '/screens/producto/:id', actions: {
  submit({ data, values, route, go }) { window.bought = [data.nombre, values, route.params.id]; go('/promo'); },
  avisar({ data, params }) { window.told = params.id; data.nombre = 'Otro'; } } }`;
const PROMO = { title: 'Promo', sections: [
  { id_DocumentHTMLCSS: 'a', renderType: 'static', htmlComponent: '<h1>Promo</h1><button type="button" @click="ver(3)">Ver</button>' },
  { id_DocumentHTMLCSS: 'uno', renderType: 'dynamic', components: [{ type: 'input', name: 'x', label: 'Equis' }, { type: 'button', text: 'Guardar equis' }] },
  { id_DocumentHTMLCSS: 'dos', renderType: 'dynamic', components: [{ type: 'input', name: 'y', label: 'Ye' }, { type: 'button', text: 'Guardar ye' }] },
] };

test('una ruta que describe el servidor: parámetros, título, datos, acciones, validación y envío', async () => {
  for (const id of ['7', 'a%2Fb%20%C3%B1']) api[`/screens/producto/${id}`] = PRODUCT(decodeURIComponent(id));
  api['/screens/promo'] = PROMO;
  const url = await open({
    'inicio.js': HOME,
    'index.js': `UXDriven.action('general', () => { window.general = true; });\n${screens(PRODUCT_ROUTE, `'/promo': { from: '/screens/promo', actions: { ver(_, n) { window.seen = n; }, submit({ values, setErrors }) { (window.sent ??= []).push(values); setErrors({ y: 'Mal ye' }); } } }`)}`,
  });
  await heading('Inicio');
  assert.deepEqual(asked, []);
  await link('Siete').click();
  await heading('Café 7');
  assert.equal(await page.title(), 'Producto Café 7 · Tienda');
  await page.getByText('Ruta 7', { exact: true }).waitFor();
  await button('Comprar').click();
  await page.locator('.ux-field-error').filter({ hasText: /./ }).waitFor();
  await button('General').click();
  await button('Avisar').click();
  await heading('Otro');
  assert.deepEqual(await page.evaluate(() => [window.general, window.told, window.bought === undefined]), [true, '7', true]);
  await page.getByLabel('Talla').selectOption('M');
  await button('Comprar').click();
  await heading('Promo');
  assert.deepEqual(await page.evaluate(() => window.bought), ['Otro', { talla: 'M' }, '7']);

  // Un arreglo de secciones, con dos formularios: la acción recibe el que se envió.
  assert.equal(await page.title(), 'Promo · Tienda');
  await button('Ver').click();
  assert.equal(await page.evaluate(() => window.seen), 3);
  await page.getByLabel('Equis').fill('1');
  await page.getByLabel('Ye').fill('2');
  await button('Guardar ye').click();
  await page.getByText('Mal ye').waitFor();
  await page.getByLabel('Equis').press('Enter');
  await page.waitForFunction(() => window.sent.length === 2);
  assert.deepEqual(await page.evaluate(() => window.sent), [{ y: '2' }, { x: '1' }]);

  // Se pide en cada visita, con lo que lleve la dirección.
  await link('Siete').click();
  await heading('Café 7');
  await page.goto(`${url}/producto/a%2Fb%20%C3%B1`);
  await heading('Café a/b ñ');
  assert.deepEqual(asked, ['GET /screens/producto/7', 'GET /screens/promo', 'GET /screens/producto/7', 'GET /screens/producto/a%2Fb%20%C3%B1']);
});

test('si falla se puede reintentar; un 404 es la pantalla "*"; al irse, la que tarda no se pinta', async () => {
  let release;
  api['/screens/promo'] = { status: 500, json: {} };
  api['/screens/producto/7'] = () => new Promise((resolve) => (release = () => resolve(PRODUCT('7'))));
  const url = await open({ 'inicio.js': HOME, 'index.js': screens(PRODUCT_ROUTE, `'/promo': { from: '/screens/promo' }, '/secreta': { from: '/screens/secreta', guard: () => false }, '*': { components: [{ type: 'text', as: 'h1', text: 'Aquí no hay nada' }] }`) }, '/promo');
  await heading('No se pudo abrir la página');
  api['/screens/promo'] = [{ id_DocumentHTMLCSS: 'a', renderType: 'static', htmlComponent: '<h1>Secciones</h1>' }];
  await button('Reintentar').click();
  await heading('Secciones');

  await link('Siete').click();
  while (!release) await page.waitForTimeout(20);
  await heading('Secciones'); // mientras llega, sigue la anterior
  await link('Inicio').click();
  await heading('Inicio');
  release();
  await page.waitForTimeout(150);
  await heading('Inicio');

  api['/screens/producto/7'] = undefined;
  await link('Siete').click();
  await heading('Aquí no hay nada');
  assert.equal(new URL(page.url()).pathname, '/producto/7');

  asked.length = 0;
  await page.goto(`${url}/secreta`);
  await heading('No tienes permiso para ver esta página');
  assert.deepEqual(asked, []);

  await page.route('**/api/**', (route) => route.abort());
  await page.goto(`${url}/promo`);
  await page.getByText('Revisa tu conexión.', { exact: true }).waitFor();
});

test('lo que manda el servidor se sanea, no trae código y solo ve sus datos', async () => {
  api['/screens/promo'] = {
    title: 'Promo', auth: false, actions: { load: 'alert(1)' }, styles: 'body, .page-nav { color: rgb(1, 2, 3) } @import "/api/robada.css";', css: 'x',
    data: { texto: '<img src=x onerror="window.bad=1">', bloque: { type: 'html', html: '<mark>no</mark>' } },
    components: [
      { type: 'text', as: 'h1', text: 'Promo' }, { type: 'text', text: '{{ texto }}' }, '{{ bloque }}',
      { type: 'html', html: '<p id="p" onclick="window.bad=1">{{ texto }}</p><script>window.bad=1</script><iframe src="https://x.test"></iframe><a id="a" href="javascript:window.bad=1">a</a><i id="i">{{ values.clave }}{{ secreto.token }}{{ session.token }}{{ route.query.llave }}</i>' },
      { type: 'input', name: 'clave', label: 'Clave' },
      { type: 'button', text: 'Malo', action: 'constructor' },
    ],
  };
  await open({ 'inicio.js': HOME, 'index.js': screens(`'/promo': { from: '/screens/promo', actions: {} }`).replace('title:', "stores: { secreto: { token: 'TOKEN' } }, title:") }, '/promo?llave=LLAVE');
  await heading('Promo');
  await page.getByLabel('Clave').fill('CLAVE');
  await button('Malo').click();
  await page.waitForTimeout(100);
  const found = await page.evaluate(() => ({ bad: 'bad' in window, i: document.querySelector('#i').textContent, p: document.querySelector('#p').outerHTML, href: document.querySelector('#a').getAttribute('href'), tags: document.querySelectorAll('main script, main iframe, main img, main mark').length, shown: ['body', 'nav', '#p'].map((name) => getComputedStyle(document.querySelector(name)).color) }));
  assert.deepEqual(found, { bad: false, i: '', p: '<p id="p">&lt;img src=x onerror="window.bad=1"&gt;</p>', href: null, tags: 0, shown: ['rgb(0, 0, 0)', 'rgb(0, 0, 0)', 'rgb(1, 2, 3)'] });
  assert.ok(!asked.includes('GET /robada.css'));
  assert.match(logs.join('\n'), /trae "auth", "actions", "css", que no se usa/);
  assert.match(logs.join('\n'), /\{\{ values\.clave \}\}" no existe/);
});

test('styles y \\{{ de una descripción: solo en su pantalla, y se van con ella', async () => {
  api['/screens/promo'] = {
    title: 'Promo', data: { n: 3 }, styles: ['h1, a { color: rgb(1, 2, 3) }', ':root { --x: 1 } .x:is(body:has([value]) *) { color: red } @keyframes ver { to { opacity: 1 } }'],
    components: [{ type: 'text', as: 'h1', text: 'Promo' }, { type: 'text', text: '\\{{ n }} vale {{ n }}' }, { type: 'container', id: 'vacio' }],
  };
  await open({ 'inicio.js': HOME, 'index.js': screens(`'/promo': { from: '/screens/promo' }`) }, '/promo');
  await heading('Promo');
  await page.getByText('{{ n }} vale 3', { exact: true }).waitFor();
  assert.equal(await page.locator('#vacio').evaluate((element) => element.childNodes.length), 0);
  const look = () => page.evaluate(() => ({ h1: getComputedStyle(document.querySelector('h1')).color, link: getComputedStyle(document.querySelector('nav a')).color, css: [...document.querySelectorAll('style')].map((style) => style.textContent).join('').match(/rgb\(1, 2, 3\)|body:has|@keyframes [\w-]*ver/g) }));
  const { link: color, ...shown } = await look();
  assert.deepEqual(shown, { h1: 'rgb(1, 2, 3)', css: ['rgb(1, 2, 3)', '@keyframes dynamic-screen__ver'] });
  assert.notEqual(color, 'rgb(1, 2, 3)');
  await link('Inicio').click();
  await heading('Inicio');
  assert.deepEqual(await look(), { h1: 'rgb(0, 0, 0)', link: color, css: null });
  assert.deepEqual(logs, []);

  // En el elemento, y al cambiar solo el CSS.
  await page.evaluate(() => {
    window.viewer = document.createElement('ux-driven-viewer');
    document.querySelector('#app').replaceChildren(viewer);
    viewer.localSchema = { styles: 'h1 { color: rgb(1, 2, 3) }', components: [{ type: 'text', as: 'h1', text: 'Suelta' }] };
  });
  await heading('Suelta');
  assert.equal((await look()).h1, 'rgb(1, 2, 3)');
  await page.evaluate(() => { viewer.localSchema = { styles: 'h1 { color: rgb(4, 5, 6) }', components: [{ type: 'text', as: 'h1', text: 'Suelta' }] }; });
  await page.waitForFunction(() => getComputedStyle(document.querySelector('h1')).color === 'rgb(4, 5, 6)');
  await page.evaluate(() => { window.failed = []; viewer.addEventListener('errorOccurred', ({ detail }) => failed.push(detail)); viewer.localSchema = { styles: 3, components: [] }; });
  await page.waitForFunction(() => failed.length > 0);
  assert.match(JSON.stringify(await page.evaluate(() => failed)), /"styles\\" debe ser un texto con CSS/);
});

test('una descripción y unas opciones creadas en otra ventana', async () => {
  await open({ 'inicio.js': HOME, 'index.js': screens() });
  await heading('Inicio');
  await page.evaluate(() => {
    const frame = document.body.appendChild(document.createElement('iframe'));
    window.other = frame.contentWindow;
    window.viewer = document.createElement('ux-driven-viewer');
    document.querySelector('#app').replaceChildren(viewer);
    viewer.localSchema = other.eval(`({ data: { nombre: 'Ana', filas: [{ a: 'Uno' }] }, styles: ['h2 { color: rgb(1, 2, 3) }'], components: [
      { type: 'text', as: 'h2', text: 'Hola, {{ nombre }}' }, { type: 'container', children: [{ type: 'text', text: 'Soy {{ nombre }}' }] },
      { type: 'table', columns: [{ key: 'a', label: 'A' }], rows: '{{ filas }}' }] })`);
  });
  await heading('Hola, Ana');
  await page.getByText('Soy Ana', { exact: true }).waitFor();
  await page.getByText('Uno', { exact: true }).waitFor();
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('h2')).color), 'rgb(1, 2, 3)');
  await page.evaluate(() => { UXDriven.modal(other.eval(`({ title: 'Otra {{ n }}', data: { n: 1 }, components: [{ type: 'text', text: 'Van {{ n }}' }, { type: 'button', text: 'Más', action: 'mas' }], actions: { mas({ data }) { data.n++; } } })`), other.eval(`({ data: { n: 5 } })`)); });
  await page.getByText('Van 5', { exact: true }).waitFor();
  await button('Más').click();
  await page.getByText('Van 6', { exact: true }).waitFor();
  await page.evaluate(() => { UXDriven.createApp(other.eval(`({ data: { n: 7 }, components: [{ type: 'text', as: 'h1', text: 'App {{ n }}' }] })`)); });
  await heading('App 7');
  assert.deepEqual(logs, []);
});

test('una pieza de la app dentro de lo que describe el servidor, y un from mal escrito', async () => {
  api['/screens/promo'] = { data: { zona: 'norte' }, template: '<h1>Mapa</h1><div data-piece="mapa" data-zona="{{ zona }}"></div><input name="nota" aria-label="Nota"><button type="submit">Enviar</button>' };
  await open({ 'inicio.js': HOME, 'index.js': `UXDriven.piece('mapa', (element, { options }) => { element.textContent = 'mapa ' + options.zona; });${screens(`'/promo': { from: '/screens/promo', actions: { submit({ values }) { window.sent = values; } } }`)}` }, '/promo');
  await page.getByText('mapa norte').waitFor();
  await page.getByLabel('Nota').fill('hola');
  await button('Enviar').click();
  assert.deepEqual(await page.evaluate(() => window.sent), { nota: 'hola' });

  const fails = (routes) => page.evaluate((code) => { try { UXDriven.createApp({ routes: new Function(`return ${code}`)() }); } catch (error) { return error.message; } }, routes);
  assert.match(await fails(`{ '/a/:id': { from: '/x/:uid' } }`), /la ruta "\/a\/:id" pide "\/x\/:uid", y ":uid" no está en la ruta/);
  assert.match(await fails(`{ '/a': { from: '' } }`), /necesita en "from"/);
  assert.match(await fails(`{ '/a': { from: '/x', requiresAuth: true } }`), /"requiresAuth" no es una opción/);
});

test('el elemento admite la misma descripción, y al volver a pedirla conserva lo escrito', async () => {
  api['/pantalla'] = { title: 'x', data: { n: 1 }, components: [{ type: 'text', as: 'h2', text: 'Van {{ n }}' }, { type: 'input', name: 'correo', label: 'Correo', required: true }, { type: 'button', text: 'Más', action: 'mas' }, { type: 'button', text: 'Enviar' }] };
  await open({ 'index.js': `
    window.events = [];
    UXDriven.action('mas', ({ data }) => { data.n++; });
    const viewer = window.viewer = document.createElement('ux-driven-viewer');
    for (const name of ['ready', 'formSubmit', 'contentUpdated', 'errorOccurred']) viewer.addEventListener(name, ({ detail }) => events.push([name, detail.mode ?? detail]));
    viewer.apiUrl = '/api/pantalla';
    document.querySelector('#app').append(viewer);` });
  await heading('Van 1');
  await page.getByLabel('Correo').fill('ana');
  await button('Más').click();
  await heading('Van 2');
  await button('Enviar').click();
  assert.deepEqual(await page.evaluate(() => events.splice(0)), [['contentUpdated', 'initial'], ['ready', true], ['contentUpdated', 'patched'], ['formSubmit', { screen: { correo: 'ana' } }]]);

  api['/pantalla'].data.n = 10;
  await page.evaluate(() => viewer.refresh());
  await heading('Van 10');
  assert.equal(await page.getByLabel('Correo').inputValue(), 'ana');
  await button('Más').click();
  await heading('Van 11');

  api['/pantalla'] = [{ id_DocumentHTMLCSS: 'a', renderType: 'static', htmlComponent: '<h2>Secciones</h2>' }];
  await page.evaluate(() => viewer.refresh());
  await heading('Secciones');
  await page.evaluate(() => { events.length = 0; viewer.localSchema = { nada: 1 }; });
  await heading('Secciones');
  assert.match(JSON.stringify(await page.evaluate(() => events)), /no dice qué pintar/);
  await page.evaluate(() => { viewer.localSchema = JSON.stringify({ template: '<h2>{{ a }}</h2>', data: { a: 'Texto' } }); });
  await heading('Texto');
  await page.evaluate(() => { viewer.screen = { components: [{ type: 'text', as: 'h2', text: 'Archivo' }] }; });
  await heading('Archivo');
});

test('los primeros ejemplos del README', async () => {
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  const example = (language, at = 0) => [...readme.matchAll(new RegExp(`\`\`\`${language}\\n([\\s\\S]*?)\`\`\``, 'g'))][at][1];
  await open({ 'index.js': screens(), 'inicio.js': example('js') });
  await heading('Hola, Ana');
  await page.getByLabel('Tu correo').fill('ana@ejemplo.com');
  await button('Enviar').click();
  await page.getByText('Mensajes enviados: 1').waitFor();

  const [viewer] = /viewer\.localSchema = [\s\S]*?\n  };/.exec(example('html'));
  await open({ 'index.js': `const viewer = document.createElement('ux-driven-viewer'); window.told = []; viewer.addEventListener('actionTriggered', (e) => told.push(e.detail.action)); ${viewer} document.querySelector('#app').append(viewer);` });
  await heading('Hola, Ana');
  await button('Saludar').click();
  assert.deepEqual(await page.evaluate(() => told), ['saludar']);
  assert.deepEqual(logs, []);
});

test('una app de una sola pantalla, como en docs/apps.md: con npm start y ya pintada', async () => {
  const [code] = /UXDriven\.createApp\(\{\n  data: \{ n: 0 \}[\s\S]*?\n\}\);/.exec(fs.readFileSync(path.join(ROOT, 'docs/apps.md'), 'utf8'));
  await open({ 'index.js': code });
  await page.getByText('0', { exact: true }).waitFor();
  await button('Sumar').click();
  await page.getByText('1', { exact: true }).waitFor();
  assert.deepEqual(logs, []);
  const options = { ...write({ 'index.js': code }), widget: WIDGET };
  assert.deepEqual((await buildApp(options)).warnings, []);
  assert.match(fs.readFileSync(path.join(options.out, 'index.html'), 'utf8'), /<p[^>]*>0<\/p>[\s\S]*Sumar/);
});

test('enlaces, imagen, pieza y botón apagado: sin recargar, saneados y al día', async () => {
  api['/screens/promo'] = { components: [
    { type: 'text', as: 'h1', text: 'Promo' }, { type: 'link', text: 'Malo', href: 'javascript:window.bad=1' },
    { type: 'link', text: 'Volver', href: '/', variant: 'secondary' }, { type: 'piece', name: 'mapa', options: { zoom: 3 }, action: 'elegir' },
  ] };
  await open({ 'inicio.js': `
    export const data = { sitio: '', listo: false, enviados: 0 };
    export const components = ({ sitio, listo, enviados }) => [
      { type: 'text', as: 'h1', text: 'Inicio' },
      { type: 'container', as: 'ul', children: ['Uno', 'Dos'].map((text) => ({ type: 'container', as: 'li', children: [{ type: 'text', text }] })) },
      { type: 'link', href: '/promo', children: [{ type: 'image', src: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=', alt: 'Ir a la promo', width: 20, height: 20 }] },
      { type: 'piece', name: 'mapa', options: { zoom: 12 }, props: { lugares: [sitio] }, action: 'elegir' },
      { type: 'input', name: 'correo', label: 'Correo', required: true },
      { type: 'button', text: 'Enviar', disabled: !sitio },
      { type: 'button', text: 'Con regla', disabled: !listo, disableWhen: 'formIsInvalid', action: 'nada' },
      sitio && { type: 'text', role: 'status', text: 'Elegiste ' + sitio + ' ' + enviados },
    ];
    export const actions = { elegir({ data, value }) { data.sitio = value; }, submit({ data }) { data.enviados++; data.listo = true; }, nada({ data }) { data.listo = false; } };`,
  'index.js': `window.visit = Math.random(); UXDriven.piece('mapa', (element, { options, send }) => { const show = (o) => { element.textContent = o.zoom + JSON.stringify(o.props ?? null); }; show(options); element.onclick = () => send('norte'); return { update: show }; });
    ${screens(`'/promo': { from: '/screens/promo', actions: { elegir({ value }) { window.chosen = value; } } }`)}` });
  const visit = await page.evaluate(() => window.visit);
  await heading('Inicio');
  assert.equal(await page.getByRole('listitem').count(), 2);
  const [send, ruled] = [button('Enviar'), button('Con regla')];
  assert.deepEqual([await send.isDisabled(), await ruled.isDisabled()], [true, true]);
  await page.getByLabel('Correo').fill('a');
  await page.getByLabel('Correo').press('Enter');
  assert.equal(await page.getByRole('status').count(), 0);
  await page.getByText('12{"lugares":[""]}').click();
  await page.getByRole('status').getByText('Elegiste norte 0').waitFor();
  await page.getByText('12{"lugares":["norte"]}').waitFor();
  assert.deepEqual([await send.isDisabled(), await ruled.isDisabled()], [false, true]);
  await send.click();
  await page.getByText('Elegiste norte 1').waitFor();
  assert.equal(await ruled.isDisabled(), false);
  await page.getByLabel('Correo').fill('');
  assert.equal(await ruled.isDisabled(), true); // sigue su regla
  await page.getByLabel('Correo').fill('b');
  await ruled.click();
  await page.waitForFunction(() => [...document.querySelectorAll('button')].at(-1).disabled);

  await link('Ir a la promo').click();
  await heading('Promo');
  assert.equal(await page.getByText('Malo').getAttribute('href'), null);
  await page.getByText('3null').click();
  assert.equal(await page.evaluate(() => window.chosen), 'norte');
  await link('Volver').click();
  await heading('Inicio');
  assert.equal(await page.evaluate(() => window.visit), visit);
  assert.deepEqual(logs.filter((text) => !/javascript:|Por seguridad/.test(text)), []);
});

test('una ventana descrita', async () => {
  await open({ 'index.js': screens(), 'inicio.js': `
    export const data = { nombre: '' };
    export const components = [{ type: 'text', as: 'h1', text: 'Hola {{ nombre }}' }, { type: 'button', text: 'Abrir', action: 'abrir' }];
    export const actions = { async abrir({ data }) {
      data.nombre = await UXDriven.modal({ title: 'Tu nombre', components: [{ type: 'input', name: 'nombre', label: 'Nombre', required: true, value: '{{ antes }}' }, { type: 'button', text: 'Listo' }], actions: { submit: ({ values, close }) => close(values.nombre) } }, { data: { antes: 'Ana' } });
    } };` });
  await button('Abrir').click();
  const dialog = page.getByRole('dialog', { name: 'Tu nombre' });
  assert.equal(await dialog.getByLabel('Nombre').inputValue(), 'Ana');
  await dialog.getByLabel('Nombre').fill('Luis');
  await dialog.getByRole('button', { name: 'Listo' }).click();
  await heading('Hola Luis');
});

test('compilada: la descrita en un archivo va pintada en el HTML; la del servidor no, y sin aviso', async () => {
  api['/screens/promo'] = { components: [{ type: 'text', as: 'h1', text: 'Promo' }] };
  const options = { ...write({ 'inicio.js': CONTACT, 'index.js': screens(`'/promo': { from: '/screens/promo' }`, `'/lista': { data: { n: 2 }, components: ({ n }) => [{ type: 'text', as: 'h1', text: 'Lista de ' + n }] }`) }), widget: WIDGET };
  const { files, warnings } = await buildApp(options);
  assert.deepEqual(warnings, []);
  assert.ok(files.includes('lista.html') && !files.includes('promo.html'));
  assert.match(fs.readFileSync(path.join(options.out, 'lista.html'), 'utf8'), /<h1[^>]*>Lista de 2<\/h1>/);
  const html = fs.readFileSync(path.join(options.out, 'index.html'), 'utf8');
  assert.match(html, /<h1[^>]*>Contacto<\/h1>[\s\S]*<input[^>]*name="correo"/);

  const server = await startPreview(options);
  servers.push(server);
  await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => (window.painted = document.querySelector('h1'))));
  await page.goto(server.url);
  await page.waitForFunction(() => document.title === 'Contacto de Luis · Tienda');
  assert.equal(await page.evaluate(() => window.painted === document.querySelector('h1')), true);
  await link('Promo').click();
  await heading('Promo');
  await page.goto(`${server.url}/promo`);
  await heading('Promo');
});
