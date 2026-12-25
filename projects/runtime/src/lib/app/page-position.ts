import { findAnchor } from '@uxdriven/engine';
import { isLoading, onLoaded } from './loads';

/** Lo que tarda en darse por hecho que ya no llega más contenido. */
const PATIENCE = 10000;

/**
 * Coloca la página y la vuelve a colocar cada vez que cambia de tamaño, porque
 * los datos y las imágenes llegan después. Termina cuando `place` devuelve
 * `true`, cuando el usuario toca algo o al cabo de un rato, que no cuenta
 * mientras `isWaiting`. Se cancela con `abort()`.
 */
export function keepPlaced(content: HTMLElement, place: () => boolean, isWaiting = () => false): AbortController {
  const ending = new AbortController();
  const { signal } = ending;
  const run = () => {
    if (!signal.aborted && place()) ending.abort();
  };
  const sizes = new ResizeObserver(run);
  let timer: ReturnType<typeof setTimeout>;
  const wait = () => {
    timer = setTimeout(() => (isWaiting() ? wait() : ending.abort()), PATIENCE);
  };
  wait();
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

/**
 * Vuelve a una posición, cuando la página ya sea lo bastante larga, y se queda
 * en ella hasta que termine `load`: lo que llegue por encima no la mueve.
 */
export function keepPosition(content: HTMLElement, top: number): AbortController {
  const page = document.documentElement;
  const sizeOf = () => `${page.scrollHeight}|${page.clientHeight}`;
  // Arriba del todo, lo que llega no empuja nada.
  let waiting = top > 0 && isLoading();
  let placed = 0;
  let size = '';
  const place = () => {
    // Sin animación, aunque el CSS pida `scroll-behavior: smooth`: es otra pantalla.
    window.scrollTo({ top, behavior: 'instant' });
    placed = window.scrollY;
    size = sizeOf();
    return !waiting && Math.abs(placed - top) < 2;
  };
  const ending = keepPlaced(content, place, () => waiting);
  const { signal } = ending;
  if (signal.aborted) return ending;

  // El navegador compensa por su cuenta lo que llega por encima: aquí se sumaría a la posición guardada.
  const anchoring = page.style.getPropertyValue('overflow-anchor');
  page.style.setProperty('overflow-anchor', 'none');
  signal.addEventListener('abort', () => {
    page.style.setProperty('overflow-anchor', anchoring);
    if (!page.getAttribute('style')) page.removeAttribute('style');
  });
  // Con la barra de desplazamiento no hay más señal que esta. Si cambió el tamaño, no fue el usuario.
  const onScroll = () => {
    if (Math.abs(window.scrollY - placed) >= 2 && sizeOf() === size) ending.abort();
  };
  // En la captura: quien guarda la posición tiene que saber ya que es la del usuario.
  window.addEventListener('scroll', onScroll, { signal, capture: true });
  // Un instante después, con todo ya pintado.
  const finish = () =>
    requestAnimationFrame(() => {
      waiting = false;
      if (!signal.aborted && place()) ending.abort();
    });
  if (waiting) onLoaded(finish, signal);
  return ending;
}

/** Va al ancla de la URL, cuando exista. */
export function atAnchor(): () => boolean {
  let shown: Element | null = null;
  return () => {
    // La página quitó el ancla con `history`: ya no hay a dónde ir, y sin ella `replace` recargaría.
    if (location.hash.length < 2) return true;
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
  // Solo es un punto de partida: la marca del foco rodearía la sección entera.
  const { style } = target;
  const [outline, priority] = [style.getPropertyValue('outline'), style.getPropertyPriority('outline')];
  style.setProperty('outline', 'none', 'important');
  const restore = () => {
    if (document.activeElement === target) return; // se fue a otra pestaña, no a otro elemento
    target.removeEventListener('blur', restore);
    target.removeAttribute('tabindex');
    style.setProperty('outline', outline, priority);
    if (!target.getAttribute('style')) target.removeAttribute('style');
  };
  target.addEventListener('blur', restore);
  target.focus({ preventScroll: true });
  restore(); // si no está a la vista, no lo ha recibido
}
