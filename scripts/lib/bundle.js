/**
 * Empaqueta lo que usan los HTML de una app: sus módulos, hojas de estilo y pantallas.
 * No escribe nada. `build-app.js` guarda el resultado; `dev-server.js` solo mira los errores.
 *
 * Los imports se resuelven como en el navegador (ruta exacta, con extensión, o
 * el `importmap` del HTML): así lo que funciona en `npm start` funciona publicado.
 * Lo demás es una librería de npm: `npm.js`.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');
const { isFile } = require('./http');
const { rewriteTags } = require('./html');
const { conditionsFor, dynamicCjs, explain, findPackage, isBare, packageRules } = require('./npm');

/** Carpeta de los archivos con hash: su contenido no cambia nunca y se pueden guardar en caché para siempre. */
const HASHED = 'immutable';
const WIDGET_URL = '/ux-driven-viewer.js';
/** Los textos del framework en otro idioma, que van junto al widget: `/ux-driven-viewer.en.js`. */
const LANGUAGE_URL = /^\/ux-driven-viewer\.[\w-]+\.js$/;
const CODE = /\.([cm]?[jt]s|css)$/;
const EXTERNAL = /^([a-z][a-z\d+.-]*:|\/\/)/i;
/** Lo que no es de la app cuando su carpeta es también la raíz del proyecto. */
const PROJECT_FILES = /^(node_modules|package(-lock)?\.json|yarn\.lock|pnpm-(lock|workspace)\.yaml|[jt]sconfig\.json|ux\.config\.m?js|[^/]*\.md)$/;

/** Las pruebas de la app no se publican. */
const TESTS = /\.(test|spec)\.[cm]?js$/;

const slash = (file) => file.replaceAll('\\', '/');
/** El archivo que acompaña al widget, si `url` pide uno y existe. */
function languageFile(url, widget) {
  const file = LANGUAGE_URL.test(url) && path.join(path.dirname(widget), url);
  return file && isFile(file) ? file : null;
}
const hashOf = (content) => crypto.createHash('sha256').update(content).digest('hex').slice(0, 8).toUpperCase();
const lineOf = (text, index) => text.slice(0, index).split('\n').length;

/** Los archivos de la app, relativos a su carpeta. Sin ocultos ni los del proyecto. */
function listFiles(app, out, folder = '') {
  return fs.readdirSync(path.join(app, folder), { withFileTypes: true }).flatMap((entry) => {
    const name = folder + entry.name;
    const full = path.join(app, name);
    if ((entry.name.startsWith('.') && name !== '.well-known') || full === out || (!folder && PROJECT_FILES.test(name)) || TESTS.test(name)) return [];
    return fs.statSync(full).isDirectory() ? listFiles(app, out, `${name}/`) : [name];
  });
}

/**
 * Las rutas de `createApp` con `() => import(...)`, sacadas del código ya compilado, que siempre se escribe igual.
 * Las que no se reconozcan, y `*`, se descargan al abrirlas. `filesOf`: lo que necesita una pantalla.
 */
