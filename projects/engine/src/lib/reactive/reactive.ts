/**
 * Datos observables. Al leer un dato dentro de un `Observer` queda anotado que
 * depende de él; al cambiarlo, se avisa a quien lo leyó. Los avisos se juntan:
 * diez cambios seguidos provocan uno solo, al terminar el código en curso.
 *
 * Se observan objetos, arreglos e instancias de clases, a cualquier profundidad.
 * Lo del navegador (`Date`, `Map`, un elemento...) se guarda tal cual: para que se
 * note un cambio hay que asignar uno nuevo.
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
  return typeof value === 'object' && value !== null && !Object.isFrozen(value) && (Array.isArray(value) || isOwnKind(value));
}

/** Un objeto normal o de una clase escrita en JavaScript, no algo del navegador (`Date`, `Map`, un elemento...). */
const isOwnKind = (value: object): boolean => Object.prototype.toString.call(value) === '[object Object]';

/** Un objeto observado es otro, y no tiene los campos `#privados` del original: el error del navegador no lo explica. */
const PRIVATE = /private (member|field|method)|Receiver must be an instance/i;
const explain = (error: unknown): unknown =>
  error instanceof TypeError && PRIVATE.test(error.message)
    ? new TypeError('Una clase con campos #privados no se puede observar: usa _campo', { cause: error })
    : error;

function explained<T>(run: () => T): T {
  try {
    return run();
  } catch (error) {
    throw explain(error);
  }
}

/** Un método de una clase, que explica ese error. */
function method(value: Function): Function {
  let proxy = state.proxies.get(value);
  if (!proxy) {
    proxy = new Proxy(value, {
      apply(target, self, args) {
        const result = explained(() => Reflect.apply(target, self, args));
        return Object.prototype.toString.call(result) === '[object Promise]' ? result.catch((error: unknown) => Promise.reject(explain(error))) : result;
      },
    });
    state.proxies.set(value, proxy);
  }
  return proxy as Function;
}

/** El objeto, observable. Pedirlo dos veces devuelve el mismo. */
export function reactive<T>(value: T): T {
  if (!canObserve(value) || isReactive(value)) return value;
  let proxy = state.proxies.get(value);
  if (!proxy) {
    if (globalThis.UX_DEV !== false) warnArrows(value);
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
    const value = explained(() => Reflect.get(target, key, receiver));
    if (typeof value === 'function' && !Array.isArray(target) && !Object.hasOwn(target, key) && hasMember(target, key)) return method(value);
    return reactive(value);
  },
  set(target, key, value, receiver) {
    const before = Object.getOwnPropertyDescriptor(target, key);
    const raw = toRaw(value);
    const done = explained(() => Reflect.set(target, key, raw, receiver));
    // Una propiedad con `set`, propio o de su clase, cambia otras, y esas ya avisan.
    if (done && !before?.set && Object.hasOwn(target, key) && (!before || !Object.is(before.value, raw))) trigger(target, key, !before);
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

/** Lo que está al final de toda cadena de herencia. Sin compararlo con el de aquí: puede ser el de otra ventana. */
const isBase = (prototype: object | null): boolean => !prototype || !Object.getPrototypeOf(prototype);

/** ¿Tiene ese dato o método, propio o de su clase? Nunca lo que traen todos los objetos: `constructor`, `__proto__`, `toString`... */
export function hasMember(object: object, name: Key): boolean {
  if (name === 'constructor') return false;
  if (Object.hasOwn(object, name)) return true;
  for (let owner = Object.getPrototypeOf(object); !isBase(owner); owner = Object.getPrototypeOf(owner)) if (Object.hasOwn(owner, name)) return true;
  return false;
}

/** Los nombres de sus métodos, propios y heredados, con los mismos límites que `hasMember`. No ejecuta lo calculado. */
export function methodNames(object: object): string[] {
  const names = new Set<string>();
  for (let owner: object | null = object; owner && (owner === object || !isBase(owner)); owner = Object.getPrototypeOf(owner)) {
    for (const name of Object.getOwnPropertyNames(owner)) {
      if (name !== 'constructor' && typeof Object.getOwnPropertyDescriptor(owner, name)!.value === 'function') names.add(name);
    }
  }
  return [...names];
}

/** Qué decir de `data = Datos`, sin `new`: el error del navegador no lo explica. `undefined` si está bien. */
export const instanceProblem = (value: unknown): string | undefined =>
  typeof value !== 'function' ? undefined : /^class\b/.test(String(value)) ? `es una clase, y hace falta una instancia: new ${value.name}()` : 'es una función, y hace falta un objeto';

/** Las clases de las que ya se avisó. */
const warned = new WeakSet<object>();

/** Una flecha guarda el `this` original, no el observable: lo que cambie no se nota. Una vez por clase. */
function warnArrows(value: object): void {
  const type = Object.getPrototypeOf(value);
  if (Array.isArray(value) || isBase(type) || warned.has(type)) return;
  // Una función escrita con `function` tiene `prototype`, y su `this` sí es el observable.
  const arrow = Object.entries(Object.getOwnPropertyDescriptors(value)).find(([, { value }]) => typeof value === 'function' && !Object.hasOwn(value, 'prototype'));
  if (!arrow) return;
  warned.add(type);
  console.warn(`${type.constructor?.name}.${arrow[0]} está escrita como flecha y la pantalla no se entera de sus cambios. Escríbela como método: ${arrow[0]}() { … }`);
}

/** Una copia para que un cambio no afecte al original: cada objeto conserva su clase. Un `store` que vaya dentro se comparte a propósito. */
export function copyData<T>(value: T, copies?: Map<unknown, unknown>): T {
  if (!copies) return copyData(toRaw(value), new Map());
  if (typeof value !== 'object' || value === null || isReactive(value)) return value;
  if (copies.has(value)) return copies.get(value) as T;
  const isArray = Array.isArray(value);
  if (!isArray && !isOwnKind(value)) {
    try {
      const copy = structuredClone(value);
      return Object.getPrototypeOf(copy) === Object.getPrototypeOf(value) ? copy : value;
    } catch {
      return value; // no se puede copiar, como un `AbortController`
    }
  }
  const copy: object = isArray ? Array(value.length) : Object.create(Object.getPrototypeOf(value));
  copies.set(value, copy);
  for (const key of Reflect.ownKeys(value)) {
    if (isArray && key === 'length') continue;
    const property = Object.getOwnPropertyDescriptor(value, key)!;
    // Lo calculado (`get total()`) sigue siéndolo en la copia.
    if ('value' in property) Object.assign(property, { value: copyData(property.value, copies), writable: true });
    Object.defineProperty(copy, key, { ...property, configurable: true });
  }
  return copy as T;
}

/** Los datos de una pantalla, copiados, con algunos cambiados. */
export const withData = (data: object = {}, changes: object = {}): Record<string, any> =>
  Object.defineProperties(copyData(data), Object.getOwnPropertyDescriptors({ ...changes }));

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
