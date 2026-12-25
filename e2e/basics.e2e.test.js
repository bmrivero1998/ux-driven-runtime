/**
 * Los ejemplos de docs/lo-basico.md, tal como están escritos: es lo primero que
 * copia alguien nuevo. Y la plantilla con la que empieza un proyecto.
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { launchBrowser } = require('../scripts/browser');
const { startDevServer } = require('../scripts/lib/dev-server');
const { replaceText } = require('./typing');

const ROOT = path.resolve(__dirname, '..');
const MINIMAL = path.join(ROOT, 'projects/create/templates/minima/app');
const WIDGET = path.join(ROOT, 'dist/elements/ux-driven-viewer.dev.js');
const guide = fs.readFileSync(path.join(ROOT, 'docs/lo-basico.md'), 'utf8');
const blocks = (language) => [...guide.matchAll(new RegExp(`\`\`\`${language}\\n([\\s\\S]*?)\`\`\``, 'g'))].map((match) => match[1]);
const examples = blocks('js');
const [counter, tasks, contact, edit, server, list, fields, forms, index, client, cart, shop, card] = examples;
const [product] = blocks('json');
const THANKS_ROUTES = index.replace('./screens/cliente.js', './screens/gracias.js').replace('/cliente/:id', '/gracias');
const THANKS = `export const components = [{ type: 'text', as: 'h1', text: 'Gracias' }];`;

let browser, work, count = 0;
const servers = [];
before(async () => {
  browser = await launchBrowser();
  work = fs.mkdtempSync(path.join(os.tmpdir(), 'uxd-basico-'));
});
after(async () => {
  await browser?.close();
  for (const server of servers) await server.close();
  fs.rmSync(work, { recursive: true, force: true });
});

/** Un proyecto con la plantilla mínima y estos archivos, abierto en el navegador. Falla si algo avisa. */
async function open(t, files, { at = '/', api = {}, status = 200 } = {}) {
  const app = path.join(work, String(++count));
  fs.cpSync(MINIMAL, app, { recursive: true });
  for (const [name, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(app, name)), { recursive: true });
    fs.writeFileSync(path.join(app, name), content);
  }
  // La API es un servidor de verdad: así se ve lo que llega, y no lo que cada navegador deja ver de lo que envía.
  const sent = [];
  const answer = async (req, res) => {
    const { pathname } = new URL(req.url, 'http://localhost');
    let body = '';
    for await (const chunk of req.setEncoding('utf8')) body += chunk;
    if (req.method === 'POST') sent.push([pathname, JSON.parse(body)]);
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(api[pathname] ?? {}));
  };
  const server = await startDevServer({ app, port: 0, widget: WIDGET, proxy: { '/api': answer } });
  servers.push(server);
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  const problems = [];
  page.on('pageerror', (error) => problems.push(String(error)));
  page.on('console', (message) => ['warning', 'error'].includes(message.type()) && problems.push(message.text()));
  page.sent = sent;
  await page.goto(new URL(at, server.url).href);
  t.after(() => {
    // Con `status`, el fallo es lo que se prueba.
    if (status === 200) assert.deepEqual(problems, []);
    return page.close();
  });
  return page;
}
const button = (page, name) => page.getByRole('button', { name, exact: true });

test('la página tiene los ejemplos que se prueban aquí', () => assert.equal(examples.length, 13));

test('1. una pantalla descrita: el contador', async (t) => {
  const page = await open(t, { 'screens/inicio.js': counter });
  await button(page, 'Sumar').click();
  await button(page, 'Sumar').click();
  await page.getByRole('heading', { name: 'Van 2', exact: true }).waitFor();
});

test('2. una lista descrita: buscar y borrar', async (t) => {
  const page = await open(t, { 'screens/inicio.js': tasks });
  await page.getByRole('heading', { name: '2 pendientes' }).waitFor();
  await page.getByLabel('Buscar').pressSequentially('pan');
  await page.getByRole('rowheader', { name: 'Regar' }).waitFor({ state: 'detached' });
  await button(page, 'Borrar Comprar pan').click();
  await page.getByRole('heading', { name: '1 pendientes' }).waitFor();
  await page.getByLabel('Buscar').fill('');
  await button(page, 'Borrar Regar').click();
  await page.getByText('No hay nada pendiente.').waitFor();
});

test('3. un formulario descrito: valida y envía', async (t) => {
  const page = await open(t, { 'index.js': THANKS_ROUTES, 'screens/inicio.js': contact, 'screens/gracias.js': THANKS });
  await page.getByLabel('Correo').fill('mal');
  await button(page, 'Enviar').click();
  await page.locator('.ux-field-error').filter({ hasText: /./ }).waitFor();
  assert.deepEqual(page.sent, []);
  await replaceText(page.getByLabel('Correo'), 'ana@ejemplo.com');
  await page.getByLabel('Tema').selectOption('Soporte');
  await page.getByLabel('Mensaje').fill('Hola');
  await button(page, 'Enviar').click();
  await page.getByRole('heading', { name: 'Gracias' }).waitFor();
  assert.deepEqual(page.sent, [['/api/mensajes', { correo: 'ana@ejemplo.com', tema: 'Soporte', mensaje: 'Hola' }]]);
});

