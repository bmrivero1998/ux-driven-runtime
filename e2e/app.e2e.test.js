/**
 * Pruebas e2e de una app con rutas: la plantilla `app/`, compilada en `dist/app`.
 * Cubren `createApp` y que lo que trae `npm start` funciona.
 */
const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { browserName, launchBrowser } = require('../scripts/browser');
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
  browser = await launchBrowser();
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

test('si los datos no llegan, se dice en lugar de seguir cargando', async () => {
  await page.route('**/datos/productos.json', (route) => route.fulfill({ status: 404, body: '' }));
  for (const url of ['/', '/producto/1']) {
    await page.goto(baseUrl + url);
    await page.getByRole('alert').filter({ hasText: 'No encontramos' }).waitFor();
    assert.equal(await page.getByText('Cargando').count(), 0);
  }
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

/** Una app con estas rutas, escrita dentro de la página, en lugar de la plantilla. */
async function mount(routes) {
  await page.goto(baseUrl);
  await heading('Productos');
  await page.evaluate(routes);
}
const isFocused = (locator) => locator.evaluate((element) => element === document.activeElement);

test('editar: los datos que llegan en `load` aparecen en los campos y se guardan', async () => {
  await mount(() => {
    const cliente = { nombre: 'Ana', plan: 'pro', activo: true };
    const later = (value) => new Promise((resolve) => setTimeout(() => resolve(value), 150));
    const fields = ({ cliente }) => ({
      nombre: { label: 'Nombre', value: cliente?.nombre },
      plan: { label: 'Plan', type: 'select', options: ['basico', 'pro'], value: cliente?.plan },
      activo: { label: 'Activo', type: 'checkbox', value: cliente?.activo },
      nota: { label: 'Nota', value: cliente?.nombre },
    });
    const template = '<h1>Editar</h1>{{ fields.nombre }}{{ fields.plan }}{{ fields.activo }}{{ fields.nota }}<button type="submit">Guardar</button>';
    const screen = {
      data: { cliente: null },
      fields,
      template,
      actions: {
        load: async ({ data }) => { data.cliente = await later(cliente); },
        submit: ({ values }) => { window.saved = values; },
      },
    };
    UXDriven.createApp({ root: document.querySelector('#app'), routes: { '/': screen } });
  });
  await heading('Editar');
  await page.getByLabel('Nota').fill('mía'); // escrita antes de que lleguen los datos: no se pierde
  await page.waitForFunction(() => document.querySelector('[name=nombre]')?.value === 'Ana');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await page.waitForFunction(() => window.saved);
  assert.deepEqual(await page.evaluate(() => window.saved), { nombre: 'Ana', plan: 'pro', activo: true, nota: 'mía' });
});

test('enviar con un error lleva al primer campo mal; con una subida en curso, lo dice', async () => {
  await mount(() => {
    UXDriven.createApp({
      root: document.querySelector('#app'),
      routes: {
        '/': {
          fields: {
            correo: { label: 'Correo', required: true },
            nombre: { label: 'Nombre', required: true },
            foto: { type: 'file', label: 'Foto', upload: () => new Promise((resolve) => { window.finish = () => resolve('ok'); }) },
          },
          template: '<h1>Alta</h1>{{ fields.nombre }}{{ fields.correo }}{{ fields.foto }}<button type="submit">Enviar</button>',
          actions: { submit: () => { window.sent = true; } },
        },
      },
    });
  });
  await heading('Alta');
  const send = page.getByRole('button', { name: 'Enviar' });
  await send.click();
  assert.equal(await isFocused(page.getByLabel('Nombre')), true); // el primero de la pantalla, no de `fields`
  await page.getByLabel('Nombre').fill('Ana');
  await page.keyboard.press('Enter');
  assert.equal(await isFocused(page.getByLabel('Correo')), true);
  await page.getByLabel('Correo').fill('a@b.co');

  await page.locator('input[type="file"]').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: Buffer.alloc(10) });
  await send.click();
  await page.locator('.ux-toast', { hasText: 'Espera' }).waitFor();
  assert.equal(await page.evaluate(() => window.sent), undefined);
  await page.evaluate(() => window.finish());
  await page.waitForFunction(() => !document.querySelector('progress') || document.querySelector('progress').hidden);
  await send.click();
  await page.waitForFunction(() => window.sent);
});

