/**
 * Deja a la vista un campo: abre los `<details>` donde está y avisa a lo que lo oculta con `beforematch`, el evento
 * con el que el navegador avisa al buscar en la página. Quien esconde contenido (unas pestañas) lo escucha y lo enseña.
 */
export function reveal(field: Element): void {
  for (let around = field.closest('details'); around; around = around.parentElement?.closest('details') ?? null) around.open = true;
  field.dispatchEvent(new Event('beforematch', { bubbles: true }));
}

/** Pone el foco en un campo, aunque para eso haya que enseñarlo. Devuelve `false` si no lo admite. */
export function focusField(field: HTMLElement): boolean {
  const focus = () => {
    field.focus();
    return field === document.activeElement;
  };
  return focus() || (reveal(field), focus());
}
