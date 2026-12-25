import { ScreenContext } from '@ux-driven-viewer/engine';

interface DialogState {
  /** La app abierta: sus ventanas usan sus mismos `shared`, `stores` y rutas. */
  context?: ScreenContext;
  /** Cómo cancelar cada ventana abierta, en orden de apertura. `after`: cuándo avisar a quien la abrió. */
  open: Set<(after?: Promise<unknown>) => void>;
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
  count: 0,
  toasts: new Map(),
} satisfies DialogState) as DialogState;
