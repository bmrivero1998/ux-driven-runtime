/** Configuración de `npm start`, `build` y `preview`. Todas las opciones: docs/tools.md */
import { apiDemo } from './api-demo.mjs';

export default {
  // Quién responde a /api mientras desarrollas. Con tu API, su dirección: 'http://localhost:3001'
  proxy: { '/api': apiDemo },
};
