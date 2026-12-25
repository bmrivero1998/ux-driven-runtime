import { DynamicClickPayload, STEPPER_NEXT_ACTION, STEPPER_PREVIOUS_ACTION, closest, warnOnce } from '@uxdriven/engine';
import { isFormSubmit } from './action-scope';
import { isCloseAction, isResetAction, isSubmitAction } from './action-names';

/** Los nombres integrados que son una sola palabra, y los del stepper: están bien escritos. */
const BUILT_IN = ['close', 'cancel', 'dismiss', 'reset', STEPPER_NEXT_ACTION, STEPPER_PREVIOUS_ACTION];

/** Se pulsó un botón cuya acción no está en la pantalla: sin un aviso, no pasaría nada y no se sabría por qué. */
export function warnUnknownAction(payload: DynamicClickPayload, screenId: string, names: string[]): void {
  const { action, clickedElement, originalEvent } = payload;
  const isForm = isFormSubmit(payload);
  const { dynamicAction, dynamicInput, dynamicChange } = clickedElement?.dataset ?? {};
  const similar = closest(action, names);
  if (!isForm && isSubmitAction(action) && !similar) {
    return warnOnce(`[UXWidget] La pantalla "${screenId}" envió su formulario, pero no tiene la acción "submit". Ponla en "actions": submit: ({ values }) => …`);
  }
  // Un enlace informa de `navigate`, que no es una acción de la pantalla.
  if (!isForm && (![dynamicAction, dynamicInput, dynamicChange].includes(action) || BUILT_IN.includes(action))) return;
  // `cancel_order` también cierra: solo es un error si se parece a una de la pantalla.
  if (!isForm && !similar && (isCloseAction(action) || isResetAction(action))) return;
  const event = isForm ? 'submit' : originalEvent?.type === 'input' || originalEvent?.type === 'change' ? originalEvent.type : 'click';
  warnOnce(
    `[UXWidget] La pantalla "${screenId}" no tiene la acción de @${event}="${action}".` +
      (similar ? ` ¿Quisiste decir "${similar}"?` : '') +
      (names.length > 0 ? ` En "actions" hay: ${names.join(', ')}.` : ' No exporta "actions".'),
  );
}
