export const title = 'Entrar';

export const data = { error: '' };

/** @satisfies {UXDriven.Fields} */
export const fields = {
  correo: { label: 'Correo', inputType: 'email', required: true, autocomplete: 'username', value: 'demo@ejemplo.com' },
  clave: { label: 'Contraseña', inputType: 'password', required: true, autocomplete: 'current-password', help: 'Con la API de demostración: demo' },
};

export const styles = `
  .entrar { display: grid; gap: 16px; max-width: 360px; }
`;

export const template = `
  <div class="entrar">
    <h1>Entrar</h1>
    {{ fields.correo }}
    {{ fields.clave }}
    <p role="alert">{{ error }}</p>
    <div><button type="submit">Entrar</button></div>
  </div>
`;

export * as actions from '../controllers/entrar.js';
