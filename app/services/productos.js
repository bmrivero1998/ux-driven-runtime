/**
 * Un servicio: de dónde salen los datos. Lo usan los controladores; la pantalla
 * no sabe si vienen de una API o, como aquí, de una lista.
 */
const productos = [
  { id: '1', nombre: 'Café', precio: 120, detalle: 'Tostado medio, 500 g.' },
  { id: '2', nombre: 'Taza', precio: 90, detalle: 'Cerámica, 350 ml.' },
];

const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function listar() {
  await esperar(150); // con una API: return (await fetch('/api/productos')).json();
  return productos;
}

export async function buscar(id) {
  await esperar(150);
  return productos.find((producto) => producto.id === id) ?? null;
}
