/** Configuración de la app: es lo primero que se ejecuta. Guía: docs/apps.md */
UXDriven.createApp({
  title: 'Mi app',

  // Cada URL con su pantalla. Se descarga al abrirla.
  routes: {
    '/': () => import('./screens/inicio.js'),
  },
});
