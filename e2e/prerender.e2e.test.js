/**
 * Las pantallas que `uxdriven build` escribe ya pintadas en el HTML: se ven sin
 * JavaScript, y al arrancar la app sigue con esos mismos nodos.
 */
const { test, describe, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { browserName, launchBrowser } = require('../scripts/browser');
const { buildApp } = require('../scripts/lib/build-app');
const { startPreview } = require('../scripts/lib/preview');

const ROOT = path.resolve(__dirname, '..');
const WIDGET = path.join(ROOT, 'dist/elements/ux-driven-viewer.js');
let temporary, browser, context, page;
const servers = [];

before(async () => {
  temporary = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ux-pre-')));
  browser = await launchBrowser();
});
after(async () => {
  await browser?.close();
  fs.rmSync(temporary, { recursive: true, force: true });
});
beforeEach(() => open());
afterEach(async () => {
  await context.close();
  await Promise.all(servers.splice(0).map((close) => close()));
});

async function open(options) {
  await context?.close();
  context = await browser.newContext(options);
  context.setDefaultTimeout(8000);
  page = await context.newPage();
}

const HTML = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Mi app</title>
<script src="/ux-driven-viewer.js" defer></script><script type="module" src="/index.js"></script></head>
<body><nav><a id="menu" href="/contacto">Contacto</a> <b data-text="carrito.total">?</b></nav><main id="app"><p>Cargando…</p></main></body></html>`;

const APP = {
  'index.html': HTML,
  'index.js': `
    import { carrito } from './carrito.js';
    globalThis.app = UXDriven.createApp({
      title: 'Tienda',
      stores: { carrito },
      session: { mode: 'cookie', login: '/login', me: '/me', loginRoute: '/entrar' },
      routes: {
        '/': () => import('./inicio.js'),
        '/contacto': () => import('./contacto.js'),
        '/ayuda/envios': { template: '<h1>Envíos</h1><p id="fin" style="margin-top: 3000px">Fin</p>' },
        '/producto/:id': { template: '<h1>Producto</h1>' },
        '/cuenta': { screen: { template: '<h1>Secreto</h1>' }, auth: true },
        '/panel': { screen: { template: '<h1>Panel secreto</h1>' }, guard: () => true },
        '/entrar': { template: '<h1>Entrar</h1>' },
      },
    });`,
  'carrito.js': `export const carrito = UXDriven.store({ total: 0 }, { save: 'carrito' });`,
  'inicio.js': `
    const { html } = UXDriven;
    export const data = { veces: 0 };
    export const title = 'Portada';
    export const styles = '.caja { color: rgb(1, 2, 3); animation: crece 3s linear } @keyframes crece { from { margin-left: 100px } } body { padding: 1px }';
    export const template = ({ veces, carrito }) => html\`<style>h1 { font-size: 40px }</style><!-- nota --><h1 class="caja">Portada</h1>
      <p id="total">Llevas \${carrito.total}</p><a id="enlace" href="/contacto">Escríbenos</a>
      <button @click="sumar">Veces: \${veces}</button><details id="mas"><summary>Más</summary>Detalle</details>\`;
    export const actions = { sumar: ({ data }) => void data.veces++ };`,
  'contacto.js': `
    const { html } = UXDriven;
    export const title = 'Contacto';
    export const data = { enviado: '', buscado: '' };
    export const fields = { nombre: { label: 'Nombre' }, ciudad: { label: 'Ciudad', value: 'Lima' }, pais: { type: 'select', label: 'País', options: ['Perú', 'Chile'], value: 'Chile' } };
    export const template = ({ fields, enviado, buscado }) => html\`<h1>Contacto</h1>\${fields.nombre}\${fields.ciudad}\${fields.pais}
      <input name="nota" value="inicial"><input name="buscar" @input="buscar"><p id="buscado">\${buscado}</p>
      <button type="submit">Enviar</button><button type="button" id="vaciar" @click="vaciar">Vaciar</button><output>\${enviado}</output>\`;
    export const actions = {
      submit: ({ values, data }) => void (data.enviado = JSON.stringify(values)),
      buscar: ({ value, data }) => void (data.buscado = value),
      vaciar: ({ reset }) => reset(),
    };`,
};

