/**
 * Pruebas e2e de las herramientas: servidor de desarrollo con sus errores en
 * pantalla, compilación y vista previa. Usan procesos reales y siempre una copia
 * de `app/` en una carpeta temporal: la de verdad no se toca.
 */
const { test, describe, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('child_process');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { launchBrowser } = require('../scripts/browser');
const { buildApp } = require('../scripts/lib/build-app');
const { loadConfig } = require('../scripts/lib/config');
const { injectHead, rewriteTags } = require('../scripts/lib/html');

const ROOT = path.resolve(__dirname, '..');
const WIDGET = path.join(ROOT, 'dist/elements/ux-driven-viewer.js');
let browser, temporary, context, page;
const running = new Set();

before(async () => {
  temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'ux-tools-'));
  browser = await launchBrowser();
});
after(async () => {
  await browser?.close();
  running.forEach((child) => child.kill());
  fs.rmSync(temporary, { recursive: true, force: true });
});
beforeEach(async () => {
  context = await browser.newContext();
  context.setDefaultTimeout(8000);
  page = await context.newPage();
});
afterEach(() => context.close());

/** Un proyecto con una copia de `app/` y los archivos que se indiquen. */
function project(files = {}, { template = true } = {}) {
  const folder = fs.mkdtempSync(path.join(temporary, 'proyecto-'));
  if (template) fs.cpSync(path.join(ROOT, 'app'), path.join(folder, 'app'), { recursive: true });
  for (const [name, content] of Object.entries(files)) write(path.join(folder, name), content);
  return folder;
}

