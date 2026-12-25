/**
 * Pruebas e2e de los idiomas: una app con el servidor de desarrollo, la misma
 * app compilada y un visor suelto, sin app.
 */
const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { browserName, launchBrowser } = require('../scripts/browser');
const { buildApp } = require('../scripts/lib/build-app');
const { startDevServer } = require('../scripts/lib/dev-server');
const { startPreview } = require('../scripts/lib/preview');

const ROOT = path.resolve(__dirname, '..');
const WIDGET = path.join(ROOT, 'dist/elements/ux-driven-viewer.js');
const htmlPage = (title, body) => `<!doctype html><html lang="es"><meta charset="utf-8"><title>${title}</title><link rel="icon" href="data:,"><script src="/ux-driven-viewer.js"></script>${body}</html>`;
const FILES = {
  'index.html': htmlPage('Prueba', '<a href="/" data-text="t.menu.inicio">Inicio</a><div id="app"></div><script type="module" src="/index.js"></script>'),
  'index.js': `
window.answers = [];
window.app = UXDriven.createApp({
  title: '{{ t.app }}',
  i18n: {
    locale: 'es',
    remember: 'idioma',
    messages: {
      es: {
        app: 'Tienda',
        menu: { inicio: 'Inicio' },
        hola: 'Hola <b>{nombre}</b>',
        productos: { one: '{n} producto', other: '{n} productos' },
        nombre: 'Nombre',
        datos: 'Datos',
        foto: 'Foto',
        'ux.accept': 'Vale',
      },
      en: () => import('./idiomas/en.js'),
      ar: () => import('./idiomas/ar.js'),
      fr: () => import('/no-existe.js?' + Math.random()),
    },
  },
  routes: {
    '/': () => import('./inicio.js'),
    '/simple': { title: '{{ t.menu.inicio }}', template: '<h1>{{ t.menu.inicio }}</h1>' },
  },
});`,
  'inicio.js': `
const { button, confirm, html, modal, step, steps, table, toast } = UXDriven;
export const title = '{{ t.menu.inicio }}';
export const data = { n: 1 };
export const fields = ({ t }) => ({
  nombre: { label: t('nombre'), required: true, minLength: 3 },
  correo: { type: 'input', inputType: 'email', label: 'Email', required: true, messages: { required: 'Mensaje propio' } },
  foto: { type: 'file', label: t('foto'), accept: 'image/png' },
});
export const template = ({ t, n, fields }) => html\`<h1>\${t('hola', { nombre: 'Ana' })}</h1>
  <p id="total">\${t('productos', { n })}</p>
  \${button('ventana', { action: 'ventana' })} \${button('preguntar', { action: 'preguntar' })} \${button('rota', { action: 'rota' })}
  \${steps(step(t('datos'), fields.nombre, fields.correo), step(t('foto'), fields.foto))}
  \${table({ columns: [{ key: 'precio', label: 'Total', format: 'money', currency: 'EUR' }], rows: [{ precio: 1234.5 }], actions: [{ text: 'Ver', action: 'ver' }] })}\`;
export const actions = {
  ventana: async () => { window.answers.push(await modal(() => import('./ventana.js'))); },
  preguntar: async () => { toast('Aviso'); window.answers.push(await confirm('¿Seguro?')); },
  rota: async () => {
    try { await modal({ template: () => { throw new Error('plantilla rota'); } }); } catch (error) { window.answers.push(error.message); }
  },
};`,
  'ventana.js': `
export const title = '{{ t.nombre }}';
export const fields = ({ t }) => ({ nota: { label: t('nombre'), required: true } });
export const template = '{{ fields.nota }}<button type="submit">{{ t.ux.submit }}</button> <button type="button" data-dynamic-action="submit">Mandar</button>';`,
  'idiomas/en.js': `
import ux from '/ux-driven-viewer.en.js';
export default {
  ux, 'ux.errors.minlength': 'At least {requiredLength} letters.',
  app: 'Shop', menu: { inicio: 'Home' }, hola: 'Hello <b>{nombre}</b>', productos: { one: '{n} product', other: '{n} products' }, nombre: 'Name', datos: 'Data', foto: 'Photo',
};`,
  'idiomas/ar.js': `export default { app: 'متجر', menu: { inicio: 'الرئيسية' }, nombre: 'الاسم', datos: 'بيانات', foto: 'صورة', hola: 'مرحبا {nombre}', productos: { zero: 'لا شيء', two: 'اثنان', few: '{n} قليل', other: '{n} منتج' } };`,
  'cruce.html': htmlPage('Cruce', `<div id="app"></div><script type="module">
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
UXDriven.createApp({
  i18n: { locale: 'en', messages: {
    en: () => wait(50).then(() => ({ hola: 'Hello' })),
    fr: () => wait(150).then(() => ({ hola: 'Salut' })),
    it: () => wait(150).then(() => { throw new Error('sin red'); }),
  } },
  routes: { '*': { template: '<h1>{{ t.hola }}</h1>' } },
});
UXDriven.i18n.locale = location.hash.slice(1);
</script>`),
  'visor.html': htmlPage('Visor', '<ux-driven-viewer></ux-driven-viewer>'),
};

