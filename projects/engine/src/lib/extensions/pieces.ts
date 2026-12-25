import { closest } from '../util/closest';
import { warnOnce } from '../util/warn-once';

/** Los `data-*` de una pieza, como texto: `data-zoom="12"` es `options.zoom`. */
export interface PieceOptions {
  [name: string]: string;
  /** Lo que se puso en `data-props="${objeto}"`, ya como objeto. Una fecha llega como texto. */
  props: any;
}

/** Lo que recibe una pieza, además de su elemento. */
export interface PieceTools {
  options: PieceOptions;
  /** Ejecuta la acción de `@change` de su elemento, que recibe esto en `value`. */
  send: (value?: unknown) => void;
  /** Avisa de un error que ocurre más tarde, por ejemplo en un evento, como si fallara la pieza. */
  fail: (error: unknown) => void;
  /** Se cancela cuando la pieza se quita: su elemento se va de la página o, sin `update`, cambia uno de sus `data-*`. */
  signal: AbortSignal;
}

/** Lo que puede devolver una pieza para actualizarse sin volver a empezar. */
export interface PieceControls {
  /** Cambió alguno de sus `data-*`. Sin `update`, la pieza se quita y se vuelve a poner. */
  update?(options: PieceOptions): void | Promise<void>;
  /** Se va de la página. */
  destroy?(): void;
}

type PieceResult = void | (() => void) | PieceControls;

/** Tu propio código sobre un elemento de la plantilla. Puede devolver cómo deshacer lo que hizo, o `{ update, destroy }`, y ser `async`. */
export type Piece = (element: HTMLElement, tools: PieceTools) => PieceResult | Promise<PieceResult>;

export interface PieceFailure {
  name: string;
  element: HTMLElement;
  error: unknown;
}

// En `globalThis`, como las demás extensiones: ver registry.ts.
const KEY = Symbol.for('ux-driven-viewer.pieces');
const shared: { makers: Map<string, Piece>; viewers: Set<() => void> } = ((globalThis as Record<symbol, any>)[KEY] ??= { makers: new Map(), viewers: new Set() });

/**
 * Pone tu propio código (un mapa, un `<iframe>`, un `<canvas>`) en los elementos con `data-piece="nombre"`:
 * `piece('mapa', (element, { options, send, signal }) => { … })`. Guía: docs/piezas.md
 */
export function registerPiece(name: string, make: Piece): void {
  if (!name || typeof make !== 'function') throw new Error("Una pieza necesita un nombre y una función: piece('mapa', (element) => { … }).");
  if (globalThis.UX_DEV !== false && shared.makers.has(name)) console.warn(`[UXDriven] La pieza "${name}" se registró dos veces: vale la última.`);
  shared.makers.set(name, make);
  refreshPieces();
}

export const hasPiece = (name: string | undefined): boolean => shared.makers.has(name!);

/** Monta las que faltan en todos los visores. */
export const refreshPieces = (): void => [...shared.viewers].forEach((refresh) => refresh());

interface Mounted {
  name: string;
  make: Piece;
  options: string;
  controller: AbortController;
  controls?: PieceControls;
  /** Su promesa no ha terminado: aún no se sabe si tiene `update`. */
  isPending?: boolean;
  /** Sus opciones cambiaron y todavía no las tiene. */
  isStale?: boolean;
  /** Mientras se pinta no se ejecuta nada de la pantalla: `send` espera a que termine. */
  isPainting?: boolean;
  report: (error: unknown) => void;
}

/** Lo que necesitan del visor donde están. */
export interface PiecesHost {
  container: Element;
  /** Los elementos con `data-piece`: cada uno de la página, con el que escribió la plantilla. */
  list: () => Map<HTMLElement, HTMLElement>;
  /** Deja dentro del elemento solo lo que puso la plantilla. */
  restore: (element: HTMLElement, written: HTMLElement) => void;
  send: (element: HTMLElement, value: unknown) => void;
  onError: (failure: PieceFailure) => void;
}

/** Las piezas de un visor. Se comparan con lo que escribe la plantilla: lo que ellas cambian en su elemento no cuenta. */
export class Pieces {
  private readonly mounted = new Map<HTMLElement, Mounted>();
  private pass = 0;
  private timer?: ReturnType<typeof setTimeout>;

  constructor(private readonly host: PiecesHost) {}

  private readonly refresh = (): void => {
    this.release();
    this.mount();
  };

  /** Retira las que ya no están y las que cambiaron, que `mount` vuelve a poner. */
  release(): void {
    if (this.mounted.size === 0) return;
    const written = this.host.list();
    for (const [element, piece] of [...this.mounted]) {
      const now = written.get(element);
      if (now && shared.makers.get(piece.name) === piece.make) {
        piece.isStale = JSON.stringify(optionsOf(now)) !== piece.options;
        // Las nuevas se las da `mount`, o el final de su promesa.
        if (!piece.isStale || piece.isPending || piece.controls?.update) continue;
      }
      this.unmount(element);
      if (now) this.host.restore(element, now);
    }
  }

