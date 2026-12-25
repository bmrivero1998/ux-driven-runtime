/**
 * Validador del JSON de pantalla (el contrato descrito en
 * `schema/ux-driven-viewer.schema.json`). Sin dependencias: recorre el arreglo
 * de secciones y devuelve la lista de problemas con su ruta, por ejemplo
 * `[2].formMappings[0].validatorConfig[1].type`.
 *
 * Además de la forma (tipos, campos obligatorios, valores permitidos) comprueba
 * lo que un JSON Schema no puede: ids de sección repetidos, selectores que no
 * encuentran su elemento en el HTML de la sección y `matchControl`
 * hacia un control que no existe.
 *
 * Solo informa: nunca lanza ni modifica el contenido.
 */

import { ComponentDefinition, DEFINITION, customIcon, customUploader, definitionOf, customValidator } from '../extensions/registry';
import { describedScreen } from '../authoring/description';
import { screen } from '../authoring/screen';
import { isSafeName } from '../dom/safe-names';
import { CONTAINER_TAGS, INPUT_TYPES, TEXT_TAGS, bytesOf, expandComponents } from '../components/expand-components';

export type SchemaIssueSeverity = 'error' | 'warning';

export interface SchemaIssue {
  /** Ruta al valor con problema, p. ej. `[2].formMappings[0].domSelector`. Vacía si es el JSON completo. */
  path: string;
  /** Qué está mal, en español. */
  message: string;
  severity: SchemaIssueSeverity;
  /** Identificador estable del tipo de problema (útil para filtrar). */
  code: SchemaIssueCode;
}

export type SchemaIssueCode =
  | 'not-array'
  | 'not-object'
  | 'missing-field'
  | 'invalid-type'
  | 'invalid-value'
  | 'unknown-field'
  | 'duplicate-id'
  | 'duplicate-control'
  | 'selector-invalid'
  | 'selector-not-found'
  | 'control-not-found'
  | 'template-error';

const VALIDATOR_TYPES = [
  'required',
  'requiredtrue',
  'email',
  'minlength',
  'maxlength',
  'pattern',
  'min',
  'max',
  'matchvalue',
  'matchcontrol',
];
const VALIDATORS_WITH_VALUE = ['minlength', 'maxlength', 'pattern', 'min', 'max', 'matchvalue', 'matchcontrol'];

const FLAT_CONDITIONS = [
  'formIsInvalid',
  'formIsValid',
  'formIsPristine',
  'formIsDirty',
  'formIsTouched',
  'formIsUntouched',
  'formIsPending',
  'formIsInvalidOrPristine',
  'formIsEmpty',
  'formIsNotEmpty',
  'alwaysDisable',
  'neverDisable',
];
const CONTROL_CONDITIONS = [
  'controlIsInvalid',
  'controlIsValid',
  'controlIsEmpty',
  'controlIsNotEmpty',
  'controlsDoNotMatch',
];

type Kind = 'string' | 'nonEmptyString' | 'number' | 'integer' | 'boolean' | 'object' | 'array' | 'any' | 'icon' | 'content' | 'items' | 'css';
/** `orFunction`: una pantalla escrita en JavaScript puede poner ahí una función. */
type FieldSpec = Kind | { kind: Kind; enum?: readonly string[]; min?: number; nullable?: boolean; orFunction?: boolean };
type Spec = Record<string, FieldSpec>;

const SECTION_SPEC: Spec = {
  id_DocumentHTMLCSS: 'nonEmptyString',
  renderType: { kind: 'string', enum: ['static', 'dynamic'] },
  components: 'array',
  htmlComponent: 'string',
  cssComponent: 'string',
  cssLinks: 'array',
  configuracion: 'string',
  dynamicContentId: 'string',
  formId: 'string',
  formMappings: 'array',
  formInitialData: 'object',
  validators: 'array',
  buttonConfigs: 'array',
  dataBindings: 'array',
  tableBindings: 'array',
  otros: 'object',
};

/** Una pantalla descrita: ver `ScreenDescription`. Un `null` es que no lo lleva. */
const DESCRIPTION_SPEC: Spec = {
  title: { kind: 'string', nullable: true },
  data: { kind: 'object', nullable: true },
  styles: { kind: 'css', nullable: true },
  components: { kind: 'array', nullable: true },
  template: { kind: 'string', nullable: true },
  sections: { kind: 'array', nullable: true },
};

const MAPPING_SPEC: Spec = {
  controlName: 'nonEmptyString',
  domSelector: 'nonEmptyString',
  eventType: 'string',
  errorDisplaySelector: { kind: 'string', nullable: true },
  defaultValue: 'any',
  validatorConfig: 'array',
  keyFilter: 'string',
  inputMask: 'string',
  hideIf: 'string',
  showIf: 'string',
  visibilityGroup: 'string',
  alwaysDisabled: 'boolean',
  valueProperty: 'string',
  useEventDetail: 'boolean',
  asyncValidator: 'object',
  toggleConfig: 'object',
  rangeConfig: 'object',
  colorConfig: 'object',
  dateTimeConfig: 'object',
  multiSelectConfig: 'object',
  captchaConfig: 'object',
  passwordConfig: 'object',
  sliderInputConfig: 'object',
  richTextConfig: 'object',
  autoCompleteConfig: 'object',
  fileUploadConfig: 'object',
  sliderConfig: 'object',
};

