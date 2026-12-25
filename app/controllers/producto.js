import { buscar } from '../services/productos.js';
import { carrito } from '../stores/carrito.js';

/** @param {UXDriven.ContextOf<typeof import('../screens/producto.js')>} context */
export async function load({ data, route, go }) {
  try {
    const producto = await buscar(route.params.id);
    if (!producto) return go('/no-existe', { replace: true });
    data.producto = producto;
    data.cargando = false;
  } catch (error) {
    data.producto.nombre = 'Producto';
    data.error = error.message;
  }
}

/** @param {UXDriven.ContextOf<typeof import('../screens/producto.js')>} context */
export function agregar({ data }) {
  carrito.agregar(data.producto);
  UXDriven.toast(`${data.producto.nombre} está en el carrito`, { type: 'success' });
}
