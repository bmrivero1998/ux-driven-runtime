import { Observable, forkJoin, from, map } from 'rxjs';
import type { AbstractControl } from './controls';

export type ValidationErrors = { [key: string]: any };
export type ValidatorFn = (control: AbstractControl) => ValidationErrors | null;
export type AsyncValidatorFn = (
  control: AbstractControl,
) => Observable<ValidationErrors | null> | Promise<ValidationErrors | null>;

/** La expresión que usa el estándar de HTML, con los límites de longitud del RFC 5321. */
const EMAIL =
  /^(?=.{1,254}$)(?=.{1,64}@)[a-zA-Z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-zA-Z0-9!#$%&'*+/=?^_`{|}~-]+)*@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;

/** Longitud de textos y colecciones; `null` si el valor no tiene. */
function sizeOf(value: any): number | null {
  if (value == null) return null;
  if (value instanceof Set) return value.size;
  return Array.isArray(value) || typeof value === 'string' ? value.length : null;
}
const isEmpty = (value: unknown) => value == null || sizeOf(value) === 0;
const lengthOf = (value: any): number | null => value?.length ?? sizeOf(value);

/**
 * Validadores básicos. Salvo `required` y `requiredTrue`, un valor vacío es
 * válido: así un campo opcional puede quedarse en blanco.
 */
export const Validators = {
  required: (control: AbstractControl): ValidationErrors | null => (isEmpty(control.value) ? { required: true } : null),

  requiredTrue: (control: AbstractControl): ValidationErrors | null =>
    control.value === true ? null : { required: true },

  email: (control: AbstractControl): ValidationErrors | null =>
    isEmpty(control.value) || EMAIL.test(control.value) ? null : { email: true },

  min:
    (min: number): ValidatorFn =>
    ({ value }) =>
      value != null && min != null && parseFloat(value) < min ? { min: { min, actual: value } } : null,

  max:
    (max: number): ValidatorFn =>
    ({ value }) =>
      value != null && max != null && parseFloat(value) > max ? { max: { max, actual: value } } : null,

  minLength:
    (requiredLength: number): ValidatorFn =>
    ({ value }) => {
      const actualLength = lengthOf(value);
      return actualLength && actualLength < requiredLength ? { minlength: { requiredLength, actualLength } } : null;
    },

  maxLength:
    (requiredLength: number): ValidatorFn =>
    ({ value }) => {
      const actualLength = lengthOf(value);
      return actualLength !== null && actualLength > requiredLength ? { maxlength: { requiredLength, actualLength } } : null;
    },

  /** Un patrón en texto tiene que cumplirse de principio a fin; una `RegExp` se usa tal cual. */
  pattern: (pattern: string | RegExp): ValidatorFn => {
    if (!pattern) return () => null;
    const requiredPattern =
      typeof pattern === 'string'
        ? `${pattern.startsWith('^') ? '' : '^'}${pattern}${pattern.endsWith('$') ? '' : '$'}`
        : pattern.toString();
    const regex = typeof pattern === 'string' ? new RegExp(requiredPattern) : pattern;
    return ({ value }) => (isEmpty(value) || regex.test(value) ? null : { pattern: { requiredPattern, actualValue: value } });
  },
};

function mergeErrors(all: Array<ValidationErrors | null>): ValidationErrors | null {
  const merged = Object.assign({}, ...all) as ValidationErrors;
  return Object.keys(merged).length > 0 ? merged : null;
}

function present<T>(validators: T | T[] | null | undefined): T[] {
  return (Array.isArray(validators) ? validators : [validators]).filter((v): v is T => v != null);
}

/** Une varios validadores en uno que junta los errores de todos. */
export function composeValidators(validators?: ValidatorFn | ValidatorFn[] | null): ValidatorFn | null {
  const list = present(validators);
  return list.length > 0 ? (control) => mergeErrors(list.map((validate) => validate(control))) : null;
}

/** Igual, para los asíncronos: resuelve cuando terminan todos. */
export function composeAsyncValidators(
  validators?: AsyncValidatorFn | AsyncValidatorFn[] | null,
): ((control: AbstractControl) => Observable<ValidationErrors | null>) | null {
  const list = present(validators);
  if (list.length === 0) return null;
  return (control) => forkJoin(list.map((validate) => from(validate(control)))).pipe(map(mergeErrors));
}