test('3. un formulario descrito: editar con setValues', async (t) => {
  const page = await open(t, { 'screens/inicio.js': edit });
  await page.getByLabel('Nombre').fill('otra cosa');
  await button(page, 'Editar Luis').click();
  assert.equal(await page.getByLabel('Nombre').inputValue(), 'Luis');
  await button(page, 'Editar Ana').click();
  assert.equal(await page.getByLabel('Nombre').inputValue(), 'Ana');
});

test('4. la pantalla desde el servidor', async (t) => {
  const home = `export const components = [{ type: 'html', html: '<a href="/producto/7">Ver</a>' }];`;
  const page = await open(t, { 'index.js': server, 'screens/inicio.js': home }, { api: { '/api/screens/producto/7': JSON.parse(product) } });
  await page.getByRole('link', { name: 'Ver' }).click();
  await page.getByRole('heading', { name: 'Café', exact: true }).waitFor();
  await page.getByText('Cuesta 90 pesos').waitFor();
  await button(page, 'Comprar').click();
  await page.getByRole('link', { name: 'Ver' }).waitFor();
  assert.deepEqual(page.sent, [['/api/compras', { id: '7' }]]);
});

test('5. tu propio HTML: una lista: buscar, marcar y borrar', async (t) => {
  const page = await open(t, { 'screens/inicio.js': list });
  const box = page.getByRole('checkbox', { name: 'Comprar pan' });
  await box.check();
  assert.equal(await box.isChecked(), true);
  await page.getByPlaceholder('Buscar').pressSequentially('zz');
  await box.waitFor({ state: 'detached' });
  await page.getByPlaceholder('Buscar').fill('pan');
  await page.waitForFunction(() => document.querySelector('[type=checkbox]')?.checked);
  await button(page, 'Borrar').click();
  await page.getByText('No hay nada pendiente.').waitFor();
});

test('5. tu propio HTML: un formulario a mano y con fields', async (t) => {
  const submit = contact.slice(contact.indexOf('export const actions'));
  const byHand = `export const template = \`
    <input name="correo" type="email" placeholder="Tu correo" required>
    <button type="submit">Enviar</button>\`;`;
  const page = await open(t, { 'index.js': THANKS_ROUTES, 'screens/inicio.js': `${byHand}\n${submit}`, 'screens/gracias.js': THANKS });
  await page.getByPlaceholder('Tu correo').fill('mal');
  await button(page, 'Enviar').click();
  assert.deepEqual(page.sent, []);
  await replaceText(page.getByPlaceholder('Tu correo'), 'ana@ejemplo.com');
  await button(page, 'Enviar').click();
  await page.getByRole('heading', { name: 'Gracias' }).waitFor();
  assert.deepEqual(page.sent, [['/api/mensajes', { correo: 'ana@ejemplo.com' }]]);

  const second = await open(t, { 'index.js': THANKS_ROUTES, 'screens/inicio.js': `${fields}\n${submit}`, 'screens/gracias.js': THANKS });
  assert.equal(await second.getByLabel('Correo').getAttribute('type'), 'email');
  await second.getByLabel('Correo').fill('ana@ejemplo.com');
  await second.getByLabel('Tema').selectOption('Soporte');
  await second.getByLabel('Mensaje').fill('Hola');
  await button(second, 'Enviar').click();
  await second.getByRole('heading', { name: 'Gracias' }).waitFor();
  assert.deepEqual(second.sent, [['/api/mensajes', { correo: 'ana@ejemplo.com', tema: 'Soporte', mensaje: 'Hola' }]]);
});

test('5. tu propio HTML: editar con setValues, y un buscador al lado', async (t) => {
  const byHand = `export const data = { clientes: [{ id: 1, nombre: 'Ana' }, { id: 2, nombre: 'Luis' }] };
    const { html } = UXDriven;
    export const template = ({ clientes }) => html\`
      \${clientes.map((c) => html\`<button type="button" @click="editar(\${c.id})">Editar \${c.nombre}</button>\`)}
      <input name="nombre" placeholder="Nombre">\`;
    export const actions = { editar({ data, setValues }, id) { setValues({ nombre: data.clientes.find((c) => c.id === id).nombre }); } };`;
  const page = await open(t, { 'screens/inicio.js': byHand });
  await page.getByPlaceholder('Nombre').fill('otra cosa');
  await button(page, 'Editar Luis').click();
  assert.equal(await page.getByPlaceholder('Nombre').inputValue(), 'Luis');
  await button(page, 'Editar Ana').click();
  assert.equal(await page.getByPlaceholder('Nombre').inputValue(), 'Ana');

  const search = `export const data = { texto: '' };
    export const template = ({ texto }) => UXDriven.html\`<input type="search" @input="buscar"><p>Busca: \${texto}</p><input name="correo" placeholder="Correo" required><button type="submit">Enviar</button>\`;
    export const actions = { buscar({ data, value }) { data.texto = value; }, async submit({ values, reset }) { await UXDriven.http.post('/api/mensajes', values); reset(); } };`;
  const second = await open(t, { 'screens/inicio.js': search });
  await second.getByRole('searchbox').fill('pan');
  await second.getByText('Busca: pan').waitFor();
  await second.getByPlaceholder('Correo').fill('ana@ejemplo.com');
  await button(second, 'Enviar').click();
  await second.waitForFunction(() => document.querySelector('[name=correo]').value === '');
  assert.equal(await second.getByRole('searchbox').inputValue(), 'pan');
  assert.deepEqual(second.sent, [['/api/mensajes', { correo: 'ana@ejemplo.com' }]]);
});

