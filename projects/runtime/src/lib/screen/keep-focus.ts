/**
 * Ejecuta `update`, que puede rehacer el contenido de `host`, y devuelve el
 * foco al mismo control: quien usa el teclado no debe volver al principio de
 * la página cada vez que pulsa un botón.
 */
export function keepFocus(host: HTMLElement, update: () => void): void {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || !host.contains(active)) return update();

  const action = active.dataset['dynamicAction'];
  const selector = active.id ? `[id="${CSS.escape(active.id)}"]` : action ? `[data-dynamic-action="${CSS.escape(action)}"]` : null;
  const index = selector ? Array.from(host.querySelectorAll(selector)).indexOf(active) : -1;
  const caret = active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement ? active.selectionStart : null;

  update();

  if (!selector || active.isConnected) return;
  const next = host.querySelectorAll<HTMLElement>(selector)[index];
  next?.focus({ preventScroll: true });
  // El formulario se vuelve a conectar, y escribe los valores, en un temporizador.
  if (caret !== null) setTimeout(() => (next as HTMLInputElement | undefined)?.setSelectionRange(caret, caret));
}
