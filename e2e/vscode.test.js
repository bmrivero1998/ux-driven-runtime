/** La extensión de VS Code, con el servidor de TypeScript que usa el editor y un proyecto recién creado. */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { createProject } = require('./project');
const { buildFolder } = require('../scripts/vscode');

const DATA = "export const data = { nombre: '', tareas: [{ id: 1, texto: 'a' }] };\n";

let project;
let server;
let sequence = 0;
const waiting = new Map();

const request = (command, args) =>
  new Promise((resolve) => {
    const seq = ++sequence;
    waiting.set(seq, resolve);
    server.stdin.write(`${JSON.stringify({ seq, type: 'request', command, arguments: args })}\n`);
  });

before(async () => {
  const { folder, name } = buildFolder();
  project = await createProject();
  write('stores/carrito.js', 'export const carrito = UXDriven.store({ items: [], get total() { return this.items.length; } });');
  write('screens/b.js', `${DATA}export const template = () => '';\nexport * as actions from '../controllers/b.js';`);
  write('controllers/b.js', 'export function guardar() {}');
  server = spawn(process.execPath, [require.resolve('typescript/lib/tsserver.js'), '--disableAutomaticTypingAcquisition', '--globalPlugins', name, '--pluginProbeLocations', folder], { stdio: ['pipe', 'pipe', 'inherit'] });
  let pending = '';
  server.stdout.setEncoding('utf8').on('data', (text) => {
    const lines = (pending + text).split('\n');
    pending = lines.pop();
    for (const line of lines) {
      if (!line.startsWith('{')) continue;
      const message = JSON.parse(line);
      if (message.type === 'response') waiting.get(message.request_seq)?.(message);
    }
  });
  await request('configure', { preferences: { includeCompletionsWithInsertText: true, includeCompletionsWithSnippetText: true } });
});
after(() => {
  server?.kill();
  project?.remove();
});

