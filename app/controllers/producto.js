import { buscar } from '../services/productos.js';
import { carrito } from '../stores/carrito.js';

export async function load({ data, route, go }) {
  const producto = await buscar(route.params.id);
  if (!producto) return go('/no-existe', { replace: true });
  data.producto = producto;
  data.cargando = false;
}

export function agregar({ data }) {
  carrito.agregar(data.producto);
  UXDriven.toast(`${data.producto.nombre} está en el carrito`, { type: 'success' });
}
