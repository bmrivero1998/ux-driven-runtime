/**
 * Configuración de la app: es lo primero que se ejecuta.
 * Guía: docs/apps.md
 */
import { carrito } from './stores/carrito.js';

UXDriven.createApp({
  root: '#app',
  title: 'Mi tienda',

  // Cada URL con su pantalla. Se descarga al abrirla.
  routes: {
    '/': () => import('./screens/inicio.js'),
    '/producto/:id': () => import('./screens/producto.js'),
    '/carrito': () => import('./screens/carrito.js'),
    '/contacto': () => import('./screens/contacto.js'),
    '/gracias': () => import('./screens/gracias.js'),
    '/entrar': () => import('./screens/entrar.js'),
    '/cuenta': { screen: () => import('./screens/cuenta.js'), auth: true }, // solo con sesión
    '*': () => import('./screens/no-encontrada.js'),
  },

  // Los stores que usan las plantillas: {{ carrito.total }}
  stores: { carrito },

  // Tu API. Para otras formas de hablar con ella: docs/http.md
  http: { baseUrl: '/api' },

  // Cómo entra el usuario: {{ session.user.nombre }}. Con JWT, OAuth, un SDK...: docs/session.md
  session: { mode: 'cookie', login: '/login', logout: '/logout', me: '/me', loginRoute: '/entrar' },

  // Datos sueltos comunes a todas las pantallas: {{ shared.nombre }}
  shared: { nombre: '' },
});
