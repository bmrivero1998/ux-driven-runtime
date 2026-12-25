/**
 * Compila el proyecto en `dist/`:
 *   node scripts/build.js            todo
 *   node scripts/build.js runtime    dist/elements/ux-driven-viewer.js  (el widget, un solo script) y ux-driven-viewer.en.js (sus textos en inglés)
 *   node scripts/build.js app        dist/app                         (tu app con el widget, lista para publicar; ver docs/tools.md)
 *   node scripts/build.js libs       dist/core y dist/engine            (ES modules con tipos)
 *   node scripts/build.js packages   los paquetes de npm: core, engine, runtime y create (ver docs/publishing.md)
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const esbuild = require('esbuild');
const { version } = require('../package.json');
const { run } = require('./lib/cli');
const { buildCreatePackage, buildLibs, buildRuntimePackage } = require('./packages');

const root = path.join(__dirname, '..');
const from = (...parts) => path.join(root, ...parts);

const widgetOptions = {
  entryPoints: [from('projects/runtime/src/main.ts')],
  tsconfig: from('tsconfig.json'),
  bundle: true,
  format: 'iife',
  target: 'es2022',
  // Escapa los acentos: la página host puede no declarar UTF-8.
  charset: 'ascii',
  // La versión moderna de rxjs; por defecto se elegiría la de ES5, más grande.
  conditions: ['es2015', 'module'],
};

/** Los textos del framework en otros idiomas: módulos aparte, para que solo los descargue quien los use. */
const languageOptions = {
  entryPoints: { 'ux-driven-viewer.en': from('projects/engine/src/en.ts') },
  tsconfig: from('tsconfig.json'),
  bundle: true,
  format: 'esm',
  target: 'es2022',
  charset: 'utf8',
  minify: true,
};

/** Devuelve los paquetes de node_modules que van dentro. */
async function buildRuntime() {
  const outfile = from('dist/elements/ux-driven-viewer.js');
  const banner = { js: `/*! UXDriven ${version} | MIT | Incluye RxJS y DOMPurify (Apache-2.0) | github.com/bmrivero1998/ux-driven-runtime */` };
  const { metafile } = await esbuild.build({ ...widgetOptions, outfile, banner, minify: true, legalComments: 'inline', metafile: true });
  await esbuild.build({ ...languageOptions, outdir: path.dirname(outfile) });
  const code = fs.readFileSync(outfile);
  const kb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;
  console.log(`dist/elements/ux-driven-viewer.js  ${kb(code.length)}  (${kb(zlib.gzipSync(code).length)} con gzip)`);
  const used = Object.values(metafile.outputs).flatMap(({ inputs }) => Object.keys(inputs).filter((name) => inputs[name].bytesInOutput > 0));
  return [...new Set(used.map((name) => /.*node_modules\/((?:@[^/]+\/)?[^/]+)/.exec(name)?.[1]).filter(Boolean))].sort();
}

module.exports = { languageOptions, widgetOptions };

if (require.main === module) {
  const target = process.argv[2];
  (async () => {
    const all = !target;
    const packages = all || target === 'packages';
    const bundled = target === 'libs' ? [] : await buildRuntime();
    if (all || target === 'app') await run(['build', ...process.argv.slice(3)], { widget: from('dist/elements/ux-driven-viewer.js') });
    if (packages || target === 'libs') await buildLibs();
    if (packages) {
      await buildRuntimePackage(bundled);
      buildCreatePackage();
    }
  })().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
