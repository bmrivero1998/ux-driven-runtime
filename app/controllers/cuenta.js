import { listar } from '../services/pedidos.js';

export async function load({ data }) {
  data.pedidos = await listar();
  data.cargando = false;
}

export const salir = () => UXDriven.session.logout();