/** Opciones comunes a los componentes que son un campo de formulario. */
const FIELD_SPEC: Spec = {
  type: 'string',
  name: 'nonEmptyString',
  id: 'nonEmptyString',
  label: 'string',
  help: 'string',
  required: 'boolean',
  messages: 'object',
  class: 'string',
  inputClass: 'string',
  showIf: 'string',
  hideIf: 'string',
  alwaysDisabled: 'boolean',
  asyncValidator: 'object',
  validators: 'array',
};

/** La subida de un archivo: lo que tienen en común `fileUploadConfig` y el componente `file`. */
const UPLOAD_SPEC: Spec = {
  accept: 'string',
  multiple: 'boolean',
  maxCount: { kind: 'integer', min: 1 },
  uploadUrl: 'nonEmptyString',
  method: { kind: 'string', enum: ['POST', 'PUT', 'PATCH'] },
  fieldName: 'nonEmptyString',
  bodyType: { kind: 'string', enum: ['multipart', 'binary'] },
  headers: { kind: 'object', orFunction: true },
  data: { kind: 'object', orFunction: true },
  resultPath: 'nonEmptyString',
  errorPath: 'nonEmptyString',
  upload: { kind: 'nonEmptyString', orFunction: true },
};

/** Componentes de `components`: campos permitidos y obligatorios. */
const COMPONENT_SPECS: Record<string, { spec: Spec; required: string[] }> = {
  text: {
    spec: { type: 'string', text: 'string', as: { kind: 'string', enum: TEXT_TAGS }, id: 'string', role: { kind: 'string', enum: ['alert', 'status'] }, class: 'string' },
    required: ['text'],
  },
  input: {
    spec: {
      ...FIELD_SPEC,
      inputType: { kind: 'string', enum: INPUT_TYPES },
      multiline: 'boolean',
      rows: { kind: 'integer', min: 1 },
      value: 'any',
      placeholder: 'string',
      autocomplete: 'string',
      minLength: { kind: 'integer', min: 0 },
      maxLength: { kind: 'integer', min: 0 },
      pattern: 'string',
      min: 'number',
      max: 'number',
      matches: 'nonEmptyString',
      keyFilter: 'string',
      inputMask: 'string',
      autoCompleteConfig: 'object',
    },
    required: ['name'],
  },
  select: {
    spec: { ...FIELD_SPEC, options: 'array', placeholder: 'string', value: 'any' },
    required: ['name', 'options'],
  },
  checkbox: { spec: { ...FIELD_SPEC, value: 'boolean' }, required: ['name'] },
  radio: {
    spec: { ...FIELD_SPEC, options: 'array', direction: { kind: 'string', enum: ['column', 'row'] }, value: 'any' },
    required: ['name', 'options'],
  },
  file: { spec: { ...FIELD_SPEC, ...UPLOAD_SPEC, maxSize: 'any', clearText: 'string', value: 'any' }, required: ['name'] },
  button: {
    spec: {
      type: 'string',
      text: 'string',
      id: 'nonEmptyString',
      action: 'nonEmptyString',
      variant: { kind: 'string', enum: ['primary', 'secondary'] },
      disabled: 'boolean',
      disableWhen: 'string',
      params: 'object',
      class: 'string',
    },
    required: ['text'],
  },
  link: {
    spec: {
      type: 'string',
      href: 'string',
      text: 'string',
      children: 'array',
      variant: { kind: 'string', enum: ['primary', 'secondary'] },
      newTab: 'boolean',
      class: 'string',
    },
    required: ['href'],
  },
  image: { spec: { type: 'string', src: 'string', alt: 'string', width: 'number', height: 'number', lazy: 'boolean', class: 'string' }, required: ['src', 'alt'] },
  piece: { spec: { type: 'string', name: 'nonEmptyString', options: 'object', props: 'object', action: 'nonEmptyString', class: 'string' }, required: ['name'] },
  container: {
    spec: {
      type: 'string',
      as: { kind: 'string', enum: CONTAINER_TAGS },
      children: 'array',
      direction: { kind: 'string', enum: ['column', 'row'] },
      id: 'string',
      class: 'string',
    },
    required: [],
  },
  html: { spec: { type: 'string', html: 'string', children: 'array' }, required: ['html'] },
  steps: {
    spec: {
      type: 'string',
      children: 'array',
      label: 'string',
      previousText: 'string',
      nextText: 'string',
      submitText: 'string',
      class: 'string',
    },
    required: ['children'],
  },
  step: { spec: { type: 'string', title: 'string', children: 'array', id: 'string', class: 'string' }, required: ['title', 'children'] },
  table: {
    spec: {
      type: 'string',
      columns: 'array',
      rows: 'array',
      actions: 'array',
      actionsLabel: 'string',
      caption: 'string',
      empty: 'string',
      locale: 'string',
      class: 'string',
    },
    required: ['columns', 'rows'],
  },
};

const TABLE_COLUMN_SPEC: Spec = {
  label: 'string',
  key: 'nonEmptyString',
  align: { kind: 'string', enum: ['left', 'center', 'right'] },
  format: { kind: 'string', enum: ['number', 'money', 'date', 'datetime'] },
  currency: 'nonEmptyString',
  cells: 'array',
};
const TABLE_ACTION_SPEC: Spec = {
  text: 'string',
  action: 'nonEmptyString',
  params: 'object',
  variant: { kind: 'string', enum: ['primary', 'secondary'] },
  class: 'string',
};

