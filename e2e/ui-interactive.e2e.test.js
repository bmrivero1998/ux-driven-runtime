/** Los bloques de `@uxdriven/ui` con los que se interactúa, y los que cuentan cómo va algo: pestañas, acordeón, menú, ventana, progreso, avatar y espera. */
const { test, describe, before, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { browserName, launchBrowser } = require('../scripts/browser');
const { buildApp } = require('../scripts/lib/build-app');
const { startDevServer } = require('../scripts/lib/dev-server');
const { startPreview } = require('../scripts/lib/preview');
const { startShowcase } = require('../scripts/ui');
const { contrasts } = require('./contrast');

const ROOT = path.resolve(__dirname, '..');
const UI = path.join(ROOT, 'dist/ui');

const FILES = {
  'index.html': `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>UI</title><link rel="icon" href="data:,"><script src="/ux-driven-viewer.js" defer></script><script type="module" src="/index.js"></script></head><body><main id="app"></main></body></html>`,
  'index.js': `
import * as ui from '@uxdriven/ui';
import { EditIcon } from '@uxdriven/ui/icons';
globalThis.ui = ui;
if (globalThis.location?.search === '?use') UXDriven.use(ui.Tabs, ui.Accordion, ui.Menu, ui.Dialog, ui.Progress, ui.Avatar, ui.Spinner, EditIcon);
UXDriven.createApp({
  http: { baseUrl: '/api' },
  routes: {
    '/': () => import('./tabs.js'),
    '/acordeon': () => import('./accordion.js'),
    '/menu': () => import('./menu.js'),
    '/ventana': () => import('./dialog.js'),
    '/varios': () => import('./others.js'),
    '/servidor': { from: '/screens/servidor', actions: { edit({ data, params }) { window.edited = params; data.isEditing = true; }, stop({ data }) { data.isEditing = false; }, tab({ value }) { window.tab = value; }, submit({ values }) { window.sent = values; } } },
  },
});`,
  'tabs.js': `
import { Button, Tabs } from '@uxdriven/ui';
import { BellIcon } from '@uxdriven/ui/icons';
export const data = { tab: 'datos', count: 2, extra: false, sent: '' };
export const components = ({ tab, count, extra, sent }) => [
  Tabs({ label: 'Cuenta', value: tab, action: 'show', items: [
    extra && { id: 'extra', title: 'Nueva', children: 'Lo nuevo' },
    { id: 'datos', title: 'Datos', badge: count, children: [{ type: 'input', name: 'nombre', label: 'Nombre' }] },
    { id: 'pago', title: 'Pago', icon: BellIcon, children: [{ type: 'input', name: 'tarjeta', label: 'Tarjeta', required: true }] },
    { id: 'cerrada', title: 'Cerrada', disabled: true, children: 'Nada' },
    { id: 'fin', title: 'Fin', children: 'Solo texto' },
  ] }),
  Tabs({ label: 'Muchas', variant: 'soft', items: Array.from({ length: 12 }, (_, i) => ({ title: 'Pestaña ' + i, children: 'Parte ' + i })) }),
  Button({ text: 'Enviar' }),
  { type: 'text', text: 'Enviado: ' + sent },
];
export const actions = {
  load({ data }) { window.d = data; },
  show({ data, value }) { (window.shown ??= []).push(value); data.tab = value; },
  submit({ data, values }) { data.sent = JSON.stringify(values); },
};`,
  'accordion.js': `
import { Accordion, Button } from '@uxdriven/ui';
export const data = { title: 'Uno', sent: '' };
export const components = ({ title, sent }) => [
  Accordion({ class: 'uno', items: [{ title, open: true, children: 'Texto uno' }, { title: 'Dos', children: [{ type: 'input', name: 'dos', label: 'Campo dos', required: true }] }, { title: 'Fija', disabled: true, children: 'Texto fijo' }] }),
  Accordion({ class: 'varias', multiple: true, items: [{ title: 'A', open: true, children: 'Texto A' }, { title: 'B', children: 'Texto B' }] }),
  Button({ text: 'Enviar' }),
  { type: 'text', text: 'Enviado: ' + sent },
];
export const actions = { load({ data }) { window.d = data; }, submit({ data, values }) { data.sent = values.dos; } };`,
  'menu.js': `
import { Menu } from '@uxdriven/ui';
import { DeleteIcon, EditIcon, EllipsisIcon } from '@uxdriven/ui/icons';
const { html } = UXDriven;
const items = (id) => [
  { heading: 'Pedido' },
  { text: 'Editar', icon: EditIcon, action: 'run', params: { id, what: 'edit' } },
  { text: 'Éxito', action: 'run', params: { id, what: 'done' } },
  { text: 'Apagada', disabled: true, action: 'run' },
  { divider: true },
  { text: 'Ver', href: '/varios' },
  { text: 'Borrar', icon: DeleteIcon, danger: true, action: 'ask' },
];
export const data = { title: 'Acciones' };
export const template = ({ title }) => html\`<h1>Menús</h1>
  <div id="recorte" style="overflow: hidden; height: 60px; transform: translate(10px, 5px)">\${Menu({ text: title, items: items(1) })}</div>
  <button type="button" id="otro">Otro</button>
  <div id="esquina" style="position: fixed; right: 0; bottom: 0">\${Menu({ icon: EllipsisIcon, label: 'Más', items: items(2) })}</div>
  <div id="fin" style="width: fit-content; margin-left: auto">\${Menu({ text: 'Al final', align: 'end', items: items(3) })}</div>\`;
export const actions = {
  load({ data }) { window.d = data; },
  run({ params }) { window.ran = params; },
  async ask() { window.answer = await UXDriven.confirm('¿Seguro?'); },
};`,
  'dialog.js': `
import { Alert, Button, Dialog, Menu, Tabs } from '@uxdriven/ui';
const { html } = UXDriven;
export const data = { isEditing: false, isSure: false, locked: false, title: 'Editar', saved: '', keep: false };
export const template = ({ isEditing, isSure, locked, title, saved }) => html\`<h1>Ventanas</h1>
  \${Button({ text: 'Abrir', action: 'edit' })} \${Button({ text: 'Bloquear', action: 'lock' })} <p id="saved">\${saved}</p>
  <div style="height: 3000px"></div>
  \${Dialog({ open: isEditing, title, closeAction: 'stop' },
    html\`<form @submit="save"><label>Nombre <input name="nombre" required></label> \${Button({ text: 'Guardar' })}</form>\`,
    Alert({ text: 'Un aviso', closable: true }),
    Tabs({ label: 'Partes', items: [{ title: 'A', children: 'Parte A' }, { title: 'B', children: 'Parte B' }] }),
    Menu({ text: 'Más', items: [{ text: 'Segura', action: 'sure' }, { text: 'Otra', action: 'nada' }] }))}
  \${Dialog({ open: isSure, title: '¿Segura?', size: 'small', closeAction: 'unsure', footer: [Button({ text: 'Sí', action: 'unsure' })] }, 'Encima de la otra')}
  \${Dialog({ open: locked, title: 'Sin salida', closable: false, footer: [Button({ text: 'Listo', action: 'unlock' })] }, 'Solo con el botón')}\`;
export const actions = {
  load({ data }) { window.d = data; },
  edit({ data }) { data.isEditing = true; },
  stop({ data, value }) { (window.asked ??= []).push(value); if (!data.keep) data.isEditing = false; },
  save({ data, values }) { data.saved = values.nombre; data.isEditing = false; UXDriven.toast('Guardado'); },
  sure({ data }) { data.isSure = true; },
  unsure({ data }) { data.isSure = false; },
  lock({ data }) { data.locked = true; },
  unlock({ data }) { data.locked = false; },
  nada() {},
};`,
  'others.js': `
import { Accordion, Avatar, Progress, Spinner, Tabs } from '@uxdriven/ui';
const { html } = UXDriven;
const NAMES = ['Ana López', 'Luis', 'María del Mar Ríos', 'Zoe Q', 'Iker Lozano', 'Bruno Salas', 'Abril Campos', 'Ximena Ortiz', 'Mateo Ruiz', 'Lucía Peña', 'Óscar', 'Nora V', 'Hugo B', 'Pía C', 'Teo D', 'Eva F', '李小龍'];
export const data = { value: 40, src: '/ana.svg', busy: false };
export const template = ({ value, src, busy }) => html\`<h1>Varios</h1>
  \${Progress({ label: 'Subiendo', value, showValue: true })}
  \${Progress({ label: 'Pasos', value: 9, max: 4, color: 'success' })}
  \${Progress({ label: 'Buscando' })}
  <div id="nombres">\${NAMES.map((name) => Avatar({ name }))}</div>
  <div id="fotos">\${Avatar({ name: 'Con Foto', src, status: 'online' })}\${Avatar({ name: 'Sin Foto', src: '/no-existe.png', status: 'busy', shape: 'square' })}</div>
  \${busy && Spinner()} \${Spinner({ label: 'Buscando pedidos', size: 'large' })}
  \${Tabs({ label: 'Partes', items: [{ title: 'Primera', children: 'Uno', badge: 3 }, { title: 'Segunda', children: 'Texto de la segunda' }] })}
  \${Accordion({ items: [{ title: 'Pregunta', children: 'Respuesta' }] })}\`;
export const actions = { load({ data }) { window.d = data; } };`,
  'ana.svg': '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="red"/></svg>',
};
const SERVER = {
  title: 'Servidor',
  data: { isEditing: false, pestana: 'dos', avance: 30, nombre: 'Ana López', abierta: true },
  components: [
    { type: 'ui-tabs', label: 'Partes', value: '{{ pestana }}', action: 'tab', items: [{ id: 'uno', title: 'Uno', children: [{ type: 'input', name: 'correo', label: 'Correo', required: true }] }, { id: 'dos', title: 'Dos', icon: 'edit', children: [{ type: 'text', text: 'Hola, {{ nombre }}' }] }] },
    { type: 'ui-accordion', items: [{ title: '{{ nombre }}', open: '{{ abierta }}', children: [{ type: 'ui-avatar', name: '{{ nombre }}', status: 'offline' }] }] },
    { type: 'ui-menu', text: 'Acciones', items: [{ text: 'Editar', icon: 'edit', action: 'edit', params: { id: 7 } }] },
    { type: 'ui-dialog', open: '{{ isEditing }}', title: 'Editar', closeAction: 'stop', children: [{ type: 'text', text: 'Dentro' }] },
    { type: 'ui-progress', label: 'Avance', value: '{{ avance }}' },
    { type: 'ui-spinner' },
    { type: 'button', text: 'Enviar' },
  ],
};

let work, browser, context, page, logs;
before(async () => {
  assert.ok(fs.existsSync(path.join(UI, 'package.json')), 'Falta dist/ui: ejecuta `npm run build`.');
  work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ux-ui-')));
  fs.mkdirSync(path.join(work, 'app'));
  fs.cpSync(UI, path.join(work, 'node_modules/@uxdriven/ui'), { recursive: true });
  fs.writeFileSync(path.join(work, 'package.json'), '{ "type": "module" }');
  for (const [name, content] of Object.entries(FILES)) fs.writeFileSync(path.join(work, 'app', name), content);
  browser = await launchBrowser();
});
after(async () => {
  await browser?.close();
  fs.rmSync(work, { recursive: true, force: true });
});

async function open(url, options = {}, prepare, from = browser) {
  context = await from.newContext(options);
  context.setDefaultTimeout(8000);
  page = await context.newPage();
  if (prepare) await page.addInitScript(prepare);
  logs = [];
  page.on('pageerror', (error) => logs.push(String(error)));
  page.on('console', (message) => ['warning', 'error'].includes(message.type()) && logs.push(message.text()));
  await page.route('**/api/screens/servidor', (route) => route.fulfill({ json: SERVER }));
  await page.goto(url);
}
const role = (name, text, options = {}) => page.getByRole(name, { name: text, exact: true, ...options });
const focused = () => page.evaluate(() => (document.activeElement.getAttribute('aria-label') || document.activeElement.textContent).trim());
const styleOf = (locator, name) => locator.evaluate((element, name) => getComputedStyle(element)[name], name);
const press = async (...keys) => { for (const key of keys) await page.keyboard.press(key); };
const until = (test, arg) => page.waitForFunction(test, arg);

const widget = (name) => path.join(ROOT, 'dist/elements', name);
const options = () => ({ app: path.join(work, 'app'), out: path.join(work, 'dist'), port: 0, proxy: {}, log: () => {} });
const SERVERS = {
  dev: () => startDevServer({ ...options(), widget: widget('ux-driven-viewer.dev.js') }),
  async publicada() {
    const { warnings } = await buildApp({ ...options(), widget: widget('ux-driven-viewer.js') });
    assert.deepEqual(warnings, []);
    return startPreview(options());
  },
};
/** Como un navegador de antes de la capa superior. */
const noPopover = () => {
  delete HTMLElement.prototype.popover;
  delete HTMLElement.prototype.showPopover;
  delete HTMLElement.prototype.hidePopover;
};

for (const [mode, serve] of Object.entries(SERVERS)) {
  describe(mode, () => {
    let server;
    before(async () => (server = await serve()));
    after(() => server?.close());
    afterEach(() => context?.close());

    test('Tabs: teclado, y la elegida sigue al cambiar los datos', async () => {
      await open(server.url);
      await role('tab', 'Datos 2').click();
      await press('ArrowRight');
      assert.deepEqual([await focused(), await role('tab', 'Pago').getAttribute('aria-selected')], ['Pago', 'true']);
      await press('ArrowRight'); // salta la desactivada
      assert.equal(await focused(), 'Fin');
      await press('ArrowRight');
      assert.equal(await focused(), 'Datos2');
      await press('End');
      assert.equal(await focused(), 'Fin');
      assert.deepEqual(await page.evaluate(() => shown), ['pago', 'fin', 'datos', 'fin']);
      // Una parada para la lista, y otra para su parte, que no tiene nada que lo reciba.
      await press('Tab');
      assert.equal(await page.evaluate(() => document.activeElement.getAttribute('role')), 'tabpanel');
      await press('Shift+Tab', 'Home');
      const panel = role('tabpanel', 'Datos');
      assert.equal(await role('tab', 'Datos 2').getAttribute('aria-controls'), await panel.getAttribute('id'));
      await press('Tab');
      assert.equal(await page.evaluate(() => document.activeElement.name), 'nombre');

      // Los datos cambian: sigue abierta, también si hay una nueva delante, con lo escrito.
      await page.getByLabel('Nombre').fill('Ana');
      await page.evaluate(() => { d.count = 5; d.extra = true; });
      await role('tab', 'Datos 5').waitFor();
      assert.equal(await role('tab', 'Datos 5').getAttribute('aria-selected'), 'true');
      assert.equal(await page.getByLabel('Nombre').inputValue(), 'Ana');
      // Y los datos la eligen.
      await page.evaluate(() => void (d.tab = 'extra'));
      await page.getByText('Lo nuevo').waitFor();
      assert.equal(await panel.isVisible(), false);
      // La abierta desaparece: se abre la primera.
      await page.evaluate(() => void (d.extra = false));
      await panel.waitFor();
      assert.deepEqual(logs, []);
    });

    test('Tabs: un campo mal en una cerrada la abre, y nada de lo escrito se pierde', async () => {
      await open(server.url);
      await page.getByLabel('Nombre').fill('Ana');
      await role('button', 'Enviar').click();
      await page.getByLabel('Tarjeta').waitFor();
      assert.equal(await page.evaluate(() => document.activeElement.name), 'tarjeta');
      await until(() => d.tab === 'pago');
      await page.keyboard.type('4242');
      await role('tab', 'Fin').click();
      await role('button', 'Enviar').click();
      await page.getByText('Enviado: {"nombre":"Ana","tarjeta":"4242"}').waitFor();
      assert.deepEqual(logs, []);
    });

    test('Tabs: en estrecho se desplaza la lista, no la página, y la que tiene el foco se ve entera', async () => {
      await open(server.url, { viewport: { width: 320, height: 640 } });
      const list = page.getByRole('tablist', { name: 'Muchas' });
      await list.getByRole('tab').first().focus();
      const isWhole = () => list.evaluate((list) => {
        const [edge, box] = [list, document.activeElement].map((element) => element.getBoundingClientRect());
        return box.left >= edge.left - 1 && box.right <= edge.right + 1; // el navegador desplaza por píxeles enteros
      });
      for (const key of ['ArrowRight', 'ArrowRight', 'ArrowRight', 'End', 'ArrowLeft', 'Home']) {
        await press(key);
        assert.equal(await isWhole(), true, key);
      }
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      // De derecha a izquierda, la flecha va hacia donde se lee.
      await page.evaluate(() => (document.documentElement.dir = 'rtl'));
      await press('ArrowLeft');
      assert.equal(await focused(), 'Pestaña 1');
      await press('End');
      assert.equal(await isWhole(), true);
    });

    test('Accordion: teclado, una o varias, y su estado sigue al cambiar los datos', async () => {
      await open(`${server.url}/acordeon`);
      const state = (name) => page.locator(`${name} > details`).evaluateAll((all) => all.map(({ open }) => open));
      const summary = (text) => page.locator('summary', { hasText: text });
      await summary('Uno').focus();
      await press('Tab');
      await press('Enter');
      await page.getByText('Texto uno').waitFor({ state: 'hidden' });
      assert.deepEqual(await state('.uno'), [false, true, false]);
      await page.evaluate(() => void (d.title = 'Otro'));
      await summary('Otro').waitFor();
      assert.deepEqual(await state('.uno'), [false, true, false]);
      await summary('Fija').click({ force: true });
      assert.deepEqual(await state('.uno'), [false, true, false]);
      await summary('B').click();
      assert.deepEqual(await state('.varias'), [true, true]);
      // Un campo mal en una cerrada la abre.
      await summary('Dos').click();
      await page.getByLabel('Campo dos').waitFor({ state: 'hidden' });
      await role('button', 'Enviar').click();
      await page.getByLabel('Campo dos').waitFor();
      assert.equal(await page.evaluate(() => document.activeElement.name), 'dos');
      await page.keyboard.type('sí');
      await press('Enter');
      await page.getByText('Enviado: sí').waitFor();
      assert.deepEqual(logs, []);
    });

    test('Accordion: una sola también sin `name` en <details>', async () => {
      await open(`${server.url}/acordeon`, {}, () => {
        const set = Element.prototype.setAttribute;
        Element.prototype.setAttribute = function (name, value) { if (!(name === 'name' && this.localName === 'details')) set.call(this, name, value); };
      });
      await page.locator('.uno summary', { hasText: 'Dos' }).click();
      await page.getByText('Texto uno').waitFor({ state: 'hidden' });
    });

    for (const [name, prepare] of [['con popover', undefined], ['sin popover', noPopover]]) {
      test(`Menu ${name}: teclado, escribir para buscar, cerrar, y no se recorta`, async () => {
        await open(`${server.url}/menu`, { viewport: { width: 800, height: 500 } }, prepare);
        const trigger = role('button', 'Acciones');
        const list = page.locator('#recorte [role=menu]');
        await trigger.focus();
        const closed = await styleOf(trigger, 'backgroundColor');
        await press('ArrowDown');
        await list.waitFor();
        await page.waitForTimeout(200);
        assert.notEqual(await styleOf(trigger, 'backgroundColor'), closed); // se ve cuál está abierto, también sin ratón
        assert.deepEqual([await focused(), await trigger.getAttribute('aria-expanded')], ['Editar', 'true']);
        // Se ve entera, aunque su sitio la recorte y esté movido.
        const seen = await list.evaluate((list) => {
          const box = list.getBoundingClientRect();
          return { box: [box.left, box.top], top: list.contains(document.elementFromPoint(box.left + 20, box.bottom - 20)), below: Math.round(box.top - list.previousElementSibling.getBoundingClientRect().bottom), start: Math.round(box.left - list.previousElementSibling.getBoundingClientRect().left) };
        });
        assert.deepEqual([seen.below, seen.start], [4, 0]);
        if (!prepare) assert.equal(seen.top, true);

        await press('End');
        assert.equal(await focused(), 'Borrar');
        await press('ArrowDown');
        assert.equal(await focused(), 'Editar');
        await press('ArrowUp', 'Home', 'e'); // repetir la letra pasa a la siguiente; el acento no cuenta
        assert.equal(await focused(), 'Éxito');
        await page.waitForTimeout(700);
        await page.keyboard.type('bo');
        assert.equal(await focused(), 'Borrar');
        await press('Escape');
        assert.deepEqual([await list.isVisible(), await focused(), await trigger.getAttribute('aria-expanded')], [false, 'Acciones', 'false']);
        await press('ArrowUp');
        assert.equal(await focused(), 'Borrar');
        // Tab la cierra y sigue desde el botón.
        await press('Tab');
        assert.deepEqual([await list.isVisible(), await focused()], [false, 'Otro']);

        // Con el ratón: dentro, fuera y sobre el botón.
        await trigger.click();
        await role('menuitem', 'Apagada').click({ force: true });
        assert.deepEqual([await list.isVisible(), await page.evaluate(() => window.ran)], [true, undefined]);
        await role('menuitem', 'Editar').click();
        assert.deepEqual([await list.isVisible(), await page.evaluate(() => window.ran), await focused()], [false, { id: '1', what: 'edit' }, 'Acciones']);
        await trigger.click();
        await page.getByRole('heading').click();
        assert.equal(await list.isVisible(), false);
        await trigger.click();
        await trigger.click();
        assert.equal(await list.isVisible(), false);

        // Abierta mientras cambian los datos.
        await trigger.click();
        await page.evaluate(() => void (d.title = 'Cambiado'));
        await role('button', 'Cambiado').waitFor();
        assert.equal(await list.isVisible(), true);
        await press('Escape');
        // Lo que abre su acción devuelve el foco al botón.
        await role('button', 'Cambiado').click();
        await role('menuitem', 'Borrar').click();
        await page.getByRole('alertdialog').getByRole('button', { name: 'Cancelar' }).click();
        assert.deepEqual([await focused(), await page.evaluate(() => window.answer)], ['Cambiado', false]);
        await role('button', 'Cambiado').click();
        await role('menuitem', 'Ver').click();
        await page.getByRole('heading', { name: 'Varios' }).waitFor();
        assert.deepEqual(logs.filter((text) => !/404/.test(text)), []); // la foto que falta a propósito
      });
    }

    test('Menu: siempre dentro de la pantalla, también si es pequeña o se lee al revés', async () => {
      await open(`${server.url}/menu`, { viewport: { width: 320, height: 300 } });
      const boxOf = (id) => page.locator(`${id} [role=menu]`).evaluate((list) => {
        const { left, top, right, bottom } = list.getBoundingClientRect();
        return left >= 8 && top >= 8 && right <= document.documentElement.clientWidth - 8 && bottom <= innerHeight - 8;
      });
      for (const dir of ['ltr', 'rtl']) {
        await page.evaluate((dir) => (document.documentElement.dir = dir), dir);
        for (const [id, name] of [['#esquina', 'Más'], ['#fin', 'Al final'], ['#recorte', 'Acciones']]) {
          await role('button', name).click();
          assert.equal(await boxOf(id), true, `${dir} ${id}`);
          await press('End');
          assert.equal(await page.evaluate(() => { const box = document.activeElement.getBoundingClientRect(); return document.activeElement.contains(document.elementFromPoint(box.left + 20, box.top + 10)); }), true);
          await press('Escape');
        }
      }
      // Alineada con el final del botón.
      await page.setViewportSize({ width: 800, height: 700 });
      await page.evaluate(() => (document.documentElement.dir = 'ltr'));
      await role('button', 'Al final').click();
      assert.equal(await page.locator('#fin [role=menu]').evaluate((list) => Math.round(list.getBoundingClientRect().right - list.previousElementSibling.getBoundingClientRect().right)), 0);
    });

    test('Dialog: el foco entra, no sale y vuelve; Escape, la X y pulsar fuera piden cerrarla', async () => {
      await open(`${server.url}/ventana`);
      const dialog = page.locator('dialog').first();
      assert.equal(await page.getByLabel('Nombre').count(), 0);
      const x = await role('button', 'Abrir').evaluate((element) => element.getBoundingClientRect().left);
      await role('button', 'Abrir').click();
      await page.getByRole('dialog', { name: 'Editar' }).waitFor();
      assert.equal(await page.evaluate(() => document.activeElement.name), 'nombre');
      // Detrás no se mueve nada.
      assert.equal(await role('button', 'Abrir', { includeHidden: true }).evaluate((element) => element.getBoundingClientRect().left), x);
      await page.mouse.move(5, 5);
      await page.mouse.wheel(0, 500);
      await page.waitForTimeout(100);
      assert.equal(await page.evaluate(() => scrollY), 0);
      for (let i = 0; i < 9; i++) {
        await press('Tab');
        assert.equal(await page.evaluate(() => document.activeElement === document.body || !!document.activeElement.closest('dialog')), true);
      }
      await press('Escape');
      await dialog.waitFor({ state: 'hidden' });
      assert.equal(await focused(), 'Abrir');
      assert.equal(await page.evaluate(() => document.documentElement.style.overflow), '');

      await role('button', 'Abrir').click();
      await dialog.locator('.ux-ui-head').getByRole('button', { name: 'Cerrar' }).click();
      await dialog.waitFor({ state: 'hidden' });
      await role('button', 'Abrir').click();
      await dialog.waitFor();
      // Arrastrar de dentro afuera no la cierra; pulsar fuera, sí.
      const box = await dialog.boundingBox();
      await page.mouse.move(box.x + 30, box.y + 30);
      await page.mouse.down();
      await page.mouse.move(box.x - 20, box.y + 30);
      await page.mouse.up();
      assert.equal(await dialog.isVisible(), true);
      await page.mouse.click(box.x - 20, box.y + 30);
      await dialog.waitFor({ state: 'hidden' });
      assert.deepEqual(await page.evaluate(() => asked), [false, false, false]);

      // Si la acción no cambia el dato, sigue abierta, por mucho que se insista.
      await page.evaluate(() => void (d.keep = true));
      await role('button', 'Abrir').click();
      await dialog.waitFor();
      await press('Escape', 'Escape', 'Escape');
      await page.waitForTimeout(100);
      assert.deepEqual([await dialog.isVisible(), await dialog.evaluate((element) => element.matches(':modal'))], [true, true]);
      await page.evaluate(() => void (d.isEditing = false));
      await dialog.waitFor({ state: 'hidden' });
      assert.deepEqual(logs, []);
    });

    test('Dialog: lo de dentro funciona: su formulario, avisos, pestañas, menú, otra encima y UXDriven.modal', async () => {
      await open(`${server.url}/ventana`);
      const dialog = page.locator('dialog').first();
      await role('button', 'Abrir').click();
      await role('tab', 'B').click();
      await page.getByText('Parte B').waitFor();
      await dialog.locator('.ux-ui-alert').getByRole('button', { name: 'Cerrar' }).click();
      await page.getByText('Un aviso').waitFor({ state: 'hidden' });
      // Los datos cambian: sigue todo donde estaba.
      await page.getByLabel('Nombre').fill('An');
      await page.evaluate(() => void (d.title = 'Editar a Ana'));
      await page.getByRole('dialog', { name: 'Editar a Ana' }).waitFor();
      assert.deepEqual([await page.getByLabel('Nombre').inputValue(), await page.getByText('Parte B').isVisible()], ['An', true]);
      // Escape cierra antes el menú que la ventana.
      await role('button', 'Más').click();
      await press('Escape');
      assert.deepEqual([await role('menuitem', 'Segura').isVisible(), await dialog.isVisible()], [false, true]);
      await role('button', 'Más').click();
      await role('menuitem', 'Segura').click();
      await page.getByText('Encima de la otra').waitFor();
      await press('Escape');
      await page.getByText('Encima de la otra').waitFor({ state: 'hidden' });
      assert.deepEqual([await dialog.isVisible(), await focused()], [true, 'Más']);
      await page.evaluate(() => void UXDriven.modal({ title: 'De la acción', components: () => [{ type: 'text', text: 'Hola' }] }));
      await page.getByText('Hola').waitFor();
      await press('Escape');
      await page.getByText('Hola').waitFor({ state: 'hidden' });
      assert.equal(await dialog.isVisible(), true);

      await page.getByLabel('Nombre').fill('');
      await role('button', 'Guardar').click();
      assert.equal(await page.evaluate(() => document.activeElement.name), 'nombre');
      await page.getByLabel('Nombre').fill('Ana');
      await press('Enter');
      await dialog.waitFor({ state: 'hidden' });
      assert.equal(await page.locator('#saved').textContent(), 'Ana');
      await page.locator('.ux-toast').getByText('Guardado').waitFor(); // el aviso no se va con ella

      await role('button', 'Bloquear').click();
      await page.getByRole('dialog', { name: 'Sin salida' }).waitFor();
      await page.evaluate(() => document.addEventListener('close', () => (window.blinked = true), true));
      await press('Escape', 'Escape', 'Escape');
      await page.mouse.click(4, 4);
      assert.equal(await page.evaluate(() => window.blinked), undefined); // ni se cierra un instante
      assert.equal(await page.getByText('Solo con el botón').isVisible(), true);
      assert.equal(await page.getByRole('dialog').getByRole('button', { name: 'Cerrar' }).count(), 0);
      // Se cambia de pantalla con una abierta: la página vuelve a moverse.
      await page.evaluate(() => (history.pushState(null, '', '/varios'), dispatchEvent(new PopStateEvent('popstate'))));
      await page.getByRole('heading', { name: 'Varios' }).waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.style.overflow), '');
      assert.deepEqual(logs.filter((text) => !/404/.test(text)), []); // la foto que falta a propósito
    });

    test('Dialog: en estrecho es una hoja abajo, a todo lo ancho, y su contenido se desplaza', async () => {
      await open(`${server.url}/ventana`, { viewport: { width: 390, height: 420 } });
      await role('button', 'Abrir').click();
      const dialog = page.locator('dialog').first();
      await dialog.waitFor();
      await page.waitForTimeout(250);
      const box = await dialog.boundingBox();
      assert.deepEqual([box.x, box.width, Math.round(box.y + box.height)], [0, 390, 420]);
      assert.ok(box.y >= 32);
      await role('button', 'Más').click();
      assert.equal(await page.getByRole('heading', { name: 'Editar' }).evaluate((element) => element.getBoundingClientRect().top > 0), true);
    });

    test('Progress, Avatar y Spinner: lo que se ve y lo que se lee', async () => {
      await open(`${server.url}/varios`);
      const bar = page.getByRole('progressbar', { name: 'Subiendo', exact: true });
      await bar.waitFor();
      assert.match(await page.locator('.ux-ui-progress').first().textContent(), /^Subiendo40\s?%$/);
      await page.evaluate(() => void (d.value = 75));
      await page.getByText(/^75\s?%$/).waitFor();
      assert.deepEqual(await page.getByRole('progressbar').evaluateAll((all) => all.map(({ value, max, position }) => [value, max, position])), [[75, 100, 0.75], [4, 4, 1], [0, 100, -1]]);

      await until(() => document.querySelector('#fotos .ux-ui-loaded') && document.querySelector('#fotos .ux-ui-failed'));
      assert.deepEqual(await page.locator('#nombres .ux-ui-initials').allTextContents(), ['AL', 'L', 'MR', 'ZQ', 'IL', 'BS', 'AC', 'XO', 'MR', 'LP', 'Ó', 'NV', 'HB', 'PC', 'TD', 'EF', '李']);
      assert.deepEqual([await page.getByRole('img', { name: 'Con Foto, En línea' }).count(), await page.getByRole('img', { name: 'Sin Foto, Ocupado' }).count()], [1, 1]);
      assert.deepEqual(await page.locator('#fotos .ux-ui-initials').evaluateAll((all) => all.map((element) => getComputedStyle(element).visibility)), ['hidden', 'visible']);
      // Cambia a una que no carga: vuelven las iniciales.
      await page.evaluate(() => void (d.src = '/tampoco.png'));
      await until(() => document.querySelectorAll('#fotos .ux-ui-failed').length === 2);

      await page.evaluate(() => void (d.busy = true));
      await page.getByRole('status').filter({ hasText: 'Cargando' }).waitFor();
      assert.equal(await page.getByRole('status').filter({ hasText: 'Buscando pedidos' }).count(), 1);
      assert.deepEqual(logs.filter((text) => !/404|png/.test(text)), []);
    });

    test('se leen, en claro y en oscuro, con y sin light-dark()', async () => {
      const old = () => {
        const supports = CSS.supports.bind(CSS);
        CSS.supports = (...args) => !/light-dark|color-mix/.test(args.join()) && supports(...args);
      };
      const TEXTS = '.ux-ui-initials, .ux-ui-tab:not(:disabled), .ux-ui-badge, .ux-ui-value, .ux-ui-progress > span > span, summary, .ux-ui-item:not([aria-disabled]), .ux-ui-heading, dialog .ux-ui-title';
      for (const prepare of [undefined, old]) {
        for (const [url, least] of [['/varios', 27], ['/menu', 15], ['/ventana', 4]]) {
          await open(server.url + url, {}, prepare);
          await page.getByRole('heading').first().waitFor();
          if (url === '/ventana') await role('button', 'Abrir').click();
          for (const dark of [false, true]) {
            for (const primary of [undefined, '#facc15', '#1e1b4b']) {
              await page.evaluate(([dark, primary]) => { document.documentElement.style.colorScheme = dark ? 'dark' : 'light'; ui.theme({ dark, primary }); }, [dark, primary]);
              await page.waitForTimeout(200);
              const found = await contrasts(page, TEXTS);
              assert.ok(found.length >= least, `${url}: ${found.length}`);
              assert.deepEqual(found.filter(([, ratio]) => ratio < 4.5), [], `${url} ${dark} ${primary}`);
            }
          }
          await context.close();
        }
      }
    });

    test('sin movimiento si se pide, y con colores forzados', async (t) => {
      const calm = await launchBrowser({ reducedMotion: true });
      t.after(() => calm.close());
      await open(`${server.url}/varios`, { forcedColors: 'active', ...(browserName === 'firefox' ? {} : { reducedMotion: 'reduce' }) }, undefined, calm);
      await page.getByRole('heading').waitFor();
      assert.deepEqual(await page.evaluate(() => [getComputedStyle(document.querySelector('.ux-ui-spinner'), '::before').animationName, getComputedStyle(document.querySelector('progress:indeterminate')).animationName]), ['none', 'none']);
      if (browserName !== 'firefox') assert.notEqual(await styleOf(role('tab', 'Primera 3'), 'backgroundColor'), await styleOf(role('tab', 'Segunda'), 'backgroundColor'));
    });

    test('desde un servidor, con `use`', async () => {
      await open(`${server.url}/servidor?use`);
      await page.getByText('Hola, Ana López').waitFor();
      assert.deepEqual([await role('tab', 'Dos').getAttribute('aria-selected'), await role('tab', 'Dos').locator('svg').count()], ['true', 1]);
      assert.equal(await page.getByRole('img', { name: 'Ana López, Sin conexión' }).isVisible(), true);
      assert.equal(await page.getByRole('progressbar', { name: 'Avance' }).evaluate(({ value }) => value), 30);
      assert.equal(await page.getByRole('status').textContent(), 'Cargando');
      await role('button', 'Acciones').click();
      await role('menuitem', 'Editar').click();
      await page.getByRole('dialog', { name: 'Editar' }).getByText('Dentro').waitFor();
      assert.deepEqual(await page.evaluate(() => edited), { id: '7' });
      await press('Escape');
      await page.getByText('Dentro').waitFor({ state: 'hidden' });
      await role('button', 'Enviar').click();
      await page.getByLabel('Correo').waitFor();
      assert.equal(await page.evaluate(() => window.tab), 'uno');
      assert.deepEqual(logs, []);
    });

    if (mode === 'publicada') {
      test('ya pintadas: la primera pestaña y todo cerrado; sin JavaScript, se lee entero', async () => {
        const html = fs.readFileSync(path.join(work, 'dist/varios.html'), 'utf8');
        assert.match(html, /aria-selected="true"[^>]*><span>Primera/);
        assert.match(html, /hidden="until-found"/);
        await open(`${server.url}/varios`, { javaScriptEnabled: false });
        // El navegador con el que se prueba puede no decir que no hay JavaScript.
        const says = await page.locator('main').evaluate(() => matchMedia('(scripting: none)').matches).catch(() => false);
        if (says) assert.equal(await page.getByText('Texto de la segunda').isVisible(), true);
        assert.equal(await page.getByText('Uno', { exact: true }).isVisible(), true);
        await page.locator('summary').click();
        assert.equal(await page.getByText('Respuesta').isVisible(), true);
      });
    }
  });
}

