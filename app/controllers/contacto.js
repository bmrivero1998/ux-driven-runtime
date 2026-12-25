/** `submit` se ejecuta al enviar el formulario, solo si es válido. */
export async function submit({ data, values, shared, go }) {
  data.estado = 'Enviando…';
  await new Promise((resolve) => setTimeout(resolve, 300)); // aquí va tu petición, con UXDriven.http
  shared.nombre = values.nombre;
  go('/gracias');
}
