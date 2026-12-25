/**
 * Compila el proyecto en `dist/`:
 *   node scripts/build.js            todo
 *   node scripts/build.js runtime    dist/elements/ux-driven-viewer.js  (el widget, un solo script), ux-driven-viewer.dev.js (con los avisos
 *                                    para quien escribe las pantallas) y ux-driven-viewer.en.js (sus textos en inglés)
 *   node scripts/build.js app        dist/app                         (tu app con el widget, lista para publicar; ver docs/tools.md)
 *   node scripts/build.js libs       dist/core, dist/engine, dist/react y dist/ui (ES modules con tipos)
 *   node scripts/build.js packages   los paquetes de npm: core, engine, runtime, react, ui y create (ver docs/publishing.md)
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const esbuild = require('esbuild');
const { version } = require('../package.json');
const { run } = require('./lib/cli');
const miniRxjs = require('./mini-rxjs');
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
  alias: miniRxjs.alias,
  plugins: [miniRxjs.explainMissing],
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
  const folder = from('dist/elements');
  const banner = { js: `/*! UXDriven ${version} | MIT | Incluye DOMPurify (Apache-2.0) | github.com/bmrivero1998/ux-driven-runtime */` };
  const kb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;
  const build = async (name, isDev) => {
    // Ver projects/engine/src/dev.d.ts.
    const define = { 'globalThis.UX_DEV': String(isDev) };
    const { metafile } = await esbuild.build({ ...widgetOptions, outfile: path.join(folder, name), banner, define, minify: true, legalComments: 'inline', metafile: true });
    const code = fs.readFileSync(path.join(folder, name));
    console.log(`dist/elements/${name}  ${kb(code.length)}  (${kb(zlib.gzipSync(code).length)} con gzip)`);
    return metafile;
  };
  await esbuild.build({ ...languageOptions, outdir: folder });
  await buildPrerender();
  await build('ux-driven-viewer.dev.js', true);
  const metafile = await build('ux-driven-viewer.js', false);
  const used = Object.values(metafile.outputs).flatMap(({ inputs }) => Object.keys(inputs).filter((name) => inputs[name].bytesInOutput > 0));
  return [...new Set(used.map((name) => /.*node_modules\/((?:@[^/]+\/)?[^/]+)/.exec(name)?.[1]).filter(Boolean))].sort();
}

/** Lo que usa `uxdriven build` para pintar las pantallas en Node (scripts/lib/prerender.js). Va junto al widget. */
const buildPrerender = () =>
  esbuild.build({ ...widgetOptions, entryPoints: [from('projects/runtime/src/prerender.ts')], outfile: from('dist/elements/prerender.mjs'), format: 'esm', platform: 'node', charset: 'utf8', define: { 'globalThis.UX_DEV': 'false' }, legalComments: 'inline' });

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
