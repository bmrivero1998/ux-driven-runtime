/** Servidor de archivos de una app de varias pantallas. Lo usan `npm start` y las pruebas e2e. */
const fs = require('fs');
const path = require('path');

const TYPES = {
  '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
};
const TEXT = /^(text\/|application\/json|image\/svg)/;

function sendFile(res, file) {
  if (!file || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('No encontrado');
    return;
  }
  const type = TYPES[path.extname(file)] ?? 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': TEXT.test(type) ? `${type}; charset=utf-8` : type, 'Cache-Control': 'no-store' });
  fs.createReadStream(file).pipe(res);
}

/**
 * Responde un archivo de `folder`. Una ruta sin extensión (`/contacto`) es una
 * pantalla: se responde `index.html` y el router abre la que toca.
 */
function serveApp(folder, req, res) {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  } catch {
    pathname = '/';
  }
  const file = path.join(folder, path.extname(pathname) ? pathname : 'index.html');
  sendFile(res, file.startsWith(folder + path.sep) ? file : null);
}

module.exports = { sendFile, serveApp };
