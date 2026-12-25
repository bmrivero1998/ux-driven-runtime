export const title = 'Contacto';

export const data = { estado: '' };

export const fields = {
  nombre: { label: 'Nombre', required: true, autocomplete: 'name' },
  correo: { label: 'Correo', inputType: 'email', required: true, autocomplete: 'email' },
  mensaje: { label: 'Mensaje', multiline: true, required: true },
};

export const styles = `
  .contacto { display: grid; gap: 16px; }
`;

export const template = `
  <div class="contacto">
    <h1>Contacto</h1>
    {{ fields.nombre }}
    {{ fields.correo }}
    {{ fields.mensaje }}
    <div><button type="submit">Enviar</button> <span role="status">{{ estado }}</span></div>
  </div>
`;

export * as actions from '../controllers/contacto.js';
