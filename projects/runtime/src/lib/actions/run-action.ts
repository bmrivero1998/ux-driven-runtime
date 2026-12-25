import { ActionContext, ActionHandler, DynamicClickPayload, ScreenContext } from '@ux-driven-viewer/engine';

export interface ActionHost extends Omit<ScreenContext, 'setTitle'> {
  viewer: HTMLElement;
  /** Los datos de la pantalla, que la acción puede cambiar. */
  data: Record<string, any>;
  onError: (message: string) => void;
  /** Se llama cuando la acción pudo haber cambiado `data`: al volver y, si es asíncrona, también al terminar. */
  onChange: () => void;
}

/** Ejecuta una acción del host. Un fallo suyo (también el de una promesa) se informa y no afecta a la pantalla. */
export function runAction(handler: ActionHandler, payload: DynamicClickPayload, host: ActionHost): void {
  const { dynamicAction, ...params } = payload.clickedElement?.dataset ?? {};
  const report = (error: unknown) => {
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
      values: payload.formData ?? {},
      valid: payload.formIsValid ?? true,
      element: payload.clickedElement,
      viewer: host.viewer as ActionContext['viewer'],
    });
    if (result instanceof Promise) result.catch(report).then(host.onChange);
  } catch (error) {
    report(error);
  }
  host.onChange();
}