/** Como al componer una tilde, para los navegadores donde solo se puede imitar. Su `input` final va después de `compositionend`. */
const compose = (field, data, end = false) =>
  field.evaluate((element, [text, last]) => {
    const fire = (type, isComposing) => element.dispatchEvent(new (type === 'input' ? InputEvent : CompositionEvent)(type, { bubbles: true, data: text, isComposing }));
    if (!last) fire('compositionstart', false);
    element.value = text;
    if (last) fire('compositionend', false);
    fire('input', !last);
  }, [data, end]);

test('volver a pintar no estropea un número, una fecha ni una tilde a medio escribir', async () => {
  await mount(() => {
    const datos = (window.datos = UXDriven.store({ n: 0 }));
    UXDriven.createApp({
      root: document.querySelector('#app'),
      stores: { datos },
      routes: {
        '/': {
          fields: { precio: { label: 'Precio', inputType: 'number' }, fecha: { label: 'Fecha', inputType: 'date' }, nota: { label: 'Nota' } },
          template: '<h1>Van {{ datos.n }}</h1>{{ fields.precio }}{{ fields.fecha }}{{ fields.nota }}',
        },
      },
    });
    document.addEventListener('input', () => window.datos.n++); // cualquier tecla actualiza la pantalla
  });
  await heading('Van 0');
  await page.getByLabel('Precio').click();
  for (const [text, value] of [['12.5', '12.5'], ['1.05', '1.05'], ['-3', '-3']]) {
    await page.getByLabel('Precio').fill('');
    await page.keyboard.type(text, { delay: 30 });
    assert.equal(await page.getByLabel('Precio').inputValue(), value);
  }

  // El navegador lee cada parte por separado, en el orden de su idioma.
  await page.getByLabel('Fecha').click({ position: { x: 20, y: 15 } });
  await page.keyboard.type('10112025', { delay: 30 });
  const iso = await page.getByLabel('Fecha').inputValue();
  assert.match(iso, /^2025-1[01]-1[01]$/);

  await page.getByLabel('Nota').click();
  await page.waitForTimeout(50);
  assert.equal(await page.getByLabel('Fecha').inputValue(), iso);
  const total = () => page.evaluate(() => window.datos.n);
  const shown = async () => Number((await page.getByRole('heading', { level: 1 }).textContent()).slice(4));
  const field = await page.getByLabel('Nota').elementHandle();
  const cdp = browserName === 'chromium' ? await context.newCDPSession(page) : null;
  await field.evaluate((element) => { element.marca = true; });
  if (cdp) await cdp.send('Input.imeSetComposition', { text: '´', selectionStart: 1, selectionEnd: 1 });
  else await compose(field, '´');
  await page.waitForTimeout(50);
  assert.equal(await field.evaluate((element) => element.isConnected), true);
  assert.equal(await shown(), await total(), 'la pantalla se actualiza a la vez');
  if (cdp) await cdp.send('Input.insertText', { text: 'á' });
  else await compose(field, 'á', true);
  await heading(`Van ${await total()}`);
  assert.equal(await page.getByLabel('Nota').inputValue(), 'á');
  assert.equal(await page.getByLabel('Nota').evaluate((element) => element.marca), true, 'es el mismo campo');
});

