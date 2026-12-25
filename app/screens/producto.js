const { html } = UXDriven;

export const title = '{{ producto.nombre }}';

export const data = { cargando: true, producto: /** @type {import('../services/productos.js').Producto} */ ({ nombre: 'Cargando…' }) };

/** @type {UXDriven.Template<typeof data, typeof import('../stores/carrito.js')>} */
export const template = ({ cargando, producto, carrito }) => html`
  <p><a href="/">← Volver</a></p>
  <h1>${producto.nombre}</h1>
  ${!cargando && html`
    <p>${producto.detalle}</p>
    <p>$${producto.precio}</p>
    <button type="button" data-dynamic-action="agregar">Agregar al carrito</button>
    <p>Llevas ${carrito.total} en el carrito.</p>
  `}
`;

export * as actions from '../controllers/producto.js';
