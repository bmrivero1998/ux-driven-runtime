import { findAnchor } from '@uxdriven/engine';

/** Lo que tarda en darse por hecho que ya no llega más contenido. */
const PATIENCE = 10000;

/**
 * Coloca la página y la vuelve a colocar cada vez que cambia de tamaño, porque
 * los datos y las imágenes llegan después. Termina cuando `place` devuelve
 * `true`, cuando el usuario toca algo o al cabo de un rato. Se cancela con `abort()`.
 */
export function keepPlaced(content: HTMLElement, place: () => boolean): AbortController {
  const ending = new AbortController();
  const { signal } = ending;
  const run = () => {
    if (!signal.aborted && place()) ending.abort();
  };
  const sizes = new ResizeObserver(run);
  const timer = setTimeout(() => ending.abort(), PATIENCE);
  signal.addEventListener('abort', () => {
    sizes.disconnect();
    clearTimeout(timer);
  });
  for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown']) {
    window.addEventListener(type, () => ending.abort(), { signal, passive: true, capture: true });
  }
  run();
  // También el resto de la página: puede crecer algo que está encima.
  for (const element of [document.body, content]) if (!signal.aborted) sizes.observe(element);
  return ending;
}

/** Vuelve a una posición, cuando la página ya sea lo bastante larga. */
export const atPosition = (top: number) => (): boolean => {
  // Sin animación, aunque el CSS pida `scroll-behavior: smooth`: es otra pantalla.
  window.scrollTo({ top, behavior: 'instant' });
  return Math.abs(window.scrollY - top) < 2;
};

/** Va al ancla de la URL, cuando exista. */
export function atAnchor(): () => boolean {
  let shown: Element | null = null;
  return () => {
    const target = findAnchor(location.hash);
    if (!target) return false;
    if (target !== shown) {
      shown = target;
      // Lo hace el navegador, que además mueve el foco y aplica `:target`. No es una entrada nueva del historial.
      location.replace(location.href);
    }
    target.scrollIntoView({ behavior: 'instant', block: 'start' });
    return false;
  };
}

/** Con el ancla, el navegador solo mueve el siguiente Tab. El foco hace que un lector de pantalla también vaya allí. */
export function focusAnchor(target: Element): void {
  if (!(target instanceof HTMLElement) || target === document.documentElement) return;
  target.focus({ preventScroll: true });
  if (document.activeElement === target || target.hasAttribute('tabindex')) return;
  target.setAttribute('tabindex', '-1');
  target.addEventListener('blur', () => target.removeAttribute('tabindex'), { once: true });
  target.focus({ preventScroll: true });
}
