/** Un proyecto temporal como el de quien usa el framework: `app/` y `@uxdriven/runtime` en node_modules, con lo que se publica recién compilado. */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { buildTypes } = require('../scripts/build-types');
const { buildTesting } = require('../scripts/build');

const ROOT = path.resolve(__dirname, '..');
const PACKAGE = {
  name: '@uxdriven/runtime',
  version: '0.0.0',
  type: 'module',
  types: './types/index.d.ts',
  exports: { '.': { types: './types/index.d.ts' }, './testing': { types: './types/testing.d.ts', default: './testing.js' } },
};

async function createProject() {
  const folder = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ux-project-')));
  const installed = path.join(folder, 'node_modules/@uxdriven/runtime');
  buildTypes(path.join(installed, 'types'));
  await buildTesting(path.join(installed, 'testing.js'));
  fs.writeFileSync(path.join(installed, 'package.json'), JSON.stringify(PACKAGE));
  fs.writeFileSync(path.join(folder, 'package.json'), JSON.stringify({ type: 'module' }));
  fs.cpSync(path.join(ROOT, 'app'), path.join(folder, 'app'), { recursive: true });
  return { folder, installed, remove: () => fs.rmSync(folder, { recursive: true, force: true }) };
}

module.exports = { ROOT, createProject };
