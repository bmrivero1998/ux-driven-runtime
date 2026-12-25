const { session } = UXDriven;

/**
 * Al entrar, la app vuelve sola a la pantalla que se quería ver.
 * @param {UXDriven.ContextOf<typeof import('../screens/entrar.js')>} context
 */
export async function submit({ values, setErrors }) {
  try {
    await session.login(values);
  } catch (error) {
    if (error.status === 401) return setErrors({ clave: error.message });
    throw error; // sin conexión, por ejemplo: la app lo muestra en un aviso
  }
}
