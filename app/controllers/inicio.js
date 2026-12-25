/** Controlador de la pantalla de inicio: cada función exportada es una acción. */
import { listar } from '../services/productos.js';

/**
 * `load` se ejecuta al abrir la pantalla.
 * @param {UXDriven.ContextOf<typeof import('../screens/inicio.js')>} context
 */
export async function load({ data }) {
  try {
    data.productos = await listar();
  } catch (error) {
    data.error = error.message;
  }
  data.cargando = false;
}
