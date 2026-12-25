/**
 * Pruebas e2e de las piezas trabajando juntas: sesión, rutas privadas, ventanas,
 * avisos, pasos, archivos y panel de errores. Una app pequeña con el servidor de
 * desarrollo, contra una API programada aquí; y la plantilla, compilada, con la de demostración.
 */
const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { chromium } = require('playwright');
const { startDevServer } = require('../scripts/lib/dev-server');
const { startPreview } = require('../scripts/lib/preview');
const { createServer: createDemoApi } = require('../scripts/mock-api');

const ROOT = path.resolve(__dirname, '..');
const FILES = {
  'index.html': '<!doctype html><html lang="es"><meta charset="utf-8"><title>Prueba</title><link rel="icon" href="data:,"><script src="/ux-driven-viewer.js"></script><a href="/privada">Privada</a><div id="app"></div><script type="module" src="/index.js"></script></html>',
  'index.js': `
const { createApp, http, modal, session, store, toast } = UXDriven;
const boton = (name) => '<button type="button" data-dynamic-action="' + name + '">' + name + '</button> ';
const actions = {
  async abrir({ go }) {
    window.answers.push((await modal(() => import('./ventana.js'))) ?? 'cancelada');
    go('/no-debe-llegar');
  },
  async formulario() { window.answers.push(await modal(() => import('./formulario.js'))); },
  async entrar() { window.answers.push(await modal(() => import('./entrar.js'))); },
  async rota() { await modal(() => import('./rota.js')); },
  async avisado() { try { await http.get('/falla'); } catch (error) { toast(error.message, { type: 'error' }); } },
  async pedir() { await http.get('/datos'); },
  async fallar() { await http.get('/falla'); },
};
window.answers = [];
window.problems = [];
document.addEventListener('errorOccurred', (event) => window.problems.push(event.detail), true);
window.app = createApp({
  http: { baseUrl: '/api', retries: 0, csrf: { cookie: 'mio', header: 'X-Mio' } },
  session: { login: '/login', logout: '/logout' },
  shared: { tienda: 'Centro' },
  stores: { carrito: store({ total: 3 }) },
  routes: {
    '/': { template: '<h1>Inicio</h1>' + Object.keys(actions).map(boton).join(''), actions },
    '/privada': { screen: { template: '<h1>Privada</h1>' + Object.keys(actions).map(boton).join(''), actions }, auth: true },
    '/login': { template: '<h1>Entrar</h1>' },
  },
});`,
  'ventana.js': `
export const title = 'Ventana';
export const template = '<p>{{ session.user.nombre }} | {{ shared.tienda }} | {{ carrito.total }} | {{ route.path }}</p><button type="button" data-dynamic-action="pedir">pedir dentro</button>';
export const actions = { pedir: () => UXDriven.http.get('/datos') };`,
  'formulario.js': `
const { steps, step } = UXDriven;
export const title = 'Alta';
export const fields = {
  tipo: { type: 'radio', label: 'Tipo', required: true, options: ['Foto', 'Texto'] },
  foto: { type: 'file', label: 'Archivo', required: true, showIf: "tipo === 'Foto'", uploadUrl: '/api/archivos', resultPath: 'url' },
};
export const template = ({ fields }) => steps({ submitText: 'Listo' }, step('Tipo', fields.tipo), step('Datos', fields.foto));
export const actions = { submit: ({ values, close }) => close(values) };`,
  'entrar.js': `
export const title = 'Entra';
export const fields = { nombre: { label: 'Nombre', required: true } };
export const template = '{{ fields.nombre }}<button type="submit">Seguir</button>';
export const actions = { async submit({ values, close }) { await UXDriven.session.login(values); close('dentro'); } };`,
  'rota.js': `
export const title = 'Rota';
export const template = '<p>Contenido</p>';
export const actions = { load() { throw new Error('no carga'); } };`,
};

let folder, server, preview, browser, context, page, errors;
/** Los tokens que la API da por buenos, y lo que recibió. */
let valid, calls;

async function api(req, res) {
  let body = '';
  for await (const chunk of req) body += chunk;
  const route = req.url.replace('/api', '');
  calls.push({ route, token: req.headers.authorization, csrf: [req.headers['x-mio'], req.headers['x-xsrf-token']], body });
  const send = (status, json) => res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(json));
  if (route === '/login') {
    valid.add('Bearer t1');
    return send(200, { token: 't1', user: JSON.parse(body) });
  }
  if (route === '/falla') return send(500, { message: 'detalle interno' });
  if (!valid.has(req.headers.authorization)) return send(401, null);
  return send(200, { url: '/archivos/1' });
}

