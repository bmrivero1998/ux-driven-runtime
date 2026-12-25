import { ScreenContext } from '@uxdriven/engine';

/** Una acción en marcha. */
export interface Task {
  /** Cuántas ventanas suyas están abiertas: mientras haya alguna, su botón no se ve ocupado. */
  windows: number;
  paint: () => void;
}

interface DialogState {
  /** La app abierta: sus ventanas usan sus mismos `stores` y rutas. */
  context?: ScreenContext;
  /** Cómo cancelar cada ventana abierta, en orden de apertura. `after`: cuándo avisar a quien la abrió. */
  open: Set<(after?: Promise<unknown>) => void>;
  /** Las acciones asíncronas que no han terminado. */
  tasks: Set<Task>;
  /** La acción que se está ejecutando ahora mismo, antes de su primer `await`. */
  task?: Task;
  /** La ventana cuya pantalla se está descargando: devuelve si nadie la ha cancelado. */
  opening?: () => boolean;
  /** Para dar un id distinto a cada ventana. */
  count: number;
  region?: HTMLElement;
  toasts: Map<HTMLElement, { duration: number; timer?: ReturnType<typeof setTimeout> }>;
  /** El ratón está sobre los avisos. `:hover` no sirve: en una pantalla táctil se queda puesto. */
  hovering?: boolean;
  /** Dónde estaba el foco antes de entrar en un aviso. */
  returnFocus?: () => HTMLElement | null;
}

// Compartido en `globalThis`: la página puede cargar el script dos veces.
const KEY = Symbol.for('ux-driven-viewer.dialogs');
export const state: DialogState = ((globalThis as Record<symbol, unknown>)[KEY] ??= {
  open: new Set(),
  tasks: new Set(),
  count: 0,
  toasts: new Map(),
} satisfies DialogState) as DialogState;
