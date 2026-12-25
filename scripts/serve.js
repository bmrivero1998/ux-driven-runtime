/**
 * Servidor de desarrollo con recarga automática, en http://localhost:4200
 *   npm start             tu app (carpeta `app/`)
 *   npm run playground    ejemplos y visor de eventos, para desarrollar el motor
 * Las peticiones a /api van a http://localhost:3001 (por ejemplo, `npm run mock-api`).
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');
const { widgetOptions } = require('./build');
const { sendFile, serveApp } = require('./static');

const PORT = Number(process.env.PORT) || 4200;
const API = { host: 'localhost', port: 3001 };
const root = path.join(__dirname, '..');
const app = path.join(root, 'app');
const playground = path.join(root, 'projects/playground/src');
const isPlayground = process.argv[2] === 'playground';
const SCRIPT = isPlayground ? '/main.js' : '/ux-driven-viewer.js';
const RELOAD = `new EventSource('/__reload').addEventListener('message', () => location.reload());`;

let script = '';
const pages = new Set();
let timer;
/** Varios cambios seguidos (guardar todo) provocan una sola recarga. */
function reload() {
  clearTimeout(timer);
  timer = setTimeout(() => pages.forEach((page) => page.write('data: reload\n\n')), 50);
}

function forward(req, res) {
  const proxied = http.request({ ...API, path: req.url, method: req.method, headers: req.headers }, (response) => {
    res.writeHead(response.statusCode, response.headers);
    response.pipe(res);
  });
  proxied.on('error', () => {
    res.writeHead(502, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: `No hay una API en el puerto ${API.port}. La de prueba: npm run mock-api` }));
  });
  req.pipe(proxied);
}

function servePlayground(pathname, res) {
  const example = pathname.match(/^\/(schemas\/[\w-]+\.json|screens\/[\w-]+\.js)$/);
  if (example) return sendFile(res, path.join(root, 'examples', example[1]));
  const asset = { '/': 'index.html', '/styles.css': 'styles.css', '/favicon.ico': 'favicon.ico' }[pathname];
  sendFile(res, asset && path.join(playground, asset));
}

(async () => {
  const context = await esbuild.context({
    ...widgetOptions,
    ...(isPlayground ? { entryPoints: [path.join(playground, 'main.ts')] } : {}),
    sourcemap: 'inline',
    write: false,
    banner: { js: RELOAD },
    logLevel: 'warning',
    plugins: [
      {
        name: 'reload',
        setup: (build) =>
          build.onEnd((result) => {
            if (!result.outputFiles?.length) return;
            script = result.outputFiles[0].text;
            reload();
          }),
      },
    ],
  });
  await context.rebuild();
  await context.watch();
  if (!isPlayground) fs.watch(app, { recursive: true }, reload);

  const server = http.createServer((req, res) => {
    const { pathname } = new URL(req.url, 'http://localhost');
    if (pathname.startsWith('/api/')) return forward(req, res);
    if (pathname === '/__reload') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
      res.write('\n');
      pages.add(res);
      return req.on('close', () => pages.delete(res));
    }
    if (pathname === SCRIPT) {
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(script);
    }
    return isPlayground ? servePlayground(pathname, res) : serveApp(app, req, res);
  });
  server.on('error', (error) => {
    console.error(error.code === 'EADDRINUSE' ? `El puerto ${PORT} está ocupado. Prueba con otro: PORT=4300 npm start` : error.message);
    process.exit(1);
  });
  server.listen(PORT, () => console.log(`${isPlayground ? 'Playground' : 'Tu app'} en http://localhost:${PORT}`));
})();
