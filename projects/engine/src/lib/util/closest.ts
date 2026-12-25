/** El nombre más parecido, si solo cambian unas pocas letras. */
export function closest(wanted: string, names: string[]): string | undefined {
  const [best] = names
    .map((name) => ({ name, changes: distance(wanted.toLowerCase(), name.toLowerCase()) }))
    .filter(({ name, changes }) => changes <= Math.max(1, Math.min(name.length, wanted.length) / 3))
    .sort((a, b) => a.changes - b.changes);
  return best?.name;
}

/** Cuántas letras hay que cambiar, poner o quitar para pasar de un texto a otro. */
function distance(from: string, to: string): number {
  let row = Array.from({ length: to.length + 1 }, (_, i) => i);
  for (let i = 1; i <= from.length; i++) {
    const next = [i];
    for (let j = 1; j <= to.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (from[i - 1] === to[j - 1] ? 0 : 1));
    row = next;
  }
  return row[to.length];
}
