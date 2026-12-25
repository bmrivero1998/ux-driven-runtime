/*
 * API pública de @uxdriven/engine.
 * Lo que no se exporta aquí es detalle interno y puede cambiar sin aviso.
 */

// Componente principal
export * from './lib/viewer/dynamic-viewer.component';

// Configuración
export * from './lib/config/dynamic-config.token';
export * from './lib/config/dynamic-viewer.constants';

// Modelos del esquema JSON
export * from './lib/models/form-field-mapping.model';
export * from './lib/models/dynamic-content.model';
export { OWN_FORM, controls, expandComponents } from './lib/components/expand-components';
export { COMPONENT_STYLES } from './lib/components/component-styles';

// Pantallas en JavaScript y extensiones
export * from './authoring';
export { DESCRIBED, type DescribedScreen, describedScreen } from './lib/authoring/description';
export { SCREEN_NAMES, readPath, screenId, screenTitle } from './lib/authoring/screen';
export { Observer, copyData, hasMember, instanceProblem, isReactive, methodNames, reactive, withData } from './lib/reactive/reactive';
export { languageVersion, localize, text as frameworkText } from './lib/i18n/i18n';
export { customAction, escapeHtml } from './lib/extensions/registry';
export { type PieceFailure, refreshPieces } from './lib/extensions/pieces';
export { messageOf } from './lib/forms/validation/field-errors';
export { deepEqual } from './lib/util/deep-equal';
export { sessionControl } from './lib/session/session';
export { sessionInterceptor } from './lib/session/session-interceptor';

// Formularios
export * from './lib/forms/sync/form-dom-synchronizer.service';
export * from './lib/forms/sync/form-dom-value-sync.service';
export { type ScreenForm, sameValue } from './lib/forms/sync/native-fields';
export * from './lib/forms/validation/validators.helper';
export * from './lib/forms/validation/dynamic-validation.service';
export * from './lib/forms/conditional/form-conditional-logic.service';
export * from './lib/forms/controls/form-special-controls.service';
export { FileUploadService } from './lib/forms/controls/file-upload.service';
export * from './lib/forms/controls/file-upload-transfer.service';
export * from './lib/forms/controls/trusted-url';
export * from './lib/forms/controls/input-masking.service';
export * from './lib/forms/buttons/button-state.service';
export * from './lib/forms/stepper/form-stepper';
export * from './lib/forms/stepper/form-stepper.service';

// DOM
export { moveBefore } from './lib/dom/live-html';
export { isFocusLost, keepFocus, rememberControl } from './lib/dom/keep-focus';
export { closest } from './lib/util/closest';
export { warnOnce } from './lib/util/warn-once';
export { afterPress } from './lib/dom/after-press';
export * from './lib/dom/dom-interactions.service';
export * from './lib/dom/dynamic-inyect-css.service';
export { type LocalLink, findAnchor, routeLinks, scrollToAnchor, smoothScroll } from './lib/dom/links';
export { scopeCss, scopeClassFor } from './lib/dom/css-scoper';
export * from './lib/dom/timer-manager.service';
export * from './lib/dom/external-libs-cleanup.service';

// Contrato del JSON (validación)
export * from './lib/schema/validate-schema';
