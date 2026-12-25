const { html } = UXDriven;

export const title = 'Contacto';

export const data = { estado: '' };

/** @satisfies {UXDriven.Fields} */
export const fields = {
  nombre: { label: 'Nombre', required: true, autocomplete: 'name' },
  correo: { label: 'Correo', type: 'email', required: true, autocomplete: 'email' },
  mensaje: { label: 'Mensaje', type: 'textarea', required: true },
  adjunto: { type: 'file', label: 'Adjunto', accept: 'image/*,.pdf', maxSize: '5MB', help: 'Una imagen o un PDF, si hace falta.' },
};

export const styles = `
  .contacto { display: grid; gap: 16px; }
`;

/** @type {UXDriven.Template<typeof data, {}, typeof fields>} */
export const template = ({ estado, fields }) => html`
  <div class="contacto">
    <h1>Contacto</h1>
    ${fields.nombre}
    ${fields.correo}
    ${fields.mensaje}
    ${fields.adjunto}
    <div><button type="submit">Enviar</button> <span role="status">${estado}</span></div>
  </div>
`;

export * as actions from '../controllers/contacto.js';
