/**
 * Un servicio: de dónde salen los datos. Lo usan los controladores; la pantalla
 * no sabe si vienen de una API o, como aquí, de un archivo de la propia app.
 */
const { http } = UXDriven;

/** @typedef {{ id: string, nombre: string, precio: number, detalle: string }} Producto */

const archivo = new URL('../datos/productos.json', import.meta.url).href;

// Con tu API: export const listar = () => http.get('/productos');
/** @returns {Promise<Producto[]>} */
export const listar = () => http.get(archivo);

// Con tu API: export const buscar = (id) => http.get(`/productos/${id}`);
/** @param {string} id */
export const buscar = async (id) => (await listar()).find((producto) => producto.id === id) ?? null;