let folder, out, server, preview, browser, context, page, errors, logs, requests;

before(async () => {
  assert.ok(fs.existsSync(WIDGET), 'Falta el widget: ejecuta `npm run build`.');
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ux-idiomas-'));
  out = `${folder}-publicada`;
  for (const [name, content] of Object.entries(FILES)) {
    fs.mkdirSync(path.dirname(path.join(folder, name)), { recursive: true });
    fs.writeFileSync(path.join(folder, name), content);
  }
  server = await startDevServer({ app: folder, widget: WIDGET, port: 0 });
  browser = await launchBrowser();
});
after(async () => {
  await browser?.close();
  await server?.close();
  await preview?.close();
  for (const name of [folder, out]) fs.rmSync(name, { recursive: true, force: true });
});
async function open(options) {
  context = await browser.newContext(options);
  context.setDefaultTimeout(5000);
  page = await context.newPage();
  errors = [];
  logs = [];
  requests = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => logs.push(message.text()));
  page.on('request', (request) => requests.push(new URL(request.url()).pathname));
}
beforeEach(() => open());
afterEach(async () => {
  await context.close();
  assert.deepEqual(errors, []);
});

const heading = (name) => page.getByRole('heading', { level: 1, name, exact: true }).waitFor();
const button = (name) => page.getByRole('button', { name, exact: true });
const speak = (locale) => page.evaluate((value) => void (UXDriven.i18n.locale = value), locale);
const html = () => page.evaluate(() => ({ lang: document.documentElement.lang, dir: document.documentElement.dir }));
const errorOf = (name) => page.locator(`[id$="-${name}-error"]`);

test('cambiar de idioma mientras se escribe: conserva lo escrito, el foco y el cursor, y traduce todo', async () => {
  await page.goto(server.url);
  await heading('Hola <b>Ana</b>'); // el texto se escapa
  assert.equal(await page.title(), 'Inicio · Tienda');
  assert.equal(await page.getByRole('link').first().textContent(), 'Inicio');
  assert.ok(!requests.some((url) => url.includes('en.js')), 'el inglés no se descarga hasta usarlo');
  const price = /1234,50\s€/;
  assert.match(await page.locator('td, tbody th').first().textContent(), price);

  await button('Siguiente').click();
  assert.equal(await errorOf('nombre').textContent(), 'Este campo es obligatorio.');
  assert.equal(await errorOf('correo').textContent(), 'Mensaje propio');
  await page.getByLabel('Nombre').fill('Lu');
  await page.keyboard.press('ArrowLeft');

  await speak('en');
  await heading('Hello <b>Ana</b>');
  await page.keyboard.type('x'); // sigue donde estaba
  assert.equal(await page.getByLabel('Name').inputValue(), 'Lxu');
  assert.equal(await page.title(), 'Home · Shop');
  assert.deepEqual(await html(), { lang: 'en', dir: 'ltr' });
  assert.equal(await page.getByRole('link').first().textContent(), 'Home');
  assert.equal(await page.locator('#total').textContent(), '1 product');
  assert.match(await page.locator('tbody th').first().textContent(), /€1,234\.50/);
  await page.getByRole('columnheader', { name: 'Actions' }).waitFor();
  await page.getByRole('list', { name: 'Steps' }).waitFor();
  assert.equal(await errorOf('correo').textContent(), 'Mensaje propio'); // el del campo gana siempre
  await page.keyboard.press('Backspace');
  assert.equal(await errorOf('nombre').textContent(), 'At least 3 letters.');
  assert.deepEqual(logs.filter((text) => text.includes('[i18n]')), []);

  await speak('es');
  await heading('Hola <b>Ana</b>');
  assert.equal(await errorOf('nombre').textContent(), 'Escribe al menos 3 caracteres.');
  assert.equal(await page.getByLabel('Nombre').inputValue(), 'Lu');
});

