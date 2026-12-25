import { buscar } from '../services/productos.js';

export async function load({ data, route, go }) {
  const producto = await buscar(route.params.id);
  if (!producto) return go('/no-existe', { replace: true });
  data.producto = producto;
}

export function sumar({ data }) {
  data.cantidad++;
}
