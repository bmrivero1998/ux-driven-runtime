/**
 * Pruebas de `@uxdriven/runtime/testing` en Node: las de `e2e/testing`, la que
 * trae la plantilla y los ejemplos de docs/testing.md, en un proyecto nuevo.
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { ROOT, createProject } = require('./project');

let project;
before(async () => {
  project = await createProject();
  fs.cpSync(path.join(ROOT, 'e2e/testing'), path.join(project.folder, 'app/tests'), { recursive: true });
});
after(() => project?.remove());

/** Ejecuta un archivo como lo haría el usuario y devuelve cuántas pruebas pasaron. */
function run(file) {
  // Sin NODE_TEST_CONTEXT: es otra ejecución, no parte de esta.
  const { NODE_TEST_CONTEXT, ...env } = process.env;
  const { status, stdout, stderr } = spawnSync(process.execPath, ['--test', '--test-reporter=tap', file], { cwd: project.folder, env, encoding: 'utf8', timeout: 30000 });
  assert.equal(status, 0, stdout + stderr);
  return Number(/^# pass (\d+)/m.exec(stdout)[1]);
}

test('acciones, stores, http, ventanas y sesión, sin navegador', () => assert.ok(run('app/tests/logica.test.js') >= 9));

test('la prueba que trae la plantilla', () => assert.ok(run('app/tests/carrito.test.js') >= 4));

test('los ejemplos de docs/testing.md', () => {
  const docs = fs.readFileSync(path.join(ROOT, 'docs/testing.md'), 'utf8');
  const examples = [...docs.matchAll(/```js\n(.*?)```/gs)].map(([, code]) => code).filter((code) => code.includes("from 'node:test'"));
  assert.ok(examples.length > 0);
  examples.forEach((code, i) => {
    fs.writeFileSync(path.join(project.folder, `app/tests/docs${i}.test.js`), code);
    assert.ok(run(`app/tests/docs${i}.test.js`) > 0);
  });
});