function routesIn(code, base, filesOf) {
  const found = [...code.matchAll(/["'](\/[^"']*)["']:(?:\{[^{}]*?\bscreen:)?\(\)=>import\(["']([^"']+)["']\)/g)];
  const params = (route) => route.split('/:').length;
  return found
    .map(([, route, url]) => ({ route, files: filesOf(url.slice(base.length + 1)) }))
    .filter(({ files }) => files.length > 0)
    .sort((a, b) => params(a.route) - params(b.route)) // como el router: gana la que tiene menos partes variables
    .map(({ route, files }) => {
      const segments = route.split('/').filter(Boolean).map((part) => (part.startsWith(':') ? '[^/]+' : encodeURI(part).replace(/[.+?^${}()|[\]\\*]/g, '\\$&')));
      return [`^${[base, ...segments].join('/')}/?$`, files.map((file) => `${base}/${file}`)];
    });
}

/** El nombre del importmap que vale para `asked`, si hay uno. */
const mappedBy = (imports, asked) => Object.keys(imports).filter((name) => name === asked || (name.endsWith('/') && asked.startsWith(name))).sort((a, b) => b.length - a.length)[0];

/** Un error de esbuild (o nuestro) como `{ text, file, line, column, code }`. */
function toProblem({ text, location }) {
  const missing = /^No matching export in "(.+)" for import "(.+)"$/.exec(text);
  if (/^This "import" expression will not be bundled/.test(text)) {
    text = 'Este import() usa una variable: lo que importe no se publica. Deja escritos el comienzo y el final, como en import(`./screens/${nombre}.js`).';
  }
  const noMatch = /^Could not resolve import\("(.+)"\)$/.exec(text);
  if (noMatch) text = `Ningún archivo coincide con "${noMatch[1]}".`;
  const syntax = /^(Expected|Unexpected|Unterminated|Syntax error)/.test(text);
  return {
    text: missing ? `"${missing[1]}" no exporta "${missing[2]}".` : syntax ? `Error de sintaxis: ${text}` : text,
    // Una línea larguísima es de un archivo minificado: no ayuda verla.
    ...(location ? { file: slash(location.file), line: location.line, column: location.column + 1, code: location.lineText.length > 500 ? '' : location.lineText } : {}),
  };
}

function formatProblem({ text, file, line, column, code }) {
  if (!file) return text;
  return `${file}:${line}:${column}  ${text}${code ? `\n    ${code}\n    ${' '.repeat(column - 1)}^` : ''}`;
}

class BuildError extends Error {
  constructor(problems) {
    super(problems.map(formatProblem).join('\n\n'));
    this.problems = problems;
  }
}

/**
 * @param {object} options
 * @param {string} options.app       carpeta de la app, con su index.html
 * @param {string} [options.out]     carpeta de salida, para no leerla si está dentro de la app
 * @param {string} options.widget    archivo ux-driven-viewer.js
 * @param {string} [options.widgetUrl]
 * @param {string} [options.base]    '' o '/carpeta'
 * @param {boolean} [options.sourcemap]
 * @param {{ imports: object, packages: Map }} [options.dev]  para el servidor de desarrollo: las librerías de npm no se
 *   empaquetan. Deja aquí el importmap y las que se usan: `nombre` (en un CSS, `css:nombre`) -> `{ path, texts }`
 */
async function bundleApp({ app, out, widget, widgetUrl = WIDGET_URL, base = '', sourcemap = false, dev }) {
  app = fs.realpathSync(app);
  if (out && fs.existsSync(out)) out = fs.realpathSync(out);
  const all = listFiles(app, out);
  const pages = all.filter((name) => name.endsWith('.html')).map((name) => ({ name, html: fs.readFileSync(path.join(app, name), 'utf8') }));
  if (!all.includes('index.html')) throw new BuildError([{ text: `No hay index.html en ${app}.` }]);

  const problems = [];
  const warnings = new Set();
  const outputs = new Map(); // archivo publicado -> contenido
  const published = new Map(); // archivo de la app -> su URL con hash
  const referenced = new Set(); // archivos que el código pide tal cual, con new URL(...)
  const inline = new Map(); // <script type="module"> con imports
  const scripts = []; // los demás scripts escritos en un HTML: solo se revisan
  const entries = new Map();
  const classics = new Map();
  const imports = dev?.imports ?? {}; // de los <script type="importmap">

  const add = (name, content) => {
    const extension = path.extname(name);
    const file = `${HASHED}/${path.basename(name, extension)}-${hashOf(content)}${extension}`;
    outputs.set(file, content);
    return `${base}/${file}`;
  };

  /** El archivo local al que apunta una URL de un HTML: su nombre, o `null` si es externa o no es un archivo. */
  const localName = (url, page) => {
    if (!url || url.startsWith('#') || EXTERNAL.test(url)) return null;
    let name;
    try {
      name = decodeURIComponent(new URL(url, `http://x/${page.name}`).pathname);
    } catch {
      return null;
    }
    if (name === widgetUrl) return widgetUrl;
    return isFile(path.join(app, name)) ? name.slice(1) : null;
  };

  /** Lo que hay que empaquetar de una etiqueta, si algo. */
  function entryOf({ name, attributes, content }, page) {
    const isModule = attributes.type?.toLowerCase() === 'module';
    if (name === 'script' && attributes.src === undefined) {
      if (!isModule || !/\bimport\b/.test(content)) return null;
      return { kind: 'inline', key: `inline:${hashOf(page.name + content)}` };
    }
    const isStyle = name === 'link' && /(^|\s)stylesheet(\s|$)/i.test(attributes.rel ?? '');
    const attribute = name === 'script' ? 'src' : isStyle ? 'href' : name === 'ux-driven-viewer' ? 'screen' : null;
    if (!attribute || !attributes[attribute]) return null;
    const key = localName(attributes[attribute], page);
    if (!key) {
      if (isModule && !EXTERNAL.test(attributes[attribute])) problems.push({ text: `${page.name} carga "${attributes[attribute]}", y ese archivo no existe.` });
      else if (!EXTERNAL.test(attributes[attribute])) warnings.add(`${page.name} usa "${attributes[attribute]}", que no está en la carpeta de la app: se deja igual.`);
      return null;
    }
    if (key === widgetUrl) return { kind: 'widget', key, attribute };
    return { kind: name === 'script' && !isModule ? 'classic' : 'entry', key, attribute };
  }

  for (const page of pages) {
    rewriteTags(page.html, (tag) => {
      if (tag.name === 'script' && tag.attributes.type === 'importmap') {
        try {
          Object.assign(imports, JSON.parse(tag.content).imports);
        } catch (error) {
          problems.push({ text: `El importmap de ${page.name} no es un JSON válido: ${error.message}` });
        }
      }
      const entry = entryOf(tag, page);
      if (tag.name === 'script' && tag.attributes.src === undefined) {
        const script = { page, content: tag.content, line: lineOf(page.html, page.html.indexOf(tag.content)) };
        if (entry) inline.set(entry.key, script);
        // Otro `type` (JSON, una plantilla...) no es código.
        else if (/^(|module|(text|application)\/javascript)$/i.test(tag.attributes.type ?? '')) scripts.push({ ...script, isModule: tag.attributes.type === 'module' });
      }
      if (entry?.kind === 'classic') classics.set(entry.key, page.name);
      if (entry?.kind === 'entry' || entry?.kind === 'inline') entries.set(entry.key, { in: entry.key, out: entry.kind === 'inline' ? 'inline' : entry.key.replace(/\.\w+$/, '') });
    });
  }

  function checkClassic(code, where) {
    if (/\bimport\(\s*["'`](?!https?:|\/\/)/.test(code)) {
      problems.push({ text: `Un script de ${where} usa import() sin ser un módulo. Ponle type="module" para poder empaquetar lo que importa.` });
    }
  }

  const problemAt = (file, source, index, text) => {
    const start = source.lastIndexOf('\n', index - 1) + 1;
    return { text, location: { file: slash(path.relative(app, file)), line: lineOf(source, index), column: index - start, lineText: source.slice(start).split('\n', 1)[0] } };
  };

  const mode = dev ? 'development' : 'production';
  /** Los archivos de la app. Lo que importe otro, que será de una librería, no sigue estas reglas. */
  const own = new Set();
  const ownFile = (file) => (own.add(file), file);

  /** `import 'swiper'` o, en un CSS, `@import 'swiper/css'`, escrito en la app. */
  async function importPackage(asked, { css, resolveDir, importer, namespace }) {
    const found = await findPackage(asked, { folder: resolveDir, css, mode });
    if (found.error) return { errors: [{ text: found.error }] };
    if (!dev) return css ? found : null; // lo resuelve esbuild, que sabe más del paquete
    const key = css ? `css:${asked}` : asked;
    if (!dev.packages.has(key)) dev.packages.set(key, { path: found.path, texts: new Set() });
    if (!css) dev.packages.get(key).texts.add(namespace === 'inline' ? inline.get(`inline:${importer}`).content : fs.readFileSync(importer, 'utf8'));
    return { path: asked, external: true };
  }

  let dynamic = new Set();
  const browserLike = {
    name: 'como-el-navegador',
    setup(build) {
      const fromPackage = packageRules(build, { mode, warn: (text) => warnings.add(text), dynamic });
      build.onResolve({ filter: /.*/ }, async (request) => {
        const { path: asked, kind, resolveDir, importer, namespace } = request;
        if (kind !== 'entry-point' && namespace !== 'inline' && !own.has(importer)) return fromPackage(request);
        if (kind === 'entry-point') return asked.startsWith('inline:') ? { path: asked.slice('inline:'.length), namespace: 'inline' } : { path: ownFile(path.join(app, asked)) };
        const isCss = kind === 'url-token' || kind === 'import-rule';
        const prefix = mappedBy(imports, asked);
        const target = isCss || prefix === undefined ? asked : imports[prefix] + asked.slice(prefix.length);
        if (/^(data:|#)/.test(target)) return undefined;
        const isPackage = kind !== 'url-token' && target === asked && prefix === undefined && isBare(asked);
        if (isPackage && !(isCss && isFile(path.join(resolveDir, asked)))) return (await importPackage(asked, { css: isCss, resolveDir, importer, namespace })) ?? fromPackage(request);
        if (EXTERNAL.test(target)) return { path: target, external: true };
        const [, name, suffix] = /^([^?#]*)(.*)$/s.exec(target);
        if (!isCss && !/^\.{0,2}\//.test(name)) {
          return { errors: [{ text: `"${target}" no es una ruta ("./...") ni una URL${prefix === undefined ? '' : `. Es lo que dice de "${asked}" el <script type="importmap">`}.` }] };
        }
        if (!isCss && !/\.(m?js|json)$/.test(name)) {
          return { errors: [{ text: `"${asked}" no se puede importar desde JavaScript: solo archivos .js y .json, con su extensión.` }] };
        }
        const file = name === widgetUrl ? widget : languageFile(name, widget) ?? path.join(name.startsWith('/') || prefix !== undefined ? app : resolveDir, decodeURI(name));
        if (isFile(file)) return { path: ownFile(file), suffix, pluginData: { isAsset: kind === 'url-token' } };
        if (kind === 'url-token' && name.startsWith('/')) {
          warnings.add(`Un CSS usa url(${asked}), que no está en la carpeta de la app: se deja igual.`);
          return { path: asked, external: true };
        }
        return { errors: [{ text: `No existe el archivo "${asked}".` }] };
      });

      build.onLoad({ filter: /.*/, namespace: 'inline' }, ({ path: key }) => {
        const { page, content } = inline.get(`inline:${key}`);
        return { contents: content, resolveDir: path.join(app, path.dirname(page.name)), loader: 'js' };
      });

      // `new URL('../img/foto.png', import.meta.url)`: al empaquetar, el módulo cambia de carpeta.
      build.onLoad({ filter: /.*/ }, ({ path: file, pluginData }) => (pluginData?.isAsset ? { contents: fs.readFileSync(file), loader: 'file' } : undefined));

      build.onLoad({ filter: /\.m?js$/ }, async ({ path: file }) => {
        const source = file === widget || !own.has(file) ? '' : fs.readFileSync(file, 'utf8');
        if (!source.includes('import.meta.url')) return undefined;
        // Sin comentarios: lo que mencionen no tiene por qué existir. Si no compila, ya lo dirá esbuild.
        const code = await esbuild.transform(source, { charset: 'utf8', logLevel: 'silent', tsconfigRaw: {} }).then((result) => result.code, () => '');
        if (!code.includes('import.meta.url')) return undefined;
        const errors = [];
        const contents = source.replace(/new URL\(\s*(["'`])([^"'`$]+)\1\s*,\s*import\.meta\.url\s*,?\s*\)/g, (match, _, url, index) => {
          if (EXTERNAL.test(url) || !code.includes(url)) return match;
          const [, name, suffix] = /^([^?#]*)(.*)$/s.exec(url);
          const asset = path.join(name.startsWith('/') ? app : path.dirname(file), decodeURI(name));
          const relative = slash(path.relative(app, asset)).replace(/[^/]$/, (end) => (/(^|\/)\.{0,2}$/.test(name) ? `${end}/` : end));
          if (!fs.existsSync(asset) || relative.startsWith('../')) errors.push(problemAt(file, source, index, `No existe el archivo "${url}".`));
          referenced.add(relative);
          return `new URL(${JSON.stringify(`${base}/${encodeURI(relative)}${suffix}`)}, location.origin)`;
        });
        if (contents.includes('import.meta.url')) {
          warnings.add(`${slash(path.relative(app, file))} usa import.meta.url, que al publicar es otra ruta. Con un archivo fijo sí funciona: new URL('./foto.png', import.meta.url).`);
        }
        return { contents, loader: 'js', errors };
      });
    },
  };

  /** Un mensaje sobre un script escrito en un HTML, con la línea que tiene en ese HTML. */
  const inPage = (message, { page, line }) => ({ ...message, location: { ...message.location, file: page.name, line: message.location.line + line - 1 } });

  const names = `${HASHED}/[name]-[hash]`;
  const inputs = new Set();
  const preloads = new Map(); // entrada -> los trozos que importa
  const routes = new Map(); // entrada -> lo que descarga cada una de sus rutas: [[expresión, urls]]
  if (entries.size > 0) {
    const build = () => esbuild
      .build({
        absWorkingDir: app,
        entryPoints: [...entries.values()],
        outdir: app,
        write: false,
        metafile: true,
        bundle: true,
        splitting: true,
        format: 'esm',
        minify: true,
        charset: 'utf8',
        sourcemap: sourcemap ? 'linked' : false,
        entryNames: names,
        chunkNames: names,
        assetNames: names,
        publicPath: base || '/',
        // El tsconfig y el "browserslist" de quien use esto no deben cambiar el resultado.
        tsconfigRaw: {},
        conditions: conditionsFor(mode),
        logLevel: 'silent',
        logOverride: { 'unsupported-dynamic-import': 'warning' },
        plugins: [browserLike],
      })
      .catch((error) => {
        if (!error.errors) throw error;
        return { errors: error.errors, warnings: error.warnings };
      });
    let result = await build();
    dynamic = dynamicCjs(result.metafile ?? { inputs: {} }, app);
    if (dynamic.size > 0) result = await build();

    const fromInline = (message) => {
      const source = inline.get(message.location?.file);
      return source ? inPage(message, source) : message;
    };
    problems.push(...result.errors.map(fromInline).map((error) => toProblem(explain(error, app))));
    result.warnings.filter(({ location }) => !location || (path.resolve(app, location.file) !== widget && !/(^|\/)node_modules\//.test(slash(location.file)))).map(fromInline).map(toProblem).forEach((warning) => warnings.add(formatProblem(warning)));

    for (const file of result.outputFiles ?? []) outputs.set(slash(path.relative(app, file.path)), Buffer.from(file.contents));
    const built = result.metafile?.outputs ?? {};
    Object.keys(result.metafile?.inputs ?? {}).forEach((name) => inputs.add(name));
    const chunksOf = (name, seen = new Set()) => {
      for (const { path: chunk, kind, external } of built[name].imports) {
        if (kind === 'import-statement' && !external && !seen.has(chunk)) chunksOf(chunk, seen.add(chunk));
      }
      return seen;
    };
    for (const [name, { entryPoint, inputs: from }] of Object.entries(built)) {
      const source = entryPoint ?? (CODE.test(name) || name.endsWith('.map') ? null : Object.keys(from)[0]?.replace(/[?#].*$/, '')); // `url(fuente.woff2?v=1)`
      if (!source) continue;
      published.set(source, `${base}/${name}`);
      if (!entryPoint || !name.endsWith('.js')) continue;
      const chunks = [...chunksOf(name)];
      preloads.set(source, chunks.map((chunk) => `${base}/${chunk}`));
      if (entries.has(source)) routes.set(source, routesIn([name, ...chunks].map((file) => String(outputs.get(file))).join('\n'), base, (screen) => (built[screen] ? [screen, ...chunksOf(screen)].filter((file) => !chunks.includes(file)) : [])));
    }
  }

  for (const { isModule, ...script } of scripts) {
    if (!isModule) checkClassic(script.content, script.page.name);
    try {
      await esbuild.transform(script.content, { format: isModule ? 'esm' : undefined, logLevel: 'silent', tsconfigRaw: {} });
    } catch (error) {
      problems.push(...error.errors.map((message) => toProblem(inPage(message, script))));
    }
  }
  for (const [name, page] of classics) {
    const source = fs.readFileSync(path.join(app, name), 'utf8');
    try {
      const { code } = await esbuild.transform(source, { minify: true, sourcefile: name, logLevel: 'silent', tsconfigRaw: {} });
      checkClassic(code, `${page} (${name})`);
      published.set(name, add(name, code));
      inputs.add(name);
    } catch (error) {
      problems.push(...error.errors.map(toProblem));
    }
  }

  if (problems.length > 0) throw new BuildError(problems);
  return { app, all, pages, inputs, outputs, published, preloads, routes, referenced, warnings, entryOf, localName, add, isMapped: (asked) => mappedBy(imports, asked) !== undefined };
}

module.exports = { BuildError, CODE, HASHED, WIDGET_URL, bundleApp, formatProblem, languageFile, mappedBy, slash, toProblem };
