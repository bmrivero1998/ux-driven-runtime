/** Sirve una app ya compilada como lo haría un servidor de producción. */
const path = require('path');
const fs = require('fs');
const { HASHED } = require('./bundle');
const { createServer, isFile, listen, sendText, serveApp, useProxy } = require('./http');

const YEAR = 'public, max-age=31536000, immutable';

/** Devuelve `{ url, close }`. La carpeta donde se publica (`base`) se lee del propio index.html. */
async function startPreview({ out, port = 4300, host = '127.0.0.1', proxy }) {
  const index = path.join(out, 'index.html');
  if (!isFile(index)) throw new Error(`Falta ${index}. Compila antes la app: npm run build.`);
  const base = /<meta name="ux-base" content="([^"]*)">/.exec(fs.readFileSync(index, 'utf8'))?.[1] ?? '';
  const cache = (file) => (file.startsWith(path.join(out, HASHED) + path.sep) ? YEAR : 'no-cache');

  const server = createServer((req, res) => {
    if (useProxy(proxy, req, res)) return;
    if (base && !req.url.startsWith(`${base}/`)) {
      if (!['/', base].includes(req.url.split('?')[0])) return sendText(res, 404, `La app está en ${base}/`);
      return res.writeHead(302, { Location: `${base}/` }).end();
    }
    req.url = req.url.slice(base.length);
    serveApp(out, req, res, { cache, pages: true });
  }, host);
  const url = `${await listen(server, port, host)}${base}`;
  return { url, close: () => (server.closeAllConnections(), new Promise((resolve) => server.close(resolve))) };
}

module.exports = { startPreview };
