import { catalogo } from '../stores/catalogo.js';

const { html } = UXDriven;
const sinAcentos = (texto) => texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export const id = 'productos';
export const title = 'Productos';
export const data = { busqueda: '' };
export const fields = { buscar: { id: 'form_tracking_buscar', label: 'Buscar', inputType: 'search' } };

export const template = ({ catalogo, busqueda, fields }) => {
  const encontrados = catalogo.productos.filter(({ nombre }) => sinAcentos(nombre).includes(sinAcentos(busqueda)));
  return html`
    <section>
      <h1>Productos</h1>
      ${fields.buscar}
      ${encontrados.length > 0
        ? html`<ul id="encontrados">${encontrados.map(({ nombre }) => html`<li>${nombre}</li>`)}</ul>`
        : html`<p role="status">No se encontró nada.</p>`}
    </section>`;
};

export const actions = {
  load: () => catalogo.cargar(),
  change: ({ data, values }) => { data.busqueda = values.buscar; },
};