test('el error que aparece al salir de un campo no se lleva el clic del botón que se pulsa', async () => {
  await mount(() => {
    window.done = [];
    UXDriven.createApp({
      root: document.querySelector('#app'),
      routes: {
        '/': {
          fields: { clave: { label: 'Clave', required: true } },
          template: '<h1>Uno</h1>{{ fields.clave }}<p><button type="button" data-dynamic-action="cancelar">Cancelar</button></p>',
          actions: { cancelar: () => { window.done.push('cancelar'); } },
        },
      },
    });
  });
  await heading('Uno');
  await page.getByLabel('Clave').focus();
  const { x, y, width } = await page.getByRole('button', { name: 'Cancelar' }).boundingBox();
  await page.mouse.move(x + width / 2, y + 2);
  await page.mouse.down();
  await page.waitForTimeout(80);
  await page.mouse.up();
  await page.waitForFunction(() => window.done.length === 1);
  await page.getByText('Este campo es obligatorio.').waitFor();
});

test('un enlace interno lleva también el foco', async (t) => {
  const calm = await launchBrowser({ reducedMotion: true });
  t.after(() => calm.close());
  page = await calm.newPage({ reducedMotion: 'reduce' });
  page.on('pageerror', (error) => errors.push(error.message));
  await mount(() => {
    const template = '<h1>Ayuda</h1><a href="#envios">Envíos</a><div style="height:2000px"></div><h2 id="envios">Envíos</h2><a href="/x">Tarifas</a>';
    UXDriven.createApp({ root: document.querySelector('#app'), routes: { '/': { template } } });
  });
  await heading('Ayuda');
  await page.getByRole('link', { name: 'Envíos' }).focus();
  await page.keyboard.press('Enter');
  assert.equal(await isFocused(page.locator('#envios')), true);
  assert.ok((await page.locator('#envios').boundingBox()).y < 720); // ya, sin animación
  await page.keyboard.press('Tab');
  assert.equal(await isFocused(page.getByRole('link', { name: 'Tarifas' })), true);
});

test('en modo oscuro, los errores y las ayudas contrastan con el fondo', async () => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await mount(() => {
    document.documentElement.style.colorScheme = 'light dark';
    const fields = { x: { label: 'X', required: true, help: 'Una ayuda' } };
    UXDriven.createApp({ root: document.querySelector('#app'), routes: { '/': { fields, template: '<h1>Oscuro</h1>{{ fields.x }}' } } });
  });
  await heading('Oscuro');
  await page.getByLabel('X').focus();
  await page.getByLabel('X').blur();
  const style = (selector, name) => page.locator(selector).evaluate((element, property) => getComputedStyle(element)[property], name);
  assert.equal(await style('.ux-field-error', 'color'), 'rgb(255, 138, 148)');
  assert.equal(await style('.ux-input', 'borderTopColor'), 'rgb(255, 138, 148)');
  assert.equal(await style('.ux-help', 'opacity'), '1'); // con la clase de Bootstrap no se aclara dos veces
});

test('en una pantalla táctil, el menú y "Quitar" miden al menos 44px; con ratón, el menú no crece', { skip: browserName === 'firefox' && 'Firefox no emula un móvil' }, async () => {
  const height = async (target, locator) => {
    await locator.waitFor();
    return target.evaluate((element) => element.getBoundingClientRect().height, await locator.elementHandle());
  };
  const phone = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 360, height: 740 } });
  try {
    const mobile = await phone.newPage();
    await mobile.goto(`${baseUrl}/producto/1`);
    await mobile.getByRole('button', { name: 'Agregar al carrito' }).tap();
    await mobile.getByRole('link', { name: /Carrito/ }).tap();
    assert.ok((await height(mobile, mobile.getByRole('button', { name: 'Quitar Café' }))) >= 44);
    for (const name of ['Inicio', 'Contacto', /Carrito/, 'Mi cuenta']) assert.ok((await height(mobile, mobile.locator('.barra').getByRole('link', { name }))) >= 44, String(name));
    assert.ok(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'cabe a lo ancho');
    if (process.env.SHOT) await mobile.screenshot({ path: process.env.SHOT });
  } finally {
    await phone.close();
  }
  await page.goto(baseUrl);
  assert.ok((await height(page, page.locator('.barra').getByRole('link', { name: 'Inicio' }))) < 30);
});
