import { carrito } from '../stores/carrito.js';

/**
 * `params` son los `data-*` del botón: data-id="..."
 * @param {UXDriven.ContextOf<typeof import('../screens/carrito.js')>} context
 */
export async function quitar({ params }) {
  const { nombre } = carrito.items.find((item) => item.id === params.id);
  if (await UXDriven.confirm(`¿Quitar ${nombre} del carrito?`, { accept: 'Quitar', danger: true })) carrito.quitar(params.id);
}

/** Abre una pantalla en una ventana y espera su respuesta. */
export async function comprar() {
  const compra = await UXDriven.modal(() => import('../screens/comprar.js'));
  if (!compra) return; // la cerró sin terminar
  carrito.vaciar(); // aquí enviarías `compra` a tu API
  UXDriven.toast('¡Gracias por tu compra!', { type: 'success' });
}
