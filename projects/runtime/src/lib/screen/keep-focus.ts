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

/**
 * Un `<input @input="buscar">` sin `value`, que no es un campo de `fields`, se
 * quedaría vacío al volver a pintar por lo que hizo su propia acción. Si la
 * plantilla escribe su `value`, manda ella.
 */
export function keepTyped(host: HTMLElement): () => void {
  const find = () => [...host.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea')].filter(
    (field) =>
      field.matches('[data-dynamic-input], [data-dynamic-change]') &&
      !/^(checkbox|radio|file|hidden|button|submit)$/.test(field.type) &&
      !field.hasAttribute('value') &&
      !(field.localName === 'textarea' && field.textContent),
  );
  const keyOf = (field: HTMLElement) => JSON.stringify([field.id, { ...field.dataset }]);
  const typed = find().map((field) => [keyOf(field), field.value]);
  return () => {
    const fields = find();
    // En una lista no se sabe cuál es cuál: puede haber cambiado de orden.
    for (const [key, value] of typed) {
      const same = fields.filter((field) => keyOf(field) === key);
      if (same.length === 1 && typed.filter(([other]) => other === key).length === 1) same[0].value = value;
    }
  };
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
