/** Un proyecto temporal como el de quien usa el framework: `app/` y `@uxdriven/runtime` en node_modules, con lo que se publica recién compilado. */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { buildRuntimeTools } = require('../scripts/packages');

const ROOT = path.resolve(__dirname, '..');

async function createProject() {
  const folder = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ux-project-')));
  const installed = path.join(folder, 'node_modules/@uxdriven/runtime');
  await buildRuntimeTools(installed);
  fs.writeFileSync(path.join(folder, 'package.json'), JSON.stringify({ type: 'module' }));
  fs.cpSync(path.join(ROOT, 'app'), path.join(folder, 'app'), { recursive: true });
  return { folder, installed, remove: () => fs.rmSync(folder, { recursive: true, force: true }) };
}

module.exports = { ROOT, createProject };
