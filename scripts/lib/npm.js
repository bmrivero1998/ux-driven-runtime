/**
 * Las librerías de npm que importa una app: `import Swiper from 'swiper'` y, en un .css, `@import 'swiper/css'`.
 * Lo que comparten la compilación (`bundle.js`) y el servidor de desarrollo (`npm-dev.js`). Guía: docs/tools.md
 */
const fs = require('fs');
const { builtinModules } = require('module');
const path = require('path');
const esbuild = require('esbuild');
const { isFile } = require('./http');

const EXTERNAL = /^([a-z][a-z\d+.-]*:|\/\/)/i;
/** Lo que elige un paquete con varias versiones. Al poner una, esbuild quita `module`, que es suya. */
const conditionsFor = (mode) => ['module', mode];
/** Marca lo que se deja resolver a esbuild. */
const NATIVE = Symbol('esbuild');
const STUB = 'ux-npm';
const DYNAMIC = 'ux-import';

const isNodeModule = (name) => name.startsWith('node:') || builtinModules.includes(name);
/** `swiper/modules`, y no `./x.js`, `/x.js`, `https://...` ni `#x`. */
const isBare = (name) => /^[^./#\\]/.test(name) && (!EXTERNAL.test(name) || name.startsWith('node:'));
/** `@a/b/c` -> `@a/b` */
const packageOf = (name) => name.split('/', name[0] === '@' ? 2 : 1).join('/');

/** ¿Está instalado, visto desde `folder`? */
function isInstalled(name, folder) {
  for (let at = folder; ; at = path.dirname(at)) {
    if (fs.existsSync(path.join(at, 'node_modules', name))) return true;
    if (path.dirname(at) === at) return false;
  }
}

/** Por qué no se encuentra `asked`, y qué hacer. */
function whyMissing(asked, folder) {
  if (isNodeModule(asked)) return `"${asked}" es de Node: no existe en el navegador.`;
  const name = packageOf(asked);
  return isInstalled(name, folder) ? `El paquete "${name}" está instalado, pero no tiene "${asked}".` : `Falta "${name}". Instálala con: npm install ${name}`;
}

/** Un error de esbuild que viene de una librería, dicho para quien la usa. */
function explain(message, root) {
  const missing = /^Could not resolve "(.+)"$/.exec(message.text)?.[1];
  if (missing && isBare(missing)) return { ...message, text: whyMissing(missing, message.location ? path.resolve(root, path.dirname(message.location.file)) : root) };
  const file = /^No loader is configured for "[^"]*" files: (.+)$/.exec(message.text)?.[1];
  return file ? { ...message, text: `"${file}" no es JavaScript ni CSS. Cópialo a la carpeta de la app y usa su ruta.` } : message;
}

/** Dónde está un paquete o su hoja de estilos (`css`), visto desde `folder`. `null` si no se encuentra. */
async function locate(asked, { folder, css, mode }) {
  let found;
  const plugin = {
    name: 'localizar',
    setup: (build) => build.onStart(async () => void (found = await build.resolve(asked, { kind: css ? 'import-rule' : 'import-statement', resolveDir: folder }))),
  };
  // `style`: la hoja de estilos de un paquete, en su `exports` o suelta en su package.json.
  const options = css ? { conditions: ['style', mode], mainFields: ['style', 'main'] } : { conditions: conditionsFor(mode) };
  await esbuild.build({ ...options, stdin: { contents: '' }, platform: 'browser', write: false, logLevel: 'silent', tsconfigRaw: {}, plugins: [plugin] });
  return found.errors.length > 0 || found.external ? null : found.path;
}

const isCssFile = (file) => /\.css$/i.test(file ?? '');

/**
 * Un import de la app con el nombre de un paquete: `{ path }` o `{ error }`.
 * `folder` es la del archivo que lo pide.
 */
async function findPackage(asked, { folder, css, mode }) {
  if (!css && /^@uxdriven\/(runtime(\/ux-driven-viewer.*)?|(core|engine)(?!\/en$)(\/.*)?)$/.test(asked)) return { error: 'El framework no se importa: ya está en la página, en el global UXDriven.' };
  const file = await locate(asked, { folder, css, mode });
  if (css) {
    if (isCssFile(file)) return { path: file };
    if (file) return { error: `"${asked}" no dice cuál es su hoja de estilos. Escribe su ruta, como en @import '${packageOf(asked)}/dist/archivo.css';` };
    // `@import 'base.css'` también puede ser un archivo de la app.
    return { error: /\.css$/i.test(asked) && !isInstalled(packageOf(asked), folder) ? `No existe el archivo "${asked}". Si es de una librería, instálala con: npm install ${packageOf(asked)}` : whyMissing(asked, folder) };
  }
  if (isCssFile(file) || (!file && !isNodeModule(asked) && isCssFile(await locate(asked, { folder, css: true, mode })))) {
    return { error: `"${asked}" es una hoja de estilos. Ponla en un .css de la app: @import '${asked}';` };
  }
  if (file) return { path: file };
  if (isFile(path.join(folder, asked))) return { error: `"${asked}" es un archivo de la app: escribe "./${asked}".` };
  return { error: whyMissing(asked, folder) };
}

/** Los archivos CommonJS que se descargan con `import()`, según lo que empaquetó esbuild. */
function dynamicCjs({ inputs }, root) {
  const found = Object.values(inputs).flatMap(({ imports }) => imports.filter(({ kind, path: name }) => kind === 'dynamic-import' && inputs[name]?.format === 'cjs'));
  return new Set(found.map(({ path: name }) => path.resolve(root, name)));
}

