/*
 * API para escribir pantallas y extensiones en JavaScript.
 * No usa el DOM: también se puede importar en Node (`@ux-driven-viewer/engine/authoring`).
 */
export { button, checkbox, column, component, css, html, input, row, section, select, text } from './lib/authoring/authoring';
export type { SectionOptions } from './lib/authoring/authoring';
export { screen } from './lib/authoring/screen';
export type { ScreenField, ScreenModule } from './lib/authoring/screen';
export { watch } from './lib/reactive/reactive';
export { store } from './lib/reactive/store';
export type { StoreOptions } from './lib/reactive/store';
export { HttpError, createHttp, http } from './lib/http/http';
export type { Http, HttpConfig, HttpErrorInit, HttpHeaders, HttpOptions, OutgoingRequest } from './lib/http/http';
export { session } from './lib/session/session';
export type { Session, SessionConfig, SessionData, SessionStep, SessionStorage } from './lib/session/session';
export { registerAction as action, registerValidator as validator } from './lib/extensions/registry';
export type {
  ActionContext,
  ActionHandler,
  ComponentDefinition,
  Content,
  CustomValidator,
  PropDefinition,
  PropType,
  ScreenContext,
  ScreenRoute,
} from './lib/extensions/registry';
export type * from './lib/models/component.model';
export type { ApiDrivenContent } from './lib/models/dynamic-content.model';
