/** Una pantalla: datos, plantilla y acciones. Guía: docs/javascript.md */
export const title = 'Inicio';

export const data = { veces: 0 };

export const template = `
  <h1>Hola</h1>
  <p>Edita <code>app/screens/inicio.js</code> y guarda: la página se recarga sola.</p>
  <button type="button" data-dynamic-action="sumar">Veces: {{ veces }}</button>
`;

export const actions = {
  sumar: ({ data }) => data.veces++,
};
