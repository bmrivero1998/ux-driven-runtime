const { html } = UXDriven;

export const title = 'Entrar';

/** @satisfies {UXDriven.Fields} */
export const fields = {
  correo: { label: 'Correo', type: 'email', required: true, autocomplete: 'username', value: 'demo@ejemplo.com' },
  clave: { label: 'Contraseña', type: 'password', required: true, autocomplete: 'current-password', help: 'Con la API de demostración: demo' },
};

export const styles = `
  .entrar { display: grid; gap: 16px; max-width: 360px; }
`;

/** @type {UXDriven.Template<{}, {}, typeof fields>} */
export const template = ({ fields }) => html`
  <div class="entrar">
    <h1>Entrar</h1>
    ${fields.correo}
    ${fields.clave}
    <div><button type="submit">Entrar</button></div>
  </div>
`;

export * as actions from '../controllers/entrar.js';
