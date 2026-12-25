const { session } = UXDriven;

/**
 * Al entrar, la app vuelve sola a la pantalla que se quería ver.
 * @param {UXDriven.ContextOf<typeof import('../screens/entrar.js')>} context
 */
export async function submit({ data, values }) {
  data.error = '';
  try {
    await session.login(values);
  } catch (error) {
    data.error = error.message;
  }
}
