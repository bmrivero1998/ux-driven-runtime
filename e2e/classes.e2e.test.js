/**
 * Pruebas e2e de las clases donde va un objeto (`store`, `data`, `actions`), de las
 * apps de una sola pantalla y de lo que dice `createApp` si algo está mal escrito.
 */
const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { launchBrowser } = require('../scripts/browser');
const { startDevServer } = require('../scripts/lib/dev-server');

const ROOT = path.resolve(__dirname, '..');
const FILES = {
  'index.html': '<!doctype html><html lang="es"><meta charset="utf-8"><title>Prueba</title><link rel="icon" href="data:,"><script src="/ux-driven-viewer.js"></script><span id="menu" data-text="carrito.total"></span><div id="app"></div></html>',
  'clases.js': `
const boton = (name) => '<button type="button" data-dynamic-action="' + name + '">' + name + '</button>';
class Lista {
  items = [];
  get total() { return this.items.length; }
  agregar(item) { this.items.push(item); }
}
class Carrito extends Lista {
  agregar(item) { super.agregar(item); this.ultimo = item; }
}
class Privada { #n = 0; sumar() { this.#n++; } }
class Base {
  #veces = 0;
  nombre() { return 'base'; }
  agregar({ data }) { this.#veces++; carrito.agregar(this.nombre() + this.#veces); data.visita.agregar('x'); }
}
class Acciones extends Base {
  nombre() { return 'hija de ' + super.nombre(); }
  guardar(contexto, id, veces) { carrito.agregar(this.nombre() + ':' + id + ':' + typeof veces); }
  romper({ data }) { data.privada.sumar(); }
}
export const carrito = (window.carrito = UXDriven.store(new Carrito(), { save: 'carrito' }));
export const inicio = {
  data: { visita: new Lista(), privada: new Privada() },
  template: '<h1>{{ carrito.total }} {{ carrito.ultimo }} | {{ visita.total }}</h1>' + ['agregar', 'romper', 'constructor', 'toString', 'agregra'].map(boton).join('') + '<button type="button" @click="guardar(\\'a\\', 2)">guardar</button>',
  actions: new Acciones(),
};`,
  'secreta.js': "window.descargada = true; export const template = '<h1>Secreta</h1>';",
  'marcada.js': "export const requiresAuth = true; export const template = '<h1>Secreta</h1>';",
};

let folder, server, browser, context, page, errors, logs;

before(async () => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ux-clases-'));
  for (const [name, content] of Object.entries(FILES)) fs.writeFileSync(path.join(folder, name), content);
  // El de desarrollo: aquí se comprueban sus avisos.
  server = await startDevServer({ app: folder, widget: path.join(ROOT, 'dist/elements/ux-driven-viewer.dev.js'), port: 0 });
  browser = await launchBrowser();
});
after(async () => {
  await browser?.close();
  await server?.close();
  fs.rmSync(folder, { recursive: true, force: true });
});
beforeEach(async () => {
  context = await browser.newContext();
  context.setDefaultTimeout(5000);
  page = await context.newPage();
  errors = [];
  logs = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => logs.push(message.text()));
  // Firefox no da a la prueba el mensaje de un `Error` que se escribe en la consola: se pasa a texto antes.
  await page.addInitScript(() => {
    const { error } = console;
    console.error = (...args) => error(...args.map((arg) => (arg instanceof Error ? String(arg) : arg)));
  });
  await page.goto(server.url);
});
afterEach(async () => {
  await context.close();
  assert.deepEqual(errors, []);
});

const heading = (name) => page.getByRole('heading', { level: 1, name, exact: true }).waitFor();
const press = (name) => page.getByRole('button', { name, exact: true }).click();
/** El mensaje con el que falla `createApp`, o '' si arranca. */
const failure = (code) =>
  page.evaluate((code) => {
    try {
      new Function(code)();
      return '';
    } catch (error) {
      return error.message;
    }
  }, code);

test('clases en store, data y actions: herencia, super y this; data empieza de cero en cada visita', async () => {
  await page.evaluate(async () => {
    const { carrito, inicio } = await import('/clases.js');
    window.app = UXDriven.createApp({ stores: { carrito }, routes: { '/': inicio, '/otra': { template: '<h1>Otra</h1>' } } });
  });
  await heading('0 | 0');
  await press('agregar');
  await heading('1 hija de base1 | 1');
  // Lo que traen todos los objetos no es una acción.
  await press('constructor');
  await press('toString');
  await press('agregar');
  await heading('2 hija de base2 | 2');
  await page.evaluate(() => window.carrito.agregar('fuera'));
  await heading('3 fuera | 2');
  assert.equal(await page.locator('#menu').textContent(), '3');

  await page.evaluate(() => window.app.go('/otra'));
  await heading('Otra');
  await page.evaluate(() => window.app.go('/'));
  await heading('3 fuera | 0');
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('ux-store:carrito')).items), ['hija de base1', 'hija de base2', 'fuera']);
});

test('actions como instancia: @click pasa sus argumentos, y el aviso de una acción mal escrita ve lo heredado', async () => {
  await page.evaluate(async () => {
    const { carrito, inicio } = await import('/clases.js');
    UXDriven.createApp({ stores: { carrito }, routes: { '/': inicio } });
  });
  await press('guardar');
  await heading('1 hija de base:a:number | 0');
  await press('agregra');
  await press('constructor');
  const warnings = logs.filter((text) => text.includes('no tiene la acción'));
  assert.equal(warnings.length, 2, logs.join('\n'));
  assert.match(warnings[0], /¿Quisiste decir "agregar"\? En "actions" hay: nombre, guardar, romper, agregar\./);
  assert.doesNotMatch(warnings[1], /Quisiste|hay: .*(constructor|toString)/);
});

