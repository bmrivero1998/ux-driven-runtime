import { ActionContext, DynamicClickPayload, customAction } from '@ux-driven-viewer/engine';

/**
 * Ejecuta la acción que el host registró con `UXDriven.action`, si la hay. Un
 * fallo suyo (también el de una promesa) se informa y no afecta a la pantalla.
 */
export function runAction(payload: DynamicClickPayload, viewer: HTMLElement, onError: (message: string) => void): void {
  const handler = customAction(payload.action);
  if (!handler) return;

  const { dynamicAction, ...data } = payload.clickedElement?.dataset ?? {};
  const report = (error: unknown) => {
    console.error(error);
    onError(`La acción "${payload.action}" falló: ${error instanceof Error ? error.message : String(error)}`);
  };
  try {
    const result = handler({
      action: payload.action,
      data: data as Record<string, string>,
      values: payload.formData ?? {},
      valid: payload.formIsValid ?? true,
      element: payload.clickedElement,
      viewer: viewer as ActionContext['viewer'],
    });
    Promise.resolve(result).catch(report);
  } catch (error) {
    report(error);
  }
}
