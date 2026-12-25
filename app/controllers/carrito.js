import { carrito } from '../stores/carrito.js';

/** `params` son los `data-*` del botón: data-id="..." */
export async function quitar({ params }) {
  const { nombre } = carrito.items.find((item) => item.id === params.id);
  if (await UXDriven.confirm(`¿Quitar ${nombre} del carrito?`, { accept: 'Quitar', danger: true })) carrito.quitar(params.id);
}
