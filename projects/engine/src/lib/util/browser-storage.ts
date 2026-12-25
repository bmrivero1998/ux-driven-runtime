/** Dónde se guarda un `store`. Recibe y devuelve texto, como `session.storage`, pero sin promesas. */
export interface StoreStorage {
  get(): string | null | undefined;
  set(value: string): unknown;
  /** El `store` no lo llama: está para que valga el mismo objeto que en la sesión. */
  remove(): unknown;
}

/** Un sitio de `localStorage` o `sessionStorage`. `null` si no es ninguno de los dos, o si el navegador no permite guardar. */
export function browserStorage(kind: string | undefined, key: string): StoreStorage | null {
  try {
    const area = kind === 'local' ? localStorage : kind === 'session' ? sessionStorage : null;
    return area && { get: () => area.getItem(key), set: (value) => area.setItem(key, value), remove: () => area.removeItem(key) };
  } catch {
    return null;
  }
}
