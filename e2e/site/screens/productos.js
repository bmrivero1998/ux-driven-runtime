import { catalogo } from '../stores/catalogo.js';

const { html } = UXDriven;
const sinAcentos = (texto) => texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export const id = 'productos';
export const title = 'Productos';
export const data = { busqueda: '' };

export const template = ({ catalogo, busqueda }) => {
  const encontrados = catalogo.productos.filter(({ nombre }) => sinAcentos(nombre).includes(sinAcentos(busqueda)));
  return html`
    <section>
      <h1>Productos</h1>
      <label for="form_tracking_buscar">Buscar</label>
      <input type="search" id="form_tracking_buscar" value="${busqueda}" @input="buscar">
      ${encontrados.length > 0
        ? html`<ul id="encontrados">${encontrados.map(({ nombre }) => html`<li>${nombre}</li>`)}</ul>`
        : html`<p role="status">No se encontró nada.</p>`}
    </section>`;
};

export const actions = {
  load: () => catalogo.cargar(),
  buscar: ({ data, value }) => { data.busqueda = value; },
};
