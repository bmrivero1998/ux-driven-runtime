/** Una pantalla: datos, plantilla y acciones. Guía: docs/javascript.md */
const { html } = UXDriven;

export const title = 'Inicio';

export const data = { veces: 0 };

export const template = ({ veces }) => html`
  <h1>Hola</h1>
  <p>Edita <code>app/screens/inicio.js</code> y guarda: la página se recarga sola.</p>
  <button type="button" @click="sumar">Veces: ${veces}</button>
`;

export const actions = {
  sumar: ({ data }) => data.veces++,
};
