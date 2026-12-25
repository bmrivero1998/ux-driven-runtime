import * as inicio from './screens/inicio.js';
import * as menu from './screens/menu.js';
import { catalogo } from './stores/catalogo.js';

UXDriven.createApp({
  title: 'Taller',
  stores: { catalogo },
  http: {
    baseUrl: '/datos',
    retries: 0,
    // La API responde { ok, data } o { ok: false, error }.
    parse: (body) => {
      if (!body.ok) throw new Error(body.error);
      return body.data;
    },
    errorMessage: ({ status }) => status && `La API respondió ${status}.`,
  },
  routes: {
    '/': inicio,
    '/productos': () => import('./screens/productos.js'),
    '/cita': () => import('./screens/cita.js'),
  },
});

document.getElementById('menu').screen = menu;
