/**
 * Una pantalla escrita en JavaScript: plantillas, CSS, un campo propio, un
 * validador y una acción. Guía: docs/javascript.md
 *
 * Usa el objeto global `UXDriven`, que publica `ux-driven-viewer.js`.
 */
const { action, button, component, css, html, input, row, section, text, validator } = UXDriven;

// --- Extensiones -----------------------------------------------------------

const tarjeta = component('producto-tarjeta', {
  props: { nombre: { type: 'string', required: true }, precio: 'number', oferta: { type: 'boolean', default: false } },
  css: css`
    .producto { flex: 1 1 180px; padding: 16px; border: 1px solid #d0d7de; border-radius: 8px; }
    .producto h3 { margin: 0 0 4px; font-size: 1.1rem; }
    .producto .oferta { color: #b02a37; font-weight: 600; }
  `,
  template: ({ nombre, precio, oferta }) => html`
    <article class="producto">
      <h3>${nombre}</h3>
      <p>$${precio} ${oferta && html`<span class="oferta">Oferta</span>`}</p>
      <button type="button" class="ux-button btn btn-outline-secondary" @click="agregar_producto(${nombre})">Agregar</button>
    </article>
  `,
});

// `field: true`: la plantilla pinta solo el control; el motor pone lo demás.
const estrellas = component('campo-estrellas', {
  field: true,
  props: { maximo: { type: 'number', default: 5 } },
  css: css`
    .estrellas { display: flex; gap: 12px; }
  `,
  template: ({ maximo }) => html`
    <div class="estrellas">
      ${Array.from({ length: maximo }, (_, i) => html`<label><input type="radio" value="${i + 1}"> ${i + 1}</label>`)}
    </div>
  `,
});

validator('codigo-postal', (valor) => /^\d{5}$/.test(valor) || 'El código postal tiene 5 dígitos');

action('agregar_producto', ({ viewer }, nombre) => {
  agregados.push(nombre);
  viewer.updateSections([carrito()]);
});

// --- Pantalla --------------------------------------------------------------

const productos = [
  { nombre: 'Café', precio: 120 },
  { nombre: 'Taza', precio: 90, oferta: true },
  { nombre: 'Filtros', precio: 45 },
];

const agregados = [];

/** Una sección también puede ser una función: se vuelve a llamar para actualizarla. */
const carrito = () =>
  section(
    'carrito',
    text('Carrito', { as: 'h2' }),
    agregados.length === 0
      ? text('Todavía está vacío.')
      : html`<ul>${agregados.map((nombre) => html`<li>${nombre}</li>`)}</ul>`,
  );

export default [
  section('catalogo', text('Tienda', { as: 'h1' }), row(productos.map((producto) => tarjeta(producto)))),
  carrito(),
  section(
    'entrega',
    text('Entrega', { as: 'h2' }),
    row(
      input('nombre', { label: 'Nombre', required: true }),
      input('cp', { label: 'Código postal', required: true, validators: ['codigo-postal'] }),
    ),
    estrellas({ name: 'servicio', label: '¿Qué tal el servicio?', required: true, messages: { required: 'Elige una opción' } }),
    button('Pedir'),
  ),
];
