import { carrito } from '../stores/carrito.js';

/** `params` son los `data-*` del botón: data-id="..." */
export function quitar({ params }) {
  carrito.quitar(params.id);
}
