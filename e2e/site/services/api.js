const { http } = UXDriven;

export const productos = () => http.get('/productos.json');
/** Siempre responde `ok: false`: se ve su motivo, no el de `errorMessage`. */
export const resenas = () => http.get('/resenas.json');
