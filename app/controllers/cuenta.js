import { listar } from '../services/pedidos.js';

/** @param {UXDriven.ContextOf<typeof import('../screens/cuenta.js')>} context */
export async function load({ data }) {
  try {
    data.pedidos = await listar();
  } catch (error) {
    data.error = error.message;
  }
  data.cargando = false;
}

export const salir = () => UXDriven.session.logout();
