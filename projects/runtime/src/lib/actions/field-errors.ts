import { DynamicViewerComponent, frameworkText, messageOf } from '@uxdriven/engine';
import { closest } from './unknown-action';
import { toast } from '../dialogs/toast';

/** `setErrors`: cada error en su campo. Devuelve cómo cerrar el aviso, si hizo falta. */
export function showFieldErrors(form: DynamicViewerComponent | undefined, errors: unknown): (() => void) | undefined {
  // `setErrors(error.data?.errores)` y no venía nada: el usuario debe saber que algo está mal.
  const byField = typeof errors === 'object' && errors !== null ? { ...errors } : { '': errors };
  const missing = form?.setServerErrors(byField) ?? Object.keys(byField);
  return showLooseErrors(Object.fromEntries(missing.map((name) => [name, (byField as Record<string, unknown>)[name]])));
}

/** `setValues`: cada valor en su campo. Uno que no está en la pantalla se avisa a quien programa. */
export function fillFields(form: DynamicViewerComponent | undefined, values: object | null | undefined): void {
  const missing = form?.fill({ ...values }) ?? Object.keys(values ?? {});
  if (globalThis.UX_DEV === false || missing.length === 0) return;
  const names = Object.keys(form?.dynamicForm.controls ?? {});
  const similar = missing.flatMap((name) => closest(name, names) ?? []);
  console.warn(`[UXWidget] setValues: no hay un campo a la vista para "${missing.join('", "')}".` + (similar.length > 0 ? ` ¿Quisiste decir "${similar.join('", "')}"?` : ''));
}

/** Los errores que no son de ningún campo a la vista salen en un aviso, para que no se pierdan. */
export function showLooseErrors(errors: Record<string, unknown>): (() => void) | undefined {
  const names = Object.keys(errors);
  if (names.length === 0) return undefined;
  console.warn(`[UXWidget] No hay un campo a la vista para el error de "${names.join('", "')}": se muestra en un aviso.`);
  const messages = names.map((name) => messageOf(errors[name]) || frameworkText('form.invalidValue'));
  return toast([...new Set(messages)].join(' '), { type: 'error' });
}
