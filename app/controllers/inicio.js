/** Controlador de la pantalla de inicio: cada función exportada es una acción. */
import { listar } from '../services/productos.js';

/** `load` se ejecuta al abrir la pantalla. */
export async function load({ data }) {
  data.productos = await listar();
  data.cargando = false;
}
