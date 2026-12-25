/*
 * API para escribir pantallas y extensiones en JavaScript.
 * No usa el DOM: también se puede importar en Node (`@ux-driven-viewer/engine/authoring`).
 */
export { button, checkbox, column, component, css, file, html, input, radio, row, section, select, step, steps, table, text } from './lib/authoring/authoring';
export type { SectionOptions, TableOptions } from './lib/authoring/authoring';
export { screen } from './lib/authoring/screen';
export type { Actions, ContextOf, Fields, ScreenField, ScreenModule, Template, TemplateScope } from './lib/authoring/screen';
export { watch } from './lib/reactive/reactive';
export { store } from './lib/reactive/store';
export type { StoreOptions } from './lib/reactive/store';
export { HttpError, createHttp, http } from './lib/http/http';
export type { Http, HttpConfig, HttpErrorInit, HttpHeaders, HttpOptions, OutgoingRequest } from './lib/http/http';
export { session } from './lib/session/session';
export type { Session, SessionConfig, SessionData, SessionStep, SessionStorage } from './lib/session/session';
export { registerAction as action, registerUploader as uploader, registerValidator as validator } from './lib/extensions/registry';
export type {
  ActionContext,
  ActionHandler,
  ComponentDefinition,
  Content,
  CustomValidator,
  FormValues,
  PropDefinition,
  PropType,
  ScreenContext,
  ScreenRoute,
} from './lib/extensions/registry';
export type * from './lib/models/component.model';
export type { FileUploader } from './lib/models/form-field-mapping.model';
export type { ApiDrivenContent } from './lib/models/dynamic-content.model';
