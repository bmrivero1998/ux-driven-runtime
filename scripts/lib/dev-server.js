/**
 * Servidor de desarrollo: sirve la app sin compilar, recarga la página al
 * guardar y muestra en ella los errores (`dev-client.js`). Guía: docs/tools.md
 */
const fs = require('fs');
const path = require('path');
const { BuildError, WIDGET_URL, bundleApp, formatProblem, languageFile } = require('./bundle');
const { injectHead } = require('./html');
const { createServer, isFile, listen, sendFile, serveApp, useProxy } = require('./http');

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
  const send = (page, message) => page.write(`data: ${JSON.stringify(message)}\n\n`);

  async function check() {
    const id = ++checks;
    let found = [];
    try {
      if (overlay) await bundleApp({ app, out, widget, widgetUrl });
    } catch (error) {
      found = error instanceof BuildError ? error.problems : [{ text: error.message }];
    }
    if (id !== checks) return; // se guardó otra vez mientras tanto
    problems = found;
    if (problems.length > 0) {
      console.error(`\n${problems.map(formatProblem).join('\n\n')}`);
      pages.forEach((page) => send(page, { problems }));
    } else {
      version++;
      pages.forEach((page) => send(page, { reload: true }));
    }
  }
  /** Varios cambios seguidos (guardar todo) son uno solo. */
  const onChange = () => {
    clearTimeout(timer);
    timer = setTimeout(check, 50);
  };

  const html = (text) => injectHead(text, `<script src="/__dev.js?v=${version}${overlay ? '&overlay' : ''}"></script>`);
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
    const file = pathname === widgetUrl ? widget : languageFile(pathname, widget);
    if (file) return sendFile(res, file);
    if (!useProxy(proxy, req, res)) serveApp(app, req, res, { html });
  }, host);

  await check();
  const address = await listen(server, port, host);
  const stopApp = watchFolder(app, out, onChange);
  const widgetWatcher = fs.watch(path.dirname(widget), (_, name) => name === path.basename(widget) && onChange());
  return {
    url: address,
    close: () => {
      clearTimeout(timer);
      checks++;
      stopApp();
      widgetWatcher.close();
      server.closeAllConnections();
      return new Promise((resolve) => server.close(resolve));
    },
  };
}

module.exports = { startDevServer };
