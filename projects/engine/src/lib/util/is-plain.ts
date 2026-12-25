/** Un objeto escrito con `{ … }` o que viene de un JSON, también el de otra ventana (un iframe): su `Object.prototype` no es el de aquí. */
export function isPlain(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false;
  const prototype = Object.getPrototypeOf(value);
  return !prototype || (!Object.getPrototypeOf(prototype) && Object.hasOwn(prototype, 'hasOwnProperty'));
}
