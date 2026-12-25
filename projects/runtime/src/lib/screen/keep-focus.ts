/**
 * Ejecuta `update`, que puede rehacer el contenido de `host`, y devuelve el
 * foco al mismo control: quien usa el teclado no debe volver al principio de
 * la página cada vez que pulsa un botón. Lo que estaba desplazado (una tabla
 * ancha en un móvil) también sigue donde estaba.
 */
export function keepFocus(host: HTMLElement, update: () => void): void {
  const scrolled = Array.from(host.querySelectorAll('[id]'))
    .filter((element) => element.scrollLeft !== 0 || element.scrollTop !== 0)
    .map(({ id, scrollLeft, scrollTop }) => ({ id, scrollLeft, scrollTop }));
  const restoreFocus = rememberFocus(host);

  update();

  restoreFocus();
  for (const { id, scrollLeft, scrollTop } of scrolled) {
    const element = host.querySelector(`[id="${CSS.escape(id)}"]`);
    if (element) Object.assign(element, { scrollLeft, scrollTop });
  }
}

function rememberFocus(host: HTMLElement): () => void {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || !host.contains(active)) return () => undefined;

  const action = active.dataset['dynamicAction'];
  const selector = active.id ? `[id="${CSS.escape(active.id)}"]` : action ? `[data-dynamic-action="${CSS.escape(action)}"]` : null;
  if (!selector) return () => undefined;
  const index = Array.from(host.querySelectorAll(selector)).indexOf(active);
  const caret = active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement ? active : null;
  const { selectionStart = null, selectionEnd = null } = caret ?? {};

  return () => {
    if (active.isConnected) return;
    const next = host.querySelectorAll<HTMLElement>(selector)[index];
    next?.focus({ preventScroll: true });
    // Ya, sin esperar: lo siguiente que se teclee debe caer en su sitio.
    if (selectionStart !== null) (next as HTMLInputElement | undefined)?.setSelectionRange?.(selectionStart, selectionEnd);
  };
}
