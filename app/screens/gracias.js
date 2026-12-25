const { html } = UXDriven;

export const title = 'Gracias';

// `shared` se vacía al recargar la página: puede no haber nombre.
/** @type {UXDriven.Template} */
export const template = ({ shared }) => html`
  <h1>¡Gracias${shared.nombre && `, ${shared.nombre}`}!</h1>
  <p>Te responderemos pronto.</p>
  <p><a href="/">Volver al inicio</a></p>
`;
