/**
 * Pruebas e2e de una app con rutas: la plantilla `app/`, compilada en `dist/app`.
 * Cubren `createApp` y que lo que trae `npm start` funciona.
 */
const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { chromium } = require('playwright');
const { buildApp } = require('../scripts/lib/build-app');
const { startPreview } = require('../scripts/lib/preview');

const ROOT = path.resolve(__dirname, '..');
const APP = path.join(ROOT, 'dist/app');
let server, folderServer, temporary, browser, baseUrl, folderUrl, context, page, errors;

before(async () => {
  assert.ok(fs.existsSync(path.join(APP, 'index.html')), 'Falta dist/app: ejecuta `npm run build`.');
  server = await startPreview({ out: APP, port: 0 });
  baseUrl = server.url;

  // La misma app, compilada para una carpeta y con la opción `base` de createApp.
  temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'ux-app-'));
  const app = path.join(temporary, 'app');
  const out = path.join(temporary, 'dist');
  fs.cpSync(path.join(ROOT, 'app'), app, { recursive: true });
  const index = fs.readFileSync(path.join(app, 'index.js'), 'utf8');
  assert.ok(index.includes("root: '#app',"));
  fs.writeFileSync(path.join(app, 'index.js'), index.replace("root: '#app',", "root: '#app', base: '/carpeta',"));
  await buildApp({ app, out, widget: path.join(ROOT, 'dist/elements/ux-driven-viewer.js'), base: '/carpeta', log() {} });
  folderServer = await startPreview({ out, port: 0 });
  folderUrl = folderServer.url;
  browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined, args: ['--no-sandbox'] });
});
after(async () => {
  await browser?.close();
  await server?.close();
  await folderServer?.close();
  fs.rmSync(temporary, { recursive: true, force: true });
});
beforeEach(async () => {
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

const heading = (name) => page.getByRole('heading', { level: 1, name }).waitFor();
const pathname = () => new URL(page.url()).pathname;

test('enlaces, parámetros, título, menú y botón Atrás, sin recargar la página', async () => {
  await page.goto(baseUrl);
  await heading('Productos');
  assert.equal(await page.title(), 'Inicio · Mi tienda');
  await page.evaluate(() => { window.__sameDocument = true; });

  await page.getByRole('link', { name: 'Café' }).click();
  await heading('Café');
  assert.equal(pathname(), '/producto/1');
  assert.equal(await page.title(), 'Café · Mi tienda');
  await page.getByRole('button', { name: 'Agregar al carrito' }).click();
  await page.getByText('Llevas 1 en el carrito').waitFor();

  await page.getByRole('link', { name: 'Contacto' }).click();
  await heading('Contacto');
  assert.deepEqual(await page.locator('nav a[aria-current]').allTextContents(), ['Contacto']);
  assert.equal(await page.evaluate(() => document.activeElement.tagName), 'UX-DRIVEN-VIEWER');

  await page.goBack();
  await heading('Café');
  await page.goBack();
  await heading('Productos');
  await page.goForward();
  await heading('Café');
  assert.equal(await page.evaluate(() => window.__sameDocument), true);
});

test('el controlador envía el formulario, comparte datos y cambia de pantalla', async () => {
  await page.goto(`${baseUrl}/contacto`);
  await heading('Contacto');
  await page.getByRole('button', { name: 'Enviar' }).click();
  assert.equal(pathname(), '/contacto');
  await page.getByLabel('Nombre *').fill('Ana <b>');
  await page.getByLabel('Correo *').fill('ana@ejemplo.com');
  await page.getByLabel('Mensaje *').fill('Hola');
  await page.getByRole('button', { name: 'Enviar' }).click();
  await page.getByText('Enviando').waitFor();
  await heading('¡Gracias, Ana <b>!');
  assert.equal(pathname(), '/gracias');

  // Volver abre el formulario limpio, no con lo de antes.
  await page.goBack();
  await heading('Contacto');
  assert.equal(await page.getByLabel('Nombre *').inputValue(), '');
});

test('si el usuario se va antes, una acción que termina tarde no lo mueve de pantalla', async () => {
  await page.goto(`${baseUrl}/contacto`);
  await page.getByLabel('Nombre *').fill('Ana');
  await page.getByLabel('Correo *').fill('ana@ejemplo.com');
  await page.getByLabel('Mensaje *').fill('Hola');
  await page.getByRole('button', { name: 'Enviar' }).click();
  await page.getByRole('link', { name: 'Inicio' }).click();
  await heading('Productos');
  await page.waitForTimeout(500);
  assert.equal(pathname(), '/');
});

test('abrir una URL directa, y las que no existen', async () => {
  await page.goto(`${baseUrl}/producto/2`);
  await heading('Taza');
  await page.goto(`${baseUrl}/nada/de/esto`);
  await heading('Esta página no existe');
  await page.getByRole('link', { name: 'Ir al inicio' }).click();
  await heading('Productos');
  await page.goto(`${baseUrl}/producto/99`);
  await heading('Esta página no existe');
});

test('pantallas con el mismo id y los mismos campos no se mezclan; un archivo que falla se puede reintentar', async () => {
  await page.goto(baseUrl);
  await heading('Productos');
  await page.evaluate(() => {
    const screen = (name) => ({ fields: { x: { label: 'X' } }, template: `<h1>${name}</h1>{{ fields.x }}<p>{{ route.query.q }}</p><a href="https://otro.example.com/">Fuera</a>`, actions: { load() {} } });
    history.replaceState({}, '', '/uno');
    const root = document.createElement('div');
    document.querySelector('#app').remove();
    document.body.append(root);
    window.app = UXDriven.createApp({ root, routes: { '/uno': screen('Uno'), '/dos': screen('Dos'), '/falla': () => Promise.reject(new Error('sin red')) } });
  });
  await heading('Uno');
  await page.getByLabel('X').fill('algo');
  await page.evaluate(() => window.app.go('/dos?q=hola'));
  await heading('Dos');
  assert.equal(await page.getByLabel('X').inputValue(), '');
  await page.getByText('hola').waitFor();

  // Un enlace externo dentro de la app lo sigue el navegador.
  const external = page.waitForRequest('https://otro.example.com/');
  await context.route('https://otro.example.com/', (route) => route.fulfill({ status: 204 }));
  await page.getByRole('link', { name: 'Fuera' }).click();
  await external;

  await page.evaluate(() => window.app.go('/falla'));
  await heading('No se pudo abrir la página');
  await page.getByRole('button', { name: 'Reintentar' }).waitFor();
});

test('publicada en una carpeta, con base', async () => {
  await page.goto(`${folderUrl}/producto/1`);
  await heading('Café');
  await page.getByRole('link', { name: '← Volver' }).click();
  await heading('Productos');
  assert.equal(pathname(), '/carpeta/');
  await page.getByRole('link', { name: 'Taza' }).click();
  await heading('Taza');
  assert.equal(pathname(), '/carpeta/producto/2');
});

test('store: actualiza pantallas y menú, sobrevive a recargar y llega a otra pestaña', async () => {
  const menu = (target, total) => target.getByRole('link', { name: `Carrito (${total})` }).waitFor();
  const other = await context.newPage();
  await other.goto(`${baseUrl}/carrito`);
  await other.getByText('Está vacío').waitFor();

  await page.goto(`${baseUrl}/producto/1`);
  const add = page.getByRole('button', { name: 'Agregar al carrito' });
  await add.click();
  await add.click();
  await page.getByText('Llevas 2 en el carrito').waitFor();
  await menu(page, 2);
  await menu(other, 2);
  await other.getByText('Café × 2').waitFor();

  await page.reload();
  await menu(page, 2);
  await page.getByRole('link', { name: 'Carrito (2)' }).click();
  await page.getByText('Total: $240').waitFor();
  assert.equal(await page.title(), 'Carrito (2) · Mi tienda');
  await page.getByRole('button', { name: 'Quitar Café' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Quitar' }).click();
  await page.getByText('Está vacío').waitFor();
  await menu(page, 0);
});

test('un dato que cambia fuera de una acción actualiza la pantalla sin perder lo escrito', async () => {
  await page.goto(baseUrl);
  await heading('Productos');
  await page.evaluate(() => {
    const { store, createApp } = UXDriven;
    const clock = (window.clock = store({ now: 0 }));
    const root = document.querySelector('#app');
    window.paints = 0;
    window.app = createApp({
      root,
      stores: { clock },
      routes: {
        '/': { fields: { x: { label: 'X' } }, template: '<h1>Reloj {{ clock.now }}</h1>{{ fields.x }}' },
        '/otra': { template: () => { window.paints++; return 'Otra'; } },
      },
    });
  });
  await heading('Reloj 0');
  await page.getByLabel('X').fill('hola');
  await page.evaluate(() => setTimeout(() => { window.clock.now = 5; }, 20));
  await heading('Reloj 5');
  assert.equal(await page.getByLabel('X').inputValue(), 'hola');
  assert.equal(await page.getByLabel('X').evaluate((el) => el === document.activeElement), true);

  // Una pantalla que no usa el dato no se vuelve a pintar.
  await page.evaluate(() => window.app.go('/otra'));
  await page.getByText('Otra').waitFor();
  await page.evaluate(() => { window.clock.now = 6; });
  await page.waitForTimeout(50);
  assert.equal(await page.evaluate(() => window.paints), 1);
});
