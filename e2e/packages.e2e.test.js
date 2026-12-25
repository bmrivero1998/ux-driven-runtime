/**
 * Pruebas e2e de los paquetes de npm: se empaquetan como al publicar y se usan
 * desde fuera del repositorio, en una carpeta con espacios. Sin red: esbuild,
 * rxjs y dompurify son los de este repositorio.
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { execFile, spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { promisify } = require('util');
const { launchBrowser } = require('../scripts/browser');
const root = require('../package.json');

const ROOT = path.resolve(__dirname, '..');
const NAMES = ['core', 'engine', 'runtime', 'react', 'ui', 'create'];
const isWindows = process.platform === 'win32';
const modules = (...parts) => path.join(ROOT, 'node_modules', ...parts);
let temporary, tarballs, work, env, browser;
const running = new Set();

/** Ejecuta un comando y devuelve `{ code, output }`, también si falla. */
const exec = (command, args, cwd, extraEnv = {}) =>
  promisify(execFile)(command, args, { cwd, env: { ...env, ...extraEnv }, shell: isWindows && command === 'npm' }).then(
    ({ stdout, stderr }) => ({ code: 0, output: stdout + stderr }),
    (error) => ({ code: error.code, output: `${error.stdout}${error.stderr}` }),
  );
async function npm(args, cwd) {
  const { code, output } = await exec('npm', args, cwd);
  assert.equal(code, 0, `npm ${args.join(' ')}\n${output}`);
  return output;
}
const filesOf = (folder) =>
  fs.readdirSync(folder, { recursive: true }).map((name) => name.replaceAll('\\', '/')).filter((name) => fs.statSync(path.join(folder, name)).isFile()).sort();

function edit(file, from, to) {
  const text = fs.readFileSync(file, 'utf8');
  assert.ok(text.includes(from), `${file} no contiene ${from}`);
  fs.writeFileSync(file, text.replace(from, to));
}

/** Arranca `npm <args>` en `cwd` y espera a que diga su dirección. */
function start(args, cwd) {
  const child = spawn('npm', args, { cwd, env, shell: isWindows, detached: !isWindows });
  const stop = () => {
    if (!running.delete(stop)) return;
    if (isWindows) child.kill();
    else process.kill(-child.pid); // npm y el proceso que abre
  };
  running.add(stop);
  let output = '';
  return new Promise((resolve, reject) => {
    const read = (chunk) => {
      output += chunk;
      const url = /https?:\/\/localhost:\d+\S*/.exec(output)?.[0];
      if (url) resolve({ url, stop });
    };
    child.stdout.on('data', read);
    child.stderr.on('data', read);
    child.on('exit', (code) => (running.delete(stop), reject(new Error(`Terminó con ${code}: ${output}`))));
  });
}

/** Lo que haría `npm create @uxdriven`, desde el paquete sin publicar. */
const create = (args, cwd = work) => exec('npm', ['exec', '--yes', '--offline', `--package=file:${tarballs.create}`, '--', 'create-uxdriven', ...args], cwd);

/** Pone en el proyecto el paquete sin publicar, y como esbuild uno que usa el de este repositorio. */
async function install(project) {
  const file = path.join(project, 'package.json');
  const manifest = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(manifest.devDependencies['@uxdriven/runtime'], `^${root.version}`);
  manifest.devDependencies['@uxdriven/runtime'] = `file:${tarballs.runtime}`;
  manifest.overrides = { esbuild: `file:${path.join(temporary, 'esbuild')}` };
  fs.writeFileSync(file, JSON.stringify(manifest));
  await npm(['install', '--offline', '--no-audit', '--no-fund'], project);
}

