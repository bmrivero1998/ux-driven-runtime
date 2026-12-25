/**
 * Playground con recarga automática: http://localhost:4200
 * Las peticiones a /api van a la API de prueba (`npm run mock-api`, puerto 3001).
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');
const { widgetOptions } = require('./build');

const PORT = Number(process.env.PORT) || 4200;
const API = { host: 'localhost', port: 3001 };
const root = path.join(__dirname, '..');
const playground = path.join(root, 'projects/playground/src');
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.json': 'application/json', '.js': 'text/javascript', '.ico': 'image/x-icon' };
const RELOAD = `new EventSource('/esbuild').addEventListener('change', () => location.reload());`;

function forward(req, res, target, onError) {
  const proxied = http.request({ ...target, path: req.url, method: req.method, headers: req.headers }, (response) => {
    res.writeHead(response.statusCode, response.headers);
    response.pipe(res);
  });
  proxied.on('error', () => {
    res.writeHead(502, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: onError }));
  });
  req.pipe(proxied);
}

(async () => {
  const context = await esbuild.context({
    ...widgetOptions,
    entryPoints: [path.join(playground, 'main.ts')],
    outdir: path.join(root, 'dist/playground'),
    sourcemap: 'inline',
    write: false,
    banner: { js: RELOAD },
    logLevel: 'info',
  });
  await context.watch();
  const bundler = await context.serve({ host: '127.0.0.1' });

  http
    .createServer((req, res) => {
      const { pathname } = new URL(req.url, 'http://localhost');
      if (pathname.startsWith('/api/')) return forward(req, res, API, 'Arranca la API de prueba con: npm run mock-api');
      if (pathname === '/main.js' || pathname === '/esbuild') return forward(req, res, { host: '127.0.0.1', port: bundler.port }, 'esbuild no responde');

      const schema = pathname.match(/^\/schemas\/([\w-]+\.json)$/);
      const screen = pathname.match(/^\/screens\/([\w-]+\.js)$/);
      const asset = { '/': 'index.html', '/styles.css': 'styles.css', '/favicon.ico': 'favicon.ico' }[pathname];
      const file = schema
        ? path.join(root, 'examples/schemas', schema[1])
        : screen
          ? path.join(root, 'examples/screens', screen[1])
          : asset && path.join(playground, asset);
      if (!file || !fs.existsSync(file)) {
        res.writeHead(404);
        return res.end('No encontrado');
      }
      res.writeHead(200, { 'Content-Type': `${TYPES[path.extname(file)]}; charset=utf-8` });
      fs.createReadStream(file).pipe(res);
    })
    .listen(PORT, () => console.log(`Playground en http://localhost:${PORT}`));
})();