before(async () => {
  assert.ok(fs.existsSync(path.join(ROOT, 'dist/app/index.html')), 'Falta dist/app: ejecuta `npm run build`.');
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ux-juntas-'));
  for (const [name, content] of Object.entries(FILES)) fs.writeFileSync(path.join(folder, name), content);
  server = await startDevServer({
    app: folder,
    widget: path.join(ROOT, 'dist/elements/ux-driven-viewer.js'),
    port: 0,
    proxy: { '/api': (req, res) => void api(req, res) },
  });
  const demo = createDemoApi().listeners('request')[0];
  preview = await startPreview({ out: path.join(ROOT, 'dist/app'), port: 0, proxy: { '/api': (req, res) => void demo(req, res) } });
  browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined, args: ['--no-sandbox'] });
});
after(async () => {
  await browser?.close();
  await server?.close();
  await preview?.close();
  fs.rmSync(folder, { recursive: true, force: true });
});
beforeEach(async () => {
  valid = new Set();
  calls = [];
  context = await browser.newContext();
  context.setDefaultTimeout(5000);
  page = await context.newPage();
  errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
});
afterEach(async () => {
  await context.close();
  assert.deepEqual(errors, []);
});

const heading = (name) => page.getByRole('heading', { level: 1, name, exact: true }).waitFor();
const button = (name) => page.getByRole('button', { name, exact: true });
const dialog = (name) => page.getByRole('dialog', { name });
const panel = () => page.locator('ux-dev-errors section');
const where = () => new URL(page.url()).pathname;
const read = (name) => page.evaluate((key) => window[key], name);
async function openPrivate() {
  await page.goto(server.url);
  await heading('Inicio');
  await page.evaluate(() => UXDriven.session.login({ nombre: 'Ana' }));
  await page.getByRole('link', { name: 'Privada' }).click();
  await heading('Privada');
}

test('una ventana ve lo mismo que la pantalla; si la sesión caduca se cierra y la app pide entrar, sin avisar de un error', async () => {
  await openPrivate();
  await button('abrir').click();
  await dialog('Ventana').getByText('Ana | Centro | 3 | /privada').waitFor();
  valid.clear();
  await button('pedir dentro').click();
  await heading('Entrar');
  assert.equal(await page.locator('dialog').count(), 0);
  await page.waitForTimeout(150);
  assert.equal(where(), '/login', 'quien abrió la ventana ya no navega');
  assert.deepEqual(await read('answers'), ['cancelada']);
  assert.deepEqual(await read('problems'), []);
  assert.equal(await panel().count(), 0);

  await page.evaluate(() => UXDriven.session.login({ nombre: 'Beto' }));
  await heading('Privada'); // vuelve a donde estaba
});

test('salir cierra las ventanas, también en una pantalla pública', async () => {
  await page.goto(server.url);
  await heading('Inicio');
  await page.evaluate(() => UXDriven.session.login({ nombre: 'Ana' }));
  await page.evaluate(() => void UXDriven.modal(() => import('/ventana.js')));
  await dialog('Ventana').getByText('Ana |').waitFor();
  await page.evaluate(() => UXDriven.session.logout());
  await page.locator('dialog').waitFor({ state: 'detached' });
  assert.equal(where(), '/');
});

test('entrar desde una ventana en una pantalla pública devuelve su resultado', async () => {
  await page.goto(server.url);
  await button('entrar').click();
  await page.getByLabel('Nombre').fill('Ana');
  await button('Seguir').click();
  await page.waitForFunction(() => window.answers.length === 1);
  assert.deepEqual(await read('answers'), ['dentro']);
  assert.equal(await page.evaluate(() => UXDriven.session.user.nombre), 'Ana');
  assert.equal(where(), '/');
});