/**
 * Con esbuild, `import()` de un archivo CommonJS solo da `default`: sus nombres no se conocen hasta ejecutarlo.
 * Este módulo tiene un `then`, que `import()` llama al terminar: así da el objeto de verdad, con todos.
 */
function dynamicRules(build) {
  build.onLoad({ filter: /.*/, namespace: DYNAMIC }, ({ path: file }) => {
    const name = JSON.stringify(file);
    return {
      contents: `import * as all from ${name};
const result = all.default === undefined ? { ...all, default: require(${name}) } : all;
export const then = (resolve) => resolve(result);`,
      resolveDir: path.dirname(file),
    };
  });
}

/** Reglas de esbuild para lo que importan las propias librerías. `warn` recibe los avisos. `dynamic`: ver `dynamicCjs`. */
function packageRules(build, { mode, warn = () => {}, dynamic = new Set() }) {
  dynamicRules(build);
  build.onLoad({ filter: /.*/, namespace: STUB }, ({ path: name }) => ({ contents: name.endsWith('.css') ? '' : `throw new Error(${JSON.stringify(whyMissing(name, ''))})` }));

  return async ({ path: asked, kind, resolveDir, importer, pluginData }) => {
    if (pluginData === NATIVE || /^(data:|#)/.test(asked)) return undefined;
    const resolve = () => build.resolve(asked, { kind, resolveDir, importer, pluginData: NATIVE });
    if (kind === 'dynamic-import' && dynamic.size > 0) {
      const { path: file } = await resolve();
      if (dynamic.has(file)) return { path: file, namespace: DYNAMIC };
    }
    if (kind === 'url-token') {
      if (EXTERNAL.test(asked) || asked.startsWith('/')) return { path: asked, external: true };
      const [, name, suffix] = /^([^?#]*)(.*)$/s.exec(asked);
      const file = path.join(resolveDir, decodeURI(name));
      if (isFile(file)) return { path: file, suffix, pluginData: { isAsset: true } };
      const found = await build.resolve(name, { kind, resolveDir, importer, pluginData: NATIVE });
      return found.errors.length > 0 ? { errors: [{ text: `No existe el archivo "${asked}".` }] } : { path: found.path, suffix, pluginData: { isAsset: true } };
    }
    if (kind === 'import-rule') {
      if (!isBare(asked) || isFile(path.join(resolveDir, asked))) return undefined;
      const found = await findPackage(asked, { folder: resolveDir, css: true, mode });
      return found.error ? { errors: [{ text: found.error }] } : found;
    }
    if (isCssFile(asked)) {
      warn(`"${packageOf(importer.replaceAll('\\', '/').split('/node_modules/').at(-1))}" usa la hoja de estilos "${asked}": añádela con @import en un .css de la app.`);
      return { path: asked, namespace: STUB };
    }
    // Muchas librerías piden algo de Node solo si están en Node: falla al ejecutarse, no al compilar.
    if (isNodeModule(asked) && kind !== 'import-statement' && (await resolve()).errors.length > 0) return { path: asked, namespace: STUB };
    return undefined;
  };
}

/**
 * Los nombres de paquetes que importa un código, con su sitio exacto: `[{ asked, start, end, isDynamic }]`. Los encuentra esbuild,
 * así que un texto o un comentario que parezca un import no cuenta. De un nombre repetido puede dar solo el primero.
 */
async function findImports(code, { css = false } = {}) {
  // Casi ningún archivo importa paquetes: no hace falta analizarlo.
  if (!(css ? /@import\s*(url\(\s*)?["']?[^\s"'./]/i : /\b(from|import)\b(\s|\/\*(?:(?!\*\/).)*\*\/|\()*["'`][^./"'`]/s).test(code)) return [];
  const plugin = {
    name: 'imports',
    setup: (build) =>
      build.onResolve({ filter: /.*/ }, ({ path: asked, kind }) => ({
        path: asked,
        external: true,
        warnings: kind !== 'url-token' && isBare(asked) ? [{ text: asked, detail: { [NATIVE]: true, isDynamic: kind === 'dynamic-import' } }] : [],
      })),
  };
  const { warnings } = await esbuild
    .build({ stdin: { contents: code, loader: css ? 'css' : 'js' }, bundle: true, format: 'esm', write: false, logLevel: 'silent', tsconfigRaw: {}, plugins: [plugin] })
    .catch((error) => error);
  const lines = [0, ...[...code.matchAll(/\r\n|[\n\r\u2028\u2029]/g)].map(({ index, 0: end }) => index + end.length)];
  return (warnings ?? [])
    .filter(({ detail }) => detail?.[NATIVE])
    .map(({ text, detail: { isDynamic }, location: { line, column, length, lineText } }) => {
      const bytes = Buffer.from(lineText); // las columnas de esbuild son bytes
      const start = lines[line - 1] + bytes.subarray(0, column).toString().length;
      return { asked: text, isDynamic, start, end: start + bytes.subarray(column, column + length).toString().length };
    })
    .sort((a, b) => a.start - b.start);
}

module.exports = { DYNAMIC, conditionsFor, dynamicCjs, explain, findImports, findPackage, isBare, isNodeModule, packageOf, packageRules };
