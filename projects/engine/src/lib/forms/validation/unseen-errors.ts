import { AbstractControl, FormGroup } from '@uxdriven/core';
import { FormFieldMapping } from '../../models/form-field-mapping.model';
import { warnOnce } from '../../util/warn-once';
import { NativeFields } from '../sync/native-fields';

const isSeen = (element: Element): boolean => {
  const { width, height } = element.getBoundingClientRect();
  return width > 0 && height > 0 && (element.checkVisibility?.({ visibilityProperty: true }) ?? true);
};

const find = (container: HTMLElement, selector?: string | null): Element[] => {
  try {
    return selector ? [...container.querySelectorAll(selector)] : [];
  } catch {
    return []; // el selector está mal escrito: ya se informó
  }
};

/**
 * No se envió por un campo que está mal, y el usuario no puede saber cuál o por
 * qué: el botón parece roto. Solo durante el desarrollo.
 */
export function warnUnseenErrors(container: HTMLElement, form: FormGroup, mappings: FormFieldMapping[], native?: NativeFields): void {
  if (!container.isConnected) return;
  for (const [name, control] of Object.entries<AbstractControl>(form.controls)) {
    if (!control.invalid) continue;
    const mapping = mappings.find(({ controlName }) => controlName === name);
    const { elements, invalid } = mapping ? { elements: find(container, mapping.domSelector), invalid: undefined } : (native?.problemElements(name) ?? { elements: [] });
    // Sin ninguno ya se avisó. Los de otro paso se verán al llegar a él.
    if (elements.length === 0 || elements.some((element) => element.closest('[data-dynamic-step]')?.checkVisibility() === false)) continue;
    if (find(container, mapping?.errorDisplaySelector).some((element) => isSeen(element) && element.textContent)) continue;
    // Su error sale en un aviso.
    if (native?.isMute(name)) continue;

    let problem = '';
    if (!elements.some(isSeen)) {
      problem = 'no se ve (está oculto o mide 0), y su error tampoco. Enséñalo o, mientras no se use, quítalo de la plantilla o quita su regla: required="${visible}".';
    } else if (mapping) {
      problem = 'no tiene dónde mostrar su error. Pon en la pantalla un elemento para él y su selector en "errorDisplaySelector".';
    } else if (invalid?.getAttribute('pattern') === '' && invalid.validity.patternMismatch) {
      problem = 'tiene pattern="", que no admite ningún texto. Si no hay regla, deja el atributo sin valor: pattern="${regla || undefined}".';
    }
    if (problem) warnOnce(`[UXDriven] El formulario no se envía: el campo "${name}" está mal y ${problem}`);
  }
}
