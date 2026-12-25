/**
 * Datos observables. Al leer un dato dentro de un `Observer` queda anotado que
 * depende de él; al cambiarlo, se avisa a quien lo leyó. Los avisos se juntan:
 * diez cambios seguidos provocan uno solo, al terminar el código en curso.
 *
 * Se observan objetos y arreglos normales, a cualquier profundidad. Lo demás
 * (`Date`, `Map`, instancias de clases) se guarda tal cual: para que se note un
 * cambio hay que asignar uno nuevo.
 */

type Key = string | symbol;

interface State {
  active: Observer | null;
  proxies: WeakMap<object, object>;
  raws: WeakMap<object, object>;
  /** Quién leyó cada propiedad de cada objeto. */
  readers: WeakMap<object, Map<Key, Set<Observer>>>;
  queue: Set<Observer>;
}

// Compartido en `globalThis` por lo mismo que el registro de extensiones: el
// script del widget y el paquete npm pueden traer cada uno su copia.
const STATE = Symbol.for('ux-driven-viewer.reactive');
const state: State = ((globalThis as Record<symbol, unknown>)[STATE] ??= {
  active: null,
  proxies: new WeakMap(),
  raws: new WeakMap(),
  readers: new WeakMap(),
  queue: new Set(),
} satisfies State) as State;

/** Marca para "se recorrieron las claves". */
const KEYS = Symbol('keys');
const MAX_RUNS = 100;

export class Observer {
  private readonly sources = new Set<Set<Observer>>();

  constructor(readonly onChange: () => void) {}

  /** Ejecuta `read` y pasa a depender de lo que lea, y solo de eso. */
  track<T>(read: () => T): T {
    this.stop();
    return withActive(this, read);
  }

  depend(readers: Set<Observer>): void {
    readers.add(this);
    this.sources.add(readers);
  }

  stop(): void {
    this.sources.forEach((readers) => readers.delete(this));
    this.sources.clear();
    state.queue.delete(this);
  }
}

function withActive<T>(observer: Observer | null, run: () => T): T {
  const previous = state.active;
  state.active = observer;
  try {
    return run();
  } finally {
    state.active = previous;
  }
}

function track(target: object, key: Key): void {
  if (!state.active) return;
  // En un arreglo casi cualquier cambio afecta a `length` o a varias posiciones: se avisa a todos los que lo leyeron.
  if (Array.isArray(target)) key = 'length';
  let keys = state.readers.get(target);
  if (!keys) state.readers.set(target, (keys = new Map()));
  let readers = keys.get(key);
  if (!readers) keys.set(key, (readers = new Set()));
  state.active.depend(readers);
}

function trigger(target: object, key: Key, keysChanged: boolean): void {
  const keys = state.readers.get(target);
  if (!keys) return;
  if (Array.isArray(target)) keys.get('length')?.forEach(enqueue);
  else {
    keys.get(key)?.forEach(enqueue);
    if (keysChanged) keys.get(KEYS)?.forEach(enqueue);
  }
}

function enqueue(observer: Observer): void {
  if (state.queue.size === 0) queueMicrotask(flush);
  state.queue.add(observer);
}

function flush(): void {
  const runs = new Map<Observer, number>();
  // Un `Set` recorre también lo que se agrega mientras tanto.
  for (const observer of state.queue) {
    state.queue.delete(observer);
    const count = (runs.get(observer) ?? 0) + 1;
    runs.set(observer, count);
    if (count > MAX_RUNS) {
      if (count === MAX_RUNS + 1) {
        console.error('Un "watch" o una plantilla cambia los mismos datos que lee, y se repite sin fin. Se detuvo.');
      }
      continue;
    }
    try {
      withActive(null, observer.onChange);
    } catch (error) {
      console.error(error);
    }
  }
}

const toRaw = <T>(value: T): T => (state.raws.get(value as object) as T | undefined) ?? value;

export const isReactive = (value: unknown): boolean => typeof value === 'object' && value !== null && state.raws.has(value);

function canObserve(value: unknown): value is object {
  if (typeof value !== 'object' || value === null || Object.isFrozen(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return Array.isArray(value) || prototype === Object.prototype || prototype === null;
}

/** El objeto, observable. Pedirlo dos veces devuelve el mismo. */
export function reactive<T>(value: T): T {
  if (!canObserve(value) || isReactive(value)) return value;
  let proxy = state.proxies.get(value);
  if (!proxy) {
    proxy = new Proxy(value, handler);
    state.proxies.set(value, proxy);
    state.raws.set(proxy, value);
  }
  return proxy as T;
}

/** Buscar un objeto en un arreglo funciona con el original y con el observable. */
const SEARCH = new Set<Key>(['includes', 'indexOf', 'lastIndexOf']);

const handler: ProxyHandler<object> = {
  get(target, key, receiver) {
    if (Array.isArray(target) && SEARCH.has(key)) {
      track(target, 'length');
      return (item: unknown, ...rest: unknown[]) => (target as any)[key](toRaw(item), ...rest);
    }
    track(target, key);
    return reactive(Reflect.get(target, key, receiver));
  },
  set(target, key, value, receiver) {
    const before = Object.getOwnPropertyDescriptor(target, key);
    const raw = toRaw(value);
    const done = Reflect.set(target, key, raw, receiver);
    // Una propiedad con `set` propio cambia otras, y esas ya avisan.
    if (done && !before?.set && (!before || !Object.is(before.value, raw))) trigger(target, key, !before);
    return done;
  },
  deleteProperty(target, key) {
    const existed = Object.hasOwn(target, key);
    const done = Reflect.deleteProperty(target, key);
    if (done && existed) trigger(target, key, true);
    return done;
  },
  has(target, key) {
    track(target, key);
    return Reflect.has(target, key);
  },
  ownKeys(target) {
    track(target, KEYS);
    return Reflect.ownKeys(target);
  },
  getOwnPropertyDescriptor(target, key) {
    track(target, key);
    return Reflect.getOwnPropertyDescriptor(target, key);
  },
};

/** Lee todo lo que hay dentro, para depender también de ello. */
function readAll(value: unknown, seen = new Set<unknown>()): void {
  if (typeof value !== 'object' || value === null || seen.has(value) || !isReactive(value)) return;
  seen.add(value);
  Object.values(value).forEach((item) => readAll(item, seen));
}

/**
 * Ejecuta `callback` cada vez que cambia lo que devuelve `source`. Si es un
 * objeto o un arreglo, también al cambiar algo dentro. Devuelve la función que
 * lo detiene.
 *
 *     const stop = watch(() => carrito.total, (total) => console.log(total));
 */
export function watch<T>(source: () => T, callback: (value: T, previous: T) => void): () => void {
  if (typeof source !== 'function' || typeof callback !== 'function') {
    throw new Error('watch necesita dos funciones: qué observar y qué hacer. Por ejemplo: watch(() => carrito.total, (total) => ...).');
  }
  const read = () => {
    const value = source();
    readAll(value);
    return value;
  };
  const observer = new Observer(() => {
    const previous = value;
    value = observer.track(read);
    if (isReactive(value) || !Object.is(value, previous)) callback(value, previous);
  });
  let value = observer.track(read);
  return () => observer.stop();
}