test('el idioma elegido se recuerda al recargar, sin enseñar claves mientras se descarga', async () => {
  await page.goto(`${server.url}/simple`);
  await heading('Inicio');
  await speak('en');
  await heading('Home');
  await page.addInitScript(() => {
    window.seen = new Set();
    new MutationObserver(() => document.querySelectorAll('h1, a').forEach((element) => window.seen.add(element.textContent))).observe(document, { childList: true, subtree: true, characterData: true });
  });
  await page.reload();
  await heading('Home');
  assert.deepEqual(await page.evaluate(() => [...window.seen].sort()), ['Home', 'Inicio']); // "Inicio" es lo que trae el HTML
  assert.deepEqual(logs.filter((text) => text.includes('[i18n]')), []);
});

test('si un idioma no se puede descargar, sigue el que había; de varios cambios seguidos cuenta el último', async () => {
  await page.goto(`${server.url}/simple`);
  await heading('Inicio');
  await speak('fr');
  await page.waitForFunction(() => performance.getEntriesByType('resource').some(({ name }) => name.includes('no-existe')));
  await page.waitForTimeout(100);
  await heading('Inicio');
  assert.equal((await html()).lang, 'es');
  assert.ok(logs.some((text) => text.includes('No se pudieron cargar los textos de "fr"')));

  await page.evaluate(() => {
    UXDriven.i18n.locale = 'en';
    UXDriven.i18n.locale = 'ar';
    UXDriven.i18n.locale = 'es';
  });
  await page.waitForTimeout(200);
  assert.equal((await html()).lang, 'es');
  await heading('Inicio');
  // Lo que Chromium solo escribe en la consola, Firefox lo da como error de la página.
  assert.ok(errors.splice(0).every((text) => browserName === 'firefox' && text.includes('/no-existe.js')));
});

test('elegir otro idioma mientras se descarga el primero: nunca se ven las claves, aunque falle', async () => {
  await page.goto(`${server.url}/cruce.html#fr`);
  await heading('Hello');
  await heading('Salut');
  await page.goto('about:blank');
  await page.goto(`${server.url}/cruce.html#it`);
  await heading('Hello');
  await page.waitForTimeout(200);
  assert.deepEqual([(await html()).lang, await page.locator('h1').textContent()], ['en', 'Hello']);
  assert.deepEqual(logs.filter((text) => text.includes('Falta el texto')), []);
});

test('configurar otra vez con un idioma que se descarga: mientras tanto se ven los textos de antes, no las claves', async () => {
  await page.goto(server.url);
  await heading('Hola <b>Ana</b>');
  const seen = await page.evaluate(async () => {
    const title = () => document.querySelector('h1').textContent;
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const ready = UXDriven.i18n.configure({ locale: 'en', messages: { en: () => wait(80).then(() => ({ hola: 'Hello {nombre}', productos: { other: '{n} products' } })) } });
    app.shared.otro = 1; // y algo que obliga a pintar a mitad de la descarga
    app.viewer.refresh();
    await wait(30);
    const during = [title(), UXDriven.t('app')];
    await ready;
    await wait(30);
    return [...during, title()];
  });
  assert.deepEqual(seen, ['Hola <b>Ana</b>', 'Tienda', 'Hello Ana']);
});

