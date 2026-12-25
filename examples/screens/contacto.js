/**
 * Un archivo de pantalla: el framework reconoce estas constantes por su nombre.
 * Se usa así: <ux-driven-viewer screen="contacto.js"></ux-driven-viewer>
 * Guía: docs/javascript.md
 */
const { html } = UXDriven;

export const id = 'contacto';

export const data = {
  titulo: 'Contacto',
  likes: 0,
  estado: '',
};

export const styles = `
  .contacto { max-width: 480px; margin: 0 auto; padding: 24px; display: grid; gap: 16px; }
`;

export const fields = {
  correo: { label: 'Correo', type: 'email', required: true },
  mensaje: { label: 'Mensaje', type: 'textarea', required: true },
};

export const template = ({ titulo, likes, estado, fields }) => html`
  <div class="contacto">
    <h1>${titulo}</h1>
    <p class="likes">Le gusta a ${likes}</p>
    <button type="button" class="btn btn-outline-secondary" @click="like">Me gusta</button>

    ${fields.correo}
    ${fields.mensaje}
    <button type="submit" class="btn btn-primary">Enviar</button>
    <p role="status">${estado}</p>
  </div>
`;

export const actions = {
  like: ({ data }) => {
    data.likes++;
  },
  // Se ejecuta cuando se envía el formulario y es válido.
  submit: async ({ data, values }) => {
    data.estado = 'Enviando…';
    await new Promise((resolve) => setTimeout(resolve, 300)); // aquí iría tu fetch
    data.estado = `Gracias, ${values.correo}`;
  },
};
