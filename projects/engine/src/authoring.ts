/*
 * API para escribir pantallas y extensiones en JavaScript.
 * No usa el DOM: también se puede importar en Node (`@uxdriven/engine/authoring`).
 */
export { button, checkbox, column, component, css, file, html, input, radio, row, section, select, step, steps, table, text } from './lib/authoring/authoring';
export type { SectionOptions, TableOptions } from './lib/authoring/authoring';
export { screen } from './lib/authoring/screen';
export type { ScreenDescription } from './lib/authoring/description';
export type { Actions, Components, ContextOf, Fields, FieldsFunction, ScreenField, ScreenModule, Template, TemplateScope, Validate } from './lib/authoring/screen';
export { watch } from './lib/reactive/reactive';
export { store } from './lib/reactive/store';
export type { StoreOptions } from './lib/reactive/store';
export type { StoreStorage } from './lib/util/browser-storage';
export { createT, i18n, t } from './lib/i18n/i18n';
export type { I18n, I18nConfig, Messages, PluralText, Translate } from './lib/i18n/i18n';
export type { FrameworkTexts } from './lib/i18n/es';
export { HttpError, http } from './lib/http/http';
export type { Http, HttpConfig, HttpErrorInit, HttpHeaders, HttpOptions, OutgoingRequest } from './lib/http/http';
export { createHttp } from './lib/session/create-http';
export type { ClientConfig, ClientSession, HttpWithSession } from './lib/session/create-http';
export { session } from './lib/session/session';
export type { Session, SessionConfig, SessionData, SessionStep, SessionStorage } from './lib/session/session';
export { registerAction as action, registerUploader as uploader, registerValidator as validator, use } from './lib/extensions/registry';
export { registerPiece as piece } from './lib/extensions/pieces';
export type { Piece, PieceControls, PieceOptions, PieceTools } from './lib/extensions/pieces';
export type {
  ActionContext,
  ActionHandler,
  ComponentDefinition,
  ComponentFactory,
  Content,
  CustomValidator,
  FieldErrors,
  FormValues,
  Icon,
  PropDefinition,
  PropType,
  ScreenContext,
  ScreenRoute,
} from './lib/extensions/registry';
export type * from './lib/models/component.model';
export type { FileUploader } from './lib/models/form-field-mapping.model';
export type { ApiDrivenContent } from './lib/models/dynamic-content.model';
