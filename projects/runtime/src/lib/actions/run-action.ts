import { ActionContext, ActionHandler, DynamicClickPayload, HttpError, ScreenContext, sessionControl } from '@uxdriven/engine';
import { CHANGE_ACTION } from './action-names';

export interface ActionHost
  extends Omit<ScreenContext, 'setTitle' | 'stores' | 'onError'>,
    Pick<ActionContext, 'setErrors' | 'reset' | 'signal' | 'updateSections'> {
  viewer: HTMLElement;
  /** Los datos de la pantalla, que la acción puede cambiar. */
  data: Record<string, any>;
  onError: (message: string) => void;
  /** Entera al usuario de que algo falló, si la app se encarga. */
  tellUser?: ScreenContext['onError'];
}

/** Sin `instanceof`: una página con zone.js cambia `Promise`, y lo que devuelve una función `async` es del original. */
export const isPromise = (value: unknown): value is PromiseLike<unknown> => typeof (value as PromiseLike<unknown> | null)?.then === 'function';

/** La petición se canceló, o terminó la sesión de la app, que ya va a la pantalla de entrar: no es un fallo de la acción. La de otra API sí: solo lo sabe quien la usa. */
const isExpected = (error: unknown): boolean =>
  (error as Error | null)?.name === 'AbortError' ||
  (error instanceof HttpError && (error.kind === 'aborted' || !!sessionControl()?.endedBy(error)));

/**
 * Ejecuta una acción del host. Un fallo suyo (también el de una promesa) se
 * informa y no afecta a la pantalla. Si es asíncrona, devuelve una promesa que
 * termina con ella y nunca falla.
 */
export function runAction(handler: ActionHandler, payload: DynamicClickPayload, host: ActionHost): Promise<void> | undefined {
  const { dynamicAction, disableWhen, ...params } = payload.clickedElement?.dataset ?? {};
  const report = (error: unknown) => {
    if (isExpected(error)) return;
    console.error(error);
    host.onError(`La acción "${payload.action}" falló: ${error instanceof Error ? error.message : String(error)}`);
    // La carga de una pantalla de la que ya se fue, o la búsqueda de lo que ya cambió, no le importa a nadie. Lo que pidió el usuario, sí.
    if (['load', CHANGE_ACTION].includes(payload.action) && host.signal.aborted) return;
    try {
      host.tellUser?.(error, context);
    } catch (failure) {
      console.error(failure);
    }
  };
  const context: ActionContext = {
    action: payload.action,
    params: params as Record<string, string>,
    data: host.data,
    shared: host.shared,
    route: host.route,
    go: host.go,
    close: host.close,
    values: payload.formData ?? {},
    valid: payload.formIsValid ?? true,
    setErrors: host.setErrors,
    reset: host.reset,
    signal: host.signal,
    updateSections: host.updateSections,
    element: payload.clickedElement,
    viewer: host.viewer as ActionContext['viewer'],
  };
  try {
    const result = handler(context);
    if (isPromise(result)) return Promise.resolve(result).then(() => undefined, report);
  } catch (error) {
    report(error);
  }
  return undefined;
}