test('el ejemplo de la muestra: buscar en sus pestañas, editar un pedido y ver el aviso', async () => {
  const server = await startShowcase({ port: 0, log: () => {} });
  try {
    await open(`${server.url}/pedidos`, { viewport: { width: 390, height: 780 } });
    await role('button', 'Acciones del pedido 1047').click();
    await role('menuitem', 'Editar').click();
    const dialog = page.getByRole('dialog', { name: 'Pedido 1047' });
    await dialog.getByLabel('Estado').selectOption('entregado');
    await dialog.getByLabel('Dirección').fill('');
    await dialog.getByRole('button', { name: 'Guardar' }).click();
    await dialog.getByText('Este campo es obligatorio.').waitFor();
    await dialog.getByLabel('Dirección').fill('Durango 200');
    await dialog.getByRole('button', { name: 'Guardar' }).click();
    await page.getByRole('status').filter({ hasText: 'El pedido 1047 quedó guardado.' }).waitFor();
    assert.equal(await dialog.count(), 0);
    await role('tab', 'Entregados 2').click();
    await page.getByRole('tabpanel', { name: 'Entregados' }).getByText('Mateo Ruiz').waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    // Y todos los bloques de la portada, sin un aviso.
    await page.getByRole('link', { name: 'Bloques' }).click();
    await page.getByRole('region', { name: 'Switch', exact: true }).waitFor();
    await role('button', 'Desde un servidor').click();
    for (const code of await page.locator('.block pre').allTextContents()) JSON.parse(code);
    assert.deepEqual(logs, []);
  } finally {
    await context.close();
    await server.close();
  }
});
