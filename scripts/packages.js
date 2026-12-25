/**
 * Monta en `dist/` los paquetes de npm, listos para publicar (guía: docs/publishing.md):
 *   dist/core, dist/engine   librerías: módulos ES con sus tipos
 *   dist/react               `reactPiece`: componentes de React como piezas
 *   dist/ui                  `Button`, `Card`…: bloques listos, y sus iconos
 *   dist/runtime             el widget y sus textos en inglés, los tipos, las herramientas de prueba y el comando `uxdriven`
 *   dist/create              `npm create @uxdriven`
 * La versión de todos es la del package.json de la raíz.
 */
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');
const { buildTypes } = require('./build-types');
const { LICENSE, iconModules } = require('./icons');
const { version } = require('../package.json');

const REPOSITORY = 'https://github.com/bmrivero1998/ux-driven-runtime';
const root = path.join(__dirname, '..');
const from = (...parts) => path.join(root, ...parts);

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const editFile = (file, change) => fs.writeFileSync(file, change(fs.readFileSync(file, 'utf8')));
const filesIn = (folder) => fs.readdirSync(folder, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => path.join(entry.parentPath ?? entry.path, entry.name));

/** `workspace:^` es "la versión de este repositorio": en los paquetes, `^2.0.0`. */
const withVersions = (text) => text.replaceAll('"workspace:^"', `"^${version}"`);
/** Fuera del repositorio, sus rutas no existen: pasan a ser enlaces a GitHub. */
const withLinks = (text) => text.replace(/\]\((?:\.\.\/)+/g, `](${REPOSITORY}/blob/main/`).replace(/(?<![\w./-])docs\/([\w-]+\.md)/g, `${REPOSITORY}/blob/main/docs/$1`);

/** Vacía la carpeta y pone lo que llevan todos: package.json, README y LICENSE. */
function startPackage(name, out = from('dist', name)) {
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  const { name: fullName, description, keywords, ...rest } = JSON.parse(withVersions(fs.readFileSync(from('projects', name, 'package.json'), 'utf8')));
  const manifest = {
    name: fullName,
    version,
    description,
    keywords,
    homepage: `${REPOSITORY}#readme`,
    bugs: `${REPOSITORY}/issues`,
    repository: { type: 'git', url: `git+${REPOSITORY}.git`, directory: `projects/${name}` },
    license: 'MIT',
    engines: { node: '>=20' },
    ...rest,
    publishConfig: { access: 'public' },
  };
  fs.writeFileSync(path.join(out, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  fs.writeFileSync(path.join(out, 'README.md'), withLinks(fs.readFileSync(from('projects', name, 'README.md'), 'utf8')));
  fs.copyFileSync(from('LICENSE'), path.join(out, 'LICENSE'));
  return out;
}

async function buildLibs() {
  const types = from('dist/.types');
  execFileSync(process.execPath, [require.resolve('typescript/bin/tsc'), '-p', from('tsconfig.libs.json')], { stdio: 'inherit' });

  for (const name of ['core', 'engine', 'react', 'ui']) {
    const out = startPackage(name);
    const entryPoints = { index: from('projects', name, 'src/public-api.ts') };
    if (name === 'engine') Object.assign(entryPoints, { authoring: from('projects/engine/src/authoring.ts'), en: from('projects/engine/src/en.ts') });
    await esbuild.build({
      entryPoints,
      // Las rutas de los comentarios son relativas a esta carpeta.
      absWorkingDir: from('projects', name, 'src'),
      tsconfig: from('tsconfig.json'),
      outdir: out,
      bundle: true,
      format: 'esm',
      target: 'es2022',
      charset: 'utf8',
      external: ['rxjs', 'rxjs/*', 'dompurify', 'react', 'react-dom', ...(name === 'engine' ? ['@uxdriven/core'] : [])],
    });
    fs.cpSync(path.join(types, name, 'src'), path.join(out, 'types'), { recursive: true });
    if (name === 'ui') writeIcons(out);
    // Con `moduleResolution: nodenext`, TypeScript exige la extensión en las rutas.
    for (const file of filesIn(path.join(out, 'types'))) editFile(file, (text) => text.replace(/((?:from |import\()["']\.{1,2}\/[^"']+)(["'])/g, '$1.js$2'));
    console.log(`dist/${name}`);
  }
  fs.rmSync(types, { recursive: true, force: true });
}

function writeIcons(out) {
  const { js, types } = iconModules();
  fs.writeFileSync(path.join(out, 'icons.js'), js);
  fs.writeFileSync(path.join(out, 'types/icons.d.ts'), types);
  fs.copyFileSync(LICENSE, path.join(out, 'LICENCIAS-DE-TERCEROS.txt'));
}

/** La licencia de cada paquete que va dentro del widget. */
function licensesOf(names) {
  const texts = names.map((name) => {
    const folder = from('node_modules', name);
    const { version: installed, license, homepage } = readJson(path.join(folder, 'package.json'));
    const file = fs.readdirSync(folder).find((entry) => /^LICENSE(\.\w+)?$/i.test(entry));
    if (!file) throw new Error(`No se encuentra la licencia de ${name}.`);
    return `${name} ${installed}\n${license}\n${homepage ?? ''}\n\n${fs.readFileSync(path.join(folder, file), 'utf8').trim()}\n`;
  });
  return `ux-driven-viewer.js incluye código de estos proyectos.\n\n${texts.map((text) => `${'='.repeat(80)}\n${text}`).join('\n')}`;
}

/** `runtime` sin el widget: lo que usan el editor y las pruebas de una app. */
async function buildRuntimeTools(out) {
  startPackage('runtime', out);
  buildTypes(path.join(out, 'types'));
  // Trae lo que necesita: funciona en Node, sin el widget.
  await esbuild.build({ entryPoints: [from('projects/runtime/src/testing.ts')], absWorkingDir: root, tsconfig: from('tsconfig.json'), outfile: path.join(out, 'testing.mjs'), bundle: true, format: 'esm', target: 'es2022', charset: 'utf8' });
}

/** `bundled`: los paquetes de node_modules que van dentro del widget. */
async function buildRuntimePackage(bundled) {
  const out = from('dist/runtime');
  await buildRuntimeTools(out);
  for (const file of ['ux-driven-viewer.js', 'ux-driven-viewer.dev.js', 'ux-driven-viewer.en.js', 'prerender.mjs']) fs.copyFileSync(from('dist/elements', file), path.join(out, file));
  fs.cpSync(from('projects/runtime/bin'), path.join(out, 'bin'), { recursive: true });
  fs.cpSync(from('scripts/lib'), path.join(out, 'lib'), { recursive: true });
  fs.writeFileSync(path.join(out, 'LICENCIAS-DE-TERCEROS.txt'), licensesOf(bundled));
  console.log('dist/runtime');
}

function buildCreatePackage() {
  const out = startPackage('create');
  fs.copyFileSync(from('projects/create/create.js'), path.join(out, 'create.js'));
  fs.cpSync(from('projects/create/templates'), path.join(out, 'templates'), { recursive: true });
  fs.cpSync(from('app'), path.join(out, 'templates/tienda/app'), { recursive: true });
  fs.copyFileSync(from('app/jsconfig.json'), path.join(out, 'templates/minima/app/jsconfig.json'));
  for (const file of filesIn(path.join(out, 'templates'))) if (/\.(m?js|json|md)$/.test(file)) editFile(file, (text) => withLinks(withVersions(text)));
  console.log('dist/create');
}

module.exports = { buildCreatePackage, buildLibs, buildRuntimePackage, buildRuntimeTools };
