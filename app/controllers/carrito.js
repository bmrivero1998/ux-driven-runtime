import { carrito } from '../stores/carrito.js';

/**
 * `id` llega de la plantilla: @click="quitar(${id})"
 * @param {UXDriven.ContextOf<typeof import('../screens/carrito.js')>} _context
 * @param {string} id
 */
export async function quitar(_context, id) {
  const { nombre } = carrito.items.find((item) => item.id === id);
  if (await UXDriven.confirm(`¿Quitar ${nombre} del carrito?`, { accept: 'Quitar', danger: true })) carrito.quitar(id);
}

/** Abre una pantalla en una ventana y espera su respuesta. */
export async function comprar() {
  const compra = await UXDriven.modal(() => import('../screens/comprar.js'));
  if (!compra) return; // la cerró sin terminar
  carrito.vaciar(); // aquí enviarías `compra` a tu API
  UXDriven.toast('¡Gracias por tu compra!', { type: 'success' });
}
