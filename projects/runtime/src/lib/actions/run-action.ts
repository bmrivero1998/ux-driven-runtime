import { ActionContext, ActionHandler, DynamicClickPayload, HttpError, ScreenContext, sessionControl } from '@ux-driven-viewer/engine';

export interface ActionHost extends Omit<ScreenContext, 'setTitle' | 'stores'> {
  viewer: HTMLElement;
  /** Los datos de la pantalla, que la acción puede cambiar. */
  data: Record<string, any>;
  onError: (message: string) => void;
}

/** La petición se canceló, o la sesión terminó y la app ya va a la pantalla de entrar: no es un fallo de la acción. */
const isExpected = (error: unknown): boolean =>
  error instanceof HttpError && (error.kind === 'aborted' || !!sessionControl()?.endedBy(error));

/** Ejecuta una acción del host. Un fallo suyo (también el de una promesa) se informa y no afecta a la pantalla. */
export function runAction(handler: ActionHandler, payload: DynamicClickPayload, host: ActionHost): void {
  const { dynamicAction, ...params } = payload.clickedElement?.dataset ?? {};
  const report = (error: unknown) => {
    if (isExpected(error)) return;
    console.error(error);
    host.onError(`La acción "${payload.action}" falló: ${error instanceof Error ? error.message : String(error)}`);
  };
  try {
    const result = handler({
      action: payload.action,
      params: params as Record<string, string>,
      data: host.data,
      shared: host.shared,
      route: host.route,
      go: host.go,
      close: host.close,
      values: payload.formData ?? {},
      valid: payload.formIsValid ?? true,
      element: payload.clickedElement,
      viewer: host.viewer as ActionContext['viewer'],
    });
    if (result instanceof Promise) result.catch(report);
  } catch (error) {
    report(error);
  }
}