test('de derecha a izquierda: la página, los componentes, las ventanas y los plurales', async () => {
  await page.setViewportSize({ width: 380, height: 800 });
  await page.goto(server.url);
  await speak('ar');
  await heading('مرحبا Ana');
  assert.deepEqual(await html(), { lang: 'ar', dir: 'rtl' });
  const box = (locator) => locator.boundingBox();
  const [first, second] = [await box(page.locator('.ux-steps-nav > li').first()), await box(page.locator('.ux-steps-nav > li').nth(1))];
  assert.ok(first.x > second.x, 'el primer paso está a la derecha');
  assert.equal(await page.locator('.ux-table th').first().evaluate((element) => getComputedStyle(element).textAlign), 'end');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  // Los textos del framework que faltan se ven en español, con un solo aviso.
  await button('Siguiente').waitFor();
  assert.equal(logs.filter((text) => text.includes('le faltan textos del framework')).length, 1);
  assert.equal(await page.evaluate(() => [0, 2, 3, 100].map((n) => UXDriven.t('productos', { n })).join()), 'لا شيء,اثنان,3 قليل,100 منتج');

  await button('ventana').click();
  const [title, close] = [await box(page.locator('.ux-dialog-title')), await box(page.locator('.ux-dialog .ux-close'))];
  assert.ok(close.x < title.x, 'el botón de cerrar está a la izquierda');
});

test('una ventana, una pregunta y un aviso abiertos también cambian', async () => {
  await page.goto(server.url);
  await button('ventana').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Enviar' }).click();
  await dialog.getByText('Este campo es obligatorio.').waitFor();
  await speak('en');
  await dialog.getByText('This field is required.').waitFor();
  await page.getByRole('dialog', { name: 'Name' }).waitFor();
  await dialog.getByRole('button', { name: 'Submit' }).waitFor();
  await dialog.getByRole('button', { name: 'Close' }).click();

  await speak('es');
  await button('preguntar').click();
  await button('Vale').waitFor(); // la app cambió ese texto
  await page.getByRole('region', { name: 'Avisos' }).waitFor();
  await speak('en');
  await button('OK').waitFor();
  await page.getByRole('region', { name: 'Notifications' }).waitFor();
  await button('Cancel').click();
  assert.deepEqual(await page.evaluate(() => window.answers), [undefined, false]);
});

test('un archivo rechazado sigue explicando por qué, en el idioma nuevo', async () => {
  await page.goto(server.url);
  await page.getByLabel('Nombre').fill('Lucía');
  await page.getByLabel('Email').fill('a@b.co');
  await button('Siguiente').click();
  await page.locator('input[name=foto]').setInputFiles({ name: 'nota.txt', mimeType: 'text/plain', buffer: Buffer.from('x') });
  await page.getByText('El archivo nota.txt no es de un tipo aceptado: image/png').waitFor();
  await speak('en');
  await page.getByText('The file nota.txt is not an accepted type: image/png').waitFor();
  await button('Remove').waitFor();
});

test('el indicador de pasos se usa con el teclado', async () => {
  await page.goto(server.url);
  await page.getByLabel('Nombre').fill('Lucía');
  await page.getByLabel('Email').fill('a@b.co');
  const nav = page.getByRole('list', { name: 'Pasos' });
  assert.equal(await nav.getByRole('button').count(), 0); // aún no se puede ir a ninguno
  await button('Siguiente').click();
  await page.locator('input[name=foto]').waitFor();
  await nav.getByRole('button', { name: 'Datos' }).focus();
  await page.keyboard.press('Enter');
  await page.getByLabel('Nombre').waitFor();
  assert.equal(await nav.getByRole('listitem').first().getAttribute('aria-current'), 'step');
  await button('rota').focus();
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Foto');
  await page.keyboard.press('Space');
  await page.locator('input[name=foto]').waitFor();
});

