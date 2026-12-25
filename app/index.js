/**
 * Configuración de la app: es lo primero que se ejecuta.
 * Guía: docs/apps.md
 */
UXDriven.createApp({
  root: '#app',
  title: 'Mi tienda',

  // Cada URL con su pantalla. Se descarga al abrirla.
  routes: {
    '/': () => import('./screens/inicio.js'),
    '/producto/:id': () => import('./screens/producto.js'),
    '/contacto': () => import('./screens/contacto.js'),
    '/gracias': () => import('./screens/gracias.js'),
    '*': () => import('./screens/no-encontrada.js'),
  },

  // Datos comunes a todas las pantallas: {{ shared.nombre }}
  shared: { nombre: '' },
});
