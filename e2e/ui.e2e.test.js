/** `@uxdriven/ui`, instalado como en cualquier app: con `npm start` y con lo publicado. Y su muestra (`npm run ui`). */
const { test, describe, before, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const zlib = require('node:zlib');
const esbuild = require('esbuild');
const { browserName, launchBrowser } = require('../scripts/browser');
const { iconModules, readIcons } = require('../scripts/icons');
const { buildApp } = require('../scripts/lib/build-app');
const { startDevServer } = require('../scripts/lib/dev-server');
const { startPreview } = require('../scripts/lib/preview');
const { startShowcase } = require('../scripts/ui');

const ROOT = path.resolve(__dirname, '..');
const UI = path.join(ROOT, 'dist/ui');

// Lo que hacen con botones, enlaces, títulos y casillas Tailwind 3 (preflight y su plugin de formularios) y Bootstrap 5.
const TAILWIND = `*,::before,::after{box-sizing:border-box;border-width:0;border-style:solid;border-color:#e5e7eb}button,input{font-family:inherit;font-size:100%;line-height:inherit;color:inherit;margin:0;padding:0}
button,[type=button],[type=submit]{-webkit-appearance:button;background-color:transparent;background-image:none}h1,h2,h3{font-size:inherit;font-weight:inherit}a{color:inherit;text-decoration:inherit}img,svg{display:block;vertical-align:middle}
[type=checkbox]{appearance:none;padding:0;display:inline-block;height:1rem;width:1rem;color:#2563eb;background-color:#fff;border-color:#6b7280;border-width:1px}[type=checkbox]:checked{border-color:transparent;background-color:currentColor}`;
const BOOTSTRAP = `button{border-radius:0}button,input{margin:0;font-family:inherit;font-size:inherit;line-height:inherit}button,[type=button],[type=submit]{-webkit-appearance:button}a{color:#0d6efd;text-decoration:underline}a:hover{color:#0a58ca}
h3{margin-top:0;margin-bottom:.5rem;font-size:1.75rem;font-weight:500}p{margin-top:0;margin-bottom:1rem}.form-label{margin-bottom:.5rem}.text-danger{color:#dc3545!important}img,svg{vertical-align:middle}`;

const FILES = {
  'index.html': `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>UI</title><link rel="icon" href="data:,"><script src="/ux-driven-viewer.js" defer></script><script type="module" src="/index.js"></script></head><body><main id="app"></main><button id="host" type="button">De la página</button></body></html>`,
  'index.js': `
import { Alert, Button, Card, Switch, Tag, theme } from '@uxdriven/ui';
import * as ui from '@uxdriven/ui';
import { CartIcon } from '@uxdriven/ui/icons';
theme({ primary: '#0f766e', radius: 6 });
globalThis.ui = ui;
if (globalThis.location?.search === '?use') UXDriven.use(Button, Card, Tag, Alert, Switch, CartIcon);
UXDriven.createApp({
  http: { baseUrl: '/api' },
  routes: {
    '/': () => import('./home.js'),
    '/html': () => import('./html.js'),
    '/servidor': { from: '/screens/servidor', actions: { pay({ params }) { window.paid = params; } } },
  },
});`,
  'home.js': `
import { Alert, Button, Card, Switch, Tag } from '@uxdriven/ui';
import { CartIcon, DeleteIcon } from '@uxdriven/ui/icons';
export const data = { nombre: 'Ana', busy: false, off: false, error: '', sent: '', open: true };
export const components = ({ nombre, busy, off, error, sent, open }) => [
  Card({ title: 'Hola, ' + nombre, subtitle: 'Tu carrito', padding: 'large', children: [
    { type: 'input', name: 'correo', label: 'Correo', required: true },
    Switch({ name: 'avisos', label: 'Recibir avisos', help: 'Uno por pedido', value: true, disabled: off }),
    Switch({ name: 'terms', label: 'Acepto', required: true, messages: { required: 'Acéptalo' } }),
    Switch({ name: 'extra', label: 'Extra', showIf: 'avisos === true' }),
    Tag({ text: 'Nuevo', color: 'success' }),
  ], footer: [Button({ text: 'Enviar' }), open && Button({ text: 'Pagar', icon: CartIcon, size: 'large', action: 'pay', params: { id: 7, idDeProducto: 'a"b' }, loading: busy })] }),
  Button({ icon: DeleteIcon, label: 'Borrar', color: 'danger', variant: 'soft', action: 'slow' }),
  Button({ text: 'Ir', href: '/html', variant: 'outline' }),
  Button({ text: 'Sin permiso', href: '/html', disabled: true }),
  Button({ text: 'Apagado', action: 'pay', disabled: true }),
  Alert({ kind: 'success', text: 'Guardado', closable: true }),
  error && Alert({ kind: 'danger', title: 'No se pudo', text: error, closable: true, action: 'clear' }),
  { type: 'text', id: 'sent', text: sent },
];
export const actions = {
  load({ data }) { window.d = data; },
  pay({ params }) { window.paid = params; },
  slow: () => new Promise((resolve) => (window.finish = resolve)),
  clear({ data }) { data.error = ''; },
  submit({ data, values }) { data.sent = JSON.stringify(values); },
};`,
  'html.js': `
import { Alert, Button, Card, Switch, Tag } from '@uxdriven/ui';
import { CartIcon } from '@uxdriven/ui/icons';
const { html } = UXDriven;
const COLORS = ['primary', 'neutral', 'success', 'warning', 'danger', 'info'];
const VARIANTS = ['solid', 'soft', 'outline', 'ghost'];
export const template = () => html\`<h1>En mi HTML</h1>
  <div id="botones">\${COLORS.map((color) => VARIANTS.map((variant) => Button({ text: color + ' ' + variant, color, variant, icon: CartIcon, action: 'nada' })))}</div>
  \${Card({ title: 'Tarjeta' }, html\`<div>\${COLORS.map((color) => VARIANTS.map((variant) => Tag({ text: color + ' ' + variant, color, variant })))}</div>\`,
    ['success', 'warning', 'danger', 'info'].map((kind) => Alert({ kind, title: kind, text: 'Un texto' })), Switch({ name: 's', label: 'Interruptor' }))}
  <button type="button" id="mio">Mío</button>\`;
export const actions = { nada() {} };`,
};
const SERVER = {
  title: 'Servidor',
  data: { total: 90, ocupado: false },
  components: [
    { type: 'ui-card', title: 'Total: {{ total }}', children: [{ type: 'ui-tag', text: 'Nuevo' }, { type: 'text', text: 'Hola' }], footer: [{ type: 'ui-button', text: 'Pagar', icon: 'cart', action: 'pay', loading: '{{ ocupado }}', params: { id: 7 } }] },
    { type: 'ui-button', text: 'Campana', icon: 'bell', color: 'rojo', action: 'pay' },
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

async function open(url, options = {}, from = browser, prepare) {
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
const button = (name) => page.getByRole('button', { name, exact: true });
const styleOf = (locator, name) => locator.evaluate((element, name) => getComputedStyle(element)[name], name);

/** El contraste real de cada texto con lo que tiene detrás, contando las transparencias. Lo pinta el navegador: vale con `color-mix`. */
const contrasts = (selector) =>
  page.evaluate((selector) => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
    const paint = (colors) => {
      canvas.clearRect(0, 0, 1, 1);
      for (const color of colors) {
        canvas.fillStyle = color;
        canvas.fillRect(0, 0, 1, 1);
      }
      return [...canvas.getImageData(0, 0, 1, 1).data.slice(0, 3)];
    };
    const luminance = (color) => {
      const [r, g, b] = color.map((part) => (part / 255 <= 0.04045 ? part / 255 / 12.92 : ((part / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    return [...document.querySelectorAll(selector)].map((element) => {
      const behind = [];
      for (let at = element; at; at = at.parentElement) behind.unshift(getComputedStyle(at).backgroundColor);
      const base = getComputedStyle(document.documentElement).colorScheme.includes('dark') ? '#121418' : '#fff';
      const colors = [base, ...behind];
      const [low, high] = [luminance(paint(colors)), luminance(paint([...colors, getComputedStyle(element).color]))].sort((a, b) => a - b);
      return [element.textContent.trim(), Math.round(((high + 0.05) / (low + 0.05)) * 100) / 100];
    });
  }, selector);
const TEXTS = '.ux-ui-button, .ux-ui-tag, .ux-ui-title, .ux-ui-text, .ux-ui-alert > .ux-ui-icon';
async function assertReadable(least) {
  const found = await contrasts(TEXTS);
  assert.ok(found.length >= least, `solo hay ${found.length}`);
  assert.deepEqual(found.filter(([, ratio]) => ratio < 4.5), []);
}

const widget = (name) => path.join(ROOT, 'dist/elements', name);
const options = () => ({ app: path.join(work, 'app'), out: path.join(work, 'dist'), port: 0, proxy: {}, log: () => {} });
const SERVERS = {
  dev: () => startDevServer({ ...options(), widget: widget('ux-driven-viewer.dev.js') }),
  async publicada() {
    const { warnings } = await buildApp({ ...options(), widget: widget('ux-driven-viewer.js') });
    // La portada tiene un campo con showIf, que se prepara en el navegador.
    assert.deepEqual(warnings.filter((text) => !/pantalla "\/" .*showIf/.test(text)), []);
    return startPreview(options());
  },
};

for (const [mode, serve] of Object.entries(SERVERS)) {
  describe(mode, () => {
    let server;
    before(async () => (server = await serve()));
    after(() => server?.close());
    afterEach(() => context?.close());

    test('en `components`: opciones, acción con sus datos, enlace y estados', async () => {
      await open(server.url);
      await page.getByRole('heading', { level: 3, name: 'Hola, Ana' }).waitFor();
      await button('Pagar').click();
      assert.deepEqual(await page.evaluate(() => window.paid), { id: '7', idDeProducto: 'a"b' });
      assert.equal(await styleOf(button('Pagar'), 'minHeight'), '48px');
      assert.equal(await button('Pagar').locator('svg[aria-hidden=true] path').count() > 0, true);
      assert.equal(await button('Borrar').locator('svg').count(), 1);
      assert.equal(await button('Apagado').isDisabled(), true);
      const off = page.getByRole('link', { name: 'Sin permiso' });
      assert.deepEqual([await off.getAttribute('href'), await off.getAttribute('aria-disabled')], [null, 'true']);

      // Ocupado por su acción: se ve, se oye y no se repite. Y conserva su ancho y el foco.
      const width = (await button('Borrar').boundingBox()).width;
      await button('Borrar').click();
      await page.waitForFunction(() => document.querySelector('.ux-ui-danger[aria-busy=true]'));
      assert.deepEqual([(await button('Borrar').boundingBox()).width, await styleOf(button('Borrar'), 'opacity')], [width, '1']);
      assert.match(await button('Borrar').evaluate((element) => getComputedStyle(element, '::after').animationName), /ux-ui-spin/);
      await page.evaluate(() => finish());
      await page.waitForFunction(() => !document.querySelector('[aria-busy=true]'));
      // Y por la opción `loading`: pulsarlo no hace nada.
      await page.evaluate(() => { window.paid = null; d.busy = true; });
      await page.locator('.ux-ui-large[aria-busy=true]').click({ force: true });
      assert.equal(await page.evaluate(() => window.paid), null);

      await page.getByRole('link', { name: 'Ir' }).click();
      await page.getByRole('heading', { level: 1, name: 'En mi HTML' }).waitFor();
      assert.deepEqual(logs, []);
    });

    test('un formulario con Switch: valores, validación, showIf, disabled y teclado', async () => {
      await open(server.url);
      const notify = page.getByRole('switch', { name: 'Recibir avisos' });
      await notify.waitFor();
      assert.equal(await notify.isChecked(), true);
      assert.match(await notify.evaluate((element) => document.getElementById(element.getAttribute('aria-describedby').split(' ')[0]).textContent), /Uno por pedido/);
      await page.getByLabel('Correo').fill('ana');
      await button('Enviar').click();
      await page.getByText('Acéptalo').waitFor();
      assert.equal(await page.getByRole('switch', { name: 'Acepto' }).getAttribute('aria-invalid'), 'true');
      await page.locator('label', { hasText: 'Acepto' }).click(); // su etiqueta
      await notify.focus();
      await page.keyboard.press('Space');
      await page.getByRole('switch', { name: 'Extra' }).waitFor({ state: 'hidden' });
      await page.keyboard.press('Space');
      await page.getByRole('switch', { name: 'Extra' }).click();
      await page.getByLabel('Correo').press('Enter');
      await page.waitForFunction(() => document.querySelector('#sent').textContent);
      assert.deepEqual(JSON.parse(await page.locator('#sent').textContent()), { correo: 'ana', avisos: true, terms: true, extra: true });

      await page.evaluate(() => void (d.off = true));
      await page.waitForFunction(() => document.querySelector('[name=avisos]').disabled);
      await page.evaluate(() => void (d.off = false));
      await page.waitForFunction(() => !document.querySelector('[name=avisos]').disabled);
      assert.deepEqual(logs, []);
    });

    test('Alert: papel, y cerrarla sola o con su acción', async () => {
      await open(server.url);
      const saved = page.getByRole('status').filter({ hasText: 'Guardado' });
      await saved.getByRole('button', { name: 'Cerrar' }).click();
      await saved.waitFor({ state: 'hidden' });
      await page.evaluate(() => void (d.error = 'Sin conexión'));
      const failed = page.getByRole('alert').filter({ hasText: 'Sin conexión' });
      await failed.getByRole('button', { name: 'Cerrar' }).click();
      await failed.waitFor({ state: 'detached' });
      assert.equal(await saved.isVisible(), false);
      assert.equal(await page.evaluate(() => d.error), '');
      assert.deepEqual(logs, []);
    });

    test('en una ventana, cerrar un Alert no cierra la ventana', async () => {
      await open(server.url);
      await button('Pagar').waitFor();
      await page.evaluate(() => void UXDriven.modal({ title: 'Ventana', components: () => [ui.Alert({ text: 'Dentro', closable: true })] }));
      const dialog = page.getByRole('dialog');
      await dialog.locator('.ux-ui-alert').getByRole('button', { name: 'Cerrar' }).click();
      await dialog.getByText('Dentro').waitFor({ state: 'hidden' });
      assert.equal(await dialog.isVisible(), true);
      assert.deepEqual(logs, []);
    });

    test('desde un servidor: sin `use` no se pinta y se explica; con `use`, todo', async () => {
      // Aunque la app ya los haya usado en su código.
      await open(server.url);
      await button('Pagar').waitFor();
      await page.evaluate(() => (history.pushState(null, '', '/servidor'), dispatchEvent(new PopStateEvent('popstate'))));
      await page.waitForFunction(() => document.title === 'Servidor');
      assert.equal(await page.locator('.ux-ui').count(), 0);
      assert.match(logs.join(), /"ui-card" no está registrado; no se pinta\. Es de @uxdriven\/ui: permítelo con UXDriven\.use\(Card\), con import \{ Card \} from '@uxdriven\/ui'/);
      await context.close();

      await open(`${server.url}/servidor?use`);
      await page.getByRole('heading', { name: 'Total: 90' }).waitFor();
      await button('Pagar').click();
      assert.deepEqual(await page.evaluate(() => window.paid), { id: '7' });
      assert.equal(await button('Pagar').locator('svg').count(), 1);
      assert.equal(await page.locator('.ux-ui-tag', { hasText: 'Nuevo' }).count(), 1);
      // Un valor que no existe y un icono sin permitir: se avisa, y el botón sigue ahí.
      assert.equal(await button('Campana').locator('svg').count(), 0);
      assert.match(logs.join(), /color: Valor no permitido "rojo"\. Opciones: primary, neutral, success, warning, danger, info\./);
      assert.match(logs.join(), /El icono "bell" no se pinta: permítelo con UXDriven\.use\(BellIcon\), con import \{ BellIcon \} from '@uxdriven\/ui\/icons'/);
    });

    test('el tema: color, esquinas y letra; todo se lee, con cualquier color, en claro y en oscuro', async () => {
      await open(`${server.url}/html`);
      const solid = button('primary solid');
      await solid.waitFor();
      assert.deepEqual([await styleOf(solid, 'backgroundColor'), await styleOf(solid, 'borderTopLeftRadius')], ['rgb(15, 118, 110)', '6px']);
      const card = page.locator('.ux-ui-card');
      for (const dark of [false, true]) {
        await page.evaluate((dark) => ui.theme({ dark }), dark);
        assert.equal(await styleOf(card, 'colorScheme'), dark ? 'dark' : 'light');
        assert.equal(await styleOf(card, 'backgroundColor'), dark ? 'rgb(26, 29, 34)' : 'rgb(255, 255, 255)');
        // La página no es del tema: se pone ella a juego.
        await page.evaluate((dark) => (document.documentElement.style.colorScheme = dark ? 'dark' : 'light'), dark);
        for (const primary of [undefined, '#facc15', '#767676', '#777', 'red', 'rgb(120 200 255)', '#000', '#fff', '#7c3aed']) {
          await page.evaluate((primary) => ui.theme({ primary }), primary);
          await page.waitForTimeout(200); // la transición
          await assertReadable(48);
        }
        await solid.hover();
        await page.waitForTimeout(200);
        await assertReadable(48);
        await page.mouse.move(0, 0);
      }
      await page.evaluate(() => ui.theme({ radius: '0.5rem', font: 'Georgia', primary: 'nada', dark: undefined }));
      assert.deepEqual([await styleOf(solid, 'borderTopLeftRadius'), await styleOf(solid, 'fontFamily')], ['8px', 'Georgia']);
      assert.match(logs.join(), /"nada" no es un color/);
      // No toca lo que no es suyo.
      assert.deepEqual(await page.evaluate(() => ['#host', '#mio'].map((id) => getComputedStyle(document.querySelector(id)).fontFamily.includes('Georgia'))), [false, false]);
    });

    test('dark: "auto" sigue al sistema; sin tema, a la página', async () => {
      await open(`${server.url}/html`, { colorScheme: 'dark' });
      const card = page.locator('.ux-ui-card');
      await card.waitFor();
      const dark = 'rgb(26, 29, 34)';
      assert.equal(await styleOf(card, 'backgroundColor'), 'rgb(255, 255, 255)');
      await page.evaluate(() => (document.documentElement.style.colorScheme = 'dark'));
      assert.equal(await styleOf(card, 'backgroundColor'), dark);
      await page.evaluate(() => { document.documentElement.style.colorScheme = 'light'; ui.theme({ dark: 'auto' }); });
      assert.equal(await styleOf(card, 'backgroundColor'), dark);
      await page.emulateMedia({ colorScheme: 'light' });
      assert.equal(await styleOf(card, 'backgroundColor'), 'rgb(255, 255, 255)');
    });

    test('en un navegador sin light-dark() ni color-mix(): los dos modos, y todo se lee', async () => {
      const old = () => {
        const supports = CSS.supports.bind(CSS);
        CSS.supports = (...args) => !/light-dark|color-mix/.test(args.join()) && supports(...args);
      };
      await open(`${server.url}/html`, { colorScheme: 'dark' }, browser, old);
      const card = page.locator('.ux-ui-card');
      await card.waitFor();
      assert.doesNotMatch(await page.evaluate(() => [...document.querySelectorAll('style')].map((style) => style.textContent).filter((css) => css.includes('--u-bg')).join()), /light-dark|color-mix/);
      assert.equal(await styleOf(card, 'backgroundColor'), 'rgb(255, 255, 255)');
      await assertReadable(48);
      // El texto del color del tema es el suyo, no el de la página.
      const outline = button('primary outline');
      await page.waitForTimeout(200);
      assert.deepEqual([await styleOf(outline, 'color'), await styleOf(outline, 'borderTopColor')], ['rgb(14, 109, 101)', 'rgb(14, 109, 101)']);
      for (const dark of ['auto', true]) {
        await page.evaluate((dark) => { document.documentElement.style.colorScheme = 'dark'; ui.theme({ dark }); }, dark);
        assert.equal(await styleOf(card, 'backgroundColor'), 'rgb(26, 29, 34)');
        await page.waitForTimeout(200);
        await assertReadable(48);
      }
      await page.evaluate(() => ui.theme({ dark: false }));
      assert.equal(await styleOf(card, 'backgroundColor'), 'rgb(255, 255, 255)');
    });

    test('se ve igual con Tailwind o Bootstrap en la página, y no cambia lo suyo', async () => {
      const seen = async (css) => {
        await open(`${server.url}/html`);
        await page.addStyleTag({ content: css });
        await button('primary solid').waitFor();
        const found = await page.evaluate(() =>
          [...document.querySelectorAll('.ux-ui, .ux-ui-title, .ux-ui-text, .ux-ui-icon')].map((element) => {
            const style = getComputedStyle(element);
            const { width, height } = element.getBoundingClientRect();
            return ['color', 'backgroundColor', 'borderTopWidth', 'borderTopColor', 'borderTopLeftRadius', 'fontSize', 'fontWeight', 'paddingTop', 'paddingLeft', 'marginBottom', 'textDecorationLine'].map((name) => ((name === 'borderTopColor' && style.borderTopWidth === '0px') || (/^(color|fontSize)$/.test(name) && element.matches('input')) ? '' : style[name])).concat(element.matches('.ux-ui-button, .ux-ui-tag, .ux-ui-switch, svg') ? [width, height] : []);
          }),
        );
        const own = await page.locator('#mio').evaluate((element) => [getComputedStyle(element).backgroundColor, getComputedStyle(element).fontSize]);
        await context.close();
        return { found, own };
      };
      const plain = await seen(' ');
      assert.ok(plain.found.length > 60);
      for (const css of [TAILWIND, BOOTSTRAP]) assert.deepEqual((await seen(css)).found, plain.found);
    });

    test('con el dedo, 44 px; sin movimiento si se pide; de derecha a izquierda; con colores forzados', async (t) => {
      if (browserName !== 'firefox') {
        await open(`${server.url}/html`, { hasTouch: true, isMobile: true, viewport: { width: 390, height: 800 } });
        const { height } = await button('primary solid').boundingBox();
        assert.ok(height >= 44, `mide ${height}`);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
        await context.close();
      }
      const calm = await launchBrowser({ reducedMotion: true });
      t.after(() => calm.close());
      await open(`${server.url}/html`, { forcedColors: 'active', ...(browserName === 'firefox' ? {} : { reducedMotion: 'reduce' }) }, calm);
      const toggle = page.getByRole('switch');
      await toggle.waitFor();
      assert.deepEqual([await styleOf(button('primary solid'), 'transitionDuration'), await styleOf(toggle, 'transitionDuration')], ['0s', '0s']);
      if (browserName !== 'firefox') assert.notEqual(await styleOf(button('primary solid'), 'borderTopColor'), 'rgba(0, 0, 0, 0)');
      const sides = () => toggle.evaluate((element) => [getComputedStyle(element, '::before').left, getComputedStyle(element, '::before').right].map(parseFloat));
      const [left, right] = await sides();
      assert.ok(left < right);
      await page.evaluate(() => (document.documentElement.dir = 'rtl'));
      const [leftNow, rightNow] = await sides();
      assert.ok(leftNow > rightNow);
      const icon = button('primary solid').locator('svg');
      assert.ok((await icon.boundingBox()).x > (await button('primary solid').locator('span').boundingBox()).x);
      await button('primary solid').focus();
      await page.keyboard.press('Tab');
      assert.notEqual(await styleOf(page.locator(':focus'), 'outlineStyle'), 'none');
    });

    if (mode === 'publicada') {
      test('ya pintada: con su tema y sus dibujos en el HTML, y sigue con los mismos nodos', async () => {
        const html = fs.readFileSync(path.join(work, 'dist/html.html'), 'utf8');
        assert.match(html, /--ux-ui-primary:\s*#0f766e/);
        assert.match(html, /<svg class="ux-ui-icon"[^>]*><path /);
        await open(`${server.url}/html`, { javaScriptEnabled: false });
        assert.deepEqual([await styleOf(button('primary solid'), 'backgroundColor'), await styleOf(button('primary solid'), 'minHeight')], ['rgb(15, 118, 110)', '40px']);
        await context.close();
        context = await browser.newContext();
        page = await context.newPage();
        await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => (window.first = document.querySelector('.ux-ui-button'))));
        await page.goto(`${server.url}/html`);
        await page.waitForFunction(() => window.ui && !document.querySelector('[data-ux-prerender]'));
        assert.equal(await page.evaluate(() => first.isConnected && first === document.querySelector('.ux-ui-button')), true);
        assert.equal(await styleOf(button('primary solid'), 'backgroundColor'), 'rgb(15, 118, 110)');
      });
    }
  });
}

/** Lo que llega a la página de quien solo importa eso. */
async function bundle(code) {
  const { outputFiles } = await esbuild.build({ stdin: { contents: code, resolveDir: work }, bundle: true, minify: true, format: 'esm', write: false, legalComments: 'none', logLevel: 'silent' });
  return outputFiles[0].text;
}
const gzip = (text) => zlib.gzipSync(text, { level: 9 }).length;

test('solo llega lo que se importa', async () => {
  const [one, all, icon, none] = await Promise.all([
    bundle("export { Button } from '@uxdriven/ui';"),
    bundle("export { Alert, Button, Card, Switch, Tag } from '@uxdriven/ui';"),
    bundle("export { CartIcon } from '@uxdriven/ui/icons';"),
    bundle("import { Button } from '@uxdriven/ui'; import { CartIcon } from '@uxdriven/ui/icons';"),
  ]);
  assert.doesNotMatch(one, /ui-(card|tag|alert|switch)|ux-ui-theme/);
  assert.match(all, /ui-card/);
  assert.equal(none.trim(), '');
  assert.ok(gzip(one) < 3300 && gzip(all) < 5700 && gzip(icon) < 300, [one, all, icon].map(gzip).join(', '));
});

test('importarlo en Node no hace nada, y sus componentes son datos', async () => {
  const ui = await import(pathToFileURL(path.join(work, 'node_modules/@uxdriven/ui/index.js')).href);
  assert.deepEqual(Object.keys(ui).sort(), ['Alert', 'Button', 'Card', 'Switch', 'Tag', 'theme']);
  assert.equal(globalThis.UXDriven, undefined);
  ui.theme({ primary: '#123456' });
});

test('los iconos: con su nombre, sus alias y su licencia, y ninguno pierde nada al sanearse', async () => {
  const icons = await import(pathToFileURL(path.join(work, 'node_modules/@uxdriven/ui/icons.js')).href);
  assert.equal(icons.ShoppingCartIcon.name, 'shopping-cart');
  assert.deepEqual([icons.CartIcon, icons.CloseIcon, icons.EditIcon, icons.DeleteIcon].map(({ name }) => name), ['cart', 'close', 'edit', 'delete']);
  assert.deepEqual([icons.CartIcon.body, icons.CloseIcon.body, icons.EditIcon.body, icons.DeleteIcon.body], [icons.ShoppingCartIcon, icons.XIcon, icons.PencilIcon, icons.Trash2Icon].map(({ body }) => body));
  assert.equal(Object.keys(icons).length, iconModules().types.match(/export/g).length);
  assert.match(fs.readFileSync(path.join(UI, 'LICENCIAS-DE-TERCEROS.txt'), 'utf8'), /Lucide[\s\S]*ISC License[\s\S]*Cole Bemis/);
  const code = fs.readFileSync(path.join(UI, 'index.js'), 'utf8');
  for (const name of ['circle-check', 'triangle-alert', 'circle-alert', 'info', 'x']) assert.ok(code.includes(readIcons().get(name)), name);

  context = await browser.newContext();
  page = await context.newPage();
  await page.addScriptTag({ path: widget('ux-driven-viewer.dev.js') });
  const count = await page.evaluate((bodies) => {
    const viewer = document.body.appendChild(document.createElement('ux-driven-viewer'));
    viewer.screen = { template: `<div id="todos">${bodies.map((body) => `<svg viewBox="0 0 24 24">${body}</svg>`).join('')}</div>` };
    return new Promise((resolve) => setTimeout(() => resolve([...document.querySelectorAll('#todos svg')].map((svg) => svg.innerHTML.replace(/><\/\w+>/g, '/>'))), 500));
  }, [...new Set(Object.values(icons).map(({ body }) => body))]);
  assert.deepEqual(count, [...new Set(Object.values(icons).map(({ body }) => body))]);
  await context.close();
});

test('la muestra: cambiar opciones, el tema y copiar el código', async () => {
  const server = await startShowcase({ port: 0, log: () => {} });
  try {
    await open(server.url, browserName === 'chromium' ? { permissions: ['clipboard-read', 'clipboard-write'] } : {});
    const block = page.getByRole('region', { name: 'Button', exact: true });
    await block.getByLabel('Texto').fill("Pagar d'una");
    await block.getByLabel('Variante').selectOption('outline');
    await block.getByRole('switch', { name: 'Desactivado' }).click();
    const code = block.locator('pre');
    await code.getByText("variant: 'outline'").waitFor();
    assert.equal(await code.textContent(), "import { Button } from '@uxdriven/ui';\nimport { CartIcon } from '@uxdriven/ui/icons';\n\nButton({\n  text: 'Pagar d\\'una',\n  icon: CartIcon,\n  variant: 'outline',\n  disabled: true,\n  action: 'pay',\n})");
    assert.equal(await block.getByRole('button', { name: "Pagar d'una" }).isDisabled(), true);
    if (browserName === 'chromium') {
      await block.getByRole('button', { name: 'Copiar el código de Button' }).click();
      await block.getByRole('button', { name: 'Copiado' }).waitFor();
      assert.match(await page.evaluate(() => navigator.clipboard.readText()), /disabled: true/);
    }
    await button('Desde un servidor').click();
    await code.getByText('"type": "ui-button"').waitFor();
    assert.equal(JSON.parse(await code.textContent()).icon, 'cart');
    await button('Amarillo').click();
    await button('Oscuro').click();
    await page.waitForFunction(() => getComputedStyle(document.querySelector('.ux-ui-card')).backgroundColor === 'rgb(26, 29, 34)');
    await page.waitForTimeout(200);
    await assertReadable(10);
    assert.deepEqual(logs, []);
  } finally {
    await context.close();
    await server.close();
  }
});
