/** Piezas de los servidores de desarrollo y de vista previa: archivos, proxy y puerto. */
const fs = require('fs');
const http = require('http');
const https = require('https');
const net = require('net');
const path = require('path');

const TYPES = {
  '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json',
  '.map': 'application/json', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain', '.xml': 'text/xml', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.avif': 'image/avif',
  '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf', '.wasm': 'application/wasm',
  '.pdf': 'application/pdf', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg',
};
const TEXT = /^(text\/|application\/(manifest\+)?json|image\/svg)/;
// Archivos ocultos (.env, .git) y la configuración, que puede tener claves.
const HIDDEN = /\/\.(?!well-known(\/|$))|\/ux\.config\.m?js$/i;

function sendText(res, status, text, type = 'text/plain') {
  res.writeHead(status, { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-store' });
  res.end(text);
}

const isFile = (file) => fs.statSync(file, { throwIfNoEntry: false })?.isFile() ?? false;

function decodePath(url) {
  try {
    return decodeURIComponent(new URL(url, 'http://localhost').pathname).replaceAll('\\', '/');
  } catch {
    return '/';
  }
}

/** El archivo de `folder` que pide la URL, o `null` si no existe, está oculto o queda fuera. */
function findFile(folder, url) {
  const pathname = decodePath(url);
  const file = path.join(folder, pathname);
  return !pathname.includes('\0') && !HIDDEN.test(pathname) && file.startsWith(folder + path.sep) && isFile(file) ? file : null;
}

function typeOf(file) {
  const type = TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream';
  return TEXT.test(type) ? `${type}; charset=utf-8` : type;
}

/** `html` y `code` cambian el texto de una página, o el de un .js o .css, antes de enviarlo. Pueden ser asíncronas. */
function sendFile(res, file, { cache = 'no-store', html = (text) => text, code } = {}) {
  if (!file) return sendText(res, 404, 'No encontrado');
  const type = typeOf(file);
  const send = (content) => res.writeHead(200, { 'Content-Type': type, 'Cache-Control': cache }).end(content);
  const change = type.startsWith('text/html') ? html : /^text\/(javascript|css)/.test(type) ? code : undefined;
  if (change) {
    return Promise.resolve(change(fs.readFileSync(file, 'utf8'), file)).then(send, (error) => {
      console.error(error);
      sendText(res, 500, error.message);
    });
  }
  res.writeHead(200, { 'Content-Type': type, 'Cache-Control': cache });
  fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
}

/**
 * Responde un archivo de `folder`. Si no existe y es una página lo que se pide
 * (`/contacto`), responde `index.html` y el router abre la pantalla.
 * `options`: `html` y `code` como en `sendFile`; `cache(archivo)` da su Cache-Control; con `pages`, `/contacto`
 * es también `contacto.html`.
 */
function serveApp(folder, req, res, { html, code, cache = () => 'no-store', pages = false } = {}) {
  if ((req.method !== 'GET' && req.method !== 'HEAD') || HIDDEN.test(decodePath(req.url))) return sendText(res, 404, 'No encontrado');
  const isPage = !path.extname(req.url.split('?')[0]) || (req.headers.accept ?? '').includes('text/html');
  const file = findFile(folder, req.url) ?? (pages ? findFile(folder, req.url.replace(/\/*(?=[?#]|$)/, '.html')) : null) ?? (isPage ? findFile(folder, '/index.html') : null);
  sendFile(res, file, { html, code, cache: file ? cache(file) : undefined });
}

/** Reenvía la petición a `target`, una URL completa. */
function forward(req, res, target) {
  const url = new URL(target);
  const client = url.protocol === 'https:' ? https : http;
  const proxied = client.request(url, { method: req.method, headers: { ...req.headers, host: url.host } }, (response) => {
    res.writeHead(response.statusCode, response.headers);
    res.flushHeaders();
    response.on('error', () => res.destroy()).pipe(res);
  });
  proxied.on('error', (error) => {
    if (res.headersSent) return res.destroy();
    const reason = error.code === 'ECONNREFUSED' ? 'no hay nada escuchando ahí' : error.message;
    sendText(res, 502, JSON.stringify({ error: `No se pudo enviar ${req.url} a ${url.origin}: ${reason}. Se cambia con "proxy" en ux.config.mjs.` }), 'application/json');
  });
  res.on('close', () => proxied.destroy());
  req.pipe(proxied);
}

/**
 * `proxy`: por cada comienzo de ruta, a dónde va.
 *   '/api': 'https://api.ejemplo.com'     se le añade la ruta completa: https://api.ejemplo.com/api/...
 *   '/api': (req, res) => ...             responde ella, o devuelve la URL completa a la que enviarla
 * Devuelve `false` si la petición no es de ninguna.
 */
function useProxy(proxy, req, res) {
  const pathname = req.url.split('?')[0];
  const prefix = Object.keys(proxy ?? {})
    .sort((a, b) => b.length - a.length)
    .find((name) => pathname === name || pathname.startsWith(name.endsWith('/') ? name : `${name}/`));
  if (prefix === undefined) return false;
  const target = proxy[prefix];
  (async () => {
    const url = typeof target === 'function' ? await target(req, res) : target.replace(/\/$/, '') + req.url;
    if (url) forward(req, res, url);
  })().catch((error) => {
    console.error(`El proxy de "${prefix}" falló:`, error);
    if (res.headersSent) res.destroy();
    else sendText(res, 500, JSON.stringify({ error: `El proxy de "${prefix}" falló: ${error.message}` }), 'application/json');
  });
  return true;
}

/**
 * ¿Se entró por el nombre de este equipo? Una web ajena puede hacer que su dominio apunte a 127.0.0.1 y leer así
 * el código y la API. El navegador manda siempre ese dominio en `Host`; una IP no se puede falsear de ese modo.
 */
function isOwnHost(header, host) {
  if (!header) return true; // no es un navegador
  const name = decodeHost(header);
  return name === host || /(^|\.)localhost$/.test(name) || net.isIP(name.replace(/^\[|\]$/g, '')) > 0;
}

function decodeHost(header) {
  try {
    return new URL(`http://${header}`).hostname;
  } catch {
    return '';
  }
}

/** Un servidor al que una petición que falla no lo detiene. `host` es la dirección en la que se publica. */
function createServer(handle, host) {
  return http.createServer((req, res) => {
    try {
      if (!isOwnHost(req.headers.host, host)) {
        return sendText(res, 403, `"${decodeHost(req.headers.host)}" no es el nombre de este servidor. Entra con localhost o con la IP; si ese es el nombre de tu equipo, arranca con --host ${decodeHost(req.headers.host)}.`);
      }
      handle(req, res);
    } catch (error) {
      console.error(error);
      if (res.headersSent) res.destroy();
      else sendText(res, 500, error.message);
    }
  });
}

/** Abre el puerto. Resuelve con la dirección para el navegador. */
function listen(server, port, host) {
  return new Promise((resolve, reject) => {
    server.once('error', (error) => {
      reject(error.code === 'EADDRINUSE' ? new Error(`El puerto ${port} está ocupado. Elige otro con --port o con la variable PORT.`) : error);
    });
    server.listen(port, host, () => resolve(`http://${host === '127.0.0.1' || host === '0.0.0.0' ? 'localhost' : host.includes(':') ? `[${host}]` : host}:${server.address().port}`));
  });
}

module.exports = { createServer, findFile, isFile, listen, sendFile, sendText, serveApp, typeOf, useProxy };
