import { DynamicClickPayload } from '@uxdriven/engine';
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
  private readonly running = new Set<string>();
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

  /** La acción está en marcha hasta que termine `pending`, que nunca falla. */
  run({ action, clickedElement }: DynamicClickPayload, pending: Promise<void>): void {
    const key = this.keyOf(action, clickedElement);
    this.running.add(key);
    this.paint();
    void pending.then(() => {
      this.running.delete(key);
      this.paint();
    });
  }

  /** Marca los botones de lo que está en marcha. Hay que repetirlo cuando cambia la pantalla: puede haber botones nuevos. */
  paint(): void {
    if (this.signal.aborted || this.running.size + this.busy.size === 0) return;
    const isRunning = (element: HTMLElement) => {
      const action = element.dataset['dynamicAction'] ?? ((element as HTMLButtonElement).type === 'submit' ? SUBMIT : '');
      return this.running.has(this.keyOf(action, element));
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
  }

  private keyOf(action: string, element?: HTMLElement): string {
    return keyOf(action, element, this.isOwn(action));
  }
}

/** Qué se ejecuta y con qué argumentos, no qué botón: da igual si fue con el ratón o con Enter. Los envíos van de uno en uno. */
export function keyOf(action: string, element?: HTMLElement, isOwn = false): string {
  if (isSubmitAction(action) && (action === SUBMIT || !isOwn)) return SUBMIT;
  const section = element?.closest('app-dynamic-viewer')?.classList[0];
  return JSON.stringify([action, section, { ...element?.dataset }, element?.getAttribute('href')]);
}
