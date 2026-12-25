/**
 * API de DEMOSTRACIÓN, sin dependencias. Solo para desarrollo: los datos son
 * inventados, la contraseña es pública y todo se pierde al cerrarla.
 *   - `POST|PUT /api/archivos`   recibe subidas de archivos
 *   - `GET /api/ciudades?q=...`  sugerencias para el autocompletado
 *   - `POST /api/login`, `POST /api/logout`, `GET /api/me`, `GET /api/pedidos`
 *     una sesión con cookie httpOnly. Entra con demo@ejemplo.com / demo
 *
 * `npm start` y `npm run playground` la usan solos si no hay otra API en el
 * puerto 3001, y también `npm run preview`. Aparte: `npm run mock-api`.
 *
 * Lee el cuerpo despacio (64 KB cada 80 ms) para que el avance se vea incluso
 * con archivos pequeños. Respuestas especiales según el nombre del archivo:
 *   - contiene "fallo"  -> 500
 *   - contiene "grande" -> 413
 *   - contiene "vacio"  -> 200 sin cuerpo
 */
const crypto = require('crypto');
const http = require('http');
const net = require('net');

const CHUNK_BYTES = 64 * 1024;
const CHUNK_DELAY_MS = 80;
let nextId = 1;

function readSlowly(req) {
  return new Promise((resolve, reject) => {
    const parts = [];
    let buffered = Buffer.alloc(0);

    req.on('error', reject);
    req.on('end', () => {
      parts.push(buffered);
      resolve(Buffer.concat(parts));
    });
    req.on('data', (chunk) => {
      buffered = Buffer.concat([buffered, chunk]);
      if (buffered.length >= CHUNK_BYTES) {
        parts.push(buffered);
        buffered = Buffer.alloc(0);
        req.pause();
        setTimeout(() => req.resume(), CHUNK_DELAY_MS);
      }
    });
  });
}

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(body === undefined ? '' : JSON.stringify(body));
}

async function handleUpload(req, res) {
  const body = await readSlowly(req);
  const header = body.subarray(0, 2048).toString('latin1');
  const match = /filename="([^"]*)"/.exec(header);
  const name = match ? Buffer.from(match[1], 'latin1').toString('utf8') : 'archivo';

  if (name.includes('fallo')) return send(res, 500, { error: 'Fallo simulado' });
  if (name.includes('grande')) return send(res, 413, { error: 'Archivo demasiado grande' });
  if (name.includes('vacio')) return send(res, 200);

  const id = nextId++;
  send(res, 200, { id, name, size: body.length, url: `/archivos/${id}` });
}

const CITIES = [
  'Buenos Aires', 'Bahía Blanca', 'Córdoba', 'Corrientes', 'Rosario', 'Mendoza', 'Mar del Plata',
  'Salta', 'San Juan', 'San Luis', 'San Miguel de Tucumán', 'Santa Fe', 'Santiago del Estero', 'Neuquén',
];

/** GET /api/ciudades?q=cor -> ["Córdoba", "Corrientes"] (tarda un poco, como un servicio real). */
function handleCities(req, res) {
  // Sin acentos ni mayúsculas: "cor" encuentra "Córdoba".
  const plain = (text) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const q = plain(new URL(req.url, 'http://localhost').searchParams.get('q') || '');
  const matches = CITIES.filter((city) => plain(city).includes(q));
  setTimeout(() => send(res, 200, matches), 150);
}

const USER = { nombre: 'Ana Demo', correo: 'demo@ejemplo.com', roles: ['cliente'] };
const sessions = new Set();
const sessionOf = (req) => /(?:^|; )demo_sesion=([^;]+)/.exec(req.headers.cookie || '')?.[1];
const isLoggedIn = (req) => sessions.has(sessionOf(req));

async function handleLogin(req, res) {
  let body = '';
  for await (const chunk of req) body += chunk;
  const { correo, clave } = JSON.parse(body || '{}');
  if (correo !== USER.correo || clave !== 'demo') return send(res, 401, { message: 'El correo o la contraseña no son correctos.' });
  const id = crypto.randomUUID();
  sessions.add(id);
  res.setHeader('Set-Cookie', `demo_sesion=${id}; HttpOnly; SameSite=Lax; Path=/`);
  send(res, 200, USER);
}

function handleLogout(req, res) {
  sessions.delete(sessionOf(req));
  res.setHeader('Set-Cookie', 'demo_sesion=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0');
  send(res, 204);
}

const ORDERS = [
  { id: 'A-102', fecha: '3 de mayo', total: 210 },
  { id: 'A-087', fecha: '18 de abril', total: 90 },
];

function createServer() {
  return http.createServer((req, res) => {
    const path = (req.url || '').split('?')[0];
    const route = `${req.method} ${path}`;
    if (path === '/api/archivos' && (req.method === 'POST' || req.method === 'PUT')) {
      handleUpload(req, res).catch(() => send(res, 500, { error: 'Error leyendo la subida' }));
    } else if (path === '/api/ciudades' && req.method === 'GET') {
      handleCities(req, res);
    } else if (route === 'POST /api/login') {
      handleLogin(req, res).catch(() => send(res, 400, { message: 'No se entiende la petición.' }));
    } else if (route === 'POST /api/logout') {
      handleLogout(req, res);
    } else if (route === 'GET /api/me') {
      send(res, 200, isLoggedIn(req) ? USER : null);
    } else if (route === 'GET /api/pedidos') {
      if (isLoggedIn(req)) send(res, 200, ORDERS);
      else send(res, 401, { message: 'Entra para ver tus pedidos.' });
    } else {
      send(res, 404, { error: 'No encontrado' });
    }
  });
}

const OWN_API = 'http://localhost:3001';
const demo = createServer().listeners('request')[0];
let noticed = false;

/** Para `proxy`: a tu API si está encendida; si no, responde la de demostración. */
function apiOrDemo(req, res) {
  return new Promise((resolve) => {
    const { hostname, port } = new URL(OWN_API);
    const probe = net.connect(port, hostname);
    probe.once('connect', () => {
      probe.destroy();
      noticed = false;
      resolve(OWN_API + req.url);
    });
    probe.once('error', () => {
      if (!noticed) console.log(`No hay una API en el puerto ${port}: responde la de demostración (scripts/mock-api.js).`);
      noticed = true;
      demo(req, res);
      resolve();
    });
  });
}

module.exports = { apiOrDemo, handleUpload, handleCities, createServer };

if (require.main === module) {
  const port = Number(process.env.PORT) || 3001;
  createServer().listen(port, () => console.log(`API de demostración en http://localhost:${port}`));
}
