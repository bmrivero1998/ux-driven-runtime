/**
 * Compila el proyecto en `dist/`:
 *   node scripts/build.js            todo
 *   node scripts/build.js runtime    dist/elements/ux-driven-viewer.js  (el widget, un solo script)
 *   node scripts/build.js types      dist/runtime-types y dist/runtime-testing  (para quien escribe la app: tipos y pruebas)
 *   node scripts/build.js app        dist/app                         (tu app con el widget, lista para publicar; ver docs/tools.md)
 *   node scripts/build.js libs       dist/core y dist/engine            (ES modules con tipos)
 */
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const esbuild = require('esbuild');
const { buildApp } = require('./lib/build-app');
const { loadConfig } = require('./lib/config');
const { buildTypes } = require('./build-types');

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

async function buildRuntime() {
  const outfile = from('dist/elements/ux-driven-viewer.js');
  await esbuild.build({ ...widgetOptions, outfile, minify: true, legalComments: 'inline' });
  const code = fs.readFileSync(outfile);
  const kb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;
  console.log(`dist/elements/ux-driven-viewer.js  ${kb(code.length)}  (${kb(zlib.gzipSync(code).length)} con gzip)`);
}

async function buildLibs() {
  const types = from('dist/.types');
  execFileSync(process.execPath, [require.resolve('typescript/bin/tsc'), '-p', from('tsconfig.libs.json')], { stdio: 'inherit' });

  for (const name of ['core', 'engine']) {
    const out = from('dist', name);
    fs.rmSync(out, { recursive: true, force: true });
    const entryPoints = { index: from('projects', name, 'src/public-api.ts') };
    if (name === 'engine') entryPoints.authoring = from('projects/engine/src/authoring.ts');
    await esbuild.build({
      entryPoints,
      tsconfig: from('tsconfig.json'),
      outdir: out,
      bundle: true,
      format: 'esm',
      target: 'es2022',
      charset: 'utf8',
      sourcemap: true,
      external: ['rxjs', 'rxjs/*', 'dompurify', ...(name === 'engine' ? ['@ux-driven-viewer/core'] : [])],
    });
    fs.cpSync(path.join(types, name, 'src'), path.join(out, 'types'), { recursive: true });
    for (const file of ['package.json', 'README.md']) fs.copyFileSync(from('projects', name, file), path.join(out, file));
    fs.copyFileSync(from('LICENSE'), path.join(out, 'LICENSE'));
    console.log(`dist/${name}`);
  }
  fs.rmSync(types, { recursive: true, force: true });
}

/** Las herramientas de prueba, para Node y para el navegador. Traen lo que necesitan: se usan sin el widget. */
async function buildTesting(outfile = from('dist/runtime-testing/index.js')) {
  await esbuild.build({ entryPoints: [from('projects/runtime/src/testing.ts')], tsconfig: from('tsconfig.json'), outfile, bundle: true, format: 'esm', target: 'es2022', charset: 'utf8' });
}

module.exports = { buildTesting, widgetOptions };

if (require.main === module) {
  const target = process.argv[2];
  (async () => {
    if (target !== 'libs' && target !== 'types') await buildRuntime();
    if (!target || target === 'types') {
      console.log(`dist/runtime-types  (${buildTypes().files} archivos)`);
      await buildTesting();
      console.log('dist/runtime-testing');
    }
    if (!target || target === 'app') await buildApp({ ...(await loadConfig()), widget: from('dist/elements/ux-driven-viewer.js') });
    if (!target || target === 'libs') await buildLibs();
  })().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
