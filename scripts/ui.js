/**
 * La muestra de `@uxdriven/ui`, en http://localhost:4200: `npm run ui`. Es una app hecha con el framework (projects/ui/showcase)
 * que importa el paquete como cualquier otra. Al cambiar un bloque, vuelve a ejecutarlo.
 */
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');
const { widgetOptions } = require('./build');
const { loadConfig } = require('./lib/config');
const { startDevServer } = require('./lib/dev-server');
const { iconModules } = require('./icons');

const from = (...parts) => path.join(__dirname, '..', ...parts);

/** Como lo dejaría `npm install`, desde su código. */
async function installUi() {
  const folder = from('projects/ui/node_modules/@uxdriven/ui');
  fs.rmSync(folder, { recursive: true, force: true });
  await esbuild.build({ entryPoints: { index: from('projects/ui/src/public-api.ts') }, tsconfig: from('tsconfig.json'), outdir: folder, bundle: true, format: 'esm', target: 'es2022', charset: 'utf8' });
  fs.writeFileSync(path.join(folder, 'icons.js'), iconModules().js);
  fs.copyFileSync(from('projects/ui/package.json'), path.join(folder, 'package.json'));
}

async function startShowcase(config = {}) {
  const widget = from('dist/.dev/showcase.js');
  await Promise.all([installUi(), esbuild.build({ ...widgetOptions, outfile: widget, logLevel: 'warning' })]);
  return startDevServer({ ...config, app: from('projects/ui/showcase'), widget, proxy: {} });
}

module.exports = { startShowcase };

if (require.main === module) {
  const at = process.argv.indexOf('--port');
  loadConfig(from('projects/ui'), { flags: at > 0 ? { port: process.argv[at + 1] } : {} })
    .then(startShowcase)
    .then(({ url }) => console.log(`Los bloques, en ${url}`))
    .catch((error) => {
      console.error(error.message);
      process.exit(1);
    });
}
