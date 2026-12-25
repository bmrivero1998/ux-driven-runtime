/** @typedef {UXDriven.ContextOf<typeof import('./pantalla.js')>} Context */

/** @param {Context} context */
export async function load({ data, route, go, params, shared, element }) {
  data.estado = route.params['id'] ?? params['id'] ?? shared['nombre'];
  element?.focus();
  go('/gracias', { replace: true });
  // @ts-expect-error es un texto
  data.estado = 7;
  // @ts-expect-error `replace` no es un texto
  go('/gracias', { replace: 'sí' });
}

/** @param {Context} context */
export function submit({ values, data }) {
  values.correo.trim();
  // @ts-expect-error el campo no existe
  values.corro;
  // @ts-expect-error el dato no existe
  data.stado;
}

/** @param {import('@uxdriven/runtime').ActionContext} context */
export const sinTipos = ({ data, values }) => { data['loQueSea'] = values['loQueSea']; };
