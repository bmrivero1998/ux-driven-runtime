const { html } = UXDriven;

export const title = 'Mi cuenta';

export const data = { cargando: true, error: '', pedidos: [] };

/** @type {UXDriven.Template<typeof data>} */
export const template = ({ session, cargando, error, pedidos }) => html`
  <h1>Hola, ${session.user?.nombre}</h1>
  <h2>Tus pedidos</h2>
  ${cargando && html`<p role="status">Cargando…</p>`}
  ${error && html`<p role="alert">${error}</p>`}
  <ul>${pedidos.map((p) => html`<li>${p.id}, ${p.fecha}: $${p.total}</li>`)}</ul>
  <p><button type="button" data-dynamic-action="salir">Salir</button></p>
`;

export * as actions from '../controllers/cuenta.js';