before(async () => {
  for (const name of NAMES) assert.ok(fs.existsSync(path.join(ROOT, 'dist', name, 'package.json')), `Falta dist/${name}: ejecuta \`npm run build\`.`);
  temporary = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ux-paquetes-')));
  work = path.join(temporary, 'mis proyectos');
  fs.mkdirSync(work);
  // Una caché vacía: lo que necesite la red, falla. Y sin lo que haya puesto un `npm run test:e2e`.
  env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(npm_|PORT$|HOST$|BASE$|INIT_CWD$|NODE_TEST_CONTEXT$)/i.test(name)));
  Object.assign(env, { npm_config_cache: path.join(temporary, 'cache'), npm_config_update_notifier: 'false' });

  await npm(['pack', ...NAMES.map((name) => `./dist/${name}`), '--pack-destination', temporary], ROOT);
  tarballs = Object.fromEntries(NAMES.map((name) => [name, path.join(temporary, `uxdriven-${name}-${root.version}.tgz`)]));

  const stub = path.join(temporary, 'esbuild');
  fs.mkdirSync(stub);
  fs.writeFileSync(path.join(stub, 'package.json'), JSON.stringify({ name: 'esbuild', version: require(modules('esbuild/package.json')).version }));
  fs.writeFileSync(path.join(stub, 'index.js'), `module.exports = require(${JSON.stringify(modules('esbuild'))});`);
  browser = await launchBrowser();
});
after(async () => {
  await browser?.close();
  running.forEach((stop) => stop());
  fs.rmSync(temporary, { recursive: true, force: true, maxRetries: 5 });
});

/** Una página que falla si hay algún error sin capturar. */
async function open(url) {
  const context = await browser.newContext();
  context.setDefaultTimeout(8000);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(url);
  return { page, heading: (name) => page.getByRole('heading', { level: 1, name }).waitFor(), close: async () => (await context.close(), assert.deepEqual(errors, [])) };
}

