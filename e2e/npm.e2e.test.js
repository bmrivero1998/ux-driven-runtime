/**
 * Librerías de npm en una app: `import x from 'x'` y `@import 'x/css'` funcionan igual con `dev`, `build` y `preview`.
 * Las librerías son de mentira y pequeñas, con las formas que tienen las de verdad.
 */
const { test, describe, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { launchBrowser } = require('../scripts/browser');
const { buildApp } = require('../scripts/lib/build-app');
const { startDevServer } = require('../scripts/lib/dev-server');
const { findImports } = require('../scripts/lib/npm');
const { startPreview } = require('../scripts/lib/preview');

const ROOT = path.resolve(__dirname, '..');
const WIDGET = path.join(ROOT, 'dist/elements/ux-driven-viewer.js');
let temporary, browser, context, page, requested;
const servers = [];

before(async () => {
  temporary = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ux-npm-')));
  browser = await launchBrowser();
});
after(async () => {
  await browser?.close();
  fs.rmSync(temporary, { recursive: true, force: true });
});
beforeEach(async () => {
  context = await browser.newContext();
  context.setDefaultTimeout(8000);
  page = await context.newPage();
  requested = [];
  page.on('request', (request) => requested.push(request.url()));
});
afterEach(async () => {
  await context.close();
  await Promise.all(servers.splice(0).map((server) => server.close()));
});

const json = JSON.stringify;
const LIBRARIES = {
  // Dos librerías que comparten otra.
  'compartida/package.json': json({ name: 'compartida', version: '1.0.0', type: 'module', exports: './index.js' }),
  'compartida/index.js': `export const usos = [];`,
  'uno/package.json': json({ name: 'uno', version: '1.0.0', type: 'module', sideEffects: false, exports: { '.': './index.js', './extra': './extra.js' } }),
  'uno/index.js': `import { usos } from 'compartida'; export default (quien) => usos.push(quien); export const sinUsar = () => 'NADIE_USA_ESTO';`,
  'uno/extra.js': `export { usos } from 'compartida';`,
  // Con ámbito, condiciones y NODE_ENV.
  '@casa/dos/package.json': json({ name: '@casa/dos', version: '1.0.0', exports: { '.': { development: './dev.mjs', production: './prod.mjs' } } }),
  '@casa/dos/dev.mjs': `import { usos } from 'compartida'; export const dos = () => usos.push('dos'); export const modo = 'development ' + process.env.NODE_ENV;`,
  '@casa/dos/prod.mjs': `import { usos } from 'compartida'; export const dos = () => usos.push('dos'); export const modo = 'production ' + process.env.NODE_ENV;`,
  // CommonJS, como React: elige su archivo al ejecutarse y pide algo de Node solo si lo hay.
  'viejo/package.json': json({ name: 'viejo', version: '1.0.0' }),
  'viejo/index.js': `if (process.env.NODE_ENV === 'production') module.exports = require('./cjs/prod.js'); else module.exports = require('./cjs/dev.js');`,
  'viejo/cjs/dev.js': `exports.sumar = (a, b) => a + b; exports['rest' + 'ar'] = (a, b) => a - b; exports.version = '1'; exports.leer = () => require('fs');`,
  'viejo/cjs/prod.js': `exports.sumar = (a, b) => a + b; exports['rest' + 'ar'] = (a, b) => a - b; exports.version = '1'; exports.leer = () => require('fs');`,
  // Solo la usa una pantalla.
  'grafica/package.json': json({ name: 'grafica', version: '1.0.0', main: 'index.js' }),
  'grafica/index.js': `module.exports = { pintar: (n) => 'SOLO_LA_PEREZOSA ' + n };`,
  // Su CSS, con otro dentro y una fuente.
  'estilos/package.json': json({ name: 'estilos', version: '1.0.0', exports: { './css': { style: './css/todo.css', default: './nada.js' }, './nada': './nada.js' } }),
  'estilos/nada.js': '',
  'estilos/css/todo.css': `@import './base.css'; @font-face { font-family: propia; src: url(../fuentes/propia.woff2?v=1) format('woff2') } .caja { color: rgb(1, 2, 3); font-family: propia }`,
  'estilos/css/base.css': `.caja { border-top: 3px solid rgb(4, 5, 6) }`,
  'estilos/fuentes/propia.woff2': 'fuente',
  'normaliza.css/package.json': json({ name: 'normaliza.css', version: '1.0.0', style: 'n.css', main: 'n.js' }),
  'normaliza.css/n.css': `.caja { padding-left: 7px }`,
  'normaliza.css/n.js': '',
  // También está en el importmap, que gana.
  'mapeada/package.json': json({ name: 'mapeada', version: '1.0.0' }),
  'mapeada/index.js': `module.exports = 'de npm';`,
};

const APP = {
  'package.json': json({ type: 'module' }),
  'package-lock.json': '{}',
  'app/index.html': `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>App</title>
<script type="importmap">{ "imports": { "mapeada": "/vendor/mapeada.js" } }</script>
<link rel="stylesheet" href="/styles.css">
<script src="/ux-driven-viewer.js" defer></script>
<script type="module">import { version } from 'viejo'; window.version = version;</script>
<script type="module" src="/index.js"></script></head><body><main id="app"></main></body></html>`,
  'app/vendor/mapeada.js': `export default 'del importmap';`,
  'app/styles.css': `@import 'estilos/css';\n@import url(normaliza.css);\n@import 'propio.css';\nh1 { color: red }`,
  'app/propio.css': `.caja { margin-left: 9px }`,
  'app/index.js': `UXDriven.createApp({ routes: { '/': () => import('./inicio.js'), '/perezosa': () => import('./perezosa.js') } });`,
  'app/inicio.js': `/* ñ */ import uno from 'uno'; import { usos } from "uno/extra"; // import nada from 'nada'
import { dos, modo } from '@casa/dos';
import viejo, { sumar, restar as quitar } from 'viejo';
import * as todo from 'viejo';
import mapeada from 'mapeada';
uno('uno'); dos();
export const data = { texto: [usos.join('+'), sumar(1, 2), quitar(5, 1), viejo.sumar(2, 3), todo.sumar(3, 3), mapeada].join(' '), modo, tarde: '' };
export const template = \`<h1>Inicio</h1><p id="texto">{{ texto }}</p><p id="modo">{{ modo }}</p><p class="caja">import x from 'uno'</p>
  <button type="button" @click="tarde">Tarde</button><p id="tarde">{{ tarde }}</p><a href="/perezosa">Perezosa</a>\`;
export const actions = { async tarde({ data }) {
  const { default: otra } = await import('uno');
  const { usos } = await import('uno/extra');
  otra('tarde');
  let leido; try { sumar && viejo.leer(); } catch (error) { leido = error.message; }
  data.tarde = usos.join('+') + ' ' + leido;
} };`,
  'app/perezosa.js': `import { pintar } from 'grafica';\nexport const template = '<h1>Perezosa</h1><p id="texto">' + pintar(1) + '</p>';`,
};

function project(changes = {}) {
  const folder = fs.mkdtempSync(path.join(temporary, 'p-'));
  const files = { ...APP, ...Object.fromEntries(Object.entries(LIBRARIES).map(([name, content]) => [`node_modules/${name}`, content])), ...changes };
  for (const [name, content] of Object.entries(files)) if (content !== null) write(path.join(folder, name), content);
  return folder;
}
function write(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

const options = (folder) => ({ app: path.join(folder, 'app'), out: path.join(folder, 'dist'), widget: WIDGET, port: 0, proxy: {}, log: () => {} });
async function dev(folder) {
  const server = await startDevServer(options(folder));
  servers.push(server);
  return server;
}
async function publish(folder, more) {
  const result = await buildApp({ ...options(folder), ...more });
  const server = await startPreview(options(folder));
  servers.push(server);
  const read = (name) => fs.readFileSync(path.join(folder, 'dist', name), 'utf8');
  return { ...result, ...server, read };
}
const textOf = (selector) => page.locator(selector).textContent();
const panel = () => page.locator('ux-dev-errors section');
/** Calla la consola: estas pruebas provocan errores. */
async function quiet(run) {
  const { error } = console;
  console.error = () => {};
  try {
    return await run();
  } finally {
    console.error = error;
  }
}

for (const [name, open, mode] of [['dev', dev, 'development'], ['build y preview', publish, 'production'], ['build en una carpeta', (folder) => publish(folder, { base: '/una/carpeta' }), 'production']]) {
  test(`${name}: ESM, CommonJS, subrutas, condiciones, dependencias compartidas y CSS`, async () => {
    const { url } = await open(project());
    const errors = [];
    // Firefox dice que `propia.woff2` no es una fuente, y es verdad.
    page.on('pageerror', ({ message }) => /propia.*woff2/.test(message) || errors.push(message));
    await page.goto(`${url}/`);
    await page.getByRole('heading', { name: 'Inicio' }).waitFor();
    assert.equal(await textOf('#texto'), 'uno+dos 3 4 5 6 del importmap');
    assert.equal(await textOf('#modo'), `${mode} ${mode}`);
    assert.equal(await textOf('.caja'), "import x from 'uno'", 'un texto no es un import');
    assert.equal(await page.evaluate(() => window.version), '1');

    const css = await page.locator('.caja').evaluate((element) => {
      const { color, borderTopWidth, paddingLeft, marginLeft } = getComputedStyle(element);
      return [color, borderTopWidth, paddingLeft, marginLeft].join(' ');
    });
    assert.equal(css, 'rgb(1, 2, 3) 3px 7px 9px');
    const font = requested.find((asked) => asked.includes('.woff2'));
    assert.equal(await (await fetch(font)).text(), 'fuente');

    await page.getByRole('button', { name: 'Tarde' }).click();
    await page.getByText('uno+dos+tarde "fs" es de Node: no existe en el navegador.').waitFor();

    // Lo de una pantalla no lo descargan las demás.
    const bodies = async () => (await Promise.all([...new Set(requested)].filter((asked) => asked.startsWith(url) && !asked.includes('__reload')).map(async (asked) => (await fetch(asked)).text()))).join('\n');
    assert.ok(!(await bodies()).includes('SOLO_LA_PEREZOSA'));
    await page.getByRole('link', { name: 'Perezosa' }).click();
    await page.getByText('SOLO_LA_PEREZOSA 1').waitFor();
    assert.deepEqual(errors, []);
  });
}

// Como `page-flip`: sus nombres no se pueden saber sin ejecutarlo.
const UMD = `!function (t, e) { 'object' == typeof exports && 'undefined' != typeof module ? e(exports) : e(t.Libro = {}) }(this, function (t) { t.PageFlip = 'umd'; Object.defineProperty(t, '__esModule', { value: true }) });`;
const CJS = {
  'umd/index.js': UMD,
  'babel/index.js': `Object.defineProperty(exports, '__esModule', { value: true }); exports.default = 'propio'; exports.PageFlip = 'babel';`,
  'funcion/index.js': `module.exports = () => 'llamada'; module.exports.PageFlip = 'funcion';`,
  // Una de ESM que descarga otra de CommonJS.
  'puente/index.mjs': `export const traer = async () => (await import('umd')).PageFlip;`,
};
const cjsProject = (type) => {
  const names = ['umd', 'babel', 'funcion'];
  const forms = names.map((name, i) => `
    const { PageFlip } = await import('${name}');
    const m${i} = await import('${name}');
    const real${i} = m${i}.default;
    got.${name} = [PageFlip, m${i}.PageFlip, await import('${name}').then(({ PageFlip }) => PageFlip), await import('${name}').then((m) => m.PageFlip), a${i}, s${i}.PageFlip, typeof real${i} === 'function' ? real${i}() : real${i}.PageFlip ?? real${i}, real${i} === (d${i} ?? real${i})];`.replace('const { PageFlip }', '{ const { PageFlip }') + ' }');
  return project({
    'package.json': json({ type }),
    ...Object.fromEntries(Object.entries(CJS).map(([name, code]) => [`node_modules/${name}`, code])),
    ...Object.fromEntries(Object.keys(CJS).map((name) => [`node_modules/${name.split('/')[0]}/package.json`, json({ name: name.split('/')[0], main: name.split('/')[1] })])),
    'app/index.js': `${names.map((name, i) => `import d${i}, { PageFlip as a${i} } from '${name}'; import * as s${i} from '${name}';`).join('\n')}
import { traer } from 'puente';
window.result = (async () => { const got = {};${forms.join('')}
  got.puente = await traer();
  return got;
})();`,
  });
};
for (const [name, open] of [['dev', dev], ['build', publish]]) {
  for (const type of ['module', 'commonjs']) {
    test(`${name}, con "type": "${type}": un import() de CommonJS da los mismos nombres que un import`, async () => {
      const { url } = await open(cjsProject(type));
      await page.goto(url);
      const all = (value, real) => [value, value, value, value, value, value, real, true];
      assert.deepEqual(await page.evaluate(() => window.result), {
        umd: all('umd', 'umd'),
        babel: all('babel', 'propio'),
        funcion: all('funcion', 'llamada'),
        puente: 'umd',
      });
    });
  }
}

describe('build', () => {
  test('quita lo que no se usa y pinta en el HTML las pantallas con librerías', async () => {
    // `await import('uno')` la necesita entera.
    const { files, warnings, read } = await publish(project({ 'app/inicio.js': APP['app/inicio.js'].replace("await import('uno')", '{}') }));
    const code = files.filter((name) => /immutable\/.*\.js$/.test(name)).map(read).join('\n');
    assert.ok(!code.includes('NADIE_USA_ESTO'));
    assert.match(read('index.html'), /uno\+dos 3 4 5 6 del importmap/);
    assert.match(read('perezosa.html'), /SOLO_LA_PEREZOSA 1/);
    assert.deepEqual(warnings, []);
  });

  test('una librería que necesita el navegador solo deja esa pantalla sin pintar', async () => {
    const { warnings, read } = await publish(project({ 'node_modules/grafica/index.js': `const ancho = window.innerWidth; module.exports = { pintar: () => 'SOLO_LA_PEREZOSA 1' };` }));
    assert.match(read('index.html'), /uno\+dos/);
    assert.match(warnings.join(), /"\/perezosa" no se escribe en el HTML: su código necesita el navegador/);
  });

  test('avisa de un worker con librerías y de una librería que importa su CSS', async () => {
    const folder = project({
      'app/trabajo.js': `import 'uno';`,
      'app/perezosa.js': `import 'con-css'; new URL('./trabajo.js', import.meta.url); export const template = '<h1>Perezosa</h1>';`,
      'node_modules/con-css/package.json': json({ name: 'con-css', main: 'index.js' }),
      'node_modules/con-css/index.js': `require('./suyo.css');`,
      'node_modules/con-css/suyo.css': `a { color: red }`,
    });
    const { warnings, files } = await publish(folder);
    assert.match(warnings.join('\n'), /trabajo\.js se publica sin empaquetar, y ahí no se puede importar "uno"/);
    assert.match(warnings.join('\n'), /"con-css" usa la hoja de estilos "\.\/suyo\.css": añádela con @import/);
    assert.equal(files.filter((name) => /immutable\/.*\.css$/.test(name)).length, 1);
  });

  test('cada error dice qué hacer', async () => {
    const fails = async (code, message, changes) => assert.rejects(buildApp(options(project({ 'app/perezosa.js': code, ...changes }))), (error) => (assert.match(error.message, message), true));
    await fails(`\nimport Swiper from 'swiper';`, /^perezosa\.js:2:20 {2}Falta "swiper"\. Instálala con: npm install swiper$/m);
    await fails(`import '@casa/tres/x';`, /Falta "@casa\/tres"\. Instálala con: npm install @casa\/tres$/m);
    await fails(`import fs from 'fs';`, /"fs" es de Node: no existe en el navegador\./);
    await fails(`import fs from 'node:fs/promises';`, /"node:fs\/promises" es de Node/);
    await fails(`import 'uno/nada';`, /El paquete "uno" está instalado, pero no tiene "uno\/nada"/);
    await fails(`import 'estilos/css';`, /"estilos\/css" es una hoja de estilos\. Ponla en un \.css de la app: @import 'estilos\/css';/, { 'node_modules/estilos/package.json': json({ name: 'estilos', exports: { './css': { style: './css/todo.css' } } }) });
    await fails(`import 'estilos/css/base.css';`, /es una hoja de estilos/, { 'node_modules/estilos/package.json': json({ name: 'estilos' }) });
    await fails(`import 'inicio.js';`, /"inicio\.js" es un archivo de la app: escribe "\.\/inicio\.js"/);
    await fails(`import { store } from '@uxdriven/runtime';`, /El framework no se importa/);
    await fails(`import { html } from '@uxdriven/engine/authoring';`, /El framework no se importa/);
    await fails(`import '@uxdriven/core';`, /El framework no se importa/);
    await fails(`import 'servidor';`, /node_modules\/servidor\/index\.mjs:1:\d+ {2}"fs" es de Node/, {
      'node_modules/servidor/package.json': json({ name: 'servidor', main: 'index.mjs' }),
      'node_modules/servidor/index.mjs': `import 'fs';`,
    });
    await fails('', /styles\.css:1:9 {2}Falta "estilo"\. Instálala con: npm install estilo/, { 'app/styles.css': `@import 'estilo/css';` });
    await fails('', /No existe el archivo "otro\.css"\. Si es de una librería, instálala con: npm install otro\.css/, { 'app/styles.css': `@import 'otro.css';` });
    await fails('', /"uno" no dice cuál es su hoja de estilos/, { 'app/styles.css': `@import 'uno';` });
  });
});

describe('dev', () => {
  test('sirve los paquetes que se usan, y ningún archivo de node_modules', async () => {
    const { url } = await dev(project());
    const get = async (name) => {
      const response = await fetch(url + name, { headers: { accept: '*/*' } });
      return { status: response.status, text: await response.text() };
    };
    const { text } = await get('/inicio.js');
    const [bundle] = /\/__npm\/[^"]+/.exec(text);
    assert.equal((await get(bundle)).status, 200);
    // Cada línea sigue en su sitio, y lo que no es un import no cambia.
    const source = APP['app/inicio.js'].replace(/(from |import\()(["'])(uno|uno\/extra|@casa\/dos|viejo)\2(?!<)/g, '$1§');
    assert.equal(text.replace(/"\/__npm\/[^"]+"/g, '§'), source);
    assert.match(text, /\/\/ import nada from 'nada'/);
    for (const name of ['/node_modules/uno/index.js', '/__npm/../node_modules/uno/index.js', '/__npm/uno/index.js', `${path.posix.dirname(bundle)}/..%2f..%2fpackage.json`, '/__npm/', '/__npm/uno/package.json']) {
      assert.equal((await get(name)).status, 404, name);
    }
  });

  test('sin librerías, el código se sirve tal cual y no se empaqueta nada', async () => {
    const code = `UXDriven.createApp({ template: "<h1>Hola</h1><p>import x from 'uno'</p>" });`;
    const { url } = await dev(project({ 'app/index.html': '<script src="/ux-driven-viewer.js"></script><script type="module" src="/index.js"></script><main id="app"></main>', 'app/index.js': code }));
    assert.equal(await (await fetch(`${url}/index.js`)).text(), code);
    await page.goto(url);
    await page.getByRole('heading', { name: 'Hola' }).waitFor();
    assert.ok(!requested.some((asked) => asked.includes('__npm')));
  });

  test('lo que falta se ve en la página, y al instalarlo se recarga; también con otra versión', async () => {
    const folder = project({ 'app/perezosa.js': `import { nueva } from 'nueva';\nexport const template = '<h1>Perezosa</h1><p id="texto">' + nueva + '</p>';` });
    const install = (version) => {
      write(path.join(folder, 'node_modules/nueva/package.json'), json({ name: 'nueva', version, main: `v${version}.js` }));
      write(path.join(folder, `node_modules/nueva/v${version}.js`), `exports.nueva = 'versión ${version}';`);
      write(path.join(folder, 'package-lock.json'), json({ version }));
    };
    await quiet(async () => {
      const { url } = await dev(folder);
      await page.goto(`${url}/perezosa`);
      await panel().getByText('Falta "nueva". Instálala con: npm install nueva').waitFor();
      assert.equal(await panel().getByRole('link').textContent(), 'perezosa.js:1:23');
      install('1');
      await page.getByText('versión 1').waitFor();
      fs.rmSync(path.join(folder, 'node_modules/nueva/v1.js'));
      install('22');
      await page.getByText('versión 22').waitFor();
    });
  });

  test('un import nuevo, y uno que solo se conoce al pedirlo', async () => {
    const folder = project();
    const { url } = await dev(folder);
    await page.goto(`${url}/perezosa`);
    await page.getByText('SOLO_LA_PEREZOSA 1').waitFor();
    write(path.join(folder, 'app/perezosa.js'), `import 'grafica'; import uno from 'uno'; import { usos } from 'uno/extra'; import { restar, version } from 'viejo';\nuno('x');\nexport const template = '<p id="nuevo">' + [usos, restar(9, 1), version] + '</p>';`);
    await page.getByText('x,8,1').waitFor();

    write(path.join(folder, 'app/raro/uno.js'), `import { rara } from 'rara'; document.title = rara;`);
    for (const [name, content] of [['package.json', json({ name: 'rara', type: 'module', exports: './i.js' })], ['i.js', `export const rara = 'cargada';`]]) write(path.join(folder, 'node_modules/rara', name), content);
    write(path.join(folder, 'app/perezosa.js'), `const ruta = ['', 'raro', 'uno.js'].join('/');\nexport const template = '<h1>Variable</h1>';\nimport(ruta);`);
    await page.getByText('Variable').waitFor();
    await page.waitForFunction(() => document.title === 'cargada');
  });

  test('una librería que no se puede empaquetar lo dice, y al quitarla desaparece', async () => {
    const folder = project({
      'node_modules/servidor/package.json': json({ name: 'servidor', type: 'module', exports: './index.js' }),
      'node_modules/servidor/index.js': `import fs from 'fs'; export default fs;`,
      'app/perezosa.js': `import 'servidor';`,
    });
    await quiet(async () => {
      const { url } = await dev(folder);
      await page.goto(`${url}/perezosa`);
      await panel().getByText('"fs" es de Node: no existe en el navegador.').waitFor();
      write(path.join(folder, 'app/perezosa.js'), APP['app/perezosa.js']);
      await page.getByText('SOLO_LA_PEREZOSA 1').waitFor();
      await panel().waitFor({ state: 'detached' });
    });
  });

  test('un error en la app, con librerías, sigue señalando su línea', async () => {
    const { url } = await dev(project({ 'app/perezosa.js': `import { pintar } from 'grafica';\npintar(1);\nthrow new Error('aquí');` }));
    await page.goto(`${url}/perezosa`);
    await panel().getByRole('link', { name: /^perezosa\.js:3:/ }).waitFor();
  });
});

test('findImports: dónde está cada nombre', async () => {
  const at = async (code, options) => (await findImports(code, options)).map(({ asked, start, end }) => [asked, code.slice(start, end)]);
  assert.deepEqual(await at("/* ñ🙂 */ import a from 'a';\r\nconst t = `import b from 'b'`; const r = /import 'c'/; import(`d`); export * from \"@e/f\"; import './g.js'; import('https://h.dev/i.js')"), [['a', "'a'"], ['d', '`d`'], ['@e/f', '"@e/f"']]);
  assert.deepEqual(await at(`@import "a/css"; @import url(b/css) screen; @import url('c'); @import './d.css'; @import url(https://e.dev/f.css); a { background: url(g.png) }`, { css: true }), [['a/css', '"a/css"'], ['b/css', 'url(b/css)'], ['c', "'c'"]]);
  assert.deepEqual(await at(`import 'a'; const x = {`), [], 'con un error de sintaxis, nada');
});
