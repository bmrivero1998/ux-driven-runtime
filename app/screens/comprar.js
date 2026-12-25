/** Se abre en una ventana: la llama `comprar`, en controllers/carrito.js. */
const { step, steps } = UXDriven;

export const title = 'Tu compra';

export const fields = {
  envio: { type: 'radio', label: 'Envío', required: true, options: ['A domicilio', 'Recoger en tienda'] },
  direccion: { label: 'Dirección', required: true, showIf: "envio === 'A domicilio'" },
  pago: { type: 'radio', label: 'Forma de pago', required: true, options: ['Tarjeta', 'Efectivo'] },
};

export const template = ({ carrito, fields }) =>
  steps(
    { submitText: `Pagar $${carrito.importe}` },
    step('Envío', fields.envio, fields.direccion),
    step('Pago', fields.pago),
  );

export const actions = {
  // Lo que recibe `close` es lo que devuelve UXDriven.modal.
  submit: ({ values, close }) => close(values),
};
