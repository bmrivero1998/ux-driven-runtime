import { reactive, watch } from './reactive';

export interface StoreOptions {
  /**
   * Nombre con el que se guarda en el navegador (`localStorage`): sobrevive a
   * recargar y se comparte entre pestañas. No lo uses para contraseñas ni tokens.
   */
  save?: string;
}

/**
 * Datos que comparten varias pantallas, junto con las funciones que los
 * cambian. Lo que los use se actualiza solo.
 *
 *     export const carrito = store({
 *       items: [],
 *       get total() { return this.items.length; },
 *       agregar(item) { this.items.push(item); },
 *     }, { save: 'carrito' });
 */
export function store<T extends object>(initial: T & ThisType<T>, options: StoreOptions = {}): T {
  const data = reactive(initial) as T;
  if (options.save && typeof window !== 'undefined') persist(data, `ux-store:${options.save}`);
  return data;
}

function persist(data: object, key: string): void {
  // Solo los datos: ni las funciones ni los valores calculados.
  const names = Object.entries(Object.getOwnPropertyDescriptors(data))
    .filter(([, property]) => 'value' in property && typeof property.value !== 'function')
    .map(([name]) => name);
  const fields = data as Record<string, unknown>;

  const restore = (text: string | null): void => {
    if (!text) return;
    try {
      const saved = JSON.parse(text) as Record<string, unknown>;
      for (const name of names) if (saved && Object.hasOwn(saved, name)) fields[name] = saved[name];
    } catch {
      console.warn(`Lo guardado en "${key}" no se puede leer; se ignora.`);
    }
  };

  try {
    restore(localStorage.getItem(key));
  } catch {
    return; // el navegador no permite guardar (cookies bloqueadas): funciona sin ello
  }
  window.addEventListener('storage', (event) => {
    if (event.key === key) restore(event.newValue);
  });
  watch(
    () => JSON.stringify(Object.fromEntries(names.map((name) => [name, fields[name]]))),
    (text) => {
      try {
        localStorage.setItem(key, text);
      } catch (error) {
        console.warn(`No se pudo guardar "${key}":`, error);
      }
    },
  );
}
