/** Una pantalla en JavaScript, anotada como dice docs/types.md. */
const { css, html, input, table } = UXDriven;

export const title = 'Contacto';

export const data = { estado: '', intentos: 0 };

/** @satisfies {UXDriven.Fields} */
export const fields = {
  correo: { label: 'Correo', inputType: 'email', required: true },
  pais: { type: 'select', label: 'País', options: ['México', { value: 'es', label: 'España' }] },
  nivel: { type: 'campo-nivel', maximo: 5 },
};

/** También con el nombre del paquete. @type {import('@uxdriven/runtime').Fields} */
export const otros = { acepto: { type: 'checkbox', label: 'Acepto' } };

export const styles = css`.caja { padding: ${16}px; }`;

/** @type {UXDriven.Template<typeof data, typeof import('./tienda.js'), typeof fields>} */
export const template = ({ estado, intentos, fields, tienda, route, session }) => html`
  <h1>${estado.toUpperCase()} ${intentos.toFixed()} ${tienda.total.toFixed()} ${route.params.id} ${session.user?.nombre}</h1>
  ${fields.correo} ${input('otro')} ${[1, null, false]}
  ${table({ columns: [{ label: 'Total', align: 'right', cell: ({ precio }) => precio.toFixed() }], rows: tienda.items })}
`;

/** Lo mismo, descrito. @type {UXDriven.Components<typeof data, typeof import('./tienda.js'), typeof fields>} */
export const components = ({ estado, intentos, fields, tienda, route }) => [
  { type: 'text', as: 'h1', text: `${estado.toUpperCase()} ${intentos.toFixed()} ${route.params.id}` },
  intentos > 0 && { type: 'text', text: 'Otra vez' },
  fields.correo,
  tienda.items.map(({ precio }) => ({ type: 'text', text: precio.toFixed() })),
];
/** @type {UXDriven.UIComponent[]} */
export const fija = [{ type: 'text', text: '{{ estado }}' }, { type: 'select', name: 'pais', options: ['México'] },
  { type: 'link', text: 'Ver', href: '/a', variant: 'primary', newTab: true }, { type: 'image', src: '/a.png', alt: '', width: 30, lazy: true },
  { type: 'piece', name: 'mapa', options: { zoom: 12 }, props: { lugares: [] }, action: 'elegir' }, { type: 'button', text: 'A', disabled: true },
  { type: 'container', as: 'ul', children: [] }, { type: 'container' }, { type: 'text', text: 'Listo', role: 'status' }];
// @ts-expect-error falta `alt`
export const mal13 = /** @satisfies {UXDriven.UIComponent[]} */ ([{ type: 'image', src: '/a.png' }]);
// @ts-expect-error `inputTipe` no existe
export const mal11 = /** @satisfies {UXDriven.UIComponent[]} */ ([{ type: 'input', name: 'a', inputTipe: 'email' }]);
// @ts-expect-error el dato no existe
export const mal12 = /** @type {UXDriven.Components<typeof data, {}>} */ (({ stado }) => [stado]);

/** @type {UXDriven.Validate<typeof data, typeof import('./tienda.js'), typeof fields>} */
export const validate = ({ values, data, tienda, pagos, session, t }) => ({
  correo: data.intentos > 3 && t('muchos', { n: tienda.total }),
  pais: values.pais === 'es' ? ['Uno.', 'Dos.'] : null,
  nivel: pagos.isLoggedIn ? values.nivel > pagos.user?.nivel && 'Demasiado.' : session.isLoggedIn && 'Entra a pagos.',
});

/** @type {UXDriven.Actions<typeof data, typeof fields>} */
export const actions = {
  load: async ({ data }) => { data.intentos++; },
  submit: ({ values, close }) => close?.(values.correo),
  scroll: ({ data }, y) => { data.estado = y.toFixed(); },
};

// @ts-expect-error la posición es un número
export const mal10 = /** @satisfies {UXDriven.Actions<typeof data>} */ ({ scroll: ({ data }, y) => { data.estado = y; } });
// @ts-expect-error `labl` no existe
export const mal = /** @satisfies {UXDriven.Fields} */ ({ correo: { labl: 'Correo' } });
// @ts-expect-error no es un tipo de campo
export const mal2 = /** @satisfies {UXDriven.Fields} */ ({ correo: { inputType: 'correo' } });
// @ts-expect-error a un `select` le faltan sus opciones
export const mal3 = /** @satisfies {UXDriven.Fields} */ ({ pais: { type: 'select' } });
// @ts-expect-error el dato no existe
export const mal4 = /** @type {UXDriven.Template<typeof data, {}>} */ (({ stado }) => stado);
// @ts-expect-error el campo no existe
export const mal7 = /** @type {UXDriven.Validate<{}, {}, typeof fields>} */ (({ values }) => ({ correo: values.corro }));
// @ts-expect-error se llama `isLoggedIn`
export const mal8 = /** @type {UXDriven.Validate<{}, typeof import('./tienda.js')>} */ (({ pagos }) => ({ pais: pagos.loggedIn }));
// @ts-expect-error el campo no existe
export const mal6 = /** @type {UXDriven.Template<{}, {}, typeof fields>} */ (({ fields }) => fields.corro);
// @ts-expect-error el campo no existe
export const mal5 = /** @satisfies {UXDriven.Actions<typeof data, typeof fields>} */ ({ submit: ({ values }) => values.corro });

/** `values` en la plantilla: los de `fields`, y también los escritos a mano.
 * @type {UXDriven.Template<typeof data, {}, typeof fields>} */
export const conValores = ({ values }) => UXDriven.html`${values.correo.trim()}<input name="buscar">${values.buscar}`;
// @ts-expect-error es solo para leer
export const mal9 = /** @type {UXDriven.Template<{}>} */ (({ values }) => (values.correo = 'x'));
