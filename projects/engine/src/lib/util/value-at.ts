/**
 * El dato en `ruta.al.dato` (o `lista.0.url`), solo entre propiedades propias.
 * `undefined` si no está. Una clave que contenga puntos también se encuentra.
 */
export function valueAt(source: unknown, path: string): unknown {
  const own = (value: unknown, key: string): unknown =>
    typeof value === 'object' && value !== null && Object.hasOwn(value, key) ? (value as Record<string, unknown>)[key] : undefined;
  return own(source, path) ?? path.split('.').reduce(own, source);
}
