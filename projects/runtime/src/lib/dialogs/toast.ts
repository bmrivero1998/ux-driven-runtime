import { localize } from '@uxdriven/engine';
import { rememberControl } from '../screen/keep-focus';
import { state } from './state';
import { addStyles, button, closeButton, element } from './styles';

export interface ToastOptions {
  /** El color, y cómo lo anuncia un lector de pantalla. Por defecto `info`. */
  type?: 'info' | 'success' | 'error';
  /** Milisegundos en pantalla; `0`, hasta que lo cierren. Por defecto 5000, y 0 en los errores y los que llevan botón. */
  duration?: number;
  /** Un botón, por ejemplo "Deshacer". */
  action?: { text: string; run: () => unknown };
}

const MAX_TOASTS = 3;
/** Un lector de pantalla solo anuncia lo que se agrega a una región que ya existía. */
const ANNOUNCE_DELAY = 100;

/** Muestra un aviso que no interrumpe. No quita el foco y, salvo los errores, se va solo. Devuelve una función que lo cierra. */
export function toast(text: string, options: ToastOptions = {}): () => void {
  addStyles();
  placeToasts();
  let created: HTMLElement | undefined;
  const timer = setTimeout(() => (created = show(String(text), options)), ANNOUNCE_DELAY);
  return () => {
    clearTimeout(timer);
    if (created && state.toasts.has(created)) dismiss(created);
  };
}

function show(text: string, { type = 'info', duration, action }: ToastOptions): HTMLElement {
  const created = element('div', `ux-toast ux-toast-${type}`);
  created.append(element('span', 'ux-toast-text', text));
  const close = () => dismiss(created);
  if (action) {
    created.append(button('ux-toast-action', action.text, () => {
      close();
      action.run();
    }));
  }
  created.append(closeButton(close));

  const repeated = [...state.toasts.keys()].find((other) => other.className === created.className && messageOf(other) === text);
  add(placeToasts(), created);
  state.toasts.set(created, { duration: duration ?? (type === 'error' || action ? 0 : 5000) });
  if (repeated) dismiss(repeated);
  if (state.toasts.size > MAX_TOASTS) {
    dismiss([...state.toasts.keys()].find((other) => !other.contains(document.activeElement))!);
  }
  startTimer(created);
  return created;
}

const messageOf = (created: HTMLElement) => created.querySelector('.ux-toast-text')!.textContent;
const add = (region: HTMLElement, created: HTMLElement) =>
  region.children[created.classList.contains('ux-toast-error') ? 1 : 0].append(created);

function dismiss(created: HTMLElement): void {
  const hadFocus = created.contains(document.activeElement);
  clearTimeout(state.toasts.get(created)?.timer);
  state.toasts.delete(created);
  created.remove();
  if (hadFocus) state.returnFocus?.()?.focus({ preventScroll: true });
  if (state.toasts.size === 0) {
    state.region?.remove();
    state.region = state.returnFocus = state.hovering = undefined;
  }
}

/** Con el ratón o el foco sobre los avisos no corre el tiempo: hay que poder leerlos y pulsar su botón. */
function startTimer(created: HTMLElement): void {
  const item = state.toasts.get(created)!;
  clearTimeout(item.timer);
  if (item.duration > 0 && !state.hovering && !state.region?.matches(':focus-within')) {
    item.timer = setTimeout(() => dismiss(created), item.duration);
  }
}

/**
 * La región de los avisos, en la capa superior del navegador. Con una ventana
 * abierta va dentro de ella: fuera se vería, pero no se podría pulsar ni la
 * leería un lector de pantalla.
 */
export function placeToasts(): HTMLElement {
  const host = [...document.querySelectorAll<HTMLElement>('dialog:modal')].at(-1) ?? document.body;
  const previous = state.region;
  if (previous?.parentElement === host) return previous;

  const region = element('div', 'ux-toasts');
  region.popover = 'manual';
  region.setAttribute('role', 'region');
  localize(region, 'notices', 'uxLabel');
  for (const role of ['status', 'alert']) {
    const live = element('div', '');
    live.setAttribute('role', role);
    live.setAttribute('aria-atomic', 'false'); // solo el aviso nuevo, no todos
    region.append(live);
  }
  // En un temporizador: durante el evento todavía cuenta el estado anterior.
  const restart = () => setTimeout(() => state.toasts.forEach((_, created) => startTimer(created)));
  for (const type of ['pointerenter', 'pointerleave', 'focusin', 'focusout']) {
    region.addEventListener(type, () => {
      if (type.startsWith('pointer')) state.hovering = type === 'pointerenter';
      restart();
    });
  }
  region.addEventListener('focusin', ({ relatedTarget: from }) => {
    if (from instanceof HTMLElement && !region.contains(from)) state.returnFocus = rememberControl(from);
  });

  host.append(region);
  region.showPopover?.();
  state.region = region;
  state.hovering = false;
  // Una ventana de la página, que no pasa por `closeDialogs`: sus avisos no deben ocultarse con ella.
  if (host !== document.body) host.addEventListener('close', () => state.region === region && placeToasts(), { once: true });
  state.toasts.forEach((_, created) => {
    created.setAttribute('aria-live', 'off'); // ya se anunció
    add(region, created);
  });
  previous?.remove();
  restart();
  return region;
}
