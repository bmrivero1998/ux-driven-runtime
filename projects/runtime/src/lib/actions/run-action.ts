import { ActionContext, ActionHandler, DynamicClickPayload, HttpError, PieceFailure, ScreenContext, sessionControl } from '@uxdriven/engine';
import { keyOf } from './action-scope';

/** Lo que se ejecuta. Con `failed`, el fallo de una pieza, del que se informa como del de una acción. */
export type ActionPayload = DynamicClickPayload & { failed?: PieceFailure };

export const pieceFailure = (failed: PieceFailure): ActionPayload => ({ action: failed.name, clickedElement: failed.element, failed });

export interface ActionHost
  extends Omit<ScreenContext, 'setTitle' | 'stores' | 'onError'>,
    Pick<ActionContext, 'reset' | 'setValues' | 'signal' | 'updateSections'> {
  viewer: HTMLElement;
  /** Los datos de la pantalla, que la acción puede cambiar. */
  data: Record<string, any>;
  onError: (message: string) => void;
  /** Puede devolver cómo cerrar el aviso que mostró. */
  setErrors: (errors: any) => unknown;
  /** La pantalla de la acción. */
  screenId?: string;
  /** Este fallo es el mismo de la vez anterior, y ya se informó. */
  isRepeated?: (message: string) => boolean;
  /** Entera al usuario de que algo falló, si la app se encarga. */
  tellUser?: ScreenContext['onError'];
}

/** Sin `instanceof`: una página con zone.js cambia `Promise`, y lo que devuelve una función `async` es del original. */
export const isPromise = (value: unknown): value is PromiseLike<unknown> => typeof (value as PromiseLike<unknown> | null)?.then === 'function';

/** La acción `scroll`, por mover la página y no por un botón que se llame igual. */
export const isScrolling = ({ action, clickedElement }: DynamicClickPayload): boolean => action === 'scroll' && !clickedElement;

/** La petición se canceló, o terminó la sesión de la app, que ya va a la pantalla de entrar: no es un fallo de la acción. La de otra API sí: solo lo sabe quien la usa. */
const isExpected = (error: unknown): boolean =>
  (error as Error | null)?.name === 'AbortError' ||
  (error instanceof HttpError && (error.kind === 'aborted' || !!sessionControl()?.endedBy(error)));

/** Cómo cerrar el aviso de error que dejó cada acción, de la pantalla que sea: siguen ahí al cambiar de una a otra. */
const notices = new Map<string, () => void>();

/**
 * Ejecuta una acción del host. Un fallo suyo (también el de una promesa) se
 * informa y no afecta a la pantalla. Si es asíncrona, devuelve una promesa que
 * termina con ella y nunca falla.
 * Si termina bien, cierra el aviso de error que dejó la vez anterior.
 */
export function runAction(handler: ActionHandler, payload: ActionPayload, host: ActionHost): Promise<void> | undefined {
  const { dynamicAction, dynamicInput, dynamicChange, dynamicSubmit, dynamicArgs, disableWhen, ...params } = payload.clickedElement?.dataset ?? {};
  const key = `${host.screenId}|${keyOf(payload.action, payload.failed ? undefined : payload.clickedElement, true)}`; // el fallo de una pieza, una vez aunque esté en cada fila
  const previous = notices.get(key);
  const remember = (close: unknown) => {
    if (typeof close !== 'function') return;
    notices.get(key)?.();
    notices.set(key, close as () => void);
  };
  const succeed = () => {
    host.isRepeated?.('');
    if (!previous || notices.get(key) !== previous) return;
    notices.delete(key);
    previous();
  };
  const report = (error: unknown) => {
    if (isExpected(error)) return;
    const message = `La ${payload.failed ? 'pieza' : 'acción'} "${payload.action}" falló: ${error instanceof Error ? error.message : String(error)}`;
    if (host.isRepeated?.(message)) return;
    console.error(error);
    host.onError(message);
    // La carga de una pantalla de la que ya se fue, o la búsqueda de lo que ya cambió, no le importa a nadie. Lo que pidió el usuario, sí.
    if ((payload.failed || payload.action === 'load' || isScrolling(payload) || payload.originalEvent?.type === 'input') && host.signal.aborted) return;
    try {
      remember(host.tellUser?.(error, context));
    } catch (failure) {
      console.error(failure);
    }
  };
  const context: ActionContext = {
    action: payload.action,
    ...('value' in payload ? { value: payload.value } : {}),
    params: params as Record<string, string>,
    data: host.data,
    route: host.route,
    go: host.go,
    close: host.close,
    values: payload.formData ?? {},
    valid: payload.formIsValid ?? true,
    setErrors: (errors) => remember(host.setErrors(errors)),
    setValues: host.setValues,
    reset: host.reset,
    signal: host.signal,
    updateSections: host.updateSections,
    element: payload.clickedElement,
    viewer: host.viewer as ActionContext['viewer'],
  };
  try {
    const result = handler(context, ...(payload.args ?? []));
    if (isPromise(result)) return Promise.resolve(result).then(succeed, report);
    succeed();
  } catch (error) {
    report(error);
  }
  return undefined;
}
