/** Un atributo HTML booleano: presente es `true`, salvo que valga "false". */
export function booleanAttribute(value: unknown): boolean {
  return typeof value === 'boolean' ? value : value != null && value !== 'false';
}

/** Un atributo HTML numérico. Si no es un número, devuelve `fallback`. */
export function numberAttribute(value: unknown, fallback = NaN): number {
  const isNumeric = !isNaN(parseFloat(value as string)) && !isNaN(Number(value));
  return isNumeric ? Number(value) : fallback;
}
