/**
 * Un `id` o un `name` crea una propiedad en otro objeto: `<input name="submit">`
 * tapa `form.submit`, y `<form name="cookie">`, `document.cookie`. DOMPurify
 * quita todos los que coinciden con algo de `document` o de un formulario, esté
 * donde esté el elemento. Aquí se decide cuáles no tapan nada que importe.
 */

/** Lo que el navegador expone en `document` por su nombre. */
const IN_DOCUMENT = /^(embed|form|iframe|img|object)$/i;
/** Y en su formulario. */
const IN_FORM = /^(button|fieldset|input|output|select|textarea)$/i;
/**
 * Nombres normales de un campo que tapan una propiedad del formulario con la
 * que no se recorre ni se cambia nada: el motor y DOMPurify no las usan.
 */
const HARMLESS = new Set(['name', 'title', 'id', 'action', 'method', 'target', 'lang', 'dir', 'role', 'length', 'prefix', 'slot', 'part']);

let form: HTMLFormElement | undefined;
const inForm = (name: string): boolean => name in (form ??= document.createElement('form'));

/** ¿Coincide con algo de `document` o de un formulario? */
export const isTaken = (name: string): boolean => name in document || inForm(name);

/** ¿Puede llevar ese elemento este `id` o `name` sin estropear la página? */
export function isSafeName(name: string, tag: string): boolean {
  if (IN_DOCUMENT.test(tag)) return !isTaken(name);
  return !IN_FORM.test(tag) || HARMLESS.has(name) || !inForm(name);
}
