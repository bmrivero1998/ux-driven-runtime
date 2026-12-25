const { http } = UXDriven;

/** Lleva la sesión sola. Si caducó, la app va a la pantalla de entrar. */
export const listar = () => http.get('/pedidos');
