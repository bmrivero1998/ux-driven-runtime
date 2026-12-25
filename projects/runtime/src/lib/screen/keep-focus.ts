/**
 * Ejecuta `update`, que puede rehacer el contenido de `host`, y devuelve el
 * foco al mismo control: quien usa el teclado no debe volver al principio de
 * la página cada vez que pulsa un botón.
 */
export function keepFocus(host: HTMLElement, update: () => void): void {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || !host.contains(active)) return update();

  const find = rememberControl(active);
  const caret = active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement ? active.selectionStart : null;

  update();

  if (active.isConnected) return;
  const next = find();
  next.focus({ preventScroll: true });
  // El formulario se vuelve a conectar, y escribe los valores, en un temporizador.
  if (caret !== null && 'setSelectionRange' in next) setTimeout(() => (next as HTMLInputElement).setSelectionRange(caret, caret));
}

/**
 * Recuerda un control para encontrarlo después, aunque la pantalla se haya
 * vuelto a pintar. Si ya no está, devuelve el que quedó en su sitio y, si no
 * hay ninguno, el visor.
 */
export function rememberControl(control: HTMLElement): () => HTMLElement {
  const host = control.closest<HTMLElement>('ux-driven-viewer') ?? document.body;
  const action = control.dataset['dynamicAction'];
  const selector = control.id ? `[id="${CSS.escape(control.id)}"]` : action ? `[data-dynamic-action="${CSS.escape(action)}"]` : null;
  const findAll = () => (selector ? [...host.querySelectorAll<HTMLElement>(selector)] : []);
  const index = findAll().indexOf(control);
  return () => {
    if (control.isConnected) return control;
    const found = findAll();
    return found[Math.min(index, found.length - 1)] ?? host;
  };
}
