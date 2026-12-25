import { warnOnce } from '../util/warn-once';

/** `@click="guardar"` es la forma corta de `data-dynamic-action="guardar"`, que es lo que mira todo lo demás. */
const EVENTS: Record<string, string> = {
  '@click': 'data-dynamic-action',
  '@input': 'data-dynamic-input',
  '@change': 'data-dynamic-change',
};

/**
 * La acción que pide un campo con `@input` o `@change`, o quien lo contiene.
 * Es el sitio donde conectar esas acciones: aquí solo se dice cuál es.
 */
export const fieldActionOf = (field: Element, type: 'input' | 'change'): string | null => {
  const name = EVENTS[`@${type}`];
  return field.closest(`[${name}]`)?.getAttribute(name) ?? null;
};

/**
 * Cambia los `@evento` de un elemento por su atributo interno. Se hace justo
 * antes de sanear, cuando aún no está en la página. Solo admite el nombre de una
 * acción: ni este HTML ni sus datos traen código. Los `onclick` se quitan.
 */
export function translateEvents(element: Element): void {
  for (const { name, value } of Array.from(element.attributes ?? [])) {
    const isEvent = name[0] === '@';
    if (!isEvent && !(name.startsWith('on') && name in element)) continue;
    element.removeAttribute(name);
    const action = value.trim();
    const internal = EVENTS[name];
    if (internal && /^[\p{L}\p{N}_-]*$/u.test(action)) {
      // Vacío es que ahora no hay acción: `@click="${puede && 'borrar'}"`.
      if (action) element.setAttribute(internal, action);
    } else {
      warnOnce(`[html] ${name}="${action.slice(0, 80)}" ${problemOf(name, action)}`, `${name} ${action.replace(/\(.*/s, '')}`);
    }
  }
}

function problemOf(name: string, action: string): string {
  const event = `@${name.replace(/^(@|on)/, '')}`;
  if (event === '@submit') return 'no hace falta: al enviar el formulario se ejecuta la acción "submit" de "actions".';
  const reason = name[0] === '@' ? 'no es el nombre de una acción' : 'se quitó: el HTML de una pantalla no lleva código';
  if (!EVENTS[event]) return `${name[0] === '@' ? 'no existe' : reason}. Solo hay @click, @input y @change.`;
  // `borrar(5)`, `return borrar('a')`, `this.borrar()`
  const [, call = 'guardar', args] = /^(?:return\s+)?(?:this\.)?([\p{L}\p{N}_-]+)\s*(?:\(\s*(.*?)\s*\)\s*;?)?$/su.exec(action) ?? [];
  if (!args) return `${reason}. Escribe ${event}="${call}" y pon la función "${call}" en "actions".`;
  const id = /^["']?([\p{L}\p{N}_-]+)["']?$/u.exec(args)?.[1] ?? '…';
  return `${reason}. Escribe ${event}="${call}" data-id="${id}", y léelo en la acción con params.id.`;
}
