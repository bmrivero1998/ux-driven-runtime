/** Genera la versión publicable de una app: archivos estáticos para cualquier servidor. Guía: docs/tools.md */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { CODE, HASHED, bundleApp, slash } = require('./bundle');
const { injectHead, rewriteTags } = require('./html');
const { isFile } = require('./http');
const { findImports } = require('./npm');
const { prerender } = require('./prerender');

const FONT = /\.(woff2?|ttf|otf|eot)$/i;
/** Lo que puede nombrar un archivo. */
const TEXT = /\.(json|webmanifest|svg|xml|txt|md)$/i;

/**
 * Adelanta la descarga de la pantalla de la URL abierta: sin esto, el navegador no sabe cuál es hasta que ejecuta
 * `index.js`. Va en el HTML, que es el mismo para todas las rutas.
 */
const preloadRoute = (routes) =>
  `<script>for(const[r,f]of ${JSON.stringify(routes).replaceAll('<', '\\u003c')})if(new RegExp(r).test(location.pathname)){` +
  `for(const u of f){const l=document.createElement('link');l.rel='modulepreload';l.href=u;document.head.append(l)}break}</script>`;

const kb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;

/**
 * Recibe lo mismo que `bundleApp`, más `log`. Escribe en `out` solo si todo salió bien.
 * Devuelve los nombres de los archivos publicados y los avisos.
 */
