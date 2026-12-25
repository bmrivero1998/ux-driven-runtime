const { html, table } = UXDriven;

export const title = 'Carrito ({{ carrito.total }})';

/** @type {UXDriven.Template<{}, typeof import('../stores/carrito.js')>} */
export const template = ({ carrito }) => html`
  <h1>Carrito</h1>
  ${carrito.total === 0
    ? html`<p>Está vacío. <a href="/">Ver productos</a></p>`
    : html`
        ${table({
          columns: [
            { key: 'nombre', label: 'Producto', cell: ({ nombre, cantidad }) => `${nombre} × ${cantidad}` },
            { label: 'Importe', align: 'right', cell: ({ precio, cantidad }) => `$${precio * cantidad}` },
            {
              label: 'Acciones',
              align: 'right',
              cell: ({ id, nombre }) => html`<button type="button" class="ux-button btn btn-sm btn-outline-secondary" aria-label="Quitar ${nombre}" @click="quitar(${id})">Quitar</button>`,
            },
          ],
          rows: carrito.items,
        })}
        <p><strong>Total: $${carrito.importe}</strong></p>
        <button type="button" @click="comprar">Comprar</button>
      `}
`;

export * as actions from '../controllers/carrito.js';