test('una clase con #privados en data: un solo mensaje claro', async () => {
  await page.evaluate(async () => {
    const { carrito, inicio } = await import('/clases.js');
    UXDriven.createApp({ stores: { carrito }, routes: { '/': inicio } });
  });
  await heading('0 | 0');
  await press('romper');
  await page.getByText('Algo salió mal').first().waitFor();
  assert.ok(logs.some((text) => text.includes('Una clase con campos #privados no se puede observar: usa _campo')), logs.join('\n'));
});

test('una clase sin `new`: un solo mensaje, con lo que hay que escribir', async () => {
  for (const [name, type] of [['data', 'Datos'], ['actions', 'Acciones']]) {
    await page.reload();
    logs.length = 0;
    await page.evaluate(([name, type]) => {
      const types = { Datos: class Datos { n = 1; }, Acciones: class Acciones { sumar() {} } };
      UXDriven.createApp({ template: '<h1>Hola</h1><button type="button" @click="sumar">Sumar</button>', [name]: types[type] });
    }, [name, type]);
    await page.waitForFunction(() => document.querySelector('ux-driven-viewer'));
    await page.waitForTimeout(150);
    if (name === 'actions') await press('Sumar');
    const about = logs.filter((text) => /instancia|caller|bind|sumar/.test(text));
    assert.ok(about.length > 0 && about.length <= 2 && about.every((text) => text.includes(`"${name}" es una clase, y hace falta una instancia: new ${type}()`)), logs.join('\n'));
  }
  assert.match(await failure('UXDriven.store(class Carrito {})'), /hace falta una instancia: store\(new Carrito\(\)\)/);
  assert.match(await failure('UXDriven.store(() => ({}))'), /es una función, y hace falta un objeto/);
});

test('un archivo de pantalla que falla al cargar no es un problema de conexión; uno que no llega, sí', async () => {
  const failed = async (body) => {
    await page.goto(server.url);
    await page.route('**/rota.js', (route) => (body === null ? route.abort() : route.fulfill({ contentType: 'text/javascript', body })));
    await page.evaluate(() => { UXDriven.createApp({ routes: { '/': () => import('/rota.js') } }); });
    await heading('No se pudo abrir la página');
    const text = await page.locator('ux-driven-viewer').innerText();
    await page.unroute('**/rota.js');
    return text;
  };
  for (const body of ["throw new Error('ay');", 'UXDriven.store(class Carrito {}); export const template = "";', 'export const = 1;', 'null.x;']) {
    const text = await failed(body);
    assert.ok(text.includes('Algo salió mal') && !text.includes('conexión'), `${body}: ${text}`);
  }
  assert.ok((await failed(null)).includes('Revisa tu conexión.'));
});

test('una sola pantalla, escrita en createApp o en su archivo', async () => {
  await page.evaluate(() => {
    UXDriven.createApp({
      title: 'Contador',
      data: { n: 0 },
      fields: { nombre: { label: 'Nombre' } },
      template: '<h1>{{ n }}</h1>{{ fields.nombre }}<button type="button" data-dynamic-action="sumar">sumar</button>',
      actions: { sumar({ data }) { data.n++; } },
    });
  });
  await heading('0');
  await press('sumar');
  await heading('1');
  await page.getByLabel('Nombre').waitFor();
  assert.equal(await page.title(), 'Contador');

  await page.goto(server.url);
  await page.evaluate(() => void UXDriven.createApp({ screen: () => import('/secreta.js') }));
  await heading('Secreta');
  assert.deepEqual(logs.filter((text) => text.includes('[app]') && !text.includes('carrito.total')), []);
});

test('una ruta con una opción que no existe no arranca, y dice la correcta', async () => {
  for (const option of ['requiresAuth: true', 'canActivate: () => false', 'rol: "admin"', 'loquesea: 1']) {
    const message = await failure(`UXDriven.createApp({ routes: { '/': { screen: () => import('/secreta.js'), ${option} } } })`);
    assert.match(message, /ruta "\/" no se abre: "\w+" no es una opción.*auth: true.*roles.*guard/, option);
  }
  assert.match(await failure("UXDriven.createApp({ requiresAuth: true, screen: () => import('/secreta.js') })"), /"requiresAuth".*auth: true/);
  await page.waitForTimeout(100);
  assert.deepEqual(await page.evaluate(() => [window.descargada, document.querySelector('h1')]), [undefined, null]);

  // Escrito en el archivo de la pantalla, tampoco se ve.
  assert.equal(await failure("UXDriven.createApp({ routes: { '/': () => import('/marcada.js') } })"), '');
  await page.locator('h1').waitFor();
  assert.notEqual(await page.locator('h1').textContent(), 'Secreta');
  assert.ok(logs.some((text) => /"requiresAuth" no es una opción.*Va en "routes"/.test(text)), logs.join('\n'));
});

test('una función de ruta que no devuelve nada, shared y las opciones desconocidas se explican', async () => {
  assert.match(await failure("UXDriven.createApp({ routes: {}, shared: { nombre: '' } })"), /"shared" ya no existe.*UXDriven\.store/);
  assert.match(await failure('UXDriven.createApp({})'), /necesita qué mostrar/);
  assert.equal(await failure("UXDriven.createApp({ rutes: 1, routes: { '/': () => { import('/secreta.js'); } } })"), '');
  await page.locator('h1').waitFor();
  assert.ok(logs.some((text) => text.includes('createApp no conoce "rutes"')), logs.join('\n'));
  assert.ok(logs.some((text) => text.includes('Quita las llaves')), logs.join('\n'));
});