test('cada paquete lleva lo que debe, con sus datos, y nada del repositorio', async () => {
  const contents = {};
  for (const name of NAMES) {
    const folder = path.join(temporary, 'contenido', name);
    fs.mkdirSync(folder, { recursive: true });
    await exec('tar', ['-xzf', tarballs[name], '-C', folder]);
    contents[name] = filesOf(path.join(folder, 'package'));

    const manifest = JSON.parse(fs.readFileSync(path.join(folder, 'package/package.json'), 'utf8'));
    assert.equal(manifest.name, `@uxdriven/${name}`);
    assert.equal(manifest.version, root.version);
    assert.equal(manifest.license, 'MIT');
    assert.deepEqual(manifest.repository, { type: 'git', url: 'git+https://github.com/bmrivero1998/ux-driven-runtime.git', directory: `projects/${name}` });
    assert.deepEqual(manifest.publishConfig, { access: 'public' });
    assert.deepEqual(manifest.engines, { node: '>=20' });
    assert.equal(manifest.private, undefined);

    for (const file of contents[name]) {
      const text = fs.readFileSync(path.join(folder, 'package', file), 'utf8');
      const where = `${name}/${file}`;
      assert.ok(!text.includes(ROOT) && !text.includes(os.homedir()), `${where} tiene una ruta de este equipo`);
      assert.ok(!text.includes('workspace:'), `${where} tiene una versión sin poner`);
      // En Windows, algunas versiones de Node se cierran o no hacen nada con ellas si la ruta tiene acentos.
      if (/\.m?js$/.test(file) && !/^ux-driven-viewer(\.dev)?\.js$/.test(file)) assert.doesNotMatch(text, /\b(cp|rm)Sync\(/, where);
      if (file.endsWith('.md')) assert.ok(!/\]\(\.{1,2}\//.test(text), `${where} tiene un enlace relativo`);
      const emails = (text.match(/[\w.+-]+@[\w-]+\.[a-z]{2,}\b/gi) ?? []).filter((email) => !email.endsWith('@ejemplo.com'));
      assert.deepEqual(emails, [], where);
    }
  }
  const basic = ['LICENSE', 'README.md', 'package.json'];
  const withoutTypes = (name) => contents[name].filter((file) => !file.startsWith('types/'));
  assert.deepEqual(withoutTypes('core'), [...basic, 'index.js'].sort());
  assert.deepEqual(withoutTypes('engine'), [...basic, 'authoring.js', 'en.js', 'index.js'].sort());
  assert.deepEqual(contents.react, [...basic, 'index.js', 'types/public-api.d.ts'].sort());
  assert.deepEqual(withoutTypes('ui'), [...basic, 'LICENCIAS-DE-TERCEROS.txt', 'icons.js', 'index.js'].sort());
  for (const name of ['core', 'engine', 'ui']) assert.ok(contents[name].filter((file) => file.startsWith('types/')).every((file) => file.endsWith('.d.ts')));
  const lib = fs.readdirSync(path.join(ROOT, 'scripts/lib')).map((file) => `lib/${file}`);
  assert.deepEqual(withoutTypes('runtime'), [...basic, ...lib, 'LICENCIAS-DE-TERCEROS.txt', 'bin/uxdriven.js', 'prerender.mjs', 'testing.mjs', 'ux-driven-viewer.dev.js', 'ux-driven-viewer.en.js', 'ux-driven-viewer.js'].sort());
  assert.ok(contents.runtime.filter((file) => file.startsWith('types/')).every((file) => file.endsWith('.d.ts') || file === 'types/package.json'));
  // La plantilla es la carpeta `app/` de este repositorio; `minima` usa su mismo jsconfig.json.
  const templates = filesOf(path.join(ROOT, 'projects/create/templates')).map((file) => `templates/${file}`);
  const app = filesOf(path.join(ROOT, 'app')).map((file) => `templates/tienda/app/${file}`);
  assert.deepEqual(contents.create, [...basic, 'create.js', ...templates, ...app, 'templates/minima/app/jsconfig.json'].sort());

  for (const name of ['core', 'engine', 'runtime', 'react', 'ui']) {
    const { exports } = JSON.parse(fs.readFileSync(path.join(temporary, 'contenido', name, 'package/package.json'), 'utf8'));
    for (const file of Object.values(exports).flatMap((entry) => Object.values(typeof entry === 'string' ? { entry } : entry))) assert.ok(contents[name].includes(file.slice(2)), `${name}: ${file}`);
  }

  const read = (name, file) => fs.readFileSync(path.join(temporary, 'contenido', name, 'package', file), 'utf8');
  const runtime = JSON.parse(read('runtime', 'package.json'));
  // `yarn create` (1.x) ejecuta `create`.
  assert.deepEqual(JSON.parse(read('create', 'package.json')).bin, { 'create-uxdriven': 'create.js', create: 'create.js' });
  assert.deepEqual(runtime.dependencies, { esbuild: root.devDependencies.esbuild });
  for (const field of ['main', 'unpkg', 'jsdelivr']) assert.equal(runtime[field], 'ux-driven-viewer.js');
  assert.equal(JSON.parse(read('engine', 'package.json')).dependencies.dompurify, root.dependencies.dompurify);
  assert.equal(JSON.parse(read('engine', 'package.json')).peerDependencies['@uxdriven/core'], `^${root.version}`);
  // Solo lo que va dentro del widget, que no lleva RxJS sino su propia versión.
  const licenses = read('runtime', 'LICENCIAS-DE-TERCEROS.txt');
  assert.match(licenses, /^dompurify \d[\s\S]*Apache License/m);
  assert.doesNotMatch(licenses, /^rxjs \d/m);
  for (const name of ['core', 'engine']) assert.equal(JSON.parse(read(name, 'package.json')).peerDependencies.rxjs, '^7.8.0');
  const { dependencies, peerDependencies } = JSON.parse(read('react', 'package.json'));
  assert.deepEqual([dependencies, peerDependencies], [undefined, { react: '>=18', 'react-dom': '>=18' }]);
  assert.ok(require('zlib').gzipSync(read('react', 'index.js')).length < 1000);
  assert.ok(read('runtime', 'ux-driven-viewer.js').startsWith(`/*! UXDriven ${root.version} |`));
});

test('core y engine se importan en Node, y TypeScript encuentra sus tipos', async () => {
  const folder = path.join(work, 'libreria');
  const own = path.join(folder, 'node_modules/@uxdriven');
  fs.mkdirSync(own, { recursive: true });
  for (const name of ['core', 'engine']) {
    await exec('tar', ['-xzf', tarballs[name], '-C', own]);
    fs.renameSync(path.join(own, 'package'), path.join(own, name));
  }
  for (const name of ['rxjs', 'dompurify']) fs.symlinkSync(modules(name), path.join(folder, 'node_modules', name), 'junction');

  fs.writeFileSync(path.join(folder, 'pantalla.mjs'), "import { section, html } from '@uxdriven/engine/authoring';\nimport { validateSchema } from '@uxdriven/engine';\nimport { Injector } from '@uxdriven/core';\nconsole.log(typeof Injector, validateSchema([section('hola', html`<p>Hola</p>`)]).length, html`<b>${'<'}</b>`.html);\n");
  assert.deepEqual(await exec(process.execPath, ['pantalla.mjs'], folder), { code: 0, output: 'function 0 <b>&lt;</b>\n' });

  fs.writeFileSync(path.join(folder, 'uso.mts'), "import { FormControl } from '@uxdriven/core';\nimport { DynamicViewerComponent } from '@uxdriven/engine';\nimport { store } from '@uxdriven/engine/authoring';\nexport const total: number = store({ total: 1 }).total;\nexport const viewer: DynamicViewerComponent | null = null;\n// @ts-expect-error no existe\nnew FormControl('').nada;\n// @ts-expect-error es un número\nexport const text: string = store({ total: 1 }).total;\n");
  for (const [module, resolution] of [['nodenext', 'nodenext'], ['es2022', 'bundler']]) {
    const args = ['--noEmit', '--strict', '--target', 'es2022', '--module', module, '--moduleResolution', resolution, 'uso.mts'];
    assert.deepEqual(await exec(process.execPath, [modules('typescript/bin/tsc'), ...args], folder), { code: 0, output: '' }, resolution);
  }
});

test('react: TypeScript comprueba las props, también sin los tipos de React', async () => {
  const folder = path.join(work, 'con react');
  const own = path.join(folder, 'node_modules/@uxdriven');
  fs.mkdirSync(own, { recursive: true });
  await exec('tar', ['-xzf', tarballs.react, '-C', own]);
  fs.renameSync(path.join(own, 'package'), path.join(own, 'react'));
  fs.writeFileSync(path.join(folder, 'uso.mts'), `import { reactPiece } from '@uxdriven/react';
type Common = { mes?: Date; pares?: Array<[number, string]> };
type Props = Common & ({ mode: 'single'; onSelect?: (day: Date, all: string) => void } | { mode: 'range'; selected?: Date[]; onSelect?: (days: Date[]) => void });
declare function Calendar(props: Props): unknown;
declare class Card { constructor(props: { titulo: string; n?: number }); render(): unknown }
reactPiece('calendar', Calendar, ({ props, send }) => ({ ...props, mes: new Date(props.mes), mode: 'single', onSelect: send }));
reactPiece('calendar', Calendar, () => ({ mode: 'range', pares: [[1, 'a'], [2, 'b']] }));
reactPiece('card', Card);
reactPiece('card', Card, ({ props, options }) => ({ titulo: options.titulo, n: props.filas.length }));
// @ts-expect-error falta el título
Dialog({ open: true });
// @ts-expect-error una pestaña necesita su título
Tabs({ items: [{ children: 'x' }] });
// @ts-expect-error no es una opción de la lista
Menu({ text: 'x', items: [{ texto: 'x' }] });
// @ts-expect-error no es un estado
Avatar({ name: 'x', status: 'dormido' });
// @ts-expect-error no es un modo
reactPiece('calendar', Calendar, ({ props }) => ({ ...props, mode: 'otro' }));
// @ts-expect-error es un texto
reactPiece('card', Card, () => ({ titulo: 3 }));
// @ts-expect-error falta el título
reactPiece('card', Card, () => ({ n: 3 }));
// @ts-expect-error es un número
reactPiece('card', Card, ({ props }) => ({ ...props, n: 'x' }));
`);
  assert.deepEqual(await exec(process.execPath, [modules('typescript/bin/tsc'), '--noEmit', '--strict', '--target', 'es2022', '--module', 'nodenext', '--moduleResolution', 'nodenext', 'uso.mts'], folder), { code: 0, output: '' });
});

test('ui: TypeScript conoce cada opción, y encaja con los tipos del framework', async () => {
  const folder = path.join(work, 'con ui');
  const own = path.join(folder, 'node_modules/@uxdriven');
  fs.mkdirSync(own, { recursive: true });
  for (const name of ['runtime', 'ui']) {
    await exec('tar', ['-xzf', tarballs[name], '-C', own]);
    fs.renameSync(path.join(own, 'package'), path.join(own, name));
  }
  fs.writeFileSync(path.join(folder, 'uso.mts'), `import type { Components } from '@uxdriven/runtime';
import { Accordion, Alert, Avatar, Button, Card, Dialog, Menu, Progress, Spinner, Switch, Tabs, Tag, theme } from '@uxdriven/ui';
import { CartIcon, ShoppingCartIcon } from '@uxdriven/ui/icons';
theme({ primary: '#7c3aed', radius: 12, dark: 'auto' });
UXDriven.use(Button, Card, Tag, Alert, Switch, Tabs, Accordion, Menu, Dialog, Progress, Avatar, Spinner, CartIcon);
export const components: Components<{ error: string }> = ({ error }) => [
  Card({ title: 'Pago', image: { src: '/a.jpg', alt: '' }, children: [{ type: 'input', name: 'correo' }, Switch({ name: 'avisos' }), error && Tag({ text: error })], footer: [Button({ text: 'Pagar', icon: CartIcon, action: 'pay', params: { id: 7 } })] }),
  error && Alert({ kind: 'danger', text: error, icon: false }),
  Tabs({ label: 'Cuenta', value: 'pago', action: 'show', variant: 'soft', items: [{ id: 'pago', title: 'Pago', icon: CartIcon, badge: 3, children: [{ type: 'input', name: 'tarjeta' }] }, !!error && { title: 'Error', disabled: true }] }),
  Accordion({ multiple: true, items: [{ title: '¿Cuánto tarda?', open: true, children: 'Dos días' }] }),
  Menu({ text: 'Acciones', align: 'end', items: [{ heading: 'Pedido' }, { text: 'Editar', icon: CartIcon, action: 'edit', params: { id: 7 } }, { divider: true }, { text: 'Ver', href: '/a', danger: true }] }),
  Dialog({ open: !!error, title: 'Editar', size: 'small', closeAction: 'stop', footer: [Button({ text: 'Listo' })] }, 'Texto', Avatar({ name: 'Ana', src: '/a.jpg', shape: 'square', status: 'online' })),
  Progress({ label: 'Subiendo', value: 40, showValue: true }),
  Spinner(),
];
export const page = UXDriven.html\`<div>\${Button({ icon: ShoppingCartIcon, label: 'Carrito' })}\${Card({ title: 'x' }, 'texto', [Tag({ text: 'a' })])}</div>\`;
// @ts-expect-error no es un color
Button({ text: 'x', color: 'rojo' });
// @ts-expect-error no es una opción
Button({ texto: 'x' });
// @ts-expect-error falta el texto
Tag({ color: 'info' });
// @ts-expect-error falta el nombre
Switch({ label: 'x' });
// @ts-expect-error no es un modo
theme({ dark: 'siempre' });
// @ts-expect-error no es un componente ni un icono
UXDriven.use('ui-button');
`);
  for (const [module, resolution] of [['nodenext', 'nodenext'], ['es2022', 'bundler']]) {
    const args = ['--noEmit', '--strict', '--target', 'es2022', '--types', '@uxdriven/runtime', '--module', module, '--moduleResolution', resolution, 'uso.mts'];
    assert.deepEqual(await exec(process.execPath, [modules('typescript/bin/tsc'), ...args], folder), { code: 0, output: '' }, resolution);
  }
});

test('un proyecto nuevo: crear, instalar, desarrollar, compilar y ver lo compilado', { timeout: 110000 }, async () => {
  const { code, output } = await create(['Mi Peña', '--template', 'tienda']);
  assert.equal(code, 0, output);
  assert.ok(output.endsWith('Ahora:\n  cd "Mi Peña"\n  npm install\n  npm start\n'), output);
  const project = path.join(work, 'Mi Peña');
  assert.deepEqual(fs.readdirSync(project).sort(), ['.gitignore', 'README.md', 'api-demo.mjs', 'app', 'package.json', 'ux.config.mjs']);
  assert.equal(JSON.parse(fs.readFileSync(path.join(project, 'package.json'), 'utf8')).name, 'mi-pena');
  assert.match(fs.readFileSync(path.join(project, '.gitignore'), 'utf8'), /^\/node_modules$/m);
  assert.match(fs.readFileSync(path.join(project, 'app/index.js'), 'utf8'), /Guía: https:\/\/github\.com\/\S+\/docs\/apps\.md/);
  await install(project);
  assert.match(await npm(['test'], project), /pass 4\b/); // la prueba que trae la plantilla

  const dev = await start(['start', '--', '--port', '0'], project);
  const { page, heading, close } = await open(dev.url);
  await heading('Productos');
  const panel = page.locator('ux-dev-errors section');
  edit(path.join(project, 'app/screens/inicio.js'), '<h1>Productos</h1>', '<h1>Catálogo</h1>'); // recarga
  await heading('Catálogo');
  edit(path.join(project, 'app/screens/inicio.js'), 'export const data = {', 'export const data = {{');
  await panel.getByRole('link', { name: /^screens\/inicio\.js:5:/ }).waitFor();
  edit(path.join(project, 'app/screens/inicio.js'), 'export const data = {{', 'export const data = {');
  await panel.waitFor({ state: 'detached' });
  await heading('Catálogo');
  // Al desarrollar, el script con los avisos; lo compilado lleva el otro.
  const hasHints = (url) => page.evaluate(async (url) => (await (await fetch(url)).text()).includes('Quisiste decir'), url);
  assert.equal(await hasHints('/ux-driven-viewer.js'), true);
  // Los textos del framework en inglés, que van junto al widget.
  assert.equal(await page.evaluate(() => import('/ux-driven-viewer.en.js').then(({ default: ux }) => ux.accept)), 'OK');
  // La sesión, con la API de demostración que trae el proyecto.
  await page.getByRole('link', { name: 'Mi cuenta' }).click();
  await page.getByLabel('Contraseña').fill('demo');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await heading('Hola, Ana Demo');
  await page.getByText('A-102').waitFor();
  await close();
  dev.stop();

  const built = await npm(['run', 'build', '--', '--base', '/tienda'], project);
  assert.match(built, /^dist\/app {2}para publicar en \/tienda\/$/m);
  const files = filesOf(path.join(project, 'dist/app'));
  assert.ok(files.some((file) => /^immutable\/ux-driven-viewer-\w+\.js$/.test(file)));
  assert.ok(!fs.readFileSync(path.join(project, 'dist/app', files.find((file) => /ux-driven-viewer-/.test(file))), 'utf8').includes('Quisiste decir'));
  assert.ok(!files.some((file) => /api-demo|ux\.config|package/.test(file)));
  const preview = await start(['run', 'preview', '--', '--port', '0'], project);
  assert.ok(preview.url.endsWith('/tienda'));
  const published = await open(`${preview.url}/producto/1`);
  await published.heading('Café');
  await published.close();
  preview.stop();
});

test('sin elegir plantilla, la mínima, en la carpeta actual', async () => {
  const project = path.join(work, 'minima');
  fs.mkdirSync(path.join(project, '.git'), { recursive: true }); // recién hecho `git init`
  const { code, output } = await create(['.'], project);
  assert.equal(code, 0, output);
  assert.ok(output.endsWith('Ahora:\n  npm install\n  npm start\n'), output);
  await install(project);
  const dev = await start(['start', '--', '--port', '0'], project);
  const { page, heading, close } = await open(dev.url);
  await heading('1 por hacer');
  await page.getByLabel('Nueva tarea').fill('Otra');
  await page.getByRole('button', { name: 'Agregar' }).click();
  await heading('2 por hacer');
  assert.equal(await page.locator('ux-dev-errors').count(), 0);
  await close();
  dev.stop();
});

test('crear: los errores se explican y no se toca nada', async () => {
  const bin = path.join(ROOT, 'dist/create/create.js');
  const folder = path.join(work, 'errores');
  fs.mkdirSync(path.join(folder, 'llena'), { recursive: true });
  fs.writeFileSync(path.join(folder, 'llena/notas.txt'), 'x');
  const run = (args, extraEnv) => exec(process.execPath, [bin, ...args], folder, extraEnv);
  for (const [args, message] of [
    [[], /^Falta el nombre de la carpeta\.\n\nUso:/],
    [['llena'], /llena no está vacía/],
    [['llena/notas.txt'], /ya existe y no es una carpeta/],
    [['a?b'], /"a\?b" tiene caracteres que no valen/],
    [['...'], /"\.\.\." no sirve como nombre/],
    [['mi', 'app'], /Sobra "app"/],
    [['nueva', '--template', 'otra'], /No existe la plantilla "otra"\. Son: minima y tienda\./],
    [['nueva', '--plantilla=minima'], /No existe la opción "plantilla"/],
  ]) {
    const { code, output } = await run(args);
    assert.equal(code, 1, output);
    assert.match(output, message);
  }
  assert.deepEqual(filesOf(folder), ['llena/notas.txt']);
  assert.match((await run(['--help'])).output, /^Uso: npm create @uxdriven/);
  assert.deepEqual(await run(['--version']), { code: 0, output: `${root.version}\n` });

  // `npm create @uxdriven nueva --template=tienda`: npm no pasa la opción.
  assert.match((await run(['nueva'], { npm_config_template: 'tienda' })).output, /^Faltan dos guiones .*-- --template tienda\n$/);
  assert.ok(!fs.existsSync(path.join(folder, 'nueva')));

  // Con otro gestor de paquetes, que sí pasa los dos guiones, y en una carpeta dentro de otra que no existe.
  const { output } = await run(['varias/una', '--', '--template', 'minima'], { npm_config_user_agent: 'pnpm/10.28.0 npm/? node/v22' });
  assert.ok(output.endsWith(`  cd ${path.join('varias', 'una')}\n  pnpm install\n  pnpm start\n`), output);
  assert.match(fs.readFileSync(path.join(folder, 'varias/una/pnpm-workspace.yaml'), 'utf8'), /esbuild: false/);
  assert.deepEqual(fs.readdirSync(path.join(folder, 'varias/una/app/screens')), ['inicio.js']);
});

test('uxdriven: ayuda, versión y errores', async () => {
  const bin = path.join(ROOT, 'dist/runtime/bin/uxdriven.js');
  const run = (args, extraEnv) => exec(process.execPath, [bin, ...args], work, extraEnv);
  assert.deepEqual(await run(['--version']), { code: 0, output: `${root.version}\n` });
  assert.match((await run(['build', '-h'])).output, /^Uso: uxdriven <comando>/);
  for (const [args, message] of [
    [[], /^Falta el comando: dev, build o preview/],
    [['serve'], /No existe el comando "serve"/],
    [['dev', '--puerto', '3'], /"dev" no tiene la opción "puerto"\. Tiene: --port, --host\./],
    [['build', '--port', '3'], /"build" no tiene la opción "port"/],
    [['dev', 'otra'], /Sobra "otra"/],
    [['dev', '--port'], /Falta el valor de --port/],
    [['dev', '--', '--port', 'abc'], /"abc" no es un puerto válido/],
    [['build', '--base', 'https://x.com'], /"base" debe ser una carpeta/],
    [['dev'], /No hay index\.html en /],
    [['build'], /No hay index\.html en /],
    [['preview'], /Compila antes la app: npm run build/],
  ]) {
    const { code, output } = await run(args);
    assert.equal(code, 1, output);
    assert.match(output, message);
    assert.ok(!output.includes('    at '), output);
  }
  // `npm run build --base=/x`: npm no pasa la opción, y se compilaría para la raíz.
  assert.match((await run(['build'], { npm_config_base: '/x' })).output, /^Faltan dos guiones antes de --base/);
});
