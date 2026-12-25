import { visita } from '../stores/visita.js';

/**
 * `submit` se ejecuta al enviar el formulario, solo si es válido.
 * El `@param` es para el editor: con él completa `data`, `values`, `go`...
 * @param {UXDriven.ContextOf<typeof import('../screens/contacto.js')>} context
 */
export async function submit({ data, values, go }) {
  data.estado = 'Enviando…';
  await new Promise((resolve) => setTimeout(resolve, 300)); // aquí va tu petición, con UXDriven.http
  visita.nombre = values.nombre;
  go('/gracias');
}
