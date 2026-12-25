/**
 * Un sitio real en pequeño (e2e/site): menú con anclas, contacto con ids propios, un script externo que mira
 * los clics y los envíos, y un buscador. Está escrito solo con lo que ofrece el framework: si para que esto
 * pase hay que tocar el DOM a mano o adelantarse al router en `e2e/site`, falta algo en el framework.
 */
const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { chromium } = require('playwright');

const SITE = path.join(__dirname, 'site');
const WIDGET = process.env.WIDGET || path.resolve(__dirname, '../dist/elements/ux-driven-viewer.js');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };

let server, url, browser, page, problems;

before(async () => {
  server = http.createServer((req, res) => {
    const { pathname } = new URL(req.url, 'http://localhost');
    const file = pathname === '/ux-driven-viewer.js' ? WIDGET : path.join(SITE, path.extname(pathname) ? pathname : 'index.html');
    if (!fs.existsSync(file)) return res.writeHead(404).end();
    res.writeHead(200, { 'Content-Type': `${TYPES[path.extname(file)]}; charset=utf-8` }).end(fs.readFileSync(file));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  url = `http://localhost:${server.address().port}`;
  browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined, args: ['--no-sandbox'] });
});
after(async () => {
  await browser?.close();
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});
beforeEach(async () => {
  page = await browser.newPage();
  page.setDefaultTimeout(5000);
  problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => ['error', 'warning'].includes(message.type()) && problems.push(message.text()));
});
afterEach(async () => {
  await page.close();
  assert.deepEqual(problems, []);
});

const visto = () => page.evaluate(() => window.visto.splice(0));
const enCuanto = (condition, arg) => page.waitForFunction(condition, arg);

test('menú: sus enlaces van a las anclas, también desde otra pantalla; se abre y se cierra solo con datos', async () => {
  await page.setViewportSize({ width: 400, height: 700 });
  await page.goto(`${url}/cita`);
  const menu = page.getByRole('button', { name: 'Menú' });
  assert.equal(await menu.getAttribute('aria-expanded'), 'false');
  await menu.click();
  await enCuanto(() => document.querySelector('#btn_tracking_nav_toggle').getAttribute('aria-expanded') === 'true');
  await page.getByRole('link', { name: 'Contacto' }).click();
  await enCuanto(() => Math.abs((document.querySelector('#contacto')?.getBoundingClientRect().top ?? 0) - 64) < 2 || window.scrollY + innerHeight >= document.documentElement.scrollHeight - 1);
  assert.equal(new URL(page.url()).hash, '#contacto');
  assert.equal(await page.getByRole('link', { name: 'Contacto' }).isVisible(), false);
  assert.deepEqual(await visto(), ['clic btn_tracking_nav_toggle', 'clic btn_tracking_nav_contacto']);
});

test('contacto: el script externo ve los ids, los nombres y solo el envío válido, con los datos aún puestos', async () => {
  await page.goto(url);
  await page.getByRole('button', { name: 'Enviar mensaje' }).click();
  // Los errores son los del framework: se ven, se anuncian y el foco va al primero.
  const nombre = page.getByLabel('Nombre');
  assert.equal(await nombre.evaluate((field) => field === document.activeElement), true);
  assert.equal(await nombre.getAttribute('aria-invalid'), 'true');
  assert.equal(await page.locator('#form_tracking_name-error').textContent(), 'Este campo es obligatorio.');
  assert.deepEqual(await visto(), ['clic btn_tracking_contact_submit']);

  await nombre.fill('Ana');
  await page.getByLabel('Correo').fill('ana@ejemplo.com');
  assert.doesNotMatch(await nombre.getAttribute('class'), /is-valid/);
  await page.getByLabel('Mensaje').fill('Hola');
  await page.getByRole('button', { name: 'Enviar mensaje' }).click();
  await page.getByText('¡Gracias!').waitFor();
  assert.deepEqual(await visto(), ['clic btn_tracking_contact_submit', 'envío {"name":"Ana","email":"ana@ejemplo.com","message":"Hola"}']);
  assert.deepEqual([await nombre.inputValue(), await nombre.getAttribute('aria-invalid')], ['', null]);
  assert.equal(new URL(page.url()).pathname, '/');
});

test('el buscador filtra mientras se escribe, sin perder el foco ni lo escrito', async () => {
  await page.goto(`${url}/productos`);
  await page.getByText('Clarinete').waitFor();
  await page.getByLabel('Buscar').click();
  await page.keyboard.type('sax', { delay: 20 });
  await enCuanto(() => document.querySelectorAll('#encontrados li').length === 1);
  assert.equal(await page.locator('#encontrados').textContent(), 'Saxofón');
  await page.keyboard.type('x', { delay: 20 });
  await page.getByText('No se encontró nada.').waitFor();
  assert.equal(await page.locator('#form_tracking_buscar').inputValue(), 'saxx');
  assert.equal(await page.locator('#form_tracking_buscar').evaluate((field) => field === document.activeElement), true);
});

test('un botón de la plantilla se activa al completar el formulario, y `name="title"` llega al envío', async () => {
  await page.goto(`${url}/cita`);
  const pedir = page.getByRole('button', { name: 'Pedir cita' });
  assert.equal(await pedir.isDisabled(), true);
  await page.getByLabel('Instrumento').fill('oboe');
  assert.equal(await pedir.isDisabled(), true);
  await page.getByLabel('Día').fill('2027-01-15');
  assert.equal(await pedir.isDisabled(), false);
  assert.equal(await page.locator('form').evaluate((form) => new FormData(form).get('title')), 'oboe');
  await pedir.click();
  await page.getByText('Te esperamos el 2027-01-15 con tu oboe.').waitFor();
});

test('el diseño es el de la página: sin huecos entre las secciones de la plantilla, y con el motivo que da la API', async () => {
  await page.goto(url);
  await page.getByText('Aún no hay reseñas.').waitFor();
  const gaps = await page.evaluate(() => {
    const boxes = [...document.querySelectorAll('#app section')].map((section) => section.getBoundingClientRect());
    return boxes.slice(1).map((box, i) => Math.round(box.top - boxes[i].bottom));
  });
  assert.deepEqual(gaps, [0, 0, 0]);
});
