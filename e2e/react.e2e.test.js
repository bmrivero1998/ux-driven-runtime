/**
 * `@uxdriven/react`: componentes de React de verdad como piezas, con `npm start` y con lo publicado.
 * Con otra versión de React: REACT_FROM=/otro/proyecto/node_modules node --test e2e/react.e2e.test.js
 */
const { test, describe, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { launchBrowser } = require('../scripts/browser');
const { buildApp } = require('../scripts/lib/build-app');
const { startDevServer } = require('../scripts/lib/dev-server');
const { startPreview } = require('../scripts/lib/preview');
const { replaceText } = require('./typing');

const ROOT = path.resolve(__dirname, '..');
const REACT = process.env.REACT_FROM ?? path.join(ROOT, 'node_modules');

const FILES = {
  'index.html': `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>React</title><script src="/ux-driven-viewer.js" defer></script><script type="module" src="/index.js"></script></head><body><main id="app"></main></body></html>`,
  'index.js': `UXDriven.createApp({ onError: (error, { action }) => { (window.errors ??= []).push([action, error.message]); }, routes: { '/': () => import('./home.js'), '/otra': { template: '<h1>Otra</h1>' } } });`,
  'components.js': `
import { reactPiece } from '@uxdriven/react';
import { Component, createElement as h, useEffect, useLayoutEffect, useState } from 'react';

const log = (text) => (globalThis.log ??= []).push(text);

function Counter({ id, label, date, onChange }) {
  const [n, setN] = useState(0);
  useEffect(() => (log('+' + id), () => log('-' + id)), []);
  return h('p', { id: 'counter-' + id },
    h('button', { type: 'button', onClick: () => setN(n + 1) }, label + ' ' + n),
    h('button', { type: 'button', onClick: () => onChange(n, 'nada') }, 'Enviar ' + id),
    h('i', null, date));
}
reactPiece('counter', Counter);
reactPiece('plain', (props) => h('div', { id: 'plain', ...props, onChange: null }));

reactPiece('field', ({ name, onEvent }) => h('input', { name, 'aria-label': name, onChange: onEvent }), ({ options, props, send }) => {
  if (props.bad) throw new Error('mal en toProps');
  return { name: options.name, onEvent: send };
});

function Fragile({ bad }) {
  const [clicked, setClicked] = useState(false);
  if (bad || clicked) throw new Error(bad ? 'mal al pintar' : 'mal al pulsar');
  return h('button', { type: 'button', onClick: () => setClicked(true) }, 'Frágil');
}
reactPiece('fragile', Fragile);

// Se quitan solas, en el peor momento: mientras React termina de pintar.
reactPiece('fleeting', class Fleeting extends Component {
  componentDidMount() { this.props.onChange('ya'); }
  componentWillUnmount() { log('- fugaz'); }
  render() { return h('b', null, 'fugaz'); }
});
reactPiece('swap', class Swap extends Component {
  componentDidMount() { reactPiece('swap', () => h('b', { id: 'swapped' }, 'otra')); }
  componentWillUnmount() { log('- cambiada'); }
  render() { return h('b', null, 'una'); }
});
`,
  'home.js': `
import './components.js';
const { html } = UXDriven;
const counter = (id, props) => html\`<div data-key="\${id}" data-piece="counter" data-props="\${{ id, ...props }}" @change="got(\${id})"></div>\`;

export const data = { label: 'Uno', date: new Date(0), show: true, ids: ['a', 'b', 'c'], got: '', bad: false, badProps: false, fleeting: false, swap: false, saved: '', chosen: '' };
export const template = ({ label, date, show, ids, got, bad, badProps, fleeting, swap, saved, chosen }) => html\`
  <h1>Inicio</h1><output id="got">\${got}</output><output id="saved">\${saved}</output><output id="chosen">\${chosen}</output>
  \${show && counter('solo', { label, date })}
  <ul>\${ids.map((id) => html\`<li data-key="\${id}">\${counter(id, { label: 'Fila' })}</li>\`)}</ul>
  <div data-piece="fragile" data-props="\${{ bad }}"></div>
  \${fleeting && html\`<div data-piece="fleeting" @change="gone"></div>\`}
  \${swap && html\`<div data-piece="swap"></div>\`}
  <form @submit="save"><input name="nombre" aria-label="Nombre" required>
    <div data-piece="field" data-name="dentro" data-props="\${{ bad: badProps }}" @change="typed"></div><button>Guardar</button></form>
  <button type="button" @click="open">Abrir</button>\`;
export const actions = {
  load({ data }) { window.d = data; },
  got({ data, value }, id) { data.got = id + ':' + JSON.stringify(value); },
  typed({ data, value }) { data.got = value.type + ':' + value.target.value; },
  gone({ data, value }) { data.got = value; data.fleeting = false; },
  save({ data, values }) { data.saved = JSON.stringify(values); },
  async open({ data }) {
    data.chosen = await UXDriven.modal({ template: '<div data-piece="counter" data-props=\\'{ "id": "modal", "label": "Ventana" }\\' @change="choose"></div>', actions: { choose: ({ close, value }) => close('elegido ' + value) } });
  },
};
`,
};

let work, browser, context, page, logs;
before(async () => {
  assert.ok(fs.existsSync(path.join(ROOT, 'dist/react/package.json')), 'Falta dist/react: ejecuta `npm run build`.');
  work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ux-react-')));
  fs.mkdirSync(path.join(work, 'app'));
  fs.cpSync(path.join(ROOT, 'dist/react'), path.join(work, 'node_modules/@uxdriven/react'), { recursive: true });
  for (const name of ['react', 'react-dom']) fs.symlinkSync(path.join(REACT, name), path.join(work, 'node_modules', name), 'junction');
  fs.writeFileSync(path.join(work, 'package.json'), '{ "type": "module" }');
  for (const [name, content] of Object.entries(FILES)) fs.writeFileSync(path.join(work, 'app', name), content);
  browser = await launchBrowser();
});
after(async () => {
  await browser?.close();
  fs.rmSync(work, { recursive: true, force: true });
});

const widget = (name) => path.join(ROOT, 'dist/elements', name);
const options = () => ({ app: path.join(work, 'app'), out: path.join(work, 'dist'), port: 0, proxy: {}, log: () => {} });
const SERVERS = {
  dev: () => startDevServer({ ...options(), widget: widget('ux-driven-viewer.dev.js') }),
  async publicada() {
    const { warnings } = await buildApp({ ...options(), widget: widget('ux-driven-viewer.js') });
    assert.deepEqual(warnings, []);
    // Ya pintada, con el sitio de cada pieza vacío.
    assert.match(fs.readFileSync(path.join(work, 'dist/index.html'), 'utf8'), /<h1>Inicio<\/h1>[\s\S]*<div data-key="solo" data-piece="counter"[^>]*><\/div>/);
    return startPreview(options());
  },
};

for (const [mode, open] of Object.entries(SERVERS)) {
  describe(mode, () => {
    let server;
    before(async () => (server = await open()));
    after(() => server?.close());

    beforeEach(async () => {
      context = await browser.newContext();
      context.setDefaultTimeout(8000);
      page = await context.newPage();
      logs = [];
      page.on('pageerror', (error) => logs.push(String(error)));
      page.on('console', (message) => ['warning', 'error'].includes(message.type()) && logs.push(message.text()));
      await page.route('**/favicon.ico', (route) => route.fulfill({ status: 204 }));
      await page.goto(`${server.url}/`);
      await button('Uno 0').waitFor();
    });
    afterEach(() => context.close());

    const button = (name) => page.getByRole('button', { name, exact: true });
    const change = (code) => page.evaluate(code);
    const shows = (id, text) => page.locator(`#${id}`).getByText(text, { exact: true }).waitFor();
    const taken = () => page.evaluate(() => (window.log ?? []).splice(0).sort());

    test('los datos de un servidor no pueden traer HTML sin sanear', async () => {
      await page.evaluate(() => {
        const viewer = document.body.appendChild(document.createElement('ux-driven-viewer'));
        viewer.screen = { template: `<div data-piece="plain" data-props='{ "title": "sí", "dangerouslySetInnerHTML": { "__html": "<img id=malo>" } }'></div>` };
      });
      await page.locator('#plain[title="sí"]').waitFor({ state: 'attached' });
      assert.equal(await page.locator('#malo').count(), 0);
    });

    test('al cambiar los datos conserva su estado; `send` llega a la acción; al irse se desmonta', async () => {
      assert.deepEqual(await taken(), ['+a', '+b', '+c', '+solo']);
      await page.locator('#counter-solo i').getByText('1970-01-01T00:00:00.000Z').waitFor();
      await button('Uno 0').click();
      await button('Uno 1').click();
      await change(() => void (d.label = 'Dos'));
      await button('Dos 2').waitFor();
      await button('Enviar solo').click();
      await shows('got', 'solo:2');
      assert.deepEqual(await taken(), []);
      await change(() => void (d.show = false));
      await page.locator('#counter-solo').waitFor({ state: 'detached' });
      await page.waitForFunction(() => log.length > 0);
      assert.deepEqual(await taken(), ['-solo']);
      await page.evaluate(() => (history.pushState(null, '', '/otra'), dispatchEvent(new PopStateEvent('popstate'))));
      await page.getByRole('heading', { name: 'Otra' }).waitFor();
      await page.waitForFunction(() => log.length === 3);
      assert.deepEqual(await taken(), ['-a', '-b', '-c']);
      assert.deepEqual(logs, []);
    });

    test('en una lista con data-key, cada fila sigue con lo suyo', async () => {
      const rows = () => page.locator('li button:first-child').allTextContents();
      await page.locator('#counter-b button').first().click();
      await page.locator('#counter-c button').first().click();
      await page.locator('#counter-c button').first().click();
      await taken();
      await change(() => void (d.ids = ['c', 'nueva', 'b']));
      await page.locator('#counter-nueva').waitFor();
      assert.deepEqual(await rows(), ['Fila 2', 'Fila 0', 'Fila 1']);
      await page.waitForFunction(() => log.length === 2);
      assert.deepEqual(await taken(), ['+nueva', '-a']);
      await button('Enviar b').click();
      await shows('got', 'b:1');
      assert.deepEqual(logs, []);
    });

    test('un error al pintar llega a la app, lo demás sigue y el siguiente cambio empieza de nuevo', async () => {
      const errors = () => page.evaluate(() => (window.errors ?? []).splice(0));
      const failed = () => page.waitForFunction(() => window.errors?.length > 0);
      await change(() => void (d.bad = true));
      await failed();
      assert.deepEqual(await errors(), [['fragile', 'mal al pintar']]);
      await button('Uno 0').click();
      await button('Uno 1').waitFor();
      await change(() => void (d.bad = false));
      await button('Frágil').click();
      await failed();
      assert.deepEqual(await errors(), [['fragile', 'mal al pulsar']]);
      await change(() => void (d.badProps = true));
      await failed();
      assert.deepEqual(await errors(), [['field', 'mal en toProps']]);
      await button('Uno 1').click();
      await button('Uno 2').waitFor();
    });

    test('una que se quita a sí misma mientras se pinta no hace protestar a React', async () => {
      await change(() => void (d.fleeting = true));
      await shows('got', 'ya');
      await page.waitForFunction(() => log.includes('- fugaz'));
      await change(() => void (d.swap = true));
      await page.locator('#swapped').waitFor();
      await page.waitForFunction(() => log.includes('- cambiada'));
      assert.equal(await page.locator('[data-piece=swap] b').count(), 1);
      assert.deepEqual(logs.filter((text) => !/se registró dos veces/.test(text)), []);
    });

    test('dentro de un <form @submit>, y en una ventana', async () => {
      await replaceText(page.getByLabel('dentro'), 'x'); // con `fill`, Firefox no avisa a React
      await shows('got', 'change:x');
      await page.getByLabel('Nombre').fill('Ana');
      await button('Guardar').click();
      await page.waitForFunction(() => document.querySelector('#saved').textContent);
      assert.equal(JSON.parse(await page.locator('#saved').textContent()).nombre, 'Ana');
      assert.equal(await page.getByLabel('dentro').inputValue(), 'x');

      await button('Abrir').click();
      await button('Ventana 0').click();
      await button('Ventana 1').waitFor();
      await button('Enviar modal').click();
      await shows('chosen', 'elegido 1');
      await page.waitForFunction(() => log.includes('-modal'));
      assert.deepEqual(logs, []);
    });
  });
}

test('importarlo en Node no hace nada: las pruebas de lógica funcionan', async () => {
  const names = [];
  globalThis.UXDriven = { piece: (name) => names.push(name) };
  try {
    await import(require('node:url').pathToFileURL(path.join(work, 'app/components.js')).href);
  } finally {
    delete globalThis.UXDriven;
  }
  assert.deepEqual(names, ['counter', 'plain', 'field', 'fragile', 'fleeting', 'swap']);
});
