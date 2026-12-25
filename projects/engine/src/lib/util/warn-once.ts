const warned = new Set<string>();

/** Avisa a quien programa de algo mal escrito, una sola vez: una plantilla se ejecuta con cada cambio, y en cada fila de una lista. */
export function warnOnce(message: string, key = message): void {
  if (warned.has(key)) return;
  warned.add(key);
  console.warn(message);
}
