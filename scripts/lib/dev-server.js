/**
 * Servidor de desarrollo: sirve la app sin compilar, recarga la página al
 * guardar y muestra en ella los errores (`dev-client.js`). Guía: docs/tools.md
 */
const fs = require('fs');
const path = require('path');
const { BuildError, WIDGET_URL, bundleApp, formatProblem, languageFile } = require('./bundle');
const { injectHead, rewriteTags } = require('./html');
const { createServer, isFile, listen, sendFile, sendText, serveApp, typeOf, useProxy } = require('./http');
const { PREFIX, createPackages } = require('./npm-dev');

/** Avisa de los cambios de una carpeta, sin entrar en node_modules, las ocultas ni `skip`. */
function watchFolder(folder, skip, onChange) {
  const watchers = new Map();
  const ignored = (name) => name.startsWith('.') || name === 'node_modules' || path.join(folder, name) === skip;
  const scan = () => {
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
      if (!entry.isDirectory() || ignored(entry.name) || watchers.has(entry.name)) continue;
      const watcher = fs.watch(path.join(folder, entry.name), { recursive: true }, (_, name) => {
        // Un editor guarda copias ocultas mientras se escribe (.contacto.js.swp).
        if (!name || !path.basename(name).startsWith('.')) onChange();
      });
      const forget = () => (watcher.close(), watchers.delete(entry.name));
      watcher.on('error', forget);
      watchers.set(entry.name, watcher);
    }
  };
  const root = fs.watch(folder, (_, name) => {
    if (name && ignored(name)) return;
    // Una carpeta borrada y vuelta a crear necesita otro vigilante.
    if (name && watchers.has(name) && !fs.existsSync(path.join(folder, name))) {
      watchers.get(name).close();
      watchers.delete(name);
    }
    scan();
    onChange();
  });
  scan();
  return () => [root, ...watchers.values()].forEach((watcher) => watcher.close());
}

/**
 * @param {object} options
 * @param {string} options.app      carpeta de la app
 * @param {string} options.widget   archivo ux-driven-viewer.js; si cambia, también se recarga
 * @param {string} [options.out]    carpeta de la compilación, que no se vigila
 * @param {number} [options.port]
 * @param {string} [options.host]
 * @param {object} [options.proxy]  ver `useProxy` en http.js
 * @param {boolean} [options.overlay]  mostrar los errores en la página
 * @returns {Promise<{ url: string, close: () => Promise<void> }>}
 */
async function startDevServer({ app, out, widget, widgetUrl = WIDGET_URL, port = 4200, host = '127.0.0.1', proxy, overlay = true }) {
  if (!isFile(path.join(app, 'index.html'))) throw new Error(`No hay index.html en ${app}.`);
  if (!isFile(widget)) throw new Error(`Falta el widget: ${widget}.`);

  const pages = new Set();
  // Cambia con cada recarga: una página que se abrió antes sabe que está desactualizada.
  let version = Date.now();
  let problems = [];
  let timer;
  let checks = 0;
  /** Las librerías de npm que usa la app. */
  const packages = createPackages(app);
  let imports = {};
  const send = (page, message) => page.write(`data: ${JSON.stringify(message)}\n\n`);

  function tell(found) {
    problems = found;
    if (problems.length > 0) {
      console.error(`\n${problems.map(formatProblem).join('\n\n')}`);
      pages.forEach((page) => send(page, { problems }));
    } else {
      version++;
      pages.forEach((page) => send(page, { reload: true }));
    }
  }

  async function check() {
    const id = ++checks;
    const dev = { imports: {}, packages: new Map() };
    let found = [];
    try {
      await bundleApp({ app, out, widget, widgetUrl, dev });
    } catch (error) {
      if (overlay) found = error instanceof BuildError ? error.problems : [{ text: error.message }];
    }
    if (id !== checks) return; // se guardó otra vez mientras tanto
    imports = dev.imports;
    // Con un error, puede que no estén todas: se quedan también las de antes.
    const { problems: broken } = await packages.use(dev.packages, { only: found.length === 0 });
    if (id === checks) tell([...found, ...broken]);
  }

  /** Una librería que `check` no vio, porque la importa un archivo con una ruta que depende de una variable. */
  async function usePackages(found) {
    const { problems: broken, hasChanged } = await packages.use(found);
    if (broken.length > 0) return problems.length === 0 && tell(broken);
    // Lo que ya está en la página tendría otra copia de lo que comparten.
    if (hasChanged) tell([]);
  }
  const code = (text, file) => packages.rewrite(text, { css: file.endsWith('.css'), folder: path.dirname(file), imports, use: usePackages });
  /** Varios cambios seguidos (guardar todo) son uno solo. */
  const onChange = () => {
    clearTimeout(timer);
    timer = setTimeout(check, 50);
  };

  async function html(text, file) {
    const isModule = ({ name, attributes }) => name === 'script' && attributes.type?.toLowerCase() === 'module';
    const modules = new Map();
    rewriteTags(text, (tag) => void (isModule(tag) && modules.set(tag.content)));
    for (const content of modules.keys()) modules.set(content, await code(content, file));
    const changed = rewriteTags(text, (tag) => (isModule(tag) ? { content: modules.get(tag.content) } : null));
    return injectHead(changed, `<script src="/__dev.js?v=${version}${overlay ? '&overlay' : ''}"></script>`);
  }
  const server = createServer((req, res) => {
    const [pathname, query] = req.url.split('?');
    if (pathname === '/__reload') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
      res.write('\n');
      pages.add(res);
      req.on('close', () => pages.delete(res));
      if (problems.length > 0) send(res, { problems });
      else if (new URLSearchParams(query).get('v') !== String(version)) send(res, { reload: true });
      return;
    }
    if (pathname === '/__dev.js') return sendFile(res, path.join(__dirname, 'dev-client.js'));
    if (pathname.startsWith(PREFIX)) {
      const content = packages.read(pathname);
      if (!content) return sendText(res, 404, 'No encontrado');
      return res.writeHead(200, { 'Content-Type': typeOf(pathname), 'Cache-Control': 'no-store' }).end(content);
    }
    const file = pathname === widgetUrl ? widget : languageFile(pathname, widget);
    if (file) return sendFile(res, file);
    if (!useProxy(proxy, req, res)) serveApp(app, req, res, { html, code });
  }, host);

  await check();
  const address = await listen(server, port, host);
  const stopApp = watchFolder(app, out, onChange);
  const stopPackages = packages.watch(onChange);
  const widgetWatcher = fs.watch(path.dirname(widget), (_, name) => name === path.basename(widget) && onChange());
  return {
    url: address,
    close: () => {
      clearTimeout(timer);
      checks++;
      stopApp();
      stopPackages();
      widgetWatcher.close();
      server.closeAllConnections();
      return new Promise((resolve) => server.close(resolve));
    },
  };
}

module.exports = { startDevServer };