/** Config por tipo de control: campos permitidos. Los selectores se comprueban aparte. */
const CONFIG_SPECS: Record<string, { spec: Spec; required?: string[] }> = {
  asyncValidator: {
    spec: {
      endpoint: 'string',
      method: { kind: 'string', enum: ['GET', 'POST', 'PUT', 'DELETE'] },
      debounceTime: { kind: 'number', min: 0 },
      errorKey: 'string',
      message: 'string',
    },
    required: ['endpoint', 'method', 'errorKey', 'message'],
  },
  toggleConfig: { spec: { checkedClass: 'string', uncheckedClass: 'string', trueValue: 'any', falseValue: 'any' } },
  rangeConfig: { spec: { displaySelector: 'nonEmptyString', displayFormat: 'string', step: 'number' } },
  colorConfig: { spec: { previewSelector: 'nonEmptyString', defaultColor: 'string' } },
  dateTimeConfig: {
    spec: {
      format: 'string',
      pickerType: { kind: 'string', enum: ['native', 'flatpickr', 'bootstrap'] },
      showTime: 'boolean',
      minDate: 'string',
      maxDate: 'string',
    },
  },
  multiSelectConfig: {
    spec: { separator: 'string', maxSelections: { kind: 'integer', min: 1 }, displaySelector: 'nonEmptyString' },
  },
  captchaConfig: {
    spec: {
      siteKey: 'string',
      theme: { kind: 'string', enum: ['light', 'dark'] },
      size: { kind: 'string', enum: ['normal', 'compact'] },
    },
    required: ['siteKey'],
  },
  passwordConfig: { spec: { strengthMeter: 'boolean', toggleVisibility: 'boolean' } },
  sliderInputConfig: { spec: { min: 'number', max: 'number', step: 'number', showValue: 'boolean' } },
  richTextConfig: {
    spec: {
      editorType: { kind: 'string', enum: ['quill', 'tinymce', 'ckeditor'] },
      toolbar: 'any',
      height: { kind: 'number', min: 0 },
    },
  },
  autoCompleteConfig: {
    spec: {
      source: { kind: 'array', orFunction: true },
      sourceUrl: 'nonEmptyString',
      queryParam: 'nonEmptyString',
      minChars: { kind: 'integer', min: 0 },
      debounceTime: { kind: 'number', min: 0 },
    },
  },
  fileUploadConfig: {
    spec: {
      ...UPLOAD_SPEC,
      maxSize: { kind: 'number', min: 0 },
      progressSelector: 'nonEmptyString',
      fileListSelector: 'nonEmptyString',
      clearSelector: 'nonEmptyString',
    },
  },
  sliderConfig: {
    spec: {
      min: 'number',
      max: 'number',
      step: 'number',
      orientation: { kind: 'string', enum: ['horizontal', 'vertical'] },
    },
  },
};