test('5. tu propio HTML: varios formularios en la misma pantalla', async (t) => {
  const page = await open(t, { 'screens/inicio.js': forms });
  await page.getByLabel('Tu nombre').fill('');
  await replaceText(page.getByLabel('Disco 2'), 'Dos bis');
  await page.keyboard.press('Enter');
  await button(page, 'Guardar Dos bis').waitFor();
  assert.equal(await button(page, 'Guardar Uno').count(), 1);
  await button(page, 'Guardar nombre').click();
  assert.equal(await page.evaluate(() => document.activeElement.name), 'nombre');
});

test('6. varias pantallas: load con el parámetro de la ruta', async (t) => {
  const home = 'export const template = () => UXDriven.html`<a href="/cliente/7">Ver</a>`;';
  const page = await open(t, { 'index.js': index, 'screens/inicio.js': home, 'screens/cliente.js': client }, { api: { '/api/clientes/7': { nombre: 'Ana' } } });
  await page.getByRole('link', { name: 'Ver' }).click();
  await page.getByRole('heading', { name: 'Ana', exact: true }).waitFor();
});

test('6. si `load` falla: un aviso, o el mensaje en la pantalla', async (t) => {
  const routes = index.replace("'/':", "'/inicio':").replace('/cliente/:id', '/');
  const shown = client.replace('{ cliente: null }', "{ cliente: null, error: '' }").replace('({ cliente })', '({ cliente, error })').replace("'Cargando…'", "error || 'Cargando…'")
    .replace(/data\.cliente = await .*/, (line) => `try { ${line} } catch (error) { data.error = error.message; }`);
  assert.notEqual(shown, client);
  const failing = await open(t, { 'index.js': routes, 'screens/cliente.js': shown }, { status: 500 });
  await failing.waitForFunction(() => !['', 'Cargando…'].includes(document.querySelector('h1')?.textContent ?? ''));
  assert.equal(await failing.locator('.ux-toast-text').count(), 0);
  const plain = await open(t, { 'index.js': routes, 'screens/cliente.js': client }, { status: 500 });
  await plain.locator('.ux-toast-text').waitFor();
});

test('7. la pantalla que usa el store, y el mismo store como clase', async (t) => {
  const asClass = `class Carrito {
    items = [];
    get total() { return this.items.length; }
    agregar(item) { this.items.push(item); }
  }
  export const carrito = UXDriven.store(new Carrito(), { save: 'carrito' });`;
  for (const store of [cart, asClass]) {
    const page = await open(t, { 'stores/carrito.js': store, 'screens/inicio.js': shop });
    await button(page, 'Agregar').click();
    await page.getByText('Llevas 1', { exact: true }).waitFor();
    await page.reload();
    await page.getByText('Llevas 1', { exact: true }).waitFor();
    await page.evaluate(() => localStorage.clear());
  }
});

test('7. un store guardado y una función que avisa a la pantalla', async (t) => {
  const screen = `import { carrito } from '../stores/carrito.js';
    import { tarjeta } from '../tarjeta.js';
    const { html } = UXDriven;
    export const template = () => html\`<p>Llevas \${carrito.total}</p>\${tarjeta({ id: 7, titulo: 'Café', alElegir: 'abrir' })}\`;
    export const actions = { abrir(_, id) { carrito.agregar(id); } };`;
  const page = await open(t, { 'stores/carrito.js': cart, 'tarjeta.js': card, 'screens/inicio.js': screen });
  await button(page, 'Café').click();
  await page.getByText('Llevas 1', { exact: true }).waitFor();
  await page.reload();
  await page.getByText('Llevas 1', { exact: true }).waitFor();
});

test('la plantilla mínima: agregar, marcar y borrar', async (t) => {
  const page = await open(t, {});
  await page.getByLabel('Nueva tarea').fill('Regar <b>plantas</b>');
  await page.keyboard.press('Enter');
  const row = page.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Regar <b>plantas</b>' }) });
  await row.getByRole('cell', { name: 'Por hacer' }).waitFor();
  assert.equal(await page.getByLabel('Nueva tarea').inputValue(), '');
  await page.getByRole('heading', { name: '2 por hacer' }).waitFor();
  await button(page, 'Hecha Regar <b>plantas</b>').click();
  await row.getByRole('cell', { name: 'Hecha', exact: true }).waitFor();
  await page.getByRole('heading', { name: '1 por hacer' }).waitFor();
  await button(page, 'Borrar Regar <b>plantas</b>').click();
  await row.waitFor({ state: 'detached' });
  assert.equal(await page.getByRole('rowheader').count(), 1);
});
