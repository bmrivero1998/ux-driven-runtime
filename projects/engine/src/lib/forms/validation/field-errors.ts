import { AbstractControl } from '@uxdriven/core';

/**
 * El mensaje de un campo: un texto, o una lista de textos que se juntan. Lo
 * demás (nada, un objeto...) da `''`, que se muestra como "Valor no válido".
 */
export const messageOf = (value: unknown): string =>
  [value].flat().filter((part) => typeof part === 'string' && part.trim() !== '').join(' ');

/**
 * Lo que dijo el servidor de cada campo, y del valor que tenía. Va aparte de
 * los errores de los validadores: se ve igual, pero no impide volver a enviar.
 */
const serverErrors = new WeakMap<AbstractControl, { message: string; value: unknown; wins: boolean }>();

/** `wins`: se ve aunque el campo tenga otro error, como pasa en un formulario con `novalidate`. */
export function setServerError(control: AbstractControl, message: string | undefined, wins = false): void {
  if (message === undefined) serverErrors.delete(control);
  else serverErrors.set(control, { message, value: control.value, wins });
}

export const serverErrorWins = (control: AbstractControl): boolean => !!serverErrors.get(control)?.wins;

/** `undefined` si no hay, o si el campo ya cambió. */
export function serverErrorOf(control: AbstractControl): string | undefined {
  const error = serverErrors.get(control);
  if (!error || control.disabled) return undefined;
  if (Object.is(error.value, control.value)) return error.message;
  serverErrors.delete(control);
  return undefined;
}
