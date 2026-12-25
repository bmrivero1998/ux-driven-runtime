/**
 * Pruebas de los tipos que se publican, como los ve quien escribe una app: un
 * proyecto nuevo, sin rxjs ni los demás paquetes. Comprueban que los archivos de
 * `e2e/types` compilan (y que lo mal escrito no) y que el editor completa.
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const ts = require('typescript');
const { ROOT, createProject } = require('./project');

let project;
before(async () => {
  project = await createProject();
  fs.cpSync(path.join(ROOT, 'e2e/types'), path.join(project.folder, 'src'), { recursive: true });
});
after(() => project?.remove());

const templateOptions = () => {
  const file = path.join(project.folder, 'app/jsconfig.json');
  const { options, errors } = ts.parseJsonConfigFileContent(ts.readConfigFile(file, ts.sys.readFile).config, ts.sys, path.dirname(file), undefined, file);
  assert.deepEqual(errors, []);
  return options;
};

function problems(files, options) {
  const program = ts.createProgram(files, { target: ts.ScriptTarget.ES2022, lib: ['lib.es2022.d.ts', 'lib.dom.d.ts', 'lib.dom.iterable.d.ts'], types: ['@uxdriven/runtime'], configFilePath: path.join(project.folder, 'tsconfig.json'), ...options, noEmit: true, allowJs: true, checkJs: true, skipLibCheck: false });
  // `noEmit` y `skipLibCheck: false`: se revisan también las declaraciones publicadas.
  return ts.getPreEmitDiagnostics(program).map((problem) => {
    const { line } = problem.file?.getLineAndCharacterOfPosition(problem.start) ?? {};
    return `${problem.file ? `${path.relative(project.folder, problem.file.fileName)}:${line + 1}` : ''} ${ts.flattenDiagnosticMessageText(problem.messageText, '\n')}`;
  });
}

for (const [name, resolution] of Object.entries({
  bundler: { module: ts.ModuleKind.ES2022, moduleResolution: ts.ModuleResolutionKind.Bundler },
  nodenext: { module: ts.ModuleKind.NodeNext, moduleResolution: ts.ModuleResolutionKind.NodeNext },
})) {
  test(`lo bien escrito compila y lo mal escrito no, en modo estricto (${name})`, () => {
    const folder = path.join(project.folder, 'src');
    assert.deepEqual(problems(fs.readdirSync(folder).map((file) => path.join(folder, file)), { ...resolution, strict: true }), []);
  });
}

test('docs/types.md muestra el jsconfig.json de la plantilla', () => {
  const docs = fs.readFileSync(path.join(ROOT, 'docs/types.md'), 'utf8');
  assert.deepEqual(JSON.parse(/```json\n(.*?)```/s.exec(docs)[1]), JSON.parse(fs.readFileSync(path.join(ROOT, 'app/jsconfig.json'), 'utf8')));
});

test('la plantilla no tiene errores de tipos con su jsconfig.json', () => {
  const folder = path.join(project.folder, 'app');
  const node = path.join(project.folder, 'node.d.ts'); // en lugar de @types/node
  fs.writeFileSync(node, "declare module 'node:test' { export const test: any, afterEach: any }\ndeclare module 'node:assert/strict' { const assert: any; export default assert }");
  const files = fs.readdirSync(folder, { recursive: true }).filter((file) => file.endsWith('.js')).map((file) => path.join(folder, file));
  assert.deepEqual(problems([...files, node], templateOptions()), []);
});

const registry = ts.createDocumentRegistry(); // para leer las declaraciones una sola vez

/** Lo que ofrece el editor en `|`, en un archivo de la plantilla y con su configuración. */
function complete(text) {
  const position = text.indexOf('|');
  assert.ok(position >= 0);
  const file = path.join(project.folder, 'app/screens/nueva.js');
  const source = text.replace('|', '');
  const read = (name) => (name === file ? source : ts.sys.readFile(name));
  const service = ts.createLanguageService({
    getCompilationSettings: templateOptions,
    getScriptFileNames: () => [file],
    getScriptVersion: (name) => (name === file ? source : '1'),
    getScriptSnapshot: (name) => (name === file || ts.sys.fileExists(name) ? ts.ScriptSnapshot.fromString(read(name)) : undefined),
    getCurrentDirectory: () => path.dirname(file),
    getDefaultLibFileName: ts.getDefaultLibFilePath,
    fileExists: (name) => name === file || ts.sys.fileExists(name),
    readFile: read,
    readDirectory: ts.sys.readDirectory,
    directoryExists: ts.sys.directoryExists,
    getDirectories: ts.sys.getDirectories,
  }, registry);
  const entries = service.getCompletionsAtPosition(file, position, {})?.entries ?? [];
  // Sin tipos, el editor ofrece en su lugar las palabras sueltas del archivo.
  const names = entries.filter(({ kind }) => kind !== ts.ScriptElementKind.warning).map(({ name }) => name);
  const documentation = (name) => ts.displayPartsToString(service.getCompletionEntryDetails(file, position, name, {}, undefined, {}, undefined)?.documentation);
  return { names, documentation };
}

function offers(text, ...expected) {
  const { names } = complete(text);
  assert.deepEqual(expected.filter((name) => !names.includes(name)), [], `En ${text}\nse ofrece: ${names.slice(0, 40).join(', ')}`);
}

