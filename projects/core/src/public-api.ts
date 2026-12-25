/*
 * API pública de @ux-driven-viewer/core: lo que el motor necesita de un
 * framework (inyección, componentes, formularios, HTTP), sin depender de uno.
 */
import { Provider } from './lib/di/injector';
import { DOCUMENT } from './lib/dom/document';

export * from './lib/di/injector';
export * from './lib/component/attributes';
export * from './lib/component/component';
export * from './lib/component/custom-element';
export * from './lib/component/event-emitter';
export * from './lib/dom/document';
export * from './lib/dom/renderer';
export * from './lib/dom/safe-html';
export * from './lib/forms/controls';
export * from './lib/forms/events';
export { Validators } from './lib/forms/validators';
export type { AsyncValidatorFn, ValidationErrors, ValidatorFn } from './lib/forms/validators';
export * from './lib/http/http';

/** Lo que debe proveer cualquier inyector raíz. */
export const ROOT_PROVIDERS: Provider[] = [{ provide: DOCUMENT, useFactory: () => document }];