/** Campos de cada config que son selectores CSS y deben existir en el HTML. */
const CONFIG_SELECTOR_FIELDS: Record<string, string[]> = {
  rangeConfig: ['displaySelector'],
  colorConfig: ['previewSelector'],
  multiSelectConfig: ['displaySelector'],
  fileUploadConfig: ['progressSelector', 'fileListSelector', 'clearSelector'],
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

/** Un documento HTML ya interpretado, o `null` si no hay DOMParser (fuera del navegador). */
type ParsedHtml = Document | null;

interface SectionContext {
  path: string;
  doc: ParsedHtml;
  formId: string;
  /** Nombres de control del formulario de esta sección (y de otras con el mismo formId). */
  controls: Set<string>;
}

/**
 * Valida el JSON de pantalla. Acepta el valor ya parseado: un arreglo de
 * secciones o una descripción (`{ title, data, components }`). Devuelve `[]` si no hay nada que avisar.
 */
export function validateSchema(json: unknown): SchemaIssue[] {
  const issues: SchemaIssue[] = [];
  const add = (path: string, message: string, code: SchemaIssueCode, severity: SchemaIssueSeverity = 'error') =>
    issues.push({ path, message, code, severity });

  if (isObject(json) && Object.keys(json).some((name) => name in DESCRIPTION_SPEC)) return validateDescription(json, issues, add);
  if (!Array.isArray(json)) {
    add('', 'El contenido debe ser un arreglo de secciones.', 'not-array');
    return issues;
  }

  // Controles por formId, para resolver matchControl y los botones aunque el formulario se reparta en varias secciones.
  const controlsByForm = new Map<string, Set<string>>();
  // Con `components`, el HTML y los mapeos son los que generan los componentes.
  const expanded = json.map((section, index) => {
    if (!isObject(section)) return null;
    const onError = (message: string) => add(`[${index}].components`, message, 'template-error');
    return expandComponents(section as any, onError) as Record<string, unknown>;
  });
  expanded.forEach((section) => {
    if (!section) return;
    const formId = formIdOf(section);
    if (!Array.isArray(section['formMappings'])) return;
    const set = controlsByForm.get(formId) ?? new Set<string>();
    (section['formMappings'] as unknown[]).forEach((mapping) => {
      if (isObject(mapping) && typeof mapping['controlName'] === 'string') set.add(mapping['controlName']);
    });
    controlsByForm.set(formId, set);
  });

  const seenIds = new Map<string, number>();
  const seenControls = new Map<string, string>(); // `${formId}\u0000${controlName}` -> ruta del primero

  json.forEach((section, index) => {
    const path = `[${index}]`;
    if (!isObject(section)) {
      add(path, 'La sección debe ser un objeto.', 'not-object');
      return;
    }

    checkFields(section, SECTION_SPEC, path, ['id_DocumentHTMLCSS', 'renderType'], add);
    if (section['components'] === undefined && section['htmlComponent'] === undefined) {
      add(`${path}.htmlComponent`, 'Falta el contenido: "components" o "htmlComponent".', 'missing-field');
    }
    if (section['components'] !== undefined && section['htmlComponent'] !== undefined) {
      add(
        `${path}.htmlComponent`,
        'Se ignora porque la sección tiene "components". Para mezclar HTML usa un componente "html".',
        'unknown-field',
        'warning',
      );
    }

    const id = section['id_DocumentHTMLCSS'];
    if (typeof id === 'string' && id.trim()) {
      const first = seenIds.get(id.trim());
      if (first !== undefined) {
        add(
          `${path}.id_DocumentHTMLCSS`,
          `El id "${id}" está repetido (ya lo usa la sección [${first}]); el widget ignora esta sección.`,
          'duplicate-id',
        );
      } else {
        seenIds.set(id.trim(), index);
      }
    }

    const formId = formIdOf(section);
    const html = expanded[index]?.['htmlComponent'];
    const ctx: SectionContext = {
      path,
      doc: typeof html === 'string' ? parseHtml(html) : null,
      formId,
      controls: controlsByForm.get(formId) ?? new Set<string>(),
    };

    if (Array.isArray(section['components'])) {
      checkId(section['formId'], 'form', `${path}.formId`, add, 'warning');
      validateComponents(section['components'], `${path}.components`, ctx, seenControls, add);
    }
    if (Array.isArray(section['formMappings'])) {
      (section['formMappings'] as unknown[]).forEach((mapping, i) => {
        validateMapping(mapping, `${path}.formMappings[${i}]`, ctx, seenControls, add);
      });
    }
    if (Array.isArray(section['buttonConfigs'])) {
      (section['buttonConfigs'] as unknown[]).forEach((button, i) =>
        validateButton(button, `${path}.buttonConfigs[${i}]`, ctx, add),
      );
    }
    if (Array.isArray(section['dataBindings'])) {
      (section['dataBindings'] as unknown[]).forEach((binding, i) =>
        validateDataBinding(binding, `${path}.dataBindings[${i}]`, ctx, add),
      );
    }
    if (Array.isArray(section['tableBindings'])) {
      (section['tableBindings'] as unknown[]).forEach((binding, i) =>
        validateTableBinding(binding, `${path}.tableBindings[${i}]`, ctx, add),
      );
    }
  });

  return issues;
}

function validateDescription(json: Record<string, unknown>, issues: SchemaIssue[], add: Add): SchemaIssue[] {
  checkFields(json, DESCRIPTION_SPEC, '', [], (path, ...rest) => add(path.slice(1), ...rest));
  if (issues.some(({ severity }) => severity === 'error')) return issues;
  try {
    const described = describedScreen(json);
    if (Array.isArray(json['sections'])) return [...issues, ...validateSchema(json['sections']).map((issue) => ({ ...issue, path: `sections${issue.path}` }))];
    // De la URL aún no se sabe nada.
    const onError = (message: string) => message.startsWith('"{{ route.') || add('', message, 'template-error');
    const section = screen(described, { route: {}, ...described.data }, onError);
    return [...issues, ...validateSchema([section]).map((issue) => ({ ...issue, path: issue.path.replace(/^\[0\]\.?/, '') }))];
  } catch (error) {
    add('', (error as Error).message, 'invalid-value');
    return issues;
  }
}

/** Una línea legible por problema: `[2].formMappings[0].domSelector: mensaje`. */
export function formatSchemaIssue(issue: SchemaIssue): string {
  return issue.path ? `${issue.path}: ${issue.message}` : issue.message;
}

// ---------------------------------------------------------------------------
// Partes
// ---------------------------------------------------------------------------

type Add = (path: string, message: string, code: SchemaIssueCode, severity?: SchemaIssueSeverity) => void;

function formIdOf(section: Record<string, unknown>): string {
  if (typeof section['formId'] === 'string' && section['formId']) return section['formId'];
  return typeof section['id_DocumentHTMLCSS'] === 'string' ? section['id_DocumentHTMLCSS'] : '';
}

function validateMapping(
  mapping: unknown,
  path: string,
  ctx: SectionContext,
  seenControls: Map<string, string>,
  add: Add,
): void {
  if (!isObject(mapping)) {
    add(path, 'El mapeo debe ser un objeto.', 'not-object');
    return;
  }
  checkFields(mapping, MAPPING_SPEC, path, ['controlName', 'domSelector'], add);

  checkUniqueControl(mapping['controlName'], path, 'controlName', ctx, seenControls, add);

  checkSelector(mapping['domSelector'], `${path}.domSelector`, ctx, add, 'error');
  if (typeof mapping['errorDisplaySelector'] === 'string') {
    checkSelector(mapping['errorDisplaySelector'], `${path}.errorDisplaySelector`, ctx, add, 'error');
  }

  if (Array.isArray(mapping['validatorConfig'])) {
    (mapping['validatorConfig'] as unknown[]).forEach((validator, i) =>
      validateValidator(validator, `${path}.validatorConfig[${i}]`, ctx, add),
    );
  }

  validateConfigs(mapping, path, ctx, add);
}

/** Un `id` que el saneado quitaría no se pone. */
function checkId(id: unknown, tag: string, path: string, add: Add, severity?: SchemaIssueSeverity): void {
  if (typeof id !== 'string' || !id) return;
  if (/\s/.test(id)) add(path, 'El id no puede tener espacios: se usa otro.', 'invalid-value', severity);
  else if (typeof document !== 'undefined' && !isSafeName(id, tag)) {
    add(path, `El id "${id}" taparía una propiedad del formulario o de la página: no se pone. Usa otro.`, 'invalid-value', severity);
  }
}

function checkUniqueControl(
  name: unknown,
  path: string,
  field: string,
  ctx: SectionContext,
  seenControls: Map<string, string>,
  add: Add,
): void {
  if (typeof name !== 'string' || !name) return;
  const key = `${ctx.formId}\u0000${name}`;
  const first = seenControls.get(key);
  if (first) {
    add(
      `${path}.${field}`,
      `El control "${name}" ya está definido en ${first}; los dos mapeos se pisarían.`,
      'duplicate-control',
    );
  } else {
    seenControls.set(key, path);
  }
}

function validateComponents(
  components: unknown[],
  path: string,
  ctx: SectionContext,
  seenControls: Map<string, string>,
  add: Add,
): void {
  components.forEach((component, i) => validateComponent(component, `${path}[${i}]`, ctx, seenControls, add));
}

function validateComponent(
  component: unknown,
  path: string,
  ctx: SectionContext,
  seenControls: Map<string, string>,
  add: Add,
): void {
  if (!isObject(component)) {
    add(path, 'El componente debe ser un objeto.', 'not-object');
    return;
  }
  const type = component['type'];
  const custom = definitionOf(component);
  const definition = custom
    ? customSpec(custom)
    : typeof type === 'string' && Object.hasOwn(COMPONENT_SPECS, type)
      ? COMPONENT_SPECS[type]
      : null;
  if (!definition) {
    add(
      `${path}.type`,
      type === undefined
        ? 'Falta el campo obligatorio "type".'
        : String(type).includes('-')
          ? `El componente "${String(type)}" no está registrado; no se pinta. ${howToAllow(String(type))} antes de cargar la pantalla.`
          : `Componente desconocido "${String(type)}"; no se pinta. Los válidos son: ${Object.keys(COMPONENT_SPECS).join(', ')}.`,
      type === undefined ? 'missing-field' : 'invalid-value',
    );
    return;
  }
  checkFields(component, definition.spec, path, definition.required, add);

  if (Array.isArray(component['children'])) {
    validateComponents(component['children'], `${path}.children`, ctx, seenControls, add);
  }
  for (const [name, spec] of Object.entries(custom ? definition.spec : {})) {
    const list = component[name];
    const kind = typeof spec === 'string' ? spec : spec.kind;
    if (!Array.isArray(list)) continue;
    if (kind === 'content') validateComponents(list, `${path}.${name}`, ctx, seenControls, add);
    if (kind !== 'items') continue;
    list.forEach((item, i) => {
      const at = `${path}.${name}[${i}]`;
      if (!isObject(item)) return add(at, 'Debe ser un objeto.', 'not-object');
      checkFields(item, { ...Object.fromEntries(Object.keys(item).map((key) => [key, 'any' as const])), icon: 'icon', children: 'array' }, at, [], add);
      if (Array.isArray(item['children'])) validateComponents(item['children'], `${at}.children`, ctx, seenControls, add);
    });
  }
  if (type === 'button') {
    checkId(component['id'], 'button', `${path}.id`, add);
    checkDisableWhen(component['disableWhen'], `${path}.disableWhen`, ctx, add);
    return;
  }
  if (type === 'link' && (component['text'] === undefined) === (component['children'] === undefined)) {
    const isEmpty = component['text'] === undefined;
    add(`${path}.text`, isEmpty ? 'Falta "text", o "children".' : 'Lleva "text" o "children": deja solo uno.', isEmpty ? 'missing-field' : 'invalid-value');
  }
  if (type === 'table') {
    validateTable(component, path, ctx, seenControls, add);
    return;
  }
  if (type === 'steps' && ctx.doc && ctx.doc.querySelectorAll('[data-dynamic-stepper]').length > 1) {
    add(path, 'Solo puede haber un formulario por pasos en cada sección; se usa el primero.', 'invalid-value');
  }
  if (['text', 'html', 'container', 'steps', 'step', 'link', 'image', 'piece'].includes(type as string) || (custom && !custom.field)) return;

  // De aquí en adelante, campos de formulario.
  checkId(component['id'], type === 'radio' ? 'div' : 'input', `${path}.id`, add);
  const name = component['name'];
  if (typeof name === 'string' && /[.\s]/.test(name)) {
    add(`${path}.name`, 'El nombre no puede tener puntos ni espacios.', 'invalid-value');
  }
  checkUniqueControl(name, path, 'name', ctx, seenControls, add);
  validateConfigs(component, path, ctx, add);

  if (isObject(component['messages'])) {
    const rule: FieldSpec = 'string';
    checkFields(
      component['messages'],
      { required: rule, email: rule, minLength: rule, maxLength: rule, pattern: rule, min: rule, max: rule, matches: rule },
      `${path}.messages`,
      [],
      add,
    );
  }
  if (Array.isArray(component['validators'])) {
    (component['validators'] as unknown[]).forEach((item, i) => {
      const itemPath = `${path}.validators[${i}]`;
      if (typeof item === 'string') validateValidator({ type: item, message: '' }, itemPath, ctx, add);
      else validateValidator(isObject(item) ? { message: '', ...item } : item, itemPath, ctx, add);
    });
  }
  // Las demás opciones son de los campos del motor; un componente propio les da el uso que quiera.
  if (custom) return;
  if (type === 'file') {
    checkUploader(component['upload'], `${path}.upload`, add);
    if (component['maxSize'] !== undefined && bytesOf(component['maxSize']) === undefined) {
      add(`${path}.maxSize`, 'Debe ser un número de bytes o un texto como "500KB" o "5MB".', 'invalid-value');
    }
  }
  if (typeof component['pattern'] === 'string') {
    try {
      new RegExp(component['pattern']);
    } catch {
      add(`${path}.pattern`, `"${component['pattern']}" no es una expresión regular válida.`, 'invalid-value');
    }
  }
  if (component['inputType'] !== 'number') {
    for (const field of ['min', 'max'].filter((f) => type === 'input' && component[f] !== undefined)) {
      add(`${path}.${field}`, 'Solo se aplica con inputType "number".', 'invalid-value', 'warning');
    }
  }
  const matches = component['matches'];
  if (typeof matches === 'string' && matches && !ctx.controls.has(matches)) {
    add(`${path}.matches`, `El control "${matches}" no existe en el formulario "${ctx.formId}".`, 'control-not-found');
  }
  if (Array.isArray(component['options'])) {
    (component['options'] as unknown[]).forEach((option, i) => {
      if (typeof option === 'string') return;
      if (!isObject(option)) {
        add(`${path}.options[${i}]`, 'La opción debe ser un texto o un objeto { value, label }.', 'invalid-type');
        return;
      }
      checkFields(option, { value: 'any', label: 'string' }, `${path}.options[${i}]`, ['value', 'label'], add);
    });
  }
}

const nameInCode = (name: string): string => name.replace(/(?:^|-)(\w)/g, (_, letter) => letter.toUpperCase());

/** Los de `@uxdriven/ui` ya están hechos: solo falta permitirlos. */
function howToAllow(type: string): string {
  if (!type.startsWith('ui-')) return 'Regístralo con UXDriven.component';
  const name = nameInCode(type.slice(3));
  return `Es de @uxdriven/ui: permítelo con UXDriven.use(${name}), con import { ${name} } from '@uxdriven/ui',`;
}

function validateTable(table: Record<string, unknown>, path: string, ctx: SectionContext, seenControls: Map<string, string>, add: Add): void {
  const each = (name: string, check: (item: Record<string, unknown>, itemPath: string) => void) => {
    if (!Array.isArray(table[name])) return;
    (table[name] as unknown[]).forEach((item, i) => {
      if (isObject(item)) check(item, `${path}.${name}[${i}]`);
      else add(`${path}.${name}[${i}]`, 'Debe ser un objeto.', 'not-object');
    });
  };
  each('rows', () => undefined);
  each('actions', (action, itemPath) => checkFields(action, TABLE_ACTION_SPEC, itemPath, ['text', 'action'], add));
  each('columns', (column, itemPath) => {
    checkFields(column, TABLE_COLUMN_SPEC, itemPath, ['label'], add);
    if (column['key'] === undefined && column['cells'] === undefined) {
      add(`${itemPath}.key`, 'Falta el campo obligatorio "key".', 'missing-field');
    }
    if (column['format'] === 'money' && column['currency'] === undefined) {
      add(`${itemPath}.currency`, 'Falta la moneda ("MXN", "EUR"...): se muestra el número sin ella.', 'missing-field', 'warning');
    }
    if (!Array.isArray(column['cells'])) return;
    (column['cells'] as unknown[]).forEach((cell, row) => {
      if (Array.isArray(cell)) validateComponents(cell, `${itemPath}.cells[${row}]`, ctx, seenControls, add);
      else add(`${itemPath}.cells[${row}]`, 'Debe ser un arreglo de componentes.', 'invalid-type');
    });
  });
}

function checkUploader(upload: unknown, path: string, add: Add): void {
  if (typeof upload !== 'string' || !upload.trim() || customUploader(upload)) return;
  add(path, `La subida "${upload}" no está registrada. Regístrala con UXDriven.uploader antes de cargar la pantalla.`, 'invalid-value');
}

/** Lo que acepta un componente registrado por la página, según sus `props`. */
function customSpec(definition: ComponentDefinition): { spec: Spec; required: string[] } {
  const props = Object.entries(definition.props ?? {});
  const declared: Spec = Object.fromEntries(props.map(([name, prop]) => [name, typeof prop === 'string' ? prop : { kind: prop.type, enum: prop.values }]));
  return {
    spec: { ...(definition.field ? { ...FIELD_SPEC, value: 'any' } : {}), type: 'string', children: 'array', [DEFINITION]: 'any', ...declared },
    required: [
      ...(definition.field ? ['name'] : []),
      ...props.filter(([, prop]) => typeof prop === 'object' && prop.required).map(([name]) => name),
    ],
  };
}

/** Las opciones de un campo que son un objeto (`asyncValidator`, `autoCompleteConfig`...). */
function validateConfigs(mapping: Record<string, unknown>, path: string, ctx: SectionContext, add: Add): void {
  for (const name of Object.keys(CONFIG_SPECS)) {
    const config = mapping[name];
    if (config === undefined || !isObject(config)) continue;
    const { spec, required } = CONFIG_SPECS[name];
    checkFields(config, spec, `${path}.${name}`, required ?? [], add);
    for (const field of CONFIG_SELECTOR_FIELDS[name] ?? []) {
      if (typeof config[field] === 'string') {
        checkSelector(config[field], `${path}.${name}.${field}`, ctx, add, 'warning');
      }
    }
  }

  if (isObject(mapping['fileUploadConfig'])) checkUploader(mapping['fileUploadConfig']['upload'], `${path}.fileUploadConfig.upload`, add);

  const auto = mapping['autoCompleteConfig'];
  if (isObject(auto) && Array.isArray(auto['source'])) {
    (auto['source'] as unknown[]).forEach((item, i) => {
      if (typeof item !== 'string') {
        add(`${path}.autoCompleteConfig.source[${i}]`, 'Cada sugerencia debe ser un texto.', 'invalid-type');
      }
    });
  }
  if (isObject(auto) && auto['source'] === undefined && auto['sourceUrl'] === undefined) {
    add(
      `${path}.autoCompleteConfig`,
      'Falta source (lista fija) o sourceUrl (endpoint): sin ninguno no hay sugerencias.',
      'missing-field',
      'warning',
    );
  }
}

function validateValidator(validator: unknown, path: string, ctx: SectionContext, add: Add): void {
  if (!isObject(validator)) {
    add(path, 'El validador debe ser un objeto.', 'not-object');
    return;
  }
  checkFields(validator, { type: 'nonEmptyString', value: 'any', message: 'string' }, path, ['type', 'message'], add);

  const type = validator['type'];
  if (typeof type !== 'string' || !type) return;
  const normalized = type.toLowerCase();
  if (customValidator(type)) return;
  if (!VALIDATOR_TYPES.includes(normalized)) {
    add(
      `${path}.type`,
      `Tipo de validador desconocido "${type}". Los válidos son: required, requiredTrue, email, minLength, maxLength, pattern, min, max, matchValue, matchControl, o los registrados con UXDriven.validator.`,
      'invalid-value',
    );
    return;
  }
  if (!VALIDATORS_WITH_VALUE.includes(normalized)) return;

  const value = validator['value'];
  if (value === undefined || value === null) {
    add(`${path}.value`, `El validador "${type}" necesita un "value".`, 'missing-field');
    return;
  }
  if (['minlength', 'maxlength', 'min', 'max'].includes(normalized) && (typeof value !== 'number' || !isFinite(value))) {
    add(`${path}.value`, `El "value" de "${type}" debe ser un número.`, 'invalid-type');
  } else if (normalized === 'pattern') {
    if (typeof value !== 'string') {
      add(`${path}.value`, 'El "value" de "pattern" debe ser una expresión regular escrita como texto.', 'invalid-type');
    } else {
      try {
        new RegExp(value);
      } catch {
        add(`${path}.value`, `La expresión regular "${value}" no es válida.`, 'invalid-value');
      }
    }
  } else if (normalized === 'matchcontrol') {
    if (typeof value !== 'string') {
      add(`${path}.value`, 'El "value" de "matchControl" debe ser el controlName del otro campo.', 'invalid-type');
    } else if (!ctx.controls.has(value)) {
      add(
        `${path}.value`,
        `matchControl apunta al control "${value}", que no existe en el formulario "${ctx.formId}".`,
        'control-not-found',
      );
    }
  }
}

function validateButton(button: unknown, path: string, ctx: SectionContext, add: Add): void {
  if (!isObject(button)) {
    add(path, 'El botón debe ser un objeto.', 'not-object');
    return;
  }
  checkFields(button, { selector: 'nonEmptyString', disableWhen: 'string' }, path, ['selector'], add);
  checkSelector(button['selector'], `${path}.selector`, ctx, add, 'warning');

  checkDisableWhen(button['disableWhen'], `${path}.disableWhen`, ctx, add);
}

function checkDisableWhen(when: unknown, path: string, ctx: SectionContext, add: Add): void {
  if (typeof when !== 'string' || !when) return;
  const [rawCondition, rawNames] = when.split(':');
  const condition = rawCondition.trim();
  if (rawNames === undefined) {
    if (!FLAT_CONDITIONS.includes(condition)) {
      add(path, `Condición desconocida "${when}".`, 'invalid-value');
    }
    return;
  }
  if (!CONTROL_CONDITIONS.includes(condition)) {
    add(path, `Condición de control desconocida "${condition}".`, 'invalid-value');
    return;
  }
  const names = rawNames.split(',').map((name) => name.trim());
  if (names.some((name) => !name)) {
    add(path, `"${condition}" necesita al menos un nombre de control.`, 'missing-field');
    return;
  }
  if (condition === 'controlsDoNotMatch' && names.length < 2) {
    add(path, '"controlsDoNotMatch" necesita dos controles.', 'missing-field');
  }
  names
    .filter((name) => !ctx.controls.has(name))
    .forEach((name) =>
      add(path, `El control "${name}" no existe en el formulario "${ctx.formId}".`, 'control-not-found'),
    );
}

function validateDataBinding(binding: unknown, path: string, ctx: SectionContext, add: Add): void {
  if (!isObject(binding)) {
    add(path, 'El binding debe ser un objeto.', 'not-object');
    return;
  }
  checkFields(binding, { selector: 'nonEmptyString', value: 'any' }, path, ['selector'], add);
  const value = binding['value'];
  if (value !== undefined && value !== null && !['string', 'number', 'boolean'].includes(typeof value)) {
    add(`${path}.value`, 'El valor debe ser texto, número, booleano o null.', 'invalid-type');
  }
  checkSelector(binding['selector'], `${path}.selector`, ctx, add, 'warning');
}

function validateTableBinding(binding: unknown, path: string, ctx: SectionContext, add: Add): void {
  if (!isObject(binding)) {
    add(path, 'El binding de tabla debe ser un objeto.', 'not-object');
    return;
  }
  checkFields(
    binding,
    { tableSelector: 'nonEmptyString', columns: 'array', data: 'array', actions: 'array' },
    path,
    ['tableSelector', 'columns', 'data'],
    add,
  );
  checkSelector(binding['tableSelector'], `${path}.tableSelector`, ctx, add, 'warning');
  if (Array.isArray(binding['columns'])) {
    (binding['columns'] as unknown[]).forEach((column, i) => {
      const p = `${path}.columns[${i}]`;
      if (!isObject(column)) return add(p, 'La columna debe ser un objeto.', 'not-object');
      checkFields(column, { key: 'string', header: 'string', isHtml: 'boolean' }, p, ['key', 'header'], add);
    });
  }
  if (Array.isArray(binding['actions'])) {
    (binding['actions'] as unknown[]).forEach((action, i) => {
      const p = `${path}.actions[${i}]`;
      if (!isObject(action)) return add(p, 'La acción debe ser un objeto.', 'not-object');
      checkFields(action, { label: 'string', action: 'string', cssClass: 'string' }, p, ['label', 'action'], add);
    });
  }
}

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------

function parseHtml(html: string): ParsedHtml {
  if (typeof DOMParser === 'undefined') return null;
  try {
    return new DOMParser().parseFromString(html, 'text/html');
  } catch {
    return null;
  }
}

/** Comprueba que el selector sea válido y encuentre algo en el HTML de la sección. */
function checkSelector(
  selector: unknown,
  path: string,
  ctx: SectionContext,
  add: Add,
  severity: SchemaIssueSeverity,
): void {
  if (typeof selector !== 'string' || !selector.trim() || !ctx.doc) return;
  try {
    if (!ctx.doc.querySelector(selector)) {
      add(
        path,
        `El selector "${selector}" no encuentra ningún elemento en el htmlComponent de la sección.`,
        'selector-not-found',
        severity,
      );
    }
  } catch {
    add(path, `El selector "${selector}" no es un selector CSS válido.`, 'selector-invalid');
  }
}

/** Tipos, obligatorios, valores permitidos y campos desconocidos de un objeto. */
function checkFields(
  obj: Record<string, unknown>,
  spec: Spec,
  path: string,
  required: string[],
  add: Add,
): void {
  for (const name of required) {
    if (obj[name] === undefined) add(`${path}.${name}`, `Falta el campo obligatorio "${name}".`, 'missing-field');
  }
  for (const key of Object.keys(obj)) {
    const fieldPath = `${path}.${key}`;
    const field = spec[key];
    if (field === undefined) {
      add(fieldPath, `Campo desconocido "${key}"; el widget lo ignora.`, 'unknown-field', 'warning');
      continue;
    }
    const { kind, enum: allowed, min, nullable, orFunction } = typeof field === 'string' ? { kind: field } as Exclude<FieldSpec, string> : field;
    const value = obj[key];
    if (value === undefined || (value === null && nullable) || (orFunction && typeof value === 'function')) continue;

    const bad = (expected: string) =>
      add(fieldPath, `Debe ser ${expected}.`, 'invalid-type');

    switch (kind) {
      case 'string':
      case 'nonEmptyString':
        if (typeof value !== 'string') bad('un texto');
        else if (kind === 'nonEmptyString' && !value.trim()) add(fieldPath, 'No puede estar vacío.', 'invalid-value');
        else if (allowed && !allowed.includes(value)) {
          add(fieldPath, `Valor no permitido "${value}". Opciones: ${allowed.join(', ')}.`, 'invalid-value');
        }
        break;
      case 'number':
      case 'integer':
        if (typeof value !== 'number' || !isFinite(value) || (kind === 'integer' && !Number.isInteger(value))) {
          bad(kind === 'integer' ? 'un número entero' : 'un número');
        } else if (min !== undefined && value < min) {
          add(fieldPath, `Debe ser como mínimo ${min}.`, 'invalid-value');
        }
        break;
      case 'boolean':
        if (typeof value !== 'boolean') bad('verdadero o falso');
        break;
      case 'object':
        if (!isObject(value)) bad('un objeto');
        break;
      case 'css':
        if (![value].flat().every((css) => typeof css === 'string')) bad('un texto con CSS, o una lista de textos');
        break;
      case 'icon':
        if (typeof value === 'string' && !customIcon(value)) {
          const name = `${nameInCode(value)}Icon`;
          add(fieldPath, `El icono "${value}" no se pinta: permítelo con UXDriven.use(${name}), con import { ${name} } from '@uxdriven/ui/icons'.`, 'invalid-value');
        } else if (value && !['string', 'object'].includes(typeof value)) bad('un icono, o su nombre');
        break;
      case 'content':
      case 'items':
      case 'array':
        if (!Array.isArray(value)) bad('un arreglo');
        break;
    }
  }
}