  mount(): void {
    shared.viewers.add(this.refresh);
    // Una ventana se prepara cerrada, y ahí nada tiene tamaño: `UXDriven.modal` avisa al abrirla.
    if (this.host.container.closest('.ux-dialog:not([open])')) return;
    const pass = ++this.pass;
    let isMissing = false;
    for (const [element, written] of this.host.list()) {
      const name = written.dataset['piece']!;
      const make = shared.makers.get(name);
      const piece = this.mounted.get(element);
      if (piece?.isStale && !piece.isPending) this.update(piece, optionsOf(written));
      else if (make && !piece) this.start(element, name, make, optionsOf(written));
      // La pieza hizo que se volviera a pintar: el resto ya está puesto.
      if (pass !== this.pass) return;
      isMissing ||= !make && !!name;
    }
    if (globalThis.UX_DEV !== false && isMissing) this.warnMissing();
  }

  destroy(): void {
    shared.viewers.delete(this.refresh);
    clearTimeout(this.timer);
    this.pass++;
    for (const element of [...this.mounted.keys()]) this.unmount(element);
  }

  private start(element: HTMLElement, name: string, make: Piece, options: Record<string, string>): void {
    const controller = new AbortController();
    const { signal } = controller;
    const report = (error: unknown) => {
      if (!signal.aborted) this.report(name, element, error); // si ya se fue, lo que dejó a medias no le importa a nadie
    };
    const piece: Mounted = { name, make, options: JSON.stringify(options), controller, report, isPainting: true };
    this.mounted.set(element, piece);

    const deliver = (value: unknown) => {
      if (signal.aborted) return;
      if (element.hasAttribute('data-dynamic-change')) this.host.send(element, value);
      else if (globalThis.UX_DEV !== false) warnOnce(`[UXDriven] La pieza "${name}" usó "send", pero su elemento no tiene @change: <div data-piece="${name}" @change="guardar">.`);
    };
    const send = (value?: unknown) => (piece.isPainting ? queueMicrotask(() => deliver(value)) : deliver(value));
    const finish = (result: PieceResult) => {
      if (result) piece.controls = typeof result === 'function' ? { destroy: result } : result;
      if (signal.aborted) this.clean(element, piece);
    };
    const fail = (error: unknown) => {
      report(error);
      controller.abort();
    };
    /** Si mientras tanto cambiaron sus opciones, las recibe ahora, o se vuelve a poner. */
    const settle = () => {
      piece.isPending = false;
      if (piece.isStale && !signal.aborted) this.refresh();
    };
    try {
      const result = make(element, { options: parse(options), send, fail: report, signal });
      if (isPromise(result)) {
        piece.isPending = true;
        result.then(finish, (error) => piece.isStale || fail(error)).then(settle);
      } else finish(result);
    } catch (error) {
      fail(error);
    }
    piece.isPainting = false;
  }

  private update(piece: Mounted, options: Record<string, string>): void {
    piece.isStale = false;
    piece.options = JSON.stringify(options);
    piece.isPainting = true;
    try {
      const result = piece.controls!.update!(parse(options));
      if (isPromise(result)) result.then(undefined, piece.report);
    } catch (error) {
      piece.report(error);
    }
    piece.isPainting = false;
  }

  private unmount(element: HTMLElement): void {
    const piece = this.mounted.get(element)!;
    this.mounted.delete(element);
    piece.controller.abort();
    this.clean(element, piece);
  }

  private clean(element: HTMLElement, { name, controls }: Mounted): void {
    try {
      controls?.destroy?.();
    } catch (error) {
      this.report(name, element, error);
    }
  }

  /** Después de pintar: la app puede responder cambiando de pantalla. */
  private report(name: string, element: HTMLElement, error: unknown): void {
    queueMicrotask(() => this.host.onError({ name, element, error }));
  }

  /** Con un margen: la página puede registrarlas después de pintar, o descargarlas entonces. */
  private warnMissing(): void {
    if (globalThis.UX_DEV !== false) {
      this.timer ??= setTimeout(() => {
        this.timer = undefined;
        if (document.readyState !== 'complete') return this.warnMissing();
        for (const written of this.host.list().values()) {
          const name = written.dataset['piece'];
          if (!name || hasPiece(name)) continue;
          const similar = closest(name, [...shared.makers.keys()]);
          warnOnce(`[UXDriven] data-piece="${name}": no hay ninguna pieza con ese nombre.${similar ? ` ¿Quisiste decir "${similar}"?` : ''} Se registra con UXDriven.piece('${name}', (element) => { … }).`);
        }
      }, 1000);
    }
  }
}

const isPromise = (result: unknown): result is Promise<any> => typeof (result as PromiseLike<unknown> | undefined)?.then === 'function';

function parse(options: Record<string, string>): PieceOptions {
  const { props } = options;
  if (props === undefined) return options as PieceOptions;
  try {
    return { ...options, props: JSON.parse(props) };
  } catch {
    throw new Error(`data-props no es JSON: ${props.slice(0, 60)}. En html, escribe data-props="\${{ … }}".`);
  }
}

/** Sin los atributos del motor. */
function optionsOf({ dataset }: HTMLElement): Record<string, string> {
  const { piece, dynamicAction, dynamicInput, dynamicChange, dynamicSubmit, dynamicArgs, disableWhen, ...options } = dataset;
  return options as Record<string, string>;
}
