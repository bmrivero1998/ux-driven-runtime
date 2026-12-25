/**
 * Ejecuta `run`. Si hay un botón del ratón pulsado, espera a que lo suelten:
 * mover o rehacer lo que se está pulsando haría que el clic se perdiera.
 */
export function afterPress(run: () => void): void {
  if (!document.querySelector(':active')) return run();
  document.addEventListener('mouseup', () => setTimeout(run), { once: true, capture: true });
}
