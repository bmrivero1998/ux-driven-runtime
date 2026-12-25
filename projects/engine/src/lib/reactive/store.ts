import { StoreStorage, browserStorage } from '../util/browser-storage';
import { instanceProblem, reactive, watch } from './reactive';

export interface StoreOptions {
  /**
   * Nombre con el que se guarda en el navegador (`localStorage`): sobrevive a
   * recargar y se comparte entre pestañas. No lo uses para contraseñas ni tokens.
   * Con `{ key, storage }`, en otro sitio: `session` es solo para esta pestaña.
   */
  save?: string | { key: string; storage?: 'local' | 'session' | StoreStorage };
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
 *
 * También admite una instancia de una clase: `store(new Carrito())`.
 */
export function store<T extends object>(initial: T & ThisType<T>, options: StoreOptions = {}): T {
  const problem = instanceProblem(initial);
  if (problem) throw new Error(`store: lo que recibe ${problem.replace(/new .*/, 'store($&)')}.`);
  if (typeof initial !== 'object' || initial === null) throw new Error('store necesita un objeto con los datos, o una instancia: store(new Carrito()).');
  const data = reactive(initial) as T;
  if (options.save) persist(data, options.save);
  return data;
}

function persist(data: object, save: NonNullable<StoreOptions['save']>): void {
  let { key: name, storage = 'local' } = typeof save === 'string' ? { key: save } : save;
  if (!name) throw new Error('store: a "save" le falta "key", el nombre con el que se guarda.');
  const key = `ux-store:${name}`;
  if (typeof storage !== 'object' && !['local', 'session'].includes(storage)) {
    console.warn(`"save.storage" no admite "${storage}": se usa "local". Valen "local", "session" o { get, set, remove }.`);
    storage = 'local';
  }
  const target = typeof storage === 'object' ? storage : typeof window === 'undefined' ? null : browserStorage(storage, key);
  if (!target) return; // no hay navegador, o no permite guardar (cookies bloqueadas): funciona sin ello

  // Solo los datos: ni las funciones ni los valores calculados.
  const names = Object.entries(Object.getOwnPropertyDescriptors(data))
    .filter(([, property]) => 'value' in property && typeof property.value !== 'function')
    .map(([name]) => name);
  const fields = data as Record<string, unknown>;

  const restore = (text: string | null | undefined): void => {
    if (!text) return;
    try {
      const saved = JSON.parse(text) as Record<string, unknown>;
      for (const name of names) if (saved && Object.hasOwn(saved, name)) fields[name] = saved[name];
    } catch {
      console.warn(`Lo guardado en "${key}" no se puede leer; se ignora.`);
    }
  };

  let text: unknown;
  try {
    text = target.get();
  } catch (error) {
    console.warn(`No se pudo leer "${key}":`, error);
    return;
  }
  if (typeof (text as Promise<unknown> | null)?.then === 'function') {
    throw new Error(`store: "save.storage" debe devolver el texto al momento, y su "get" devuelve una promesa ("${name}"). Lo que está en un servidor se pide con "http" desde una acción: ver docs/state.md.`);
  }
  restore(text as string);
  if (storage === 'local') {
    window.addEventListener('storage', (event) => {
      if (event.key === key) restore(event.newValue);
    });
  }
  watch(
    () => JSON.stringify(Object.fromEntries(names.map((name) => [name, fields[name]]))),
    (text) => {
      try {
        target.set(text);
      } catch (error) {
        console.warn(`No se pudo guardar "${key}":`, error);
      }
    },
  );
}