const write = (name, text) => {
  const file = path.join(project.folder, 'app', name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  return file;
};

/** Abre el archivo con el cursor en `|` y pregunta. */
async function at(name, marked, command, extra = {}) {
  const offset = marked.indexOf('|');
  const text = marked.replace('|', '');
  const file = write(name, text);
  server.stdin.write(`${JSON.stringify({ seq: ++sequence, type: 'request', command: 'open', arguments: { file, fileContent: text } })}\n`);
  const lines = text.slice(0, offset).split('\n');
  const position = { file, line: lines.length, offset: lines.at(-1).length + 1 };
  const { body } = await request(command, { ...position, ...extra });
  server.stdin.write(`${JSON.stringify({ seq: ++sequence, type: 'request', command: 'close', arguments: { file } })}\n`);
  return { body, position, text };
}
const complete = async (name, marked) => (await at(name, marked, 'completionInfo')).body?.entries ?? [];
const names = async (name, marked) => (await complete(name, marked)).map((entry) => entry.name);
const includes = (list, ...expected) => assert.deepEqual(expected.filter((name) => !list.includes(name)), [], `faltan en: ${list.slice(0, 20).join(', ')}`);

test('una plantilla completa sus datos, campos y stores sin comentarios', async () => {
  const fields = "export const fields = { correo: { label: 'Correo', type: 'email' } };\n";
  includes(await names('screens/a.js', `${DATA}${fields}export const template = ({ | }) => UXDriven.html\`\`;`), 'nombre', 'tareas', 'carrito', 'fields', 'values', 't');
  includes(await names('screens/a.js', `${DATA}${fields}export const template = ({ fields }) => UXDriven.html\`\${fields.|}\`;`), 'correo');
  includes(await names('screens/a.js', `${DATA}export const template = ({ carrito }) => UXDriven.html\`\${carrito.|}\`;`), 'total', 'items');
  includes(await names('screens/a.js', `${DATA}export const template = ({ tareas }) => UXDriven.html\`\${tareas.map((t) => UXDriven.html\`<p>\${t.|}</p>\`)}\`;`), 'id', 'texto');
  includes(await names('screens/a.js', `${DATA}export function template({ | }) { return ''; }`), 'nombre');
});

test('una pantalla descrita completa los componentes', async () => {
  includes(await names('screens/a.js', `${DATA}export const components = ({ nombre }) => [{ type: '|' }];`), 'text', 'button', 'table');
  includes(await names('screens/a.js', `${DATA}export const components = [{ type: 'button', | }];`), 'text', 'action');
});

test('las acciones completan su contexto, en la pantalla y en controllers', async () => {
  const screen = `${DATA}export const template = () => '';\n`;
  includes(await names('screens/a.js', `${screen}export const actions = { ir({ | }) {} };`), 'data', 'values', 'go');
  includes(await names('screens/a.js', `${screen}export const actions = { ir({ data }) { data.| } };`), 'nombre', 'tareas');
  includes(await names('controllers/b.js', 'export function guardar({ data }) { data.| }'), 'nombre', 'tareas');
  includes(await names('controllers/suelto.js', 'export const guardar = ({ | }) => {};'), 'data', 'go');
});

test('dentro de html completa etiquetas, atributos y eventos', async () => {
  const inside = (html) => names('screens/a.js', `${DATA}export const template = ({ nombre }) => UXDriven.html\`${html}\`;`);
  includes(await inside('<p>${nombre}</p>\n<bu|'), 'button');
  includes(await inside('<button |>${nombre}</button>'), '@click', 'type', 'data-key');
  includes(await inside('<button type="|">'), 'submit', 'button');
  includes(await inside('<form |></form>'), '@submit');
  includes(await inside('${nombre && UXDriven.html`<sel|`}'), 'select');
  includes(await names('screens/a.js', 'const { html } = UXDriven; export const template = () => html`<inp|`;'), 'input');
});

test('@click y action completan los nombres de las acciones', async () => {
  const actions = 'export const actions = { sumar() {}, borrar({ data }, id) {}, scroll() {} };\n';
  assert.deepEqual(await names('screens/a.js', `${DATA}${actions}export const template = () => UXDriven.html\`<button @click="|">\`;`), ['sumar', 'borrar']);
  assert.deepEqual(await names('screens/a.js', `${DATA}${actions}export const components = [{ type: 'button', text: 'a', action: '|' }];`), ['sumar', 'borrar']);
  assert.deepEqual(await names('screens/b.js', `${DATA}export * as actions from '../controllers/b.js';export const template = () => UXDriven.html\`<button @click="gu|">\`;`), ['guardar']);
});

test('lo que se inserta cae en su sitio', async () => {
  const source = `${DATA}export const template = ({ nombre }) => UXDriven.html\`<p>\${nombre}</p>\n  <but|\`;`;
  const { body, position } = await at('screens/a.js', source, 'completionInfo');
  const { replacementSpan } = body.entries.find(({ name }) => name === 'button');
  assert.deepEqual([replacementSpan.start.line, replacementSpan.start.offset, replacementSpan.end.offset], [position.line, position.offset - 3, position.offset]);
});

test('al pasar el ratón se ve el tipo, en su posición', async () => {
  const { body, position } = await at('screens/a.js', `${DATA}export const template = ({ |nombre }) => nombre;`, 'quickinfo');
  assert.match(body.displayString, /nombre: string/);
  assert.deepEqual(body.start, { line: position.line, offset: position.offset });
});

test('respeta los tipos escritos a mano y no añade errores', async () => {
  includes(await names('screens/a.js', `/** @type {UXDriven.Template<{ otro: string }>} */\nexport const template = ({ | }) => '';`), 'otro');
  const { body } = await at('screens/a.js', `${DATA}export const template = ({ nombre }) => nombre;|`, 'semanticDiagnosticsSync');
  assert.deepEqual(body, []);
});

test('completa también en TypeScript', async () => {
  includes(await names('screens/c.ts', 'const { html } = UXDriven; export const actions = { sumar() {} }; export const template = () => html`<button @click="|">`;'), 'sumar');
  includes(await names('screens/c.ts', "import type { ActionContext } from '@uxdriven/runtime'; export function ir({ | }: ActionContext<{ n: number }>) {}"), 'data', 'go');
});
