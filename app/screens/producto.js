export const title = '{{ producto.nombre }}';

export const data = {
  producto: { nombre: 'Cargando…', precio: '', detalle: '' },
  cantidad: 1,
};

export const template = `
  <p><a href="/">← Volver</a></p>
  <h1>{{ producto.nombre }}</h1>
  <p>{{ producto.detalle }}</p>
  <p>Precio: {{ producto.precio }} · Cantidad: {{ cantidad }}</p>
  <button type="button" data-dynamic-action="sumar">Agregar otro</button>
`;

export * as actions from '../controllers/producto.js';
