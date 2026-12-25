/** Separa un texto en lo escrito (posiciones pares) y las rutas de sus `{{ ruta }}` (impares). `\{{` es un `{{` tal cual. */
export function splitBraces(source: string): string[] {
  const parts = [''];
  let at = 0;
  const write = (text: string) => void (parts[parts.length - 1] += text);
  for (const match of source.matchAll(/\\\{\{|\{\{(.*?)\}\}/gs)) {
    write(source.slice(at, match.index));
    if (match[1] === undefined) write('{{');
    else parts.push(match[1].trim(), '');
    at = match.index + match[0].length;
  }
  write(source.slice(at));
  return parts;
}

/** El texto con lo que devuelve `read` en cada `{{ ruta }}`. Lo que venga ahí no se vuelve a mirar. */
export const fillBraces = (source: string, read: (path: string) => string): string =>
  splitBraces(source).map((part, i) => (i % 2 ? read(part) : part)).join('');
