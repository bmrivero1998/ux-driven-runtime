import { DynamicClickPayload, STEPPER_NEXT_ACTION, STEPPER_PREVIOUS_ACTION, warnOnce } from '@uxdriven/engine';
import { isCloseAction, isResetAction } from './action-names';

/** Se pulsó un botón cuya acción no está en la pantalla: sin un aviso, no pasaría nada y no se sabría por qué. */
export function warnUnknownAction({ action, clickedElement }: DynamicClickPayload, screenId: string, names: string[]): void {
  // Un enlace informa de `navigate`, que no es una acción de la pantalla.
  if (clickedElement?.dataset['dynamicAction'] !== action) return;
  if (isCloseAction(action) || isResetAction(action) || [STEPPER_NEXT_ACTION, STEPPER_PREVIOUS_ACTION].includes(action)) return;
  const similar = closest(action, names);
  warnOnce(
    `[UXWidget] La pantalla "${screenId}" no tiene la acción de @click="${action}".` +
      (similar ? ` ¿Quisiste decir "${similar}"?` : '') +
      (names.length > 0 ? ` En "actions" hay: ${names.join(', ')}.` : ' No exporta "actions".'),
  );
}

/** El nombre más parecido, si solo cambian unas pocas letras. */
function closest(wanted: string, names: string[]): string | undefined {
  const [best] = names
    .map((name) => ({ name, changes: distance(wanted.toLowerCase(), name.toLowerCase()) }))
    .filter(({ name, changes }) => changes <= Math.max(1, Math.min(name.length, wanted.length) / 3))
    .sort((a, b) => a.changes - b.changes);
  return best?.name;
}

/** Cuántas letras hay que cambiar, poner o quitar para pasar de un texto a otro. */
function distance(from: string, to: string): number {
  let row = Array.from({ length: to.length + 1 }, (_, i) => i);
  for (let i = 1; i <= from.length; i++) {
    const next = [i];
    for (let j = 1; j <= to.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (from[i - 1] === to[j - 1] ? 0 : 1));
    row = next;
  }
  return row[to.length];
}
