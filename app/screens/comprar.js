/** Se abre en una ventana: la llama `comprar`, en controllers/carrito.js. */
const { step, steps } = UXDriven;

export const title = 'Tu compra';

/** @satisfies {UXDriven.Fields} */
export const fields = {
  envio: { type: 'radio', label: '¿Cómo lo quieres?', required: true, options: ['A domicilio', 'Recoger en tienda'] },
  direccion: { label: 'Dirección', required: true, showIf: "envio === 'A domicilio'" },
  pago: { type: 'radio', label: '¿Cómo pagas?', required: true, options: ['Tarjeta', 'Efectivo'] },
};

/** @type {UXDriven.Template<{}, typeof import('../stores/carrito.js'), typeof fields>} */
export const template = ({ carrito, fields }) =>
  steps(
    { submitText: `Pagar $${carrito.importe}` },
    step('Envío', fields.envio, fields.direccion),
    step('Pago', fields.pago),
  );

/** @type {UXDriven.Actions} */
export const actions = {
  // Lo que recibe `close` es lo que devuelve UXDriven.modal.
  submit: ({ values, close }) => close(values),
};