test('pasos, radios y archivo en una ventana: la subida lleva la credencial de la sesión y el CSRF configurado', async () => {
  await context.addCookies([{ name: 'mio', value: 'c1', url: server.url }, { name: 'XSRF-TOKEN', value: 'otro', url: server.url }]);
  await openPrivate();
  await button('formulario').click();
  await dialog('Alta').waitFor();
  await button('Siguiente').click();
  await dialog('Alta').getByText('Este campo es obligatorio.').waitFor();
  await page.getByLabel('Foto').check();
  await button('Siguiente').click();
  await page.waitForFunction(() => !document.querySelector('dialog input[type=file]').disabled);
  await page.getByLabel('Archivo *').setInputFiles({ name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from('hola') });
  await dialog('Alta').getByText('a.txt').waitFor();
  await page.waitForFunction(() => document.querySelector('dialog form') && !document.querySelector('dialog progress:not([hidden])'));
  await button('Atrás').click();
  assert.equal(await page.getByLabel('Foto').isChecked(), true);
  await button('Siguiente').click();
  await button('Listo').click();
  await page.locator('dialog').waitFor({ state: 'detached' });
  assert.deepEqual(await read('answers'), [{ tipo: 'Foto', foto: '/archivos/1' }]);
  assert.deepEqual(calls.filter((call) => call.route === '/archivos').map((call) => [call.token, ...call.csrf]), [['Bearer t1', 'c1', undefined]]);
});

test('un error de la API se enseña con un aviso; si nadie lo captura, sale en el panel de desarrollo', async () => {
  await page.goto(server.url);
  await button('avisado').click();
  await page.getByRole('alert').getByText('El servidor no está disponible. Inténtalo más tarde.').waitFor();
  await page.waitForTimeout(150);
  assert.equal(await panel().count(), 0);

  await button('fallar').click();
  await panel().getByText('La acción "fallar" falló: El servidor no está disponible.').waitFor();
  await button('Cerrar (Esc)').click();
  // Quien nunca entró no va a la pantalla de entrar: ese 401 sí es un error de la pantalla.
  await button('pedir').click();
  await panel().getByText('La acción "pedir" falló').waitFor();
  assert.equal(where(), '/');
});

test('un error dentro de una ventana: el panel queda encima, se puede cerrar y la ventana sigue', async () => {
  await page.goto(server.url);
  await button('rota').click();
  await dialog('Rota').waitFor();
  await panel().getByText('La acción "load" falló: no carga').waitFor();
  await button('Cerrar (Esc)').click();
  await panel().waitFor({ state: 'detached' });
  await dialog('Rota').getByText('Contenido').waitFor();

  await page.evaluate(() => setTimeout(() => { void Promise.reject(new Error('otro')); }));
  await panel().getByText('otro').waitFor();
  await page.evaluate(() => document.querySelector('dialog').close());
  await page.locator('dialog').waitFor({ state: 'detached' });
  await panel().getByText('otro').waitFor(); // no se va con la ventana
  await button('Cerrar (Esc)').click();
  await panel().waitFor({ state: 'detached' });
  errors.length = 0;
});

test('la plantilla compilada: compra en una ventana, cuenta con sesión, y cada pantalla se descarga al abrirla', async () => {
  const requested = [];
  page.on('request', (request) => requested.push(new URL(request.url()).pathname));
  const downloaded = (name) => requested.some((url) => new RegExp(`/immutable/${name}-\\w+\\.js$`).test(url));
  await page.goto(`${preview.url}/producto/1`);
  await button('Agregar al carrito').click();
  await page.getByRole('link', { name: 'Carrito (1)' }).click();
  await heading('Carrito');
  assert.equal(downloaded('comprar'), false);
  await button('Comprar').click();
  await dialog('Tu compra').waitFor();
  assert.equal(downloaded('comprar'), true);
  await page.getByLabel('A domicilio').check();
  await page.getByLabel('Dirección').fill('Calle 1');
  await button('Siguiente').click();
  await page.getByLabel('Tarjeta').check();
  await button('Pagar $120').click();
  await page.getByRole('status').getByText('¡Gracias por tu compra!').waitFor();
  await page.getByText('Está vacío').waitFor();

  assert.equal(downloaded('cuenta'), false);
  await page.getByRole('link', { name: 'Mi cuenta' }).click();
  await heading('Entrar');
  assert.equal(downloaded('cuenta'), false, 'sin sesión no se descarga');
  await page.getByLabel('Contraseña').fill('demo');
  await button('Entrar').click();
  await heading('Hola, Ana Demo');
  await page.reload();
  await page.getByText('A-102').waitFor();
});
