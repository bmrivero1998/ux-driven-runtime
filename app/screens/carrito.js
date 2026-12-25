const { html } = UXDriven;

export const title = 'Carrito ({{ carrito.total }})';

export const styles = `
  .items { padding: 0; list-style: none; }
  .items li { display: flex; gap: 12px; align-items: center; padding: 12px 0; border-bottom: 1px solid #d9e2ec; }
  .items span { flex: 1; }
`;

export const template = ({ carrito }) => html`
  <h1>Carrito</h1>
  ${carrito.total === 0
    ? html`<p>Está vacío. <a href="/">Ver productos</a></p>`
    : html`
        <ul class="items">
          ${carrito.items.map((item) => html`
            <li>
              <span>${item.nombre} × ${item.cantidad}</span> $${item.precio * item.cantidad}
              <button type="button" data-dynamic-action="quitar" data-id="${item.id}" aria-label="Quitar ${item.nombre}">Quitar</button>
            </li>`)}
        </ul>
        <p><strong>Total: $${carrito.importe}</strong></p>
      `}
`;

export * as actions from '../controllers/carrito.js';
