/**
 * Las librerías de npm con `uxdriven dev`. El navegador no sabe qué es "swiper": se empaquetan todas juntas, para que lo
 * que comparten sea lo mismo, y en el código de la app se cambia su nombre por la URL del resultado.
 * Se guarda en memoria. No se sirve ningún otro archivo de node_modules.
 */
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');
const { mappedBy, slash, toProblem } = require('./bundle');
const { isFile } = require('./http');
const { DYNAMIC, conditionsFor, dynamicCjs, explain, findImports, findPackage, packageRules } = require('./npm');

const PREFIX = '/__npm/';
/** Lo que escribe cada gestor de paquetes al terminar de instalar. */
const LOCKS = ['package-lock.json', 'npm-shrinkwrap.json', 'yarn.lock', 'pnpm-lock.yaml', 'bun.lock', 'bun.lockb', 'node_modules/.package-lock.json', 'node_modules/.modules.yaml', 'node_modules/.yarn-state.yml'];
const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;

const literal = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** `{ a, b as c, d: e }` -> a, b, d */
const namesIn = (list) =>
  list
    .replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '')
    .split(',')
    .map((part) => part.trim().split(/\s+as\s+|\s*[:=]/)[0])
    .filter((name) => IDENTIFIER.test(name));

/** Los nombres que `code` toma de `asked`: `{ a } from`, y `x.a` o `{ a } = x` de un `* as x from`. Uno de más no molesta. */
function namesUsed(code, asked) {
  const all = (pattern) => [...code.matchAll(new RegExp(pattern, 'g'))].map((match) => match[1]);
  const from = `\\s*from\\s*["']${literal(asked)}["']`;
  return [
    ...all(`\\{([^{}]*)\\}${from}`).flatMap(namesIn),
    ...all(`\\*\\s*as\\s+([\\w$]+)${from}`).map(literal).flatMap((name) => [
      ...all(`(?<![\\w$.])${name}\\s*\\??\\.\\s*([A-Za-z_$][\\w$]*)`),
      ...all(`\\{([^{}]*)\\}\\s*=\\s*${name}(?![\\w$])`).flatMap(namesIn),
    ]),
  ];
}

/** ¿Usa `code` algo de un paquete CommonJS que no se le pidió al empaquetarlo? */
const lacksNames = ({ isCjs, names }, code, asked) => isCjs && namesUsed(code, asked).some((name) => !names.has(name));