async function buildApp(options) {
  const { out, widget, base = '', log = console.log } = options;
  if (!isFile(widget)) throw new Error(`Falta el widget: ${widget}.`);
  if (!isFile(path.join(options.app, 'index.html'))) throw new Error(`No hay index.html en ${options.app}.`);
  const source = fs.realpathSync(options.app);
  if (`${source}${path.sep}`.startsWith(`${fs.existsSync(out) ? fs.realpathSync(out) : path.resolve(out)}${path.sep}`)) throw new Error(`La carpeta de salida (${out}) contiene la app: se borraría.`);
  if (fs.existsSync(out) && fs.readdirSync(out).length > 0 && !isFile(path.join(out, 'index.html'))) {
    throw new Error(`${out} tiene archivos que no son de una compilación anterior. Vacíala o elige otra carpeta con "out".`);
  }

  const bundle = await bundleApp(options);
  const { app, all, pages, inputs, outputs, published, preloads, routes, referenced, warnings } = bundle;
  const copied = new Map();
  const read = (name) => fs.readFileSync(path.join(app, name));
  const plainUrl = (name) => `${base}/${encodeURI(name)}`;

  let widgetUrl;
  /** La URL publicada de un archivo local, con lo que llevara detrás (`?v=1`, `#icono`). */
  const publicUrl = (url, page, hashed) => {
    const name = bundle.localName(url, page);
    if (!name || name === (options.widgetUrl ?? '/ux-driven-viewer.js')) return null;
    return ((hashed && published.get(name)) || plainUrl(name)) + (/[?#].*$/.exec(url)?.[0] ?? '');
  };
  const cssUrls = (css, page) =>
    css.replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/g, (code, quote, url) => {
      const target = publicUrl(url, page, true);
      return target ? `url(${quote}${target}${quote})` : code;
    });

  /** Las rutas que abre una página, si su código llama a `createApp`. */
  const routesOf = (page) => {
    const found = [];
    rewriteTags(page.html, (tag) => void found.push(...(routes.get(bundle.entryOf(tag, page)?.key) ?? [])));
    return found;
  };

  for (const page of pages) {
    const change = (tag) => {
      const { name, attributes, content } = tag;
      const entry = bundle.entryOf(tag, page);
      if (entry?.kind === 'widget') {
        widgetUrl ??= bundle.add('ux-driven-viewer.js', fs.readFileSync(widget));
        return { attributes: { [entry.attribute]: widgetUrl, integrity: null } };
      }
      if (entry) {
        const before = (preloads.get(entry.key) ?? []).map((url) => `<link rel="modulepreload" href="${url}">`).join('');
        const url = published.get(entry.key);
        return entry.kind === 'inline'
          ? { before, attributes: { src: url }, content: '' }
          : { before: name === 'script' ? before : '', attributes: { [entry.attribute]: url, ...(attributes.integrity ? { integrity: null } : {}) } };
      }
      if (name === 'style') return { content: cssUrls(content, page) };

      const changes = {};
      for (const key of ['src', 'href', 'poster', 'style', 'srcset']) {
        const value = attributes[key];
        if (!value) continue;
        const url =
          key === 'style' ? cssUrls(value, page)
          : key === 'srcset' ? value.replace(/[^\s,]+(?=\s|,|$)/g, (part) => publicUrl(part, page, false) ?? part)
          // Un <a> es para personas (una descarga): conserva el nombre.
          : publicUrl(value, page, name === 'link');
        if (url && url !== value) changes[key] = url;
      }
      return Object.keys(changes).length > 0 ? { attributes: changes } : null;
    };

    // Una política escrita en la página no dejaría ejecutar el script.
    const lazy = routesOf(page);
    let early = lazy.length > 0 && !/http-equiv=["']?content-security-policy/i.test(page.html);
    const hasImportMap = /type=["']?importmap/i.test(page.html);
    const html = rewriteTags(page.html, (tag) => {
      const result = change(tag);
      // Antes de la primera hoja de estilos, que lo haría esperar. Pero nada se puede descargar antes de un importmap.
      const isPlace = hasImportMap ? routes.has(bundle.entryOf(tag, page)?.key) : /^(script|style)$/.test(tag.name) || (tag.name === 'link' && /stylesheet/i.test(tag.attributes.rel ?? ''));
      if (!early || !isPlace) return result;
      early = false;
      return { ...result, before: preloadRoute(lazy) + (result?.before ?? '') };
    });
    copied.set(page.name, Buffer.from(base ? injectHead(html, `<meta name="ux-base" content="${base}">`) : html));
  }

  // Lo demás se copia. El código suelto, solo si algo publicado lo menciona (un service worker,
  // una hoja de `stylesheets`): así no se publica por error un `server.js` que esté en la carpeta.
  const code = all.filter((name) => CODE.test(name));
  for (const name of all) if (!CODE.test(name) && !copied.has(name)) copied.set(name, read(name));
  // `folder`: desde dónde son relativas sus rutas.
  const pending = [...outputs].filter(([name]) => name.endsWith('.js') && `${base}/${name}` !== widgetUrl).map(([, content]) => ({ folder: '', text: String(content) }));
  const addPending = (name) => pending.push({ folder: path.posix.dirname(name), text: String(copied.get(name)) });
  pages.forEach((page) => addPending(page.name));
  const texts = pending.map(({ text }) => text);
  const copyCode = (name) => {
    if (copied.has(name)) return;
    copied.set(name, read(name));
    addPending(name);
  };
  referenced.forEach((name) => CODE.test(name) && copyCode(name));
  for (let i = 0; i < pending.length; i++) {
    for (const name of code) {
      const isLoose = i >= texts.length || !inputs.has(name); // lo que copiamos sin empaquetar necesita sus imports tal cual
      const { folder, text } = pending[i];
      if (isLoose && (text.includes(name) || text.includes(path.posix.relative(folder, name)))) copyCode(name);
    }
  }

  // Un worker, por ejemplo: en desarrollo sí encontraría la librería.
  for (const [name, content] of copied) {
    if (!/\.m?js$/.test(name)) continue;
    const asked = (await findImports(String(content))).map((found) => found.asked).filter((found) => !bundle.isMapped(found));
    if (asked.length > 0) warnings.add(`${name} se publica sin empaquetar, y ahí no se puede importar ${asked.map((found) => `"${found}"`).join(', ')}.`);
  }

  // Una fuente de un CSS ya va en `immutable/`: con su nombre, solo si algo más la pide.
  const mentions = [...pending.map(({ text }) => text), ...[...copied].filter(([name]) => TEXT.test(name)).map(([, content]) => String(content))];
  for (const name of [...copied.keys()]) {
    if (!FONT.test(name) || !published.has(name) || [...referenced].some((other) => name.startsWith(other))) continue;
    const file = path.basename(name);
    if (!mentions.some((text) => text.includes(file) || text.includes(encodeURI(file)))) copied.delete(name);
  }

  const unused = code.filter((name) => !inputs.has(name) && !copied.has(name));
  if (unused.length > 0) warnings.add(`No se publican, porque nada los usa: ${unused.join(', ')}.`);
  if (base) {
    for (const name of copied.keys()) {
      if (texts.some((text) => ['"', "'", '`', '(', '='].some((quote) => text.includes(`${quote}/${name}`)))) {
        warnings.add(`El código usa "/${name}", que en ${base}/ no se encontrará. Usa new URL('./ruta/${path.basename(name)}', import.meta.url).href.`);
      }
    }
  }
  if ([...copied.keys()].some((name) => name.startsWith(`${HASHED}/`))) throw new Error(`La carpeta "${HASHED}" de la app tiene que llamarse de otra forma: la compilación usa ese nombre.`);

  if (options.prerender ?? true) {
    const index = pages.find(({ name }) => name === 'index.html');
    const entries = [];
    rewriteTags(index.html, (tag) => {
      const entry = tag.name === 'script' && bundle.entryOf(tag, index);
      if (entry && (entry.kind === 'entry' || entry.kind === 'inline')) entries.push(published.get(entry.key));
    });
    const result = await prerender({ html: String(copied.get('index.html')), entries, outputs: new Map([...outputs].filter(([name]) => name.endsWith('.js') && `${base}/${name}` !== widgetUrl)), base, renderer: options.renderer ?? path.join(path.dirname(widget), 'prerender.mjs'), taken: [...copied.keys()] });
    result.pages.forEach((html, name) => copied.set(name, Buffer.from(html)));
    result.warnings.forEach((warning) => warnings.add(warning));
  }

  // `rmSync` falla en Windows si la ruta tiene acentos (Node 24).
  await fs.promises.rm(out, { recursive: true, force: true });
  for (const [name, content] of [...copied, ...outputs]) {
    const file = path.join(out, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  }

  const listed = [...outputs].filter(([name]) => CODE.test(name));
  const width = Math.max(...listed.map(([name]) => name.length), 0);
  const line = (name, content) => log(`  ${name.padEnd(width)}  ${kb(content.length).padStart(9)}  (${kb(zlib.gzipSync(content).length)} con gzip)`);
  log(`${slash(path.relative(process.cwd(), out)) || out}${base && `  para publicar en ${base}/`}`);
  listed.forEach(([name, content]) => line(name, content));
  const rest = [...copied.values(), ...[...outputs].filter(([name]) => !CODE.test(name)).map(([, content]) => content)];
  log(`  y ${rest.length} archivo${rest.length === 1 ? '' : 's'} más: ${kb(rest.reduce((total, content) => total + content.length, 0))}`);
  warnings.forEach((warning) => log(`Aviso: ${warning}`));
  return { files: [...copied.keys(), ...outputs.keys()], warnings: [...warnings] };
}

module.exports = { buildApp };
