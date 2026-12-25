/** Los `load` que no han terminado, de cualquier visor de la página: mientras tanto, el contenido puede cambiar. */
const loads = new Set<object>();
const listeners = new Set<() => void>();

/** Cuenta hasta que termina, bien o mal (`pending` nunca falla), o hasta que se sale de la pantalla. */
export function trackLoad(pending: Promise<void>, signal: AbortSignal): void {
  const load = {};
  loads.add(load);
  const end = () => {
    if (loads.delete(load) && loads.size === 0) listeners.forEach((listener) => listener());
  };
  void pending.then(end);
  signal.addEventListener('abort', end, { once: true });
}

export const isLoading = (): boolean => loads.size > 0;

/** Avisa cada vez que terminan todos, hasta que se cancela `signal`. */
export function onLoaded(listener: () => void, signal: AbortSignal): void {
  listeners.add(listener);
  signal.addEventListener('abort', () => listeners.delete(listener), { once: true });
}