test('una ventana cuya plantilla falla no se abre: la promesa se rechaza', async () => {
  await page.goto(server.url);
  await button('rota').click();
  await page.waitForFunction(() => window.answers.length > 0);
  assert.deepEqual(await page.evaluate(() => window.answers), ['No se pudo abrir la pantalla: plantilla rota']);
  assert.equal(await page.getByRole('dialog').count(), 0);
});

test('en otro idioma, un formulario sin rellenar tampoco abre el panel de errores; una clave que falta, sí', async () => {
  await page.goto(server.url);
  await speak('en');
  await heading('Hello <b>Ana</b>');
  await page.evaluate(() => {
    window.reported = [];
    document.addEventListener('errorOccurred', ({ detail, code }) => window.reported.push(`${code}: ${detail}`), true);
  });
  await button('ventana').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Submit' }).click();
  await button('Mandar').click();
  await page.waitForTimeout(200);
  const panel = page.locator('ux-dev-errors section');
  assert.equal(await panel.count(), 0);
  const reported = await page.evaluate(() => window.reported);
  assert.ok(reported.includes('form-invalid: The form has errors.'));
  assert.ok(reported.every((text) => text.startsWith('form-invalid: ')));
  assert.equal(await page.evaluate(() => UXDriven.t('no.existe') + UXDriven.t('no.existe')), 'no.existeno.existe');
  assert.equal(logs.filter((text) => text.includes('Falta el texto "no.existe" en "en"')).length, 1);
  await panel.getByText('Falta el texto "no.existe" en "en"').waitFor();
});

test('la app compilada, con el idioma del navegador y en una carpeta', async () => {
  fs.writeFileSync(path.join(folder, 'index.js'), FILES['index.js'].replace("locale: 'es'", "locale: 'auto'").replace(/fr: .*\n/, ''));
  try {
    const { files } = await buildApp({ app: folder, out, widget: WIDGET, base: '/tienda', log() {} });
    assert.ok(files.some((name) => /^immutable\/en-/.test(name)));
  } finally {
    fs.writeFileSync(path.join(folder, 'index.js'), FILES['index.js']);
  }
  preview = await startPreview({ out, port: 0 });
  await context.close();
  await open({ locale: 'en-GB' });
  await page.goto(`${preview.url}/`);
  await heading('Hello <b>Ana</b>');
  assert.equal((await html()).lang, 'en-GB');
  await button('Next').waitFor();
  assert.ok(!requests.some((url) => /\/ar-/.test(url)));
});

test('un visor sin app: pantallas en JSON, su página de error y el modal del visor', async () => {
  await page.goto(`${server.url}/visor.html`);
  const configure = () => page.evaluate(async () => {
    const { default: ux } = await import('/ux-driven-viewer.en.js');
    await UXDriven.i18n.configure({ locale: 'es', messages: { es: {}, en: { ux } } });
  });
  await configure();
  await page.evaluate(() => {
    const viewer = document.querySelector('ux-driven-viewer');
    const nombre = { type: 'input', name: 'nombre', label: 'Nombre', required: true };
    viewer.localSchema = [
      { id_DocumentHTMLCSS: 'alta', renderType: 'static', components: [nombre, { type: 'button', text: 'Mandar' }] },
      { id_DocumentHTMLCSS: 'mano', renderType: 'dynamic', formMappings: [{ controlName: 'edad', domSelector: '#edad', errorDisplaySelector: '#error', validatorConfig: [{ type: 'required' }] }], htmlComponent: '<form><input id="edad" aria-label="Edad"><span id="error"></span></form>' },
      { id_DocumentHTMLCSS: 'lista', renderType: 'dynamic', tableBindings: [{ tableSelector: '#t', columns: [{ header: 'A', key: 'a' }], data: [{ a: 1 }], actions: [{ label: 'Ver', action: 'ver' }] }], htmlComponent: '<table id="t"></table>' },
      { id_DocumentHTMLCSS: 'fija', renderType: 'static', htmlComponent: '<p id="fija">Igual</p>' },
    ];
  });
  await button('Mandar').click();
  assert.equal(await page.getByText('Este campo es obligatorio.').count(), 2);
  await page.getByLabel('Edad').fill('7');
  await page.evaluate(() => (window.fija = document.querySelector('#fija')));
  await speak('en');
  await page.getByText('This field is required.').waitFor();
  assert.equal(await page.getByLabel('Edad').inputValue(), '7');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'edad');
  await page.getByRole('columnheader', { name: 'Actions' }).waitFor();
  assert.equal(await page.evaluate(() => window.fija.isConnected), true); // lo que no cambia no se toca

  await page.evaluate(() => {
    document.querySelector('ux-driven-viewer').modalSchema = [{ id_DocumentHTMLCSS: 'm', renderType: 'static', components: [{ type: 'input', name: 'nota', label: 'Nota', required: true }, { type: 'button', text: 'Listo' }] }];
  });
  const modal = page.locator('app-modal-frame');
  await modal.getByText('Information').waitFor();
  await modal.getByLabel('Nota').fill('hola');
  await modal.getByLabel('Nota').fill('');
  await modal.getByText('This field is required.').waitFor();
  await speak('es');
  await modal.getByText('Este campo es obligatorio.').waitFor();
  await modal.getByText('Información').waitFor();
  assert.equal(await page.evaluate(() => document.activeElement.name), 'nota');
  await modal.getByRole('button', { name: 'Cerrar' }).click();

  await page.reload();
  await configure();
  await page.evaluate(() => (document.querySelector('ux-driven-viewer').apiUrl = '/no-hay.json'));
  await page.getByText('No encontramos este contenido').waitFor();
  await speak('en');
  await page.getByText('We could not find this content').waitFor();
});

