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

  const find = rememberControl(active, host);
  const caret = active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement ? active : null;
  const { selectionStart = null, selectionEnd = null } = caret ?? {};

  return () => {
    if (active.isConnected) return;
    const next = find();
    next.focus({ preventScroll: true });
    // Ya, sin esperar: lo siguiente que se teclee debe caer en su sitio.
    if (selectionStart !== null) (next as HTMLInputElement).setSelectionRange?.(selectionStart, selectionEnd);
  };
}

/**
 * Recuerda un control para encontrarlo después, aunque la pantalla se haya
 * vuelto a pintar. Si ya no está, devuelve el que quedó en su sitio y, si no
 * hay ninguno, `host` (por defecto, el visor).
 */
export function rememberControl(
  control: HTMLElement,
  host: HTMLElement = control.closest<HTMLElement>('ux-driven-viewer') ?? document.body,
): () => HTMLElement {
  const action = control.dataset['dynamicAction'];
  const sameAction = action ? `[data-dynamic-action="${CSS.escape(action)}"]` : '';
  // El motor numera los `id` que genera: al quitar la última fila, el de su botón deja de existir.
  const places = [control.id && `[id="${CSS.escape(control.id)}"]${sameAction}`, sameAction].filter(Boolean).map((selector) => {
    const findAll = () => [...host.querySelectorAll<HTMLElement>(selector)];
    return { findAll, index: findAll().indexOf(control) };
  });
  return () => {
    if (control.isConnected) return control;
    for (const { findAll, index } of places) {
      const found = findAll();
      if (found.length > 0) return found[Math.min(index, found.length - 1)];
    }
    return host;
  };
}
