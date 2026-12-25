/**
 * API de DEMOSTRACIÓN, para probar la app sin backend. Solo se usa en desarrollo, desde ux.config.mjs.
 * Los datos son inventados, la contraseña es pública y todo se pierde al cerrarla. Bórrala cuando tengas la tuya.
 *
 * `POST /api/login`, `POST /api/logout`, `GET /api/me` y `GET /api/pedidos`: una sesión con
 * cookie httpOnly. Entra con demo@ejemplo.com / demo
 */
import { randomUUID } from 'node:crypto';

const USER = { nombre: 'Ana Demo', correo: 'demo@ejemplo.com', roles: ['cliente'] };
const ORDERS = [
  { id: 'A-102', fecha: '3 de mayo', total: 210 },
  { id: 'A-087', fecha: '18 de abril', total: 90 },
];

const sessions = new Set();
const sessionOf = (req) => /(?:^|; )demo_sesion=([^;]+)/.exec(req.headers.cookie || '')?.[1];
const isLoggedIn = (req) => sessions.has(sessionOf(req));

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(body === undefined ? '' : JSON.stringify(body));
}

const routes = {
  async 'POST /api/login'(req, res) {
    let body = '';
    for await (const chunk of req) body += chunk;
    let sent;
    try {
      sent = JSON.parse(body || '{}');
    } catch {
      return send(res, 400, { message: 'No se entiende la petición.' });
    }
    if (sent.correo !== USER.correo || sent.clave !== 'demo') return send(res, 401, { message: 'El correo o la contraseña no son correctos.' });
    const id = randomUUID();
    sessions.add(id);
    res.setHeader('Set-Cookie', `demo_sesion=${id}; HttpOnly; SameSite=Lax; Path=/`);
    send(res, 200, USER);
  },
  'POST /api/logout'(req, res) {
    sessions.delete(sessionOf(req));
    res.setHeader('Set-Cookie', 'demo_sesion=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0');
    send(res, 204);
  },
  'GET /api/me': (req, res) => send(res, 200, isLoggedIn(req) ? USER : null),
  'GET /api/pedidos'(req, res) {
    if (isLoggedIn(req)) send(res, 200, ORDERS);
    else send(res, 401, { message: 'Entra para ver tus pedidos.' });
  },
};

export async function apiDemo(req, res) {
  const route = routes[`${req.method} ${req.url.split('?')[0]}`];
  if (route) await route(req, res);
  else send(res, 404, { error: 'No encontrado' });
}
