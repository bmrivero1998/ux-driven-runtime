const { html } = UXDriven;

export const title = 'Inicio';

export const data = { cargando: true, error: '', productos: [] };

export const styles = `
  .productos { display: grid; gap: 12px; padding: 0; list-style: none; }
  .productos a { display: flex; justify-content: space-between; padding: 16px; border: 1px solid #d9e2ec; border-radius: 8px; color: inherit; text-decoration: none; }
`;

// Con listas o condiciones, la plantilla es una función.
/** @type {UXDriven.Template<typeof data>} */
export const template = ({ cargando, error, productos }) => html`
  <h1>Productos</h1>
  ${cargando && html`<p role="status">Cargando…</p>`}
  ${error && html`<p role="alert">${error}</p>`}
  <ul class="productos">
    ${productos.map((p) => html`<li><a href="/producto/${p.id}"><span>${p.nombre}</span> <span>$${p.precio}</span></a></li>`)}
  </ul>
`;

export * as actions from '../controllers/inicio.js';
