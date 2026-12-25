const { html } = UXDriven;

export const title = 'Gracias';

// Al recargar la página puede no haber nombre.
/** @type {UXDriven.Template<{}, typeof import('../stores/visita.js')>} */
export const template = ({ visita }) => html`
  <h1>¡Gracias${visita.nombre && `, ${visita.nombre}`}!</h1>
  <p>Te responderemos pronto.</p>
  <p><a href="/">Volver al inicio</a></p>
`;
