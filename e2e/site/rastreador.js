/** Hace de script externo: apunta los clics en `btn_tracking_*` y los envíos de `#form_tracking`, como los ve cualquier página. */
window.visto = [];
document.addEventListener('click', ({ target }) => {
  const boton = target.closest('[id^="btn_tracking_"]');
  if (boton) window.visto.push(`clic ${boton.id}`);
});
document.addEventListener('submit', (evento) => {
  evento.preventDefault(); // enviaría los datos por su cuenta
  if (evento.target.id === 'form_tracking') window.visto.push(`envío ${JSON.stringify(Object.fromEntries(new FormData(evento.target)))}`);
});