test('un visor sin app: al cambiar de idioma no se pierden el paso, lo elegido ni una subida en curso', async () => {
  await page.goto(`${server.url}/visor.html`);
  let finish;
  await page.route('**/subir', async (route) => {
    await new Promise((resolve) => (finish = resolve));
    await route.fulfill({ json: { id: 'f1' } });
  });
  await page.evaluate(async () => {
    const { default: ux } = await import('/ux-driven-viewer.en.js');
    await UXDriven.i18n.configure({ locale: 'es', messages: { es: {}, en: { ux } } });
    const { input, select, checkbox, radio, file, step, steps } = UXDriven;
    const viewer = document.querySelector('ux-driven-viewer');
    viewer.addEventListener('formSubmit', ({ detail }) => (window.sent = detail));
    viewer.addEventListener('fileUploadChanged', ({ detail }) => (window.upload = detail.status));
    viewer.localSchema = [{
      id_DocumentHTMLCSS: 'alta', renderType: 'static', formId: 'alta',
      components: [steps(
        step('Uno', input('nombre', { label: 'Nombre' }), select('plan', { label: 'Plan', options: ['a', 'b'] }), radio('pago', { label: 'Pago', options: ['x', 'y'] }), checkbox('acepta', { label: 'Acepta' })),
        step('Dos', file('doc', { label: 'Documento', uploadUrl: '/subir', resultPath: 'id' })),
      )],
    }];
  });
  await page.getByLabel('Nombre').fill('Ana');
  await page.getByLabel('Plan').selectOption('b');
  await page.getByLabel('y', { exact: true }).check();
  await page.getByLabel('Acepta').check();
  await button('Siguiente').click();
  await page.locator('input[name=doc]').setInputFiles({ name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from('hola') });
  await page.waitForFunction(() => window.upload === 'uploading');
  await page.getByRole('progressbar', { name: 'Subiendo Documento' }).waitFor();
  await speak('en');
  await button('Submit').waitFor();
  await page.getByText('a.txt').waitFor();
  await page.getByRole('progressbar', { name: 'Uploading Documento' }).waitFor();
  finish();
  await page.waitForFunction(() => window.upload === 'done');
  await button('Submit').click();
  await page.waitForFunction(() => window.sent);
  const sent = await page.evaluate(() => JSON.stringify(window.sent));
  for (const part of ['"nombre":"Ana"', '"plan":"b"', '"pago":"y"', '"acepta":true', '"f1"']) assert.ok(sent.includes(part), `${part} en ${sent}`);
});