function write(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

function edit(file, from, to) {
  const text = fs.readFileSync(file, 'utf8');
  assert.ok(text.includes(from), `${file} no contiene ${from}`);
  fs.writeFileSync(file, text.replace(from, to));
}

/** En qué línea está `text`: la plantilla cambia, y la prueba no depende de cuántas tenga. */
const lineOf = (file, text) => fs.readFileSync(file, 'utf8').split('\n').findIndex((line) => line.includes(text)) + 1;

/** Arranca un script del repo en `cwd` y espera a que diga su dirección. */
function start(script, args, cwd, env = {}) {
  const child = spawn(process.execPath, [path.join(ROOT, 'scripts', script), ...args], { cwd, env: { ...process.env, PORT: '0', ...env } });
  running.add(child);
  let output = '';
  return new Promise((resolve, reject) => {
    const read = (chunk) => {
      output += chunk;
      const url = /https?:\/\/localhost:\d+\S*/.exec(output)?.[0];
      if (url) resolve({ url, stop: () => child.kill(), output: () => output });
    };
    child.stdout.on('data', read);
    child.stderr.on('data', read);
    child.on('exit', (code) => (running.delete(child), reject(new Error(`Terminó con ${code}: ${output}`))));
  });
}

const heading = (name) => page.getByRole('heading', { level: 1, name }).waitFor();
/** Una petición sin normalizar la ruta, como la haría un atacante. */
const get = (url, rawPath, headers = {}) =>
  new Promise((resolve, reject) => {
    const { hostname, port } = new URL(url);
    http
      .get({ hostname, port, path: rawPath, headers }, (res) => {
        let body = '';
        res.on('data', (chunk) => (body += chunk)).on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
      })
      .on('error', reject);
  });

describe('npm start', () => {
  let folder, server, app;
  const panel = () => page.locator('ux-dev-errors section');
  const closed = () => panel().waitFor({ state: 'detached' });

  before(async () => {
    folder = project();
    app = (name) => path.join(folder, 'app', name);
    server = await start('serve.js', ['app'], folder);
  });
  after(() => server?.stop());

  test('un error de sintaxis se ve con archivo, línea y código, y desaparece al corregirlo', async () => {
    await page.goto(`${server.url}/contacto`);
    await heading('Contacto');
    edit(app('screens/contacto.js'), "export const data = { estado: '' };", "export const data = { estado: '' ;");
    await panel().getByText('Error de sintaxis').waitFor();
    assert.equal(await panel().getByRole('link').textContent(), 'screens/contacto.js:5:34');
    assert.match(await panel().locator('pre').textContent(), /export const data = \{ estado: '' ;\n +\^/);

    // También al abrir la página con el error ya puesto.
    await page.reload();
    await panel().getByText('Error de sintaxis').waitFor();
    assert.equal(await panel().getByRole('article').count(), 1);

    edit(app('screens/contacto.js'), "{ estado: '' ;", "{ estado: '' };");
    await closed();
    await heading('Contacto');
  });

  test('un error en index.js, que deja la página en blanco', async () => {
    edit(app('index.js'), 'UXDriven.createApp({', 'UXDriven.createApp({{');
    await page.goto(server.url);
    await panel().getByRole('link', { name: /^index\.js:8:/ }).waitFor();
    edit(app('index.js'), 'UXDriven.createApp({{', 'UXDriven.createApp({');
    await closed();
    await heading('Productos');
  });

  test('un import que no existe, o que no exporta lo que se pide', async () => {
    await page.goto(server.url);
    await heading('Productos');
    edit(app('controllers/inicio.js'), "'../services/productos.js'", "'../services/producto.js'");
    await panel().getByText('No existe el archivo "../services/producto.js".').waitFor();
    assert.equal(await panel().getByRole('link').textContent(), 'controllers/inicio.js:2:24');
    edit(app('controllers/inicio.js'), "{ listar } from '../services/producto.js'", "{ lista as listar } from '../services/productos.js'");
    await panel().getByText('"services/productos.js" no exporta "lista".').waitFor();
    edit(app('controllers/inicio.js'), '{ lista as listar }', '{ listar }');
    await closed();
    await heading('Productos');
  });

  test('un {{ dato }} que no existe dice en qué archivo está; Esc cierra', async () => {
    await page.goto(`${server.url}/nada`);
    await heading('Esta página no existe');
    edit(app('screens/no-encontrada.js'), 'Ir al inicio', 'Ir al {{ estadoo }}');
    await panel().getByText('"{{ estadoo }}" no existe').waitFor();
    await panel().getByRole('link', { name: `screens/no-encontrada.js:${lineOf(app('screens/no-encontrada.js'), '{{ estadoo }}')}:` }).waitFor();
    assert.equal(await panel().getByRole('article').count(), 1);
    await page.keyboard.press('Escape');
    await closed();
    await page.getByRole('link', { name: 'Inicio' }).click(); // la página sigue usable
    await heading('Productos');
    edit(app('screens/no-encontrada.js'), 'Ir al {{ estadoo }}', 'Ir al inicio');
    await page.goto(`${server.url}/nada`);
    await heading('Esta página no existe');
    await page.waitForTimeout(200);
    assert.equal(await panel().count(), 0);
  });

  test('una acción que falla: archivo y línea, una sola vez; el botón cierra', async () => {
    edit(app('controllers/producto.js'), '  carrito.agregar(data.producto);', '  data.nada.agregar(data.producto);');
    await page.goto(`${server.url}/producto/1`);
    await page.getByRole('button', { name: 'Agregar al carrito' }).click();
    await panel().getByText('La acción "agregar" falló').waitFor();
    await panel().getByRole('link', { name: `controllers/producto.js:${lineOf(app('controllers/producto.js'), 'data.nada.agregar')}:` }).waitFor();
    assert.match(await panel().locator('pre').textContent(), /data\.nada\.agregar/);
    assert.equal(await panel().getByRole('article').count(), 1);
    await panel().getByRole('button', { name: 'Cerrar (Esc)' }).click();
    await closed();
    edit(app('controllers/producto.js'), '  data.nada.agregar(data.producto);', '  carrito.agregar(data.producto);');
  });

  test('una plantilla mal escrita dice qué escribir y en qué línea', async () => {
    write(
      app('screens/avisos.js'),
      `const { html } = UXDriven;
export const data = { veces: 0, cosas: ['a', 'b'] };
export const template = ({ veces, cosas }) => html\`<p class=\${{ activo: true }}>{{ veces }}</p>
  <button type="button" onclick="sumar()">Mal</button>
  <button type="button" @click="borrar(cosa.id)">Peor</button>
  <button type="button" @click="summar">Casi</button>
  \${cosas.map((cosa) => \`<em>\${cosa}</em>\`)}\`;
export const actions = { sumar: ({ data }) => { data.veces++; } };`,
    );
    write(app('avisos.html'), '<!doctype html><script src="/ux-driven-viewer.js"></script><ux-driven-viewer screen="/screens/avisos.js"></ux-driven-viewer>');
    await page.waitForTimeout(400); // las recargas de guardar
    await page.goto(`${server.url}/avisos.html`);
    await panel().getByText('En html escribe ${veces}').waitFor();
    await panel().getByText("class=\"${activo ? 'activo' : ''}\"").waitFor();
    await panel().getByText('te faltó html delante').waitFor();
    const article = (text) => panel().getByRole('article').filter({ hasText: text });
    await article('Escribe @click="sumar"').getByRole('link', { name: /^screens\/avisos\.js:4:/ }).waitFor();
    await article('@click="borrar(${cosa.id})"').getByRole('link', { name: /^screens\/avisos\.js:5:/ }).waitFor();
    assert.equal(await panel().getByRole('article').count(), 5);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Casi' }).click();
    await article('¿Quisiste decir "sumar"?').getByRole('link', { name: /^screens\/avisos\.js:6:/ }).waitFor();
    assert.equal(await panel().getByRole('article').count(), 1);
  });

  test('lo que no es un error de programación no abre el panel', async () => {
    edit(app('screens/contacto.js'), '<span role="status">', '<button type="button" data-dynamic-action="submit">Mandar</button> <span role="status">');
    await page.goto(`${server.url}/contacto`);
    await heading('Contacto');
    const messages = [];
    page.on('console', (message) => messages.push(message.text()));
    for (const name of ['Enviar', 'Mandar', 'Enviar']) await page.getByRole('button', { name }).click();
    await page.evaluate(() => {
      console.error(new Error('de la app'));
      console.warn('[app] de la app');
      void Promise.reject(new DOMException('cancelada', 'AbortError'));
    });
    await page.waitForTimeout(300);
    for (const expected of ['Intento de submit con formulario inválido.', 'El formulario contiene errores.']) {
      assert.ok(messages.some((text) => text.includes(expected)), expected); // los envíos sí ocurrieron
    }
    assert.equal(await panel().count(), 0);
  });

  test('errores sin capturar: el mensaje es texto, el CSS de la página no lo toca y cabe en 380 px', async () => {
    await page.setViewportSize({ width: 380, height: 700 });
    await page.goto(server.url);
    await heading('Productos');
    await page.addStyleTag({ content: 'html > *, body * { display: none !important; font-size: 90px !important } ux-dev-errors { left: 300px !important; opacity: 0 !important }' });
    await page.evaluate(() => {
      const failing = document.createElement('script');
      failing.textContent = 'setTimeout(() => { throw new RangeError(`<img src=x onerror="window.hacked = 1"> ${"largo".repeat(60)}`); });';
      document.body.append(failing);
      void Promise.reject({ codigo: 7 });
      const missing = document.createElement('script');
      missing.src = '/no-existe.js';
      document.body.append(missing);
    });
    await panel().getByText('RangeError: <img src=x').waitFor();
    await panel().getByText('Promesa rechazada: {"codigo":7}').waitFor();
    await panel().getByText('No se pudo cargar').waitFor();
    await panel().getByText('3 errores').waitFor();
    assert.equal(await page.evaluate(() => window.hacked), undefined);
    assert.equal(await panel().locator('img').count(), 0);
    const box = await panel().boundingBox();
    assert.deepEqual([box.x, box.width, box.y + box.height], [0, 380, 700]);
    assert.ok(box.height <= 700 * 0.7 + 1);
    assert.equal(await panel().evaluate((element) => element.scrollWidth <= element.clientWidth), true);
    assert.equal(await panel().locator('p').first().evaluate((element) => getComputedStyle(element).fontSize), '14px');
    assert.equal(await page.locator('ux-dev-errors').evaluate((element) => getComputedStyle(element).opacity), '1');
  });

  test('dos acciones con el mismo mensaje tienen cada una su línea', async () => {
    write(
      app('screens/fallos.js'),
      `export const template = '<button type="button" data-dynamic-action="uno">Uno</button> <button type="button" data-dynamic-action="dos">Dos</button>';
export const actions = {
  uno() { throw new Error('igual'); },
  dos() { throw new Error('igual'); },
};`,
    );
    write(app('fallos.html'), '<!doctype html><script src="/ux-driven-viewer.js"></script><ux-driven-viewer screen="/screens/fallos.js"></ux-driven-viewer>');
    await page.waitForTimeout(400); // las recargas de guardar
    await page.goto(`${server.url}/fallos.html`);
    for (const name of ['Uno', 'Dos', 'Uno']) await page.getByRole('button', { name }).click();
    await panel().getByText('La acción "dos" falló: igual').waitFor();
    await panel().getByRole('link', { name: /^screens\/fallos\.js:3:/ }).waitFor();
    await panel().getByRole('link', { name: /^screens\/fallos\.js:4:/ }).waitFor();
    assert.equal(await panel().getByRole('article').count(), 2);
  });

  test('un error que se repite no vuelve a pintar el panel; una copia oculta del editor no recarga', async () => {
    await page.goto(server.url);
    await heading('Productos');
    await page.evaluate(() => {
      window.timer = setInterval(() => {
        throw new Error('repetido');
      }, 20);
    });
    await panel().getByText('repetido').waitFor();
    const first = await page.locator('ux-dev-errors').elementHandle();
    write(app('screens/.contacto.js.swp'), 'x');
    await page.waitForTimeout(400);
    assert.equal(await first.evaluate((element) => element.isConnected), true);
    await page.evaluate(() => clearInterval(window.timer));
  });

  test('una constante mal escrita y una ruta que no existe', async () => {
    edit(app('screens/gracias.js'), 'export const title', 'export const titulo');
    edit(app('index.js'), "    '*': () => import('./screens/no-encontrada.js'),\n", '');
    await page.goto(`${server.url}/gracias`);
    await panel().getByText('exporta titulo, que no se usa').waitFor();
    await panel().getByRole('link', { name: 'screens/gracias.js:3:1' }).waitFor();
    await page.goto(`${server.url}/nada`);
    await panel().getByText('Ninguna ruta coincide con "/nada"').waitFor();
  });

  test('solo escucha en este equipo, y no sirve archivos ocultos ni de fuera de la app', async () => {
    write(app('.env'), 'CLAVE=secreta');
    write(app('.well-known/security.txt'), 'Contact: a');
    write(path.join(folder, 'fuera.js'), 'secreto');
    for (const route of ['/.env', '/%2eenv', '/../fuera.js', '/%2e%2e/fuera.js', '/..%2ffuera.js', '/screens/..%2f..%2ffuera.js', '/..%5cfuera.js', '/a%00.js']) {
      const { status, body } = await get(server.url, route);
      assert.equal(status, 404, route);
      assert.ok(!body.includes('secret'), route);
    }
    assert.equal((await get(server.url, '/.well-known/security.txt')).status, 200);
    for (const route of ['//', '/%', '/usuario/ana.perez']) {
      assert.match((await get(server.url, route, { accept: 'text/html' })).body, /<main id="app">/, route);
    }
    assert.equal((await get(server.url, '/screens/nada.js')).status, 404);

    const address = Object.values(os.networkInterfaces()).flat().find(({ family, internal }) => family === 'IPv4' && !internal)?.address;
    if (address) await assert.rejects(get(server.url.replace('localhost', address), '/'));
  });

  test('un dominio ajeno que apunta a este equipo no puede leer el código ni la API', async () => {
    const { port } = new URL(server.url);
    const ask = (host, route = '/index.js') =>
      new Promise((resolve, reject) => {
        http.get({ host: '127.0.0.1', port, path: route, headers: { host } }, (res) => resolve(res.statusCode) ?? res.resume()).on('error', reject);
      });
    for (const route of ['/index.js', '/api/ciudades?q=x', '/__dev.js']) assert.equal(await ask(`rebind.test:${port}`, route), 403, route);
    for (const host of [`localhost:${port}`, `app.localhost:${port}`, `192.168.1.20:${port}`, `[::1]:${port}`]) assert.equal(await ask(host), 200, host);
    for (const host of ['localhost.rebind.test', '127.0.0.1.rebind.test', 'milocalhost']) assert.equal(await ask(host), 403, host);
  });

  test('un puerto ocupado se explica', async () => {
    const { port } = new URL(server.url);
    await assert.rejects(start('serve.js', ['app'], folder, { PORT: port }), new RegExp(`Terminó con 1: El puerto ${port} está ocupado`));
  });
});

test('la API se configura: otra ruta, otro servidor, una función o ninguna', async () => {
  const api = http.createServer((req, res) => res.end(JSON.stringify({ url: req.url, host: req.headers.host, clave: req.headers['x-clave'] })));
  await new Promise((resolve) => api.listen(0, '127.0.0.1', resolve));
  const target = `http://127.0.0.1:${api.address().port}`;
  const folder = project({
    'ux.config.mjs': `export default {
      proxy: {
        '/servicios': '${target}/v2/',
        '/graphql': (req) => { req.headers['x-clave'] = 'abc'; return '${target}/otra?ruta=' + req.url.length; },
        '/falsa': (req, res) => { res.end('sin backend'); },
        '/apagada': 'http://127.0.0.1:1',
      },
    };`,
  });
  const server = await start('serve.js', ['app'], folder);
  const json = async (route) => JSON.parse((await get(server.url, route)).body);
  assert.deepEqual(await json('/servicios/clientes?q=1'), { url: '/v2/servicios/clientes?q=1', host: target.slice(7) });
  assert.deepEqual(await json('/graphql'), { url: '/otra?ruta=8', host: target.slice(7), clave: 'abc' });
  assert.equal((await get(server.url, '/falsa/x')).body, 'sin backend');
  const off = await get(server.url, '/apagada');
  assert.equal(off.status, 502);
  assert.match(JSON.parse(off.body).error, /no hay nada escuchando ahí/);
  assert.match((await get(server.url, '/api/x')).body, /<main id="app">/); // sin `/api`, es una ruta más
  assert.equal((await get(server.url, '/ux.config.mjs')).status, 404);
  server.stop();
  api.close();

  await assert.rejects(loadConfig(project({ 'ux.config.mjs': 'export default { puerto: 1 };' })), /no existe la opción puerto/);
  await assert.rejects(loadConfig(project({ 'ux.config.mjs': 'export default { proxy: { "/api": "localhost:3001" } };' })), /"\/api" debe ser una función o una URL completa/);
  await assert.rejects(loadConfig(project({ 'ux.config.mjs': 'export default { proxy: { api: "http://localhost:3001" } };' })), /"api" debe empezar por "\/"/);
  await assert.rejects(loadConfig(project({ 'ux.config.mjs': 'export default { base: "https://cdn.com/x" };' })), /"base" debe ser una carpeta/);
  // Lo que falla dentro del archivo, o de uno que importa, dice dónde.
  await assert.rejects(loadConfig(project({ 'ux.config.mjs': 'export default {\n  port: 1\n  host: 2,\n};' })), /ux\.config\.mjs:3:3 {2}Error de sintaxis: /);
  await assert.rejects(loadConfig(project({ 'ux.config.mjs': "import './api.mjs';", 'api.mjs': 'const const a;' })), /api\.mjs:1:7 {2}Error de sintaxis: /);
  await assert.rejects(loadConfig(project({ 'ux.config.mjs': "throw new Error('Falta CLAVE');" })), /ux\.config\.mjs: Falta CLAVE/);
});

describe('compilación', () => {
  const build = async (folder, options = {}) => {
    const out = path.join(folder, 'dist');
    const log = [];
    const result = await buildApp({ app: path.join(folder, 'app'), out, widget: WIDGET, log: (line) => log.push(line), ...options });
    return { ...result, out, log: log.join('\n'), read: (name) => fs.readFileSync(path.join(out, name), 'utf8') };
  };
  const IMAGE = '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="red"/></svg>';

  /** Una app con todo lo que puede llevar un index.html real. */
  const complete = () =>
    project(
      {
        'ux.config.mjs': `export default { out: 'dist' };`,
        'app/index.html': `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <!-- <script type="module" src="/index.js"></script> -->
  <title>Prueba <link rel="stylesheet" href="/styles.css"></title>
  <script type="importmap">{ "imports": { "saludo": "/vendor/saludo.js", "cdn": "https://cdn.example.com/x.js" } }</script>
  <link rel="stylesheet" href="https://cdn.example.com/b.css">
  <link rel=stylesheet href=styles.css?v=2 media="all">
  <link rel="icon" href="/img/logo.svg">
  <link rel="preload" as="image" href="/img/fondo.svg">
  <style>.enlinea { background: url('/img/fondo.svg') }</style>
  <script>window.orden = ['enlinea']; var texto = '<script src="/index.js">';</script>
  <script src="/clasico.js" integrity="sha256-x"></script>
  <script src="/api/entorno.js"></script>
  <script src='./ux-driven-viewer.js'></script>
  <script type="module">import { suma } from './util/suma.js'; window.suma = suma(2, 2);</script>
  <script async type="module" src="index.js"></script>
</head>
<body>
  <p class="enlinea">Hola</p>
  <img id="logo" src="/img/logo.svg" srcset="/img/logo.svg 1x, https://cdn.example.com/l.png 2x" alt="">
  <a href="/docs/guia.pdf" download>Guía</a>
  <main id="app"></main>
</body>
</html>`,
        'app/styles.css': `@import './css/base.css'; main { background: url("/img/fondo.svg#capa"); } i { background: url(https://cdn.example.com/i.png) }`,
        'app/css/base.css': `h1 { color: rgb(1, 2, 3); background: url(../img/fondo.svg) }`,
        'app/img/fondo.svg': IMAGE,
        'app/img/logo.svg': IMAGE.replace('red', 'blue'),
        'app/docs/guia.pdf': 'pdf',
        'app/robots.txt': 'User-agent: *',
        'app/.env': 'CLAVE=1',
        'app/clasico.js': `var enElGlobal = 'sí'; window.orden.push('clasico');`,
        'app/vendor/saludo.js': `export const saludo = (nombre) => 'Hola, ' + nombre;`,
        'app/util/suma.js': `export const suma = (a, b) => a + b;`,
        'app/servidor.js': `const CLAVE = 'privada';`,
        'app/tests/inicio.test.js': `import 'node:test';`,
        'app/screens/inicio.spec.mjs': `import 'node:test';`,
        'app/sw.js': `importScripts('sw-extra.js');`,
        'app/sw-extra.js': `/* */`,
        'app/index.js': `import { saludo } from 'saludo';
window.registrar = () => navigator.serviceWorker.register('/sw.js');
const pantallas = { inicio: () => import('./screens/inicio.js') };
UXDriven.createApp({ routes: { '/': pantallas.inicio, '/otra': () => import('./screens/otra.js') }, stores: { textos: { saludo: saludo('Ana') } } });`,
        'app/screens/inicio.js': `const logo = new URL('../img/logo.svg', import.meta.url).href;
export const data = { logo };
export const template = '<h1>{{ textos.saludo }}</h1><img class="propia" src="{{ logo }}" alt=""><a href="/otra">Otra</a>';`,
        'app/screens/otra.js': `export const template = '<h1>Otra</h1>';`,
      },
      { template: false },
    );

  for (const base of ['', '/una/carpeta']) {
    test(`una app con de todo funciona en ${base || '/'}`, async () => {
      const folder = complete();
      const result = await build(folder, { base });
      const html = result.read('index.html');
      assert.ok(html.includes('<!-- <script type="module" src="/index.js"></script> -->'));
      assert.ok(html.includes(`var texto = '<script src="/index.js">';`));
      assert.ok(html.includes('<title>Prueba <link rel="stylesheet" href="/styles.css"></title>'));
      assert.ok(html.includes('<link rel="stylesheet" href="https://cdn.example.com/b.css">'));
      assert.ok(html.includes('<script src="/api/entorno.js"></script>'));
      assert.ok(html.includes(`<a href="${base}/docs/guia.pdf" download>`));
      assert.match(result.log, /Aviso: index\.html usa "\/api\/entorno\.js", que no está/);
      assert.match(result.log, /Aviso: No se publican, porque nada los usa: servidor\.js\./);
      assert.match(result.log, /immutable\/ux-driven-viewer-\w{8}\.js +\d+\.\d KB +\(\d+\.\d KB con gzip\)/);
      for (const name of ['robots.txt', 'img/logo.svg', 'docs/guia.pdf', 'sw.js', 'sw-extra.js']) assert.ok(result.files.includes(name), name);
      for (const name of ['.env', 'servidor.js', 'tests/inicio.test.js', 'screens/inicio.spec.mjs', 'index.js', 'screens/otra.js', 'styles.css', 'ux-driven-viewer.js']) assert.ok(!result.files.includes(name), name);

      await context.route('https://cdn.example.com/**', (route) => route.fulfill({ status: 200, body: '' }));
      const failed = [];
      page.on('response', (response) => response.status() >= 400 && failed.push(new URL(response.url()).pathname));
      page.on('pageerror', (error) => failed.push(error.message));
      const requested = [];
      page.on('request', (request) => requested.push(request.url()));
      const preview = await start('preview.js', [], folder);
      assert.ok(preview.url.endsWith(base), preview.url);
      await page.goto(`${preview.url}/`);
      await heading('Hola, Ana');
      await page.waitForFunction(() => window.suma === 4);
      assert.deepEqual(await page.evaluate(() => [window.orden, window.enElGlobal]), [['enlinea', 'clasico'], 'sí']);
      assert.equal(await page.locator('h1').evaluate((element) => getComputedStyle(element).color), 'rgb(1, 2, 3)');
      for (const image of ['#logo', '.propia']) {
        assert.equal(await page.locator(image).evaluate((img) => img.decode().then(() => img.naturalWidth)), 8, image);
      }
      assert.ok(!requested.some((url) => /otra-\w+\.js$/.test(url)), 'cada pantalla se descarga al abrirla');
      await page.getByRole('link', { name: 'Otra' }).click();
      await heading('Otra');
      assert.equal(new URL(page.url()).pathname, `${base}/otra`);
      await page.reload();
      await heading('Otra');
      assert.deepEqual([...new Set(failed)], ['/api/entorno.js']);

      // Como en producción: caché larga solo para lo que lleva hash.
      const cacheOf = async (name) => (await get(preview.url, `${base}/${name}`)).headers['cache-control'];
      assert.equal(await cacheOf(result.files.find((name) => /immutable\/index-/.test(name))), 'public, max-age=31536000, immutable');
      for (const name of ['', 'otra', 'robots.txt']) assert.equal(await cacheOf(name), 'no-cache', name);
      if (base) for (const route of ['/', base, `${base}?x=1`]) assert.equal((await get(preview.url, route)).headers.location, `${base}/`, route);
      preview.stop();
    });
  }

  test('la plantilla, compilada solo con BASE, encuentra su carpeta sola', async () => {
    const folder = project();
    await build(folder, { base: '/tienda', out: path.join(folder, 'dist/app') });
    const preview = await start('preview.js', [], folder);
    await page.goto(`${preview.url}/producto/1`);
    await heading('Café');
    await page.getByRole('link', { name: '← Volver' }).click();
    await heading('Productos');
    assert.equal(new URL(page.url()).pathname, '/tienda/');
    preview.stop();
  });

  test('el nombre de un archivo cambia solo si cambia su contenido', async () => {
    const hashed = ({ files }) => files.filter((name) => name.startsWith('immutable/')).sort();
    const folder = project();
    const first = hashed(await build(folder));
    assert.deepEqual(hashed(await build(folder)), first);
    assert.deepEqual(hashed(await build(project())), first, 'no depende de la carpeta');

    edit(path.join(folder, 'app/screens/contacto.js'), '<h1>Contacto</h1>', '<h1>Escríbenos</h1>');
    const names = (list) => list.map((name) => /immutable\/(.+)-\w{8}\./.exec(name)[1]);
    // La pantalla e index.js, que la importa por su nombre.
    assert.deepEqual(names(hashed(await build(folder)).filter((name) => !first.includes(name))), ['contacto', 'index']);
    edit(path.join(folder, 'app/styles.css'), 'max-width: 720px', 'max-width: 700px');
    const second = hashed(await build(folder));
    assert.ok(second.some((name) => /styles-/.test(name) && !first.includes(name)));
    assert.ok(second.some((name) => /ux-driven-viewer-/.test(name) && first.includes(name)));
  });

  test('si algo falta, falla diciendo dónde y no toca la compilación anterior', async () => {
    const folder = project();
    const { out } = await build(folder);
    const before = fs.readdirSync(path.join(out, 'immutable'));
    const fails = async (name, from, to, message) => {
      const file = path.join(folder, 'app', name);
      const original = fs.readFileSync(file, 'utf8');
      edit(file, from, to);
      await assert.rejects(build(folder), message);
      fs.writeFileSync(file, original);
      assert.deepEqual(fs.readdirSync(path.join(out, 'immutable')), before);
    };
    await fails('index.js', "'./screens/gracias.js'", "'./screens/no.js'", /index\.js:\d+:\d+ {2}No existe el archivo "\.\/screens\/no\.js"/);
    await fails('index.js', "'./stores/carrito.js'", "'./stores/carrito'", /solo archivos \.js y \.json, con su extensión/);
    await fails('index.js', "'./stores/carrito.js'", "'pinia'", /index\.js:\d+:\d+ {2}Falta "pinia"\. Instálala con: npm install pinia/);
    await fails('styles.css', 'body {', "body { background: url('./no.png');", /styles\.css:\d+:\d+ {2}No existe el archivo "\.\/no\.png"/);
    await fails('screens/gracias.js', 'export const title', "new URL('../no.png', import.meta.url); export const title", /screens\/gracias\.js:3:1 {2}No existe el archivo "\.\.\/no\.png"/);
    await fails('index.html', '<main id="app">', `<script>import('./index.js')</script><main id="app">`, /Ponle type="module"/);

    await fails('index.html', 'src="/index.js"', 'src="/indice.js"', /index\.html carga "\/indice\.js", y ese archivo no existe/);
    await fails('index.html', '<main id="app">', '<script>\nconst x = {;\n</script><main id="app">', /index\.html:\d+:12 {2}Error de sintaxis/);
    await fails('index.js', "'./screens/gracias.js'", '`./no/${location.hash}.js`', /index\.js:\d+:\d+ {2}Ningún archivo coincide con "\.\/no\//);

    const link = path.join(temporary, 'enlace');
    fs.symlinkSync(folder, link);
    await assert.rejects(build(folder, { out: link }), /contiene la app: se borraría/);
    await assert.rejects(build(folder, { out: folder }), /contiene la app: se borraría/);
    await assert.rejects(build(folder, { out: path.join(folder, 'app/screens') }), /no son de una compilación anterior/);
    await assert.rejects(build(folder, { widget: path.join(folder, 'no.js') }), /Falta el widget/);
  });

  test('casos sueltos: comentarios, carpetas, extensiones en mayúsculas y código de servidor', async () => {
    const folder = project();
    const app = (name) => path.join(folder, 'app', name);
    edit(app('index.js'), 'UXDriven.createApp', `// new URL('./img/borrada.png', import.meta.url)
console.log(new URL('./datos/', import.meta.url).href, new URL('./', import.meta.url).href, 'index.js');
UXDriven.createApp`);
    write(app('datos/a.json'), '{}');
    write(app('FOTO.JPG'), 'foto');
    write(app('api/index.js'), `const CLAVE = 'privada';`);
    edit(app('styles.css'), 'body {', 'body { background: url(FOTO.JPG);');
    const { files, read, log } = await build(folder, { base: '/x' });
    const index = read(files.find((name) => /immutable\/index-\w+\.js$/.test(name)));
    assert.match(index, /new URL\("\/x\/datos\/",location\.origin\)/);
    assert.match(index, /new URL\("\/x\/",location\.origin\)/);
    assert.match(read(files.find((name) => name.endsWith('.css'))), /url\("?\/x\/immutable\/FOTO-\w{8}\.JPG"?\)/);
    assert.ok(!files.includes('api/index.js'));
    assert.match(log, /No se publican, porque nada los usa: api\/index\.js/);
  });

  test('el HTML adelanta la pantalla de la URL abierta, con lo que importa', async () => {
    const { read, files, ...result } = await build(project(), { base: '/x' });
    const html = read('index.html');
    const script = /<script>(for\(const\[r,f\]of .*?)<\/script>/.exec(html)[1];
    assert.ok(html.indexOf(script) < html.indexOf('rel="stylesheet"'), 'una hoja de estilos lo haría esperar');
    /** Lo que pide el script en esa ruta, sin el hash. */
    const preloaded = (pathname) => {
      const asked = [];
      const document = { createElement: () => ({}), head: { append: (link) => asked.push(link.href) } };
      new Function('location', 'document', script)({ pathname }, document);
      asked.forEach((url) => assert.ok(files.includes(url.slice('/x/'.length)), url));
      return asked.map((url) => /immutable\/(.+)-\w{8}\.js$/.exec(url)[1]);
    };
    assert.deepEqual(preloaded('/x/producto/1'), ['producto', 'chunk']);
    assert.deepEqual(preloaded('/x/'), ['inicio', 'chunk']);
    assert.deepEqual(preloaded('/x/cuenta/'), ['cuenta']);
    assert.deepEqual(preloaded('/x/nada'), []);
    assert.deepEqual(preloaded('/producto/1'), []);

    const folder = project();
    edit(path.join(folder, 'app/index.html'), '<head>', `<head><meta http-equiv="Content-Security-Policy" content="script-src 'self'">`);
    assert.ok(!(await build(folder)).read('index.html').includes('<script>for('), 'una política de la página no lo dejaría ejecutar');
    assert.deepEqual(result.warnings, []);
  });

  test('una fuente de un CSS se publica una sola vez, salvo que algo más la pida por su nombre', async () => {
    const folder = project();
    const app = (name) => path.join(folder, 'app', name);
    for (const name of ['una', 'dos', 'tres', 'libre']) write(app(`fuentes/${name}.woff2`), name);
    edit(app('styles.css'), 'body {', `@font-face { font-family: a; src: url('./fuentes/una.woff2?v=1'), url(fuentes/dos.woff2), url(fuentes/tres.woff2) } body {`);
    edit(app('index.html'), '<head>', '<head><link rel="preload" as="font" href="/fuentes/una.woff2?v=1" crossorigin>');
    edit(app('index.js'), 'UXDriven.createApp', `new FontFace('b', 'url(/fuentes/dos.woff2)');\nUXDriven.createApp`);
    const { files, read } = await build(folder);
    assert.deepEqual(files.filter((name) => name.startsWith('fuentes/')).sort(), ['fuentes/dos.woff2', 'fuentes/libre.woff2']);
    assert.equal(files.filter((name) => /immutable\/(una|dos|tres)-\w{8}\.woff2$/.test(name)).length, 3);
    // La misma dirección que en el CSS: con otra, se descargaría dos veces.
    const [preloaded] = /\/immutable\/una-\w{8}\.woff2\?v=1/.exec(read('index.html'));
    assert.ok(read(files.find((name) => /styles-\w{8}\.css$/.test(name))).includes(preloaded));
  });

  test('los mapas de código son opcionales', async () => {
    const folder = project();
    assert.ok(!(await build(folder)).files.some((name) => name.endsWith('.map')));
    const { files, read } = await build(folder, { sourcemap: true });
    const index = files.find((name) => /immutable\/index-\w+\.js$/.test(name));
    assert.match(read(index), new RegExp(`sourceMappingURL=.*${path.basename(index)}\\.map`));
    assert.ok(files.includes(`${index}.map`));
  });
});

test('html: solo cambian los atributos pedidos', () => {
  const html = `<!DOCTYPE html>\n<!-- <head> --><HTML><head data-x="a>b">\n<a  HREF='/x' b>1</a><br/>`;
  assert.equal(rewriteTags(html, () => null), html);
  assert.equal(rewriteTags(html, ({ name }) => name === 'a' && { attributes: { href: '/"y"' } }), html.replace(`HREF='/x'`, 'HREF="/&quot;y&quot;"'));
  assert.equal(injectHead(html, '*'), html.replace('b">', 'b">*'));
  assert.equal(injectHead('<!doctype html><p>', '*'), '<!doctype html>*<p>');
});