/** Los nombres que exporta un archivo CommonJS, los que se puedan saber sin ejecutarlo. */
function namesExported(name, { inputs, root }, seen = new Set()) {
  if (seen.has(name) || inputs[name]?.format !== 'cjs') return [];
  seen.add(name);
  const code = fs.readFileSync(path.resolve(root, name), 'utf8');
  const all = (pattern) => [...code.matchAll(pattern)].map((match) => match[1]);
  const others = all(/(?:module\.exports\s*=|__exportStar\(|__reExport\([\w$]+,)\s*require\(["']([^"']+)["']\)/g);
  return [
    ...all(/\bexports\.([A-Za-z_$][\w$]*)\s*=(?!=)/g),
    ...all(/\bdefineProperty\(\s*exports\s*,\s*["']([\w$]+)["']/g),
    ...all(/\bmodule\.exports\s*=\s*\{([^{}]*)\}/g).flatMap(namesIn),
    ...others.flatMap((asked) => namesExported(inputs[name].imports.find(({ original }) => original === asked)?.path, { inputs, root }, seen)),
  ];
}

const stampOf = (file) => {
  const stat = fs.statSync(file, { throwIfNoEntry: false });
  return stat ? `${stat.mtimeMs}:${stat.size}` : '';
};

function createPackages(app) {
  app = fs.realpathSync(app);
  /** Las carpetas donde puede estar instalado algo: la de la app y las que la contienen. */
  const folders = [];
  for (let at = app; ; at = path.dirname(at)) {
    if (isFile(path.join(at, 'package.json')) || fs.existsSync(path.join(at, 'node_modules'))) folders.push(at);
    if (path.dirname(at) === at) break;
  }

  /** `swiper`, o `css:swiper/css` -> `{ path, names }`: su archivo y los nombres que se le piden. */
  const packages = new Map();
  /** Los últimos resultados: `{ files, urls }`. Una página abierta puede pedir todavía algo del anterior. */
  let builds = [];
  let problems = [];
  let stamp;
  let count = Date.now();
  let queue = Promise.resolve();

  const stampNow = () => [...folders.flatMap((folder) => LOCKS.map((name) => path.join(folder, name))), ...[...packages.values()].map((entry) => entry.path)].map(stampOf).join();

  /** `cjs`: los archivos CommonJS y los nombres que exportan. `dynamic`: los que descarga con `import()` una librería. */
  async function bundle(cjs, dynamic) {
    const names = new Map(); // archivo -> cómo se llama su resultado
    for (const [key, { path: file }] of packages) {
      const name = key.replace(/^css:/, '').replaceAll('/', '__').replace(/[^\w@.-]/g, '_');
      if (!names.has(file)) names.set(file, [...names.values()].includes(name) ? `${name}-${names.size}` : name);
    }
    const rules = {
      name: 'librerias',
      setup(build) {
        const fromPackage = packageRules(build, { mode: 'development', warn: (text) => console.warn(`Aviso: ${text}`), dynamic });
        build.onResolve({ filter: /.*/ }, (request) => {
          if (request.kind === 'entry-point' && request.path.startsWith(`${DYNAMIC}:`)) return { path: request.path.slice(DYNAMIC.length + 1), namespace: DYNAMIC };
          if (request.kind === 'entry-point') return cjs.has(request.path) ? { path: request.path, namespace: 'nombres' } : undefined;
          return ['nombres', DYNAMIC].includes(request.namespace) ? undefined : fromPackage(request);
        });
        // Un módulo CommonJS solo tendría `default`.
        build.onLoad({ filter: /.*/, namespace: 'nombres' }, ({ path: file }) => ({
          contents: `export { ${['default', ...cjs.get(file)].join(', ')} } from ${JSON.stringify(file)};`,
          resolveDir: path.dirname(file),
        }));
        build.onLoad({ filter: /.*/ }, ({ path: file, pluginData }) => (pluginData?.isAsset ? { contents: fs.readFileSync(file), loader: 'file' } : undefined));
      },
    };
    return esbuild.build({
      absWorkingDir: app,
      // Un `import()` de CommonJS tiene su propio archivo, que comparte lo demás con el otro.
      entryPoints: [...names].flatMap(([file, name]) => [{ in: file, out: name }, ...(cjs.has(file) ? [{ in: `${DYNAMIC}:${file}`, out: `${name}.import` }] : [])]),
      outdir: path.join(app, 'npm'), // no se escribe
      write: false,
      metafile: true,
      bundle: true,
      splitting: true,
      format: 'esm',
      charset: 'utf8',
      conditions: conditionsFor('development'),
      tsconfigRaw: {},
      logLevel: 'silent',
      plugins: [rules],
    });
  }

  async function rebuild() {
    if (packages.size === 0) return;
    let result = await bundle(new Map(), new Set());
    const dynamic = dynamicCjs(result.metafile, app);
    const { inputs } = result.metafile;
    const relative = (file) => slash(path.relative(app, file));
    const cjs = new Map();
    for (const entry of packages.values()) {
      const { path: file, names } = entry;
      entry.isCjs = inputs[relative(file)]?.format === 'cjs';
      if (!entry.isCjs) continue;
      const all = [...(cjs.get(file) ?? []), ...names, ...namesExported(relative(file), { inputs, root: app })];
      cjs.set(file, [...new Set(all)].filter((name) => name !== 'default' && name !== '__esModule'));
    }
    if (cjs.size + dynamic.size > 0) result = await bundle(cjs, dynamic);

    const id = (count++).toString(36);
    const files = new Map(result.outputFiles.map((file) => [`${PREFIX}${id}/${path.basename(file.path)}`, file.contents]));
    const urlOf = new Map(
      Object.entries(result.metafile.outputs)
        .filter(([, { entryPoint }]) => entryPoint)
        .map(([name, { entryPoint }]) => [entryPoint.startsWith(DYNAMIC) ? entryPoint : path.resolve(app, entryPoint.replace(/^nombres:/, '')), `${PREFIX}${id}/${path.basename(name)}`]),
    );
    const urls = new Map([...packages].map(([key, { path: file }]) => [key, urlOf.get(file)]));
    const dynamicUrls = new Map([...packages].map(([key, { path: file }]) => [key, urlOf.get(`${DYNAMIC}:${file}`)]));
    builds = [{ files, urls, dynamicUrls }, ...builds].slice(0, 2);
  }

  async function use(wanted, only) {
    let isStale = stamp !== undefined && stampNow() !== stamp;
    if (only && problems.length > 0) for (const key of packages.keys()) if (!wanted.has(key)) packages.delete(key);
    if (isStale) {
      // Otra versión puede tener sus archivos en otro sitio, o ya no estar.
      for (const [key, entry] of packages) {
        const css = key.startsWith('css:');
        const { path: file } = await findPackage(css ? key.slice(4) : key, { folder: app, css, mode: 'development' });
        if (file) entry.path = file;
        else if (!wanted.has(key)) packages.delete(key);
      }
    }
    for (const [key, { path: file, texts }] of wanted) {
      const entry = packages.get(key) ?? { names: new Set() };
      isStale ||= entry.path !== file;
      entry.path = file;
      packages.set(key, entry);
      isStale ||= [...texts].some((text) => lacksNames(entry, text, key));
      [...texts].flatMap((text) => namesUsed(text, key)).forEach((name) => entry.names.add(name));
    }
    stamp = stampNow();
    if (!isStale && (problems.length === 0 || !only)) return { problems, hasChanged: false };
    const hadBuild = builds.length > 0;
    try {
      await rebuild();
      problems = [];
    } catch (error) {
      problems = error.errors?.map((message) => toProblem(explain(message, app))) ?? [{ text: error.message }];
    }
    return { problems, hasChanged: hadBuild };
  }

  return {
    /**
     * Prepara las librerías de `wanted` (`nombre` -> `{ path, texts }`), si no lo están ya. `texts`: el código que las
     * importa. `only`: no se usa ninguna otra. Devuelve los problemas y si cambia la URL de las que ya había.
     */
    use(wanted, { only = false } = {}) {
      const result = queue.then(() => use(wanted, only));
      queue = result.catch(() => {});
      return result;
    },

    read: (url) => builds.map(({ files }) => files.get(url)).find(Boolean),

    /** El código de un archivo de la app con las URL de las librerías. Cada línea sigue en su sitio. */
    async rewrite(code, { css, folder, imports, use: prepare }) {
      const search = async () =>
        (await findImports(code, { css })).filter(({ asked }) => (css ? !isFile(path.join(folder, asked)) : mappedBy(imports, asked) === undefined));
      const key = (asked) => (css ? `css:${asked}` : asked);
      let found = await search();
      if (found.length === 0) return code;

      const wanted = new Map();
      for (const { asked } of found) {
        const known = packages.get(key(asked));
        if (known && builds[0]?.urls.has(key(asked)) && !lacksNames(known, code, asked)) continue;
        const { path: file } = await findPackage(asked, { folder: fs.realpathSync(folder), css, mode: 'development' });
        if (file) wanted.set(key(asked), { path: file, texts: new Set([code]) });
      }
      if (wanted.size > 0) await prepare(wanted);

      const { urls, dynamicUrls } = builds[0] ?? { urls: new Map() };
      // Cada vuelta cambia los que encuentra, que de un nombre repetido puede ser solo el primero.
      while ((found = found.filter(({ asked }) => urls.has(key(asked)))).length > 0) {
        for (const { asked, start, end, isDynamic } of found.reverse()) {
          const url = JSON.stringify((isDynamic && dynamicUrls.get(key(asked))) || urls.get(key(asked)));
          code = code.slice(0, start) + (/^url\(/i.test(code.slice(start, end)) ? `url(${url})` : url) + code.slice(end);
        }
        found = await search();
      }
      return code;
    },

    /** Avisa cuando se instala o se quita algo. */
    watch(onChange) {
      const watchers = [];
      for (const folder of folders) {
        for (const [at, prefix] of [[folder, ''], [path.join(folder, 'node_modules'), 'node_modules/']]) {
          if (!fs.existsSync(at)) continue;
          const watcher = fs.watch(at, (_, name) => LOCKS.includes(prefix + name) && onChange());
          watchers.push(watcher.on('error', () => watcher.close()));
        }
      }
      return () => watchers.forEach((watcher) => watcher.close());
    },
  };
}

module.exports = { PREFIX, createPackages };
