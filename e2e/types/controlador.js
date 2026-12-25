/** @typedef {UXDriven.ContextOf<typeof import('./pantalla.js')>} Context */

/** @param {Context} context */
export async function load({ data, route, go, params, element }) {
  data.estado = route.params['id'] ?? params['id'] ?? '';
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

/** @param {Context} context */
export async function guardar({ values, setErrors, setValues, reset, signal }) {
  try {
    await UXDriven.http.post('/contacto', values, { signal });
    reset({ pais: 'es' });
    reset();
    setValues({ correo: 'a@b.co' });
    // @ts-expect-error el campo no existe
    setValues({ corro: '' });
  } catch (error) {
    // Lo que responde el servidor no tiene tipo.
    if (error instanceof UXDriven.HttpError && error.status === 422) return setErrors(error.data.errores);
    setErrors({ correo: 'Ya está.', pais: ['Uno.', 'Dos.'] });
    // @ts-expect-error el campo no existe
    setErrors({ corro: 'Ya está.' });
    // @ts-expect-error no es un texto
    setErrors({ correo: 3 });
    // @ts-expect-error el campo no existe
    reset({ corro: '' });
  }
}

/** @param {import('@uxdriven/runtime').ActionContext} context */
export const sinTipos = ({ data, values }) => { data['loQueSea'] = values['loQueSea']; };
