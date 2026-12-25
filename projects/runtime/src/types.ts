/**
 * Los tipos de la app: `scripts/build-types.js` los deja en `dist/runtime/types`.
 * No forma parte del widget. Guía: docs/types.md
 */
import * as api from './api';
import { UXDrivenViewerElement } from './lib/widget/viewer-element';

// Solo tipos: `import '@uxdriven/runtime'` publica el global, y no exporta nada más.
export type * from './api';
export type { ErrorCode } from './lib/widget/log-errors';
export type { FormStateSnapshot, UXDrivenViewerElement, ViewerEvent, ViewerEvents, ViewerProperties } from './lib/widget/viewer-element';

declare global {
  /** El framework. Lo publica `ux-driven-viewer.js`. */
  var UXDriven: typeof api;

  /** Los tipos con los que anotar un archivo, sin importarlos: `UXDriven.Fields`. Los demás, con `import('@uxdriven/runtime')`. */
  namespace UXDriven {
    type ActionContext<D extends object = Record<string, any>, F extends object = Record<string, any>> = api.ActionContext<D, F>;
    type Actions<D extends object = Record<string, any>, F extends object = Record<string, any>> = api.Actions<D, F>;
    type AppConfig = api.AppConfig;
    type Components<D extends object = Record<string, any>, S extends object = Record<string, any>, F extends object = Record<string, any>> = api.Components<D, S, F>;
    type ContextOf<S extends object> = api.ContextOf<S>;
    type Fields = api.Fields;
    type FieldsFunction<D extends object = Record<string, any>, S extends object = Record<string, any>> = api.FieldsFunction<D, S>;
    type HttpConfig = api.HttpConfig;
    type I18nConfig = api.I18nConfig;
    type Messages = api.Messages;
    type Piece = api.Piece;
    type SessionConfig = api.SessionConfig;
    type Template<D extends object = Record<string, any>, S extends object = Record<string, any>, F extends object = Record<string, any>> = api.Template<D, S, F>;
    type UIComponent = api.UIComponent;
    type Validate<D extends object = Record<string, any>, S extends object = Record<string, any>, F extends object = Record<string, any>> = api.Validate<D, S, F>;
  }

  interface HTMLElementTagNameMap {
    'ux-driven-viewer': UXDrivenViewerElement;
  }
}
