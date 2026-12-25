import { DynamicClickPayload } from '@uxdriven/engine';
import { state, Task } from '../dialogs/state';
import { isSubmitAction } from './action-names';

const SUBMIT = 'submit';

/**
 * Las acciones de una pantalla (o de una ventana) mientras está abierta. Una
 * que no ha terminado no se vuelve a ejecutar con los mismos parámetros, y su
 * botón lo muestra. Al cerrarla se cancelan sus peticiones y se olvida todo.
 */
export class ActionScope {
  private readonly controller = new AbortController();
  /** Lo último de cada campo con `@input`. */
  private readonly latest = new Map<Element, AbortController>();
  private readonly running = new Map<string, Task>();
  /** Los botones que se ven ocupados. */
  private readonly busy = new Set<Element>();

  /** `root`: dónde están sus botones. */
  constructor(
    private readonly root: () => HTMLElement,
    /** ¿Es una acción de la pantalla con ese nombre exacto? Entonces `submitOrder` no es un envío. */
    private readonly isOwn: (action: string) => boolean = () => false,
  ) {}

  get signal(): AbortSignal {
    return this.controller.signal;
  }

  /** El `signal` de una acción de `@input`, en la que solo cuenta la última vez: cancela la anterior de ese campo. */
  renew(element: Element): AbortSignal {
    this.latest.get(element)?.abort();
    const latest = new AbortController();
    if (this.signal.aborted) latest.abort();
    this.latest.set(element, latest);
    return latest.signal;
  }

  isRunning({ action, clickedElement }: DynamicClickPayload): boolean {
    return this.running.has(this.keyOf(action, clickedElement));
  }

  /** Para saber qué ventanas abre una acción. */
  newTask(): Task {
    return { windows: 0, paint: () => this.paint() };
  }

  /** La acción está en marcha hasta que termine `pending`, que nunca falla. */
  run({ action, clickedElement }: DynamicClickPayload, pending: Promise<void>, task = this.newTask()): void {
    const key = this.keyOf(action, clickedElement);
    this.running.set(key, task);
    state.tasks.add(task);
    this.paint();
    void pending.then(() => {
      this.running.delete(key);
      state.tasks.delete(task);
      this.paint();
    });
  }

  /** Marca los botones de lo que está en marcha, salvo si espera a una ventana. Hay que repetirlo cuando cambia la pantalla: puede haber botones nuevos. */
  paint(): void {
    if (this.signal.aborted || this.running.size + this.busy.size === 0) return;
    const isRunning = (element: HTMLElement) => {
      const action = element.dataset['dynamicAction'] ?? ((element as HTMLButtonElement).type === 'submit' ? SUBMIT : '');
      const form = this.keyOf(action, element) === SUBMIT && element.closest<HTMLElement>('form[data-dynamic-submit]');
      if (form) return this.running.get(this.keyOf(form.dataset['dynamicSubmit']!, form))?.windows === 0;
      return this.running.get(this.keyOf(action, element))?.windows === 0;
    };
    const found = this.root().querySelectorAll<HTMLElement>('[data-dynamic-action], button, input[type="submit"]');
    const now = new Set<Element>([...found].filter(isRunning));
    // No se desactivan: un botón desactivado pierde el foco, y con él quien usa el teclado.
    for (const name of ['aria-busy', 'aria-disabled']) {
      this.busy.forEach((element) => !now.has(element) && element.removeAttribute(name));
      now.forEach((element) => element.getAttribute(name) !== 'true' && element.setAttribute(name, 'true'));
    }
    this.busy.clear();
    now.forEach((element) => this.busy.add(element));
  }

  close(): void {
    this.controller.abort();
    this.latest.forEach((latest) => latest.abort());
    this.running.forEach((task) => state.tasks.delete(task));
  }

  private keyOf(action: string, element?: HTMLElement): string {
    return keyOf(action, element, this.isOwn(action));
  }
}

/** Un número para cada `<form @submit>`: puede haber varios iguales en la pantalla. */
const forms = new WeakMap<Element, number>();
let formCount = 0;

/** ¿Es el envío de un `<form @submit>`? */
export const isFormSubmit = ({ action, clickedElement, originalEvent }: DynamicClickPayload): boolean =>
  !originalEvent && clickedElement?.localName === 'form' && clickedElement.dataset['dynamicSubmit'] === action;

/** Qué se ejecuta y con qué argumentos, no qué botón: da igual si fue con el ratón o con Enter. Los envíos van de uno en uno. */
export function keyOf(action: string, element?: HTMLElement, isOwn = false): string {
  if (element?.localName === 'form' && element.dataset['dynamicSubmit'] === action) {
    if (!forms.has(element)) forms.set(element, ++formCount);
    return JSON.stringify([action, element.dataset['dynamicArgs'], forms.get(element)]);
  }
  if (isSubmitAction(action) && (action === SUBMIT || !isOwn)) return SUBMIT;
  const section = element?.closest('app-dynamic-viewer')?.classList[0];
  return JSON.stringify([action, section, { ...element?.dataset }, element?.getAttribute('href')]);
}
