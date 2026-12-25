const { http } = UXDriven;

/**
 * Lleva la sesión sola. Si caducó, la app va a la pantalla de entrar.
 * @returns {Promise<{ id: string, fecha: string, total: number }[]>}
 */
export const listar = () => http.get('/pedidos');
