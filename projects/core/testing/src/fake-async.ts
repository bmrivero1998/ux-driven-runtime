/**
 * Tiempo simulado, con `zone.js/testing`. Es una dependencia solo de las
 * pruebas: es lo que permite resolver promesas y temporizadores en el acto.
 */
type AnyFn = (...args: any[]) => any;
interface FakeAsyncApi {
  fakeAsync(fn: AnyFn): AnyFn;
  tick(ms?: number): void;
  flushMicrotasks(): void;
}

const api = (): FakeAsyncApi => {
  const zone = (globalThis as any).Zone;
  return zone[zone.__symbol__('fakeAsyncTest')];
};

export const fakeAsync = (fn: AnyFn): AnyFn => api().fakeAsync(fn);
export const tick = (ms = 0): void => api().tick(ms);
export const flushMicrotasks = (): void => api().flushMicrotasks();