test('el editor completa `UXDriven.` y explica cada función', () => {
  const { names, documentation } = complete('UXDriven.|');
  for (const name of ['createApp', 'http', 'session', 'store', 'watch', 'html', 'css', 'component', 'toast', 'confirm', 'modal', 'input', 'table']) assert.ok(names.includes(name), name);
  assert.deepEqual(names.filter((name) => !documentation(name)), [], 'Sin explicación');
});

test('el editor completa los campos', () => {
  for (const note of ['@satisfies {UXDriven.Fields}', "@type {import('@uxdriven/runtime').Fields}"]) {
    offers(`/** ${note} */\nexport const fields = { correo: { | } };`, 'label', 'inputType', 'required', 'type', 'options', 'showIf');
    offers(`/** ${note} */\nexport const fields = { correo: { inputType: '|' } };`, 'email', 'password');
    offers(`/** ${note} */\nexport const fields = { correo: { type: '|' } };`, 'select', 'checkbox', 'file');
    offers(`/** ${note} */\nexport const fields = { foto: { type: 'file', | } };`, 'accept', 'maxSize', 'uploadUrl');
  }
});

test('el editor completa las acciones y la plantilla', () => {
  const screen = "export const data = { estado: '' };\n/** @satisfies {UXDriven.Fields} */\nexport const fields = { correo: { label: 'Correo' } };\n";
  offers(`${screen}/** @type {UXDriven.Actions} */\nexport const actions = { submit: ({ | }) => {} };`, 'data', 'values', 'params', 'route', 'go', 'close', 'viewer');
  const actions = `${screen}/** @type {UXDriven.Actions<typeof data, typeof fields>} */\nexport const actions = `;
  offers(`${actions}{ submit: ({ data }) => { data.| } };`, 'estado');
  offers(`${actions}{ submit: ({ values }) => { values.| } };`, 'correo');
  const template = `${screen}/** @type {UXDriven.Template<typeof data, typeof import('../stores/carrito.js'), typeof fields>} */\nexport const template = `;
  offers(`${template}({ | }) => '';`, 'estado', 'fields', 'carrito', 'session', 'route');
  offers(`${template}({ fields }) => fields.|`, 'correo');
  offers(`${template}({ values }) => values.|`, 'correo');
  offers(`${screen}fields.correo.|`, 'label');
  const validate = `${screen}/** @type {UXDriven.Validate<typeof data, typeof import('../stores/carrito.js'), typeof fields>} */\nexport const validate = `;
  offers(`${validate}({ | }) => ({});`, 'data', 'values', 'carrito', 'route', 't');
  offers(`${validate}({ values, data }) => ({ correo: values.| });`, 'correo');
  offers(`${validate}() => ({ | });`, 'correo');
});

test('el editor completa un controlador en su propio archivo', () => {
  const load = (code) => `/** @param {UXDriven.ContextOf<typeof import('../screens/entrar.js')>} context */\nexport function submit(${code}`;
  offers(load('{ | }) {}'), 'data', 'values', 'go', 'setErrors', 'setValues', 'reset', 'signal');
  offers(load('{ setErrors }) { setErrors({ | }) }'), 'correo', 'clave');
  offers(load('{ reset }) { reset({ | }) }'), 'correo', 'clave');
  offers(load('{ setValues }) { setValues({ | }) }'), 'correo', 'clave');
  offers(load('{ values }) { values.| }'), 'correo', 'clave');
  offers(load('context) { context.route.| }'), 'params', 'query', 'path');
});

test('el editor completa la acción `scroll`, con su posición', () => {
  const actions = (code) => `export const data = { lejos: false };\n/** @type {UXDriven.Actions<typeof data>} */\nexport const actions = { ${code} };`;
  offers(actions('|'), 'scroll');
  offers(actions('scroll({ data }, y) { data.| }'), 'lejos');
  offers(actions('scroll({ data }, y) { y.| }'), 'toFixed');
});

test('el editor completa los datos y funciones de un store, por dentro y por fuera', () => {
  const store = (code) => `const tienda = UXDriven.store({ items: [], vaciar() { ${code[0]} } }, { ${code[1]} });\n${code[2]}`;
  offers(store(['this.|', '', '']), 'items', 'vaciar');
  offers(store(['', '|', '']), 'save');
  offers(store(['', '', 'tienda.|']), 'items', 'vaciar');
});

test('el editor completa createApp, http, session, ventanas y el elemento', () => {
  offers('UXDriven.createApp({ | });', 'routes', 'stores', 'http', 'session', 'title', 'onError');
  offers('UXDriven.createApp({ routes: {}, http: { | } });', 'baseUrl', 'parse', 'errorMessage');
  offers('UXDriven.createApp({ routes: {}, session: { | } });', 'login', 'me', 'loginRoute');
  offers("UXDriven.createApp({ routes: { '/': { screen: { template: '' }, | } } });", 'auth', 'roles', 'guard');
  offers("UXDriven.http.get('/x', { | });", 'params', 'signal', 'as');
  offers('UXDriven.session.|', 'user', 'login', 'logout', 'hasRole');
  offers("UXDriven.createHttp({ baseUrl: '/x', session: { | } });", 'login', 'refresh', 'storage', 'key');
  offers("UXDriven.createHttp({ baseUrl: '/x', session: { login: '/y' } }).session.|", 'user', 'login', 'whenReady');
  offers("UXDriven.toast('x', { type: '|' });", 'success', 'error');
  offers("document.createElement('ux-driven-viewer').|", 'localSchema', 'updateSections', 'screen');
  offers("document.querySelector('ux-driven-viewer').addEventListener('|', () => {});", 'formSubmit', 'errorOccurred');
});
