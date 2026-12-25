/** Devuelve el foco si se perdió al pintar. Solo durante `keepFocus`. */
let restore: (() => void) | undefined;

/**
 * Ejecuta `update`, que puede quitar o mover el control con el foco, y se lo
 * devuelve: quien usa el teclado no debe volver al principio de la página. Lo
 * que sigue en la pantalla conserva además su selección y su desplazamiento,
 * porque es el mismo elemento. Si una pieza lo llevó a otro sitio, ahí se queda.
 */
export function keepFocus(host: HTMLElement, update: () => void): void {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement && host.contains(active))) return update();
  const find = rememberControl(active, host);
  const outer = restore;
  // En `host` está si aún no se había pintado el control que ocupa su lugar.
  restore = () => {
    if (isFocusLost() || document.activeElement === host) find().focus({ preventScroll: true });
  };
  try {
    update();
    restore();
  } finally {
    restore = outer;
  }
}

/** Ya se pintó, y lo siguiente es código de las piezas: encuentran el foco en su sitio, y lo que hagan con él vale. */
export const restoreFocus = (): void => restore?.();

export const isFocusLost = (): boolean => !document.activeElement || document.activeElement === document.body;

/**
 * Recuerda un control para encontrarlo después, aunque la pantalla se haya
 * vuelto a pintar. Si ya no está, devuelve el que quedó en su sitio y, si no
 * hay ninguno, `host` (por defecto, el visor).
 */
export function rememberControl(
  control: HTMLElement,
  host: HTMLElement = control.closest<HTMLElement>('ux-driven-viewer') ?? document.body,
): () => HTMLElement {
  const sameAction = ['data-dynamic-action', 'data-dynamic-input', 'data-dynamic-change']
    .filter((name) => control.getAttribute(name))
    .map((name) => `[${name}="${CSS.escape(control.getAttribute(name)!)}"]`)
    .join('');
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