/** Compila una app con esos archivos. */
async function build(files, options = {}) {
  const folder = fs.mkdtempSync(path.join(temporary, 'app-'));
  for (const [name, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(folder, 'app', name)), { recursive: true });
    fs.writeFileSync(path.join(folder, 'app', name), content);
  }
  const out = path.join(folder, 'dist');
  const { warnings } = await buildApp({ app: path.join(folder, 'app'), out, widget: WIDGET, log: () => undefined, ...options });
  const read = (name) => fs.readFileSync(path.join(out, name), 'utf8');
  return { out, warnings, read, has: (name) => fs.existsSync(path.join(out, name)) };
}

async function serve({ out }) {
  const { url, close } = await startPreview({ out, port: 0, proxy: { '/me': (_, res) => void res.writeHead(401).end() } });
  servers.push(close);
  return url;
}

/** Un servidor que responde index.html a todo lo que no sea un archivo con ese nombre exacto. */
async function serveFallback({ out }) {
  const server = http.createServer((req, res) => {
    const file = path.join(out, new URL(req.url, 'http://x').pathname);
    const isFile = fs.existsSync(file) && fs.statSync(file).isFile();
    if (req.url === '/me') return res.writeHead(401).end();
    res.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html; charset=utf-8');
    res.end(fs.readFileSync(isFile ? file : path.join(out, 'index.html')));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  servers.push(() => (server.closeAllConnections(), new Promise((resolve) => server.close(resolve))));
  return `http://localhost:${server.address().port}`;
}

/** Retiene el script del framework hasta que se llame a lo que devuelve. */
async function holdWidget() {
  let release;
  const held = new Promise((resolve) => (release = resolve));
  await page.route('**/immutable/ux-driven-viewer-*.js', async (route) => {
    await held;
    await route.continue();
  });
  return release;
}
/** La pantalla que se ve es ya la de la app. */
const started = () => page.waitForFunction(() => !document.querySelector('[data-ux-prerender]') && document.querySelector('ux-driven-viewer app-dynamic-viewer h1'));
const visit = (url) => page.goto(url, { waitUntil: 'commit' });

describe('una app con rutas', () => {
  let app;
  before(async () => (app = await build(APP)));

  test('cada pantalla pública tiene su HTML, y las demás no', () => {
    assert.deepEqual(app.warnings, []);
    for (const [file, title, text] of [['index.html', 'Portada · Tienda', 'Llevas 0'], ['contacto.html', 'Contacto · Tienda', 'Nombre'], ['ayuda/envios.html', 'Tienda', 'Envíos'], ['entrar.html', 'Tienda', 'Entrar']]) {
      const html = app.read(file);
      assert.ok(html.includes(`<title>${title}</title>`), file);
      assert.ok(html.includes(text), file);
      assert.ok(!html.includes('Cargando…'), file);
      assert.doesNotMatch(html, /@click|@input|nota -->|secreto/i, file);
    }
    for (const file of ['cuenta.html', 'panel.html', 'producto.html']) assert.ok(!app.has(file), file);
    assert.match(app.read('contacto.html'), /<a id="menu" href="\/contacto" aria-current="page">/);
  });

  test('sin JavaScript se ve, con sus estilos, y los enlaces funcionan', async () => {
    await open({ javaScriptEnabled: false });
    await page.goto(await serve(app));
    await page.getByRole('heading', { name: 'Portada' }).waitFor();
    assert.equal(await page.locator('nav b').textContent(), '0');
    await page.locator('#enlace').click();
    await page.getByRole('heading', { name: 'Contacto' }).waitFor();
    assert.equal(await page.getByLabel('Ciudad').inputValue(), 'Lima');
    assert.equal(await page.getByLabel('País').inputValue(), 'Chile');
  });

  test('al arrancar siguen los mismos nodos, y responden', async () => {
    const release = await holdWidget();
    await visit(await serve(app));
    await page.locator('h1.caja').waitFor();
    const styleOf = () => page.locator('h1.caja').evaluate((h1) => ((style) => [style.color, style.fontSize])(getComputedStyle(h1)));
    assert.deepEqual(await styleOf(), ['rgb(1, 2, 3)', '40px']);
    await page.locator('summary').click();
    await page.evaluate(() => (window.nodes = [...document.querySelectorAll('#app h1, #app p, #app a, #app button, #app details')]));
    release();
    await started();
    assert.deepEqual(await page.evaluate(() => window.nodes.map((node) => node.isConnected && !!node.closest('ux-driven-viewer'))), Array(5).fill(true));
    assert.deepEqual(await styleOf(), ['rgb(1, 2, 3)', '40px']);
    assert.equal(await page.locator('#mas').getAttribute('open'), '');
    assert.equal(await page.locator('#mas').getAttribute('data-ux-open'), null);
    await page.getByRole('button').click();
    await page.getByRole('button', { name: 'Veces: 1' }).waitFor();
    assert.deepEqual(await page.evaluate(() => [document.querySelectorAll('ux-driven-viewer').length, document.querySelector('#app').children.length, document.querySelectorAll('style[id="dynamic-style-viewer-screen"]').length, document.querySelector('ux-driven-viewer').style.display]), [1, 1, 1, '']);
  });

  test('lo escrito y el foco se conservan, y cuenta como escrito', async () => {
    const release = await holdWidget();
    await visit(`${await serve(app)}/contacto`);
    await page.getByLabel('Ciudad').fill('Quito');
    await page.getByLabel('País').selectOption('Perú');
    await page.locator('[name=nota]').fill('mía');
    await page.locator('[name=buscar]').fill('sol');
    await page.getByLabel('Nombre').pressSequentially('Anna');
    await page.keyboard.press('ArrowLeft');
    await page.evaluate(() => (window.field = document.activeElement));
    release();
    await started();
    await page.locator('#buscado').getByText('sol').waitFor(); // su @input también se ejecuta
    assert.deepEqual(await page.evaluate(() => [document.activeElement === window.field, window.field.value, window.field.selectionStart]), [true, 'Anna', 3]);
    await page.keyboard.press('Backspace');
    await page.getByRole('button', { name: 'Enviar' }).click();
    assert.deepEqual(JSON.parse(await page.locator('output', { hasText: 'nombre' }).textContent()), { nombre: 'Ana', ciudad: 'Quito', pais: 'Perú', nota: 'mía', buscar: 'sol' });
    // "Vaciar" vuelve a los valores de la pantalla, no a los que se escribieron antes de tiempo.
    await page.locator('#vaciar').click();
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#app input, #app select')].map((field) => field.value)), ['', 'Lima', 'Chile', 'inicial', '']);
  });

  for (const hasMove of [true, false]) {
    test(`una animación en marcha no vuelve a empezar${hasMove ? '' : ', tampoco donde mover un elemento la reinicia'}`, async () => {
      if (!hasMove) await page.addInitScript(() => delete Element.prototype.moveBefore);
      const release = await holdWidget();
      await visit(`${await serve(app)}/`);
      await page.waitForFunction(() => document.querySelector('h1.caja')?.getAnimations()[0]?.currentTime > 600);
      // Cuánto se ha movido en cada fotograma: nunca vuelve hacia atrás.
      await page.evaluate(() => {
        window.margins = [];
        const look = () => {
          const [h1, ...others] = document.querySelectorAll('h1.caja');
          window.margins.push(others.length === 0 && h1 ? parseFloat(getComputedStyle(h1).marginLeft) : NaN);
          requestAnimationFrame(look);
        };
        look();
      });
      release();
      await started();
      await page.waitForTimeout(200);
      const margins = await page.evaluate(() => window.margins);
      assert.ok(margins.length > 5 && margins.every((margin, i) => i === 0 || margin <= margins[i - 1] + 1), margins.join(' '));
      assert.ok(margins.at(-1) > 0);
    });
  }

  test('enviar un formulario antes de que arranque no sale de la página', async () => {
    const release = await holdWidget();
    await visit(`${await serve(app)}/contacto`);
    await page.getByLabel('Nombre').fill('Ana');
    await page.getByRole('button', { name: 'Enviar' }).click();
    await page.getByLabel('Nombre').press('Enter');
    release();
    await started();
    assert.equal(new URL(page.url()).search, '');
    assert.equal(await page.getByLabel('Nombre').inputValue(), 'Ana');
    await page.getByRole('button', { name: 'Enviar' }).click();
    await page.locator('output', { hasText: 'Ana' }).waitFor();
  });

  test('un store guardado con otros datos que los de la compilación', async () => {
    const url = await serve(app);
    await page.addInitScript(() => localStorage.setItem('ux-store:carrito', '{"total":3}'));
    const release = await holdWidget();
    await visit(url);
    await page.getByText('Llevas 0').waitFor();
    await page.evaluate(() => (window.total = document.querySelector('#total')));
    release();
    await page.getByText('Llevas 3').waitFor();
    assert.ok(await page.evaluate(() => window.total === document.querySelector('#total')));
    assert.equal(await page.locator('nav b').textContent(), '3');
  });

  test('si el servidor responde index.html a otra ruta, no se ve su contenido', async () => {
    // En cada fotograma y con cada cambio, qué pantallas hay.
    await page.addInitScript(() => {
      window.seen = new Set();
      const look = () => {
        document.querySelectorAll('h1').forEach((h1) => window.seen.add(h1.textContent));
        requestAnimationFrame(look);
      };
      look();
    });
    const url = await serveFallback(app);
    for (const [route, heading] of [['/contacto', 'Contacto'], ['/producto/7', 'Producto'], ['/cuenta', 'Entrar']]) {
      const release = await holdWidget();
      await visit(url + route);
      await page.locator('#menu').waitFor();
      await page.waitForTimeout(100);
      assert.equal(await page.locator('[data-ux-prerender]').count(), 0);
      release();
      await page.getByRole('heading', { name: heading }).waitFor();
      await page.waitForFunction(() => window.seen.size > 0);
      assert.deepEqual(await page.evaluate(() => [...window.seen]), [heading]);
      await page.unrouteAll();
    }
  });

  test('una sesión caducada u otra ruta antes de tiempo no dejan restos', async () => {
    await page.addInitScript(() => addEventListener('DOMContentLoaded', () => window.app?.go('/entrar')));
    await visit(await serve(app));
    await page.getByRole('heading', { name: 'Entrar' }).waitFor();
    assert.equal(await page.locator('h1').count(), 1);
    assert.equal(await page.locator('[data-ux-prerender]').count(), 0);
  });

  test('si la pantalla no se descarga, se ve solo el fallo', async () => {
    await page.route('**/immutable/inicio-*.js', (route) => route.abort());
    await visit(await serve(app));
    await page.getByRole('button', { name: 'Reintentar' }).waitFor();
    assert.equal(await page.locator('h1').count(), 1);
    assert.equal(await page.locator('[data-ux-prerender]').count(), 0);
  });

  test('un ancla, la posición al recargar y lo que el usuario se mueve antes', async () => {
    const url = `${await serve(app)}/ayuda/envios`;
    await page.goto(`${url}#fin`);
    await started();
    const top = () => page.evaluate(() => Math.round(window.scrollY));
    await page.waitForFunction(() => document.querySelector('#fin').getBoundingClientRect().bottom <= innerHeight + 1);

    await page.goto(url);
    await started();
    await page.evaluate(() => window.scrollTo(0, 900));
    await page.waitForFunction(() => history.state?.scroll === 900);
    let release = await holdWidget();
    await page.evaluate(() => void setTimeout(() => location.reload()));
    await page.waitForFunction(() => document.querySelector('[data-ux-prerender]') && window.scrollY === 900);
    release();
    await started();
    await page.waitForTimeout(150);
    assert.equal(await top(), 900);

    await page.unrouteAll();
    release = await holdWidget();
    await page.goto('about:blank');
    await visit(url);
    await page.locator('h1').waitFor();
    if (browserName === 'chromium') await page.mouse.wheel(0, 500);
    else await page.evaluate(() => window.scrollTo(0, 500));
    await page.waitForFunction(() => window.scrollY >= 400);
    release();
    await started();
    await page.waitForTimeout(150);
    assert.ok((await top()) >= 400);
  });

  test('preview: /contacto es contacto.html, con o sin barra final', async () => {
    const url = await serve(app);
    for (const route of ['/contacto', '/contacto/', '/contacto?a=1']) assert.match(await (await fetch(url + route)).text(), /data-ux-prerender="\/contacto"/, route);
    assert.match(await (await fetch(`${url}/producto/1`)).text(), /data-ux-prerender="\/"/);
  });
});

const simple = (files) => ({ 'index.html': HTML, ...files });

test('una app de una sola pantalla se ve en cualquier dirección', async () => {
  const app = await build(simple({ 'index.js': `UXDriven.createApp({ title: 'Una', data: { n: 'dos' }, template: '<h1>Hola {{ n }}</h1>' });` }));
  assert.deepEqual(app.warnings, []);
  assert.match(app.read('index.html'), /<title>Una<\/title>[\s\S]*<h1>Hola dos<\/h1>/);
  const release = await holdWidget();
  await visit(`${await serveFallback(app)}/otra`);
  await page.locator('h1').waitFor();
  await page.evaluate(() => (window.h1 = document.querySelector('h1')));
  release();
  await started();
  assert.ok(await page.evaluate(() => window.h1 === document.querySelector('h1')));
});

test('no pide nada dos veces, y adelanta la única pantalla', async () => {
  const app = await build(simple({ 'foto.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>', 'index.js': `UXDriven.createApp({ screen: () => import('./inicio.js') });`, 'inicio.js': `export const template = '<h1>Hola</h1><img src="/foto.svg" alt="">';` }));
  assert.match(app.read('index.html'), /<link rel="modulepreload" href="\/immutable\/inicio-\w+\.js"><\/head>/);
  const asked = [];
  page.on('request', (request) => asked.push(new URL(request.url()).pathname));
  await page.route('**/foto.svg', (route) => route.fulfill({ contentType: 'image/svg+xml', headers: { 'Cache-Control': 'no-store' }, body: '<svg xmlns="http://www.w3.org/2000/svg"/>' }));
  const release = await holdWidget();
  await visit(await serve(app));
  await page.waitForFunction(() => document.querySelector('img')?.complete);
  release();
  await started();
  await page.waitForTimeout(200);
  assert.equal(asked.filter((name) => name === '/foto.svg').length, 1);
});

test('con base: los archivos, los enlaces y la comprobación de la ruta', async () => {
  const files = { ...APP, 'foto.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>', 'index.js': APP['index.js'].replace("'<h1>Entrar</h1>'", "`<h1>Entrar</h1><img src=\"${new URL('./foto.svg', import.meta.url).href}\">`") };
  const app = await build(files, { base: '/mi-app' });
  assert.deepEqual(app.warnings, []);
  assert.match(app.read('index.html'), /<a id="enlace" href="\/mi-app\/contacto">/);
  assert.match(app.read('entrar.html'), /<img src="\/mi-app\/foto\.svg">/);
  const url = await serve(app);
  await open({ javaScriptEnabled: false });
  await page.goto(`${url}/`);
  await page.locator('#enlace').click();
  await page.getByRole('heading', { name: 'Contacto' }).waitFor();
  await open();
  const release = await holdWidget();
  await visit(`${url}/contacto`);
  await page.locator('h1').waitFor();
  await page.evaluate(() => (window.h1 = document.querySelector('h1')));
  release();
  await started();
  assert.ok(await page.evaluate(() => window.h1 === document.querySelector('h1')));
  await page.evaluate(() => window.app.go('/'));
  await page.locator('#enlace').click();
  await page.getByRole('heading', { name: 'Contacto' }).waitFor();
  assert.equal(new URL(page.url()).pathname, '/mi-app/contacto');
});

test('una pantalla con su propio <form>, un campo propio y CSS anidado', async () => {
  const app = await build(simple({
    'index.js': `
      const { html, component } = UXDriven;
      const estrellas = component('mis-estrellas', { field: true, template: () => html\`<input type="number" class="estrellas">\` });
      UXDriven.createApp({
        data: {}, fields: { nombre: { label: 'Nombre' }, nota: { type: 'mis-estrellas', label: 'Nota' } },
        styles: \`@media (min-width: 1px) { .f { color: rgb(9, 9, 9); & b { color: rgb(8, 8, 8) } } } .f::after { content: "};{"; background: url(data:image/svg+xml;utf8,<svg/>) } @import "x.css";\`,
        template: ({ fields }) => html\`<form class="f"><h1>Alta <b>x</b></h1>\${fields.nombre}\${fields.nota}</form>\`,
        actions: { submit() {} },
      });`,
  }));
  assert.deepEqual(app.warnings, []);
  const release = await holdWidget();
  await visit(await serve(app));
  await page.getByLabel('Nota').fill('4');
  const colors = () => page.evaluate(() => ['.f', '.f b'].map((selector) => getComputedStyle(document.querySelector(selector)).color));
  assert.deepEqual(await colors(), ['rgb(9, 9, 9)', 'rgb(8, 8, 8)']);
  await page.evaluate(() => (window.nodes = [...document.querySelectorAll('form, form *')]));
  const count = await page.evaluate(() => window.nodes.length);
  release();
  await started();
  assert.equal(await page.evaluate(() => window.nodes.filter((node) => node.isConnected).length), count);
  assert.deepEqual(await colors(), ['rgb(9, 9, 9)', 'rgb(8, 8, 8)']);
  assert.equal(await page.getByLabel('Nota').inputValue(), '4');
});

test('varios formularios con @submit: conservan sus nodos y lo escrito, y no se envían antes de tiempo', async () => {
  const app = await build(simple({
    'index.js': `
      const { html } = UXDriven;
      UXDriven.createApp({
        data: { saved: '' }, fields: { email: { label: 'Correo' } },
        template: ({ saved, fields }) => html\`<h1>Panel</h1><form @submit="save(1)">\${fields.email}<button>Uno</button></form><form @submit="save(2)"><input name="title" aria-label="Título" value="x"><button>Dos</button></form><output>\${saved}</output>\`,
        actions: { save({ data, values }, n) { data.saved = JSON.stringify([n, values]); } },
      });`,
  }));
  assert.deepEqual(app.warnings, []);
  const release = await holdWidget();
  await visit(await serve(app));
  await page.getByLabel('Correo').fill('a@b.co');
  await page.getByLabel('Título').fill('y');
  await page.getByLabel('Título').press('Enter');
  await page.evaluate(() => (window.nodes = [...document.querySelectorAll('form, form *')]));
  release();
  await started();
  assert.equal(new URL(page.url()).search, '');
  assert.equal(await page.evaluate(() => window.nodes.every((node) => node.isConnected)), true);
  await page.getByRole('button', { name: 'Uno' }).click();
  await page.getByText('[1,{"email":"a@b.co"}]').waitFor();
  await page.getByRole('button', { name: 'Dos' }).click();
  await page.getByText('[2,{"title":"y"}]').waitFor();
});

describe('lo que no se puede escribir se avisa, y la app funciona igual', () => {
  const plain = async (app, reason) => {
    assert.equal(app.warnings.length, 1, app.warnings.join('\n'));
    assert.match(app.warnings[0], reason);
    assert.doesNotMatch(app.read('index.html'), /data-ux-prerender/);
    await page.goto(await serve(app));
    await started();
  };
  const screen = (template, extra = '') => simple({ 'index.js': `UXDriven.createApp({ template: ${JSON.stringify(template)}${extra} });` });

  test('código que usa document al cargarse', async () => plain(await build(simple({ 'index.js': `const lang = document.documentElement.lang; UXDriven.createApp({ template: '<h1>' + lang + '</h1>' });` })), /necesita el navegador \(document is not defined\)/));
  test('una plantilla que usa window: solo esa pantalla', async () => {
    const app = await build(simple({ 'index.js': `UXDriven.createApp({ routes: { '/': { template: () => UXDriven.html\`<h1>\${window.innerWidth}</h1>\` }, '/otra': { template: '<h1>Otra</h1>' } } });` }));
    assert.match(app.read('otra.html'), /<h1>Otra<\/h1>/);
    await plain(app, /"\/".*window is not defined/);
  });
  test('varios idiomas', async () => plain(await build(screen('<h1>{{ t.a }}</h1>', `, i18n: { messages: { es: { a: 'Hola' }, en: { a: 'Hi' } } }`)), /varios idiomas/));
  test('lo que quita el saneado', async () => {
    await plain(await build(screen('<h1>a</h1><script>1</script>')), /<script>/);
    await plain(await build(screen('<h1 onclick="x()">a</h1>')), /onclick/);
    await plain(await build(screen('<h1>a</h1><a href="java&#115;cript:x()">b</a>')), /javascript:/);
  });
  test('una etiqueta sin cerrar', async () => plain(await build(screen('<h1>a</h1><div>')), /sin cerrar/));
  test('una política en la página', async () => {
    const files = screen('<h1>a</h1>');
    files['index.html'] = HTML.replace('<title>', `<meta http-equiv="Content-Security-Policy" content="object-src 'none'"><title>`);
    await plain(await build(files), /Content-Security-Policy/);
  });
  test('un root que no está en la página', async () => {
    const app = await build(simple({ 'index.js': `UXDriven.createApp({ root: 'main:last-child', template: '<h1>a</h1>' });` }));
    await plain(app, /"root"/);
  });
  test('un formulario por pasos o con condiciones', async () => {
    const app = await build(simple({ 'index.js': `UXDriven.createApp({ fields: { a: {}, b: { showIf: "a === 'x'" } }, template: '<h1>a</h1>{{ fields.a }}{{ fields.b }}' });` }));
    await plain(app, /showIf/);
  });
  test('una app que no termina de cargar', { timeout: 40000 }, async () => {
    const started = Date.now();
    const app = await build(simple({ 'index.js': `if (typeof window === 'undefined') for (;;); UXDriven.createApp({ template: '<h1>a</h1>' });` }));
    assert.ok(Date.now() - started < 20000);
    await plain(app, /no terminó/);
  });
  test('un archivo de la app con ese nombre gana', async () => {
    const app = await build({ ...APP, 'contacto.html': '<!doctype html><title>Mía</title>' });
    assert.equal(app.read('contacto.html'), '<!doctype html><title>Mía</title>');
    assert.equal(app.warnings.length, 1);
    assert.match(app.warnings[0], /"\/contacto".*ya hay un archivo contacto\.html/);
  });
});

test('una ruta no puede escribir fuera de su sitio ni cerrar el script', async () => {
  const app = await build(simple({ 'index.js': `UXDriven.createApp({ routes: { '/../fuera': { template: '<h1>a</h1>' }, '/</script><b>': { template: '<h1>a</h1>' }, '/a"b': { template: '<h1>a</h1>' }, "/d'ías": { template: '<h1>Días</h1>' } } });` }));
  assert.equal(app.warnings.length, 3);
  assert.ok(!fs.existsSync(path.join(app.out, '../fuera.html')));
  await page.goto(`${await serve(app)}/d'%C3%ADas`);
  await started();
  assert.match(app.read("d'ías.html"), /<h1>Días/);
});

test('prerender: false', async () => {
  const app = await build(APP, { prerender: false });
  assert.deepEqual(app.warnings, []);
  assert.ok(!app.has('contacto.html'));
  assert.match(app.read('index.html'), /<title>Mi app<\/title>[\s\S]*<main id="app"><p>Cargando…<\/p><\/main>/);
  await page.goto(await serve(app));
  await started();
});

test('la app de este repositorio, en todas sus pantallas', async () => {
  const out = path.join(temporary, 'tienda');
  const { warnings } = await buildApp({ app: path.join(ROOT, 'app'), out, widget: WIDGET, log: () => undefined });
  assert.deepEqual(warnings, []);
  const { apiOrDemo } = require('../scripts/mock-api');
  const { url, close } = await startPreview({ out, port: 0, proxy: { '/api': apiOrDemo } });
  servers.push(close);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  for (const [route, heading, isWritten] of [['/', 'Productos', true], ['/contacto', 'Contacto', true], ['/carrito', 'Carrito', true], ['/entrar', 'Entrar', true], ['/gracias', '', true], ['/producto/1', '', false], ['/cuenta', 'Entrar', false], ['/nada', '', false]]) {
    const release = await holdWidget();
    await visit(url + route);
    if (isWritten) await page.locator('[data-ux-prerender] h1').waitFor();
    else await page.locator('nav').waitFor();
    assert.equal(await page.locator('[data-ux-prerender]').count(), isWritten ? 1 : 0, route);
    const before = isWritten && (await page.locator('h1').textContent());
    release();
    await started();
    if (heading) await page.getByRole('heading', { level: 1, name: heading }).waitFor();
    if (isWritten) assert.equal(await page.locator('h1').textContent(), before);
    assert.equal(await page.locator('h1').count(), 1);
    await page.unrouteAll();
  }
  assert.deepEqual(errors, []);
});
