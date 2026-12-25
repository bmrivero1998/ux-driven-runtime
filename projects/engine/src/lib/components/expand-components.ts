import {
  ButtonComponent,
  CheckboxComponent,
  CustomComponent,
  FieldRule,
  FileComponent,
  ImageComponent,
  InputComponent,
  LinkComponent,
  PieceComponent,
  RadioComponent,
  SelectComponent,
  StepComponent,
  StepsComponent,
  TableComponent,
  UIComponent,
} from '../models/component.model';
import {
  ComponentDefinition,
  SLOT,
  DEFINITION,
  customIcon,
  definitionOf,
  escapeHtml as escape,
  isSubmitAction,
  isComponent,
  isMade,
  itemsOf,
  made,
  toComponents,
} from '../extensions/registry';
import { STEPPER_NEXT_ACTION, STEPPER_PREVIOUS_ACTION } from '../forms/stepper/form-stepper';
import { ButtonConfig, FileUploadConfig, FormFieldMapping } from '../models/form-field-mapping.model';
import { text } from '../i18n/i18n';
import { isSafeName } from '../dom/safe-names';
import { valueAt } from '../util/value-at';
import { jsonOf, warnMissingHtml } from '../authoring/template-holes';
import { formatterFor } from './format-value';

/**
 * Si el HTML ya trae su `<form>`, se usa ese. Lo pone un archivo de pantalla: un símbolo no puede venir en un JSON.
 * `split`: alguna vez tuvo un `<form @submit>`. Como puede volver, ya no se la rodea con otro.
 */
export const OWN_FORM = Symbol('own-form');

/** Lo que se necesita de una sección para convertir sus componentes. */
interface ComponentSection {
  id_DocumentHTMLCSS: string;
  formId?: string;
  components?: UIComponent[];
  htmlComponent?: string;
  cssComponent?: string;
  formMappings?: FormFieldMapping[];
  [OWN_FORM]?: { split?: boolean };
  buttonConfigs?: ButtonConfig[];
}

interface Context {
  /** Prefijo de los ids: evita que dos secciones con un campo del mismo nombre choquen. */
  prefix: string;
  mappings: FormFieldMapping[];
  buttons: ButtonConfig[];
  buttonCount: number;
  stepCount: number;
  tableCount: number;
  /** CSS de los componentes propios usados, una vez cada trozo. */
  css: Map<string, string>;
  /** Cuántos componentes propios hay abiertos: corta los que se incluyen a sí mismos. */
  depth: number;
  onError: (message: string) => void;
}

type BuiltInField = InputComponent | SelectComponent | CheckboxComponent | RadioComponent | FileComponent;
/** Un componente propio con `field: true`: tiene las opciones comunes de un campo. */
type CustomField = Omit<CheckboxComponent, 'type' | 'value'> & { type: 'custom'; value?: unknown; control: string };
type Field = BuiltInField | CustomField;

const MAX_DEPTH = 30;

export const INPUT_TYPES = [
  'text', 'email', 'password', 'number', 'tel', 'url', 'search', 'date', 'time', 'datetime-local',
];
export const TEXT_TAGS = ['p', 'span', 'small', 'strong', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'];
export const CONTAINER_TAGS = ['div', 'section', 'article', 'header', 'footer', 'nav', 'main', 'aside', 'ul', 'ol', 'li'];

/** Opciones de un campo que se copian tal cual a su `formMapping`. */
const MAPPING_OPTIONS = [
  'showIf', 'hideIf', 'alwaysDisabled', 'asyncValidator', 'keyFilter', 'inputMask', 'autoCompleteConfig',
] as const;

/** Opciones de un campo de archivo que se copian tal cual a su `fileUploadConfig`. */
const FILE_OPTIONS = [
  'accept', 'multiple', 'maxCount', 'uploadUrl', 'method', 'fieldName', 'bodyType', 'headers', 'data', 'resultPath', 'errorPath', 'upload',
] as const;

/**
 * Convierte los `components` de una sección en lo que el motor ya sabe pintar:
 * `htmlComponent`, `formMappings` y `buttonConfigs`. Así heredan todo lo demás
 * (saneado, validación, condiciones, actualización parcial).
 *
 * Es una función pura. Si la sección no declara `components`, se devuelve la
 * misma. Un componente mal formado o desconocido se omite sin lanzar un error:
 * de avisar se encarga `validateSchema`. `onError` recibe los fallos de las
 * plantillas propias.
 */
export function expandComponents<T extends ComponentSection>(
  section: T,
  onError: (message: string) => void = (message) => console.error(message),
): T {
  if (!Array.isArray(section.components)) return section;

  const context: Context = {
    prefix: toId(section.id_DocumentHTMLCSS),
    mappings: [],
    buttons: [],
    buttonCount: 0,
    stepCount: 0,
    tableCount: 0,
    css: new Map(),
    depth: 0,
    onError,
  };
  const content = renderAll(section.components, context);
  const formMappings = [...context.mappings, ...listOf(section.formMappings)];
  const buttonConfigs = [...context.buttons, ...listOf(section.buttonConfigs)];
  // Lo que es una plantilla de principio a fin ya decide cómo se reparte. Una lista de componentes, no.
  const root = { class: section.components.length === 1 && isTemplate(section.components[0] ?? {}) ? 'ux-content' : 'ux-container' };
  // El que se declara es también el `id` del <form>, salvo que la plantilla ya lo use para otra cosa.
  const ownId = section.formId && !content.includes(` id="${escape(section.formId)}"`) ? usableId(section.formId, 'form') : undefined;
  const own = section[OWN_FORM];
  // El navegador no admite un <form> dentro de otro.
  const split = own?.split || hasForm(content, 'form[\\@submit], form[data-dynamic-submit]', /(@|dynamic-)submit/i);
  if (own) own.split = split;
  // Un <form> hace que Enter envíe y que el navegador ofrezca autorrellenar.
  const htmlComponent =
    (Array.isArray(section.formMappings) || formMappings.length > 0) && !split && !(own && hasForm(content))
      ? `<form${attributes({ id: ownId, ...root, 'data-dynamic-form': section.formId || section.id_DocumentHTMLCSS })}>${content}</form>`
      : `<div${attributes(root)}>${content}</div>`;

  return {
    ...section,
    htmlComponent,
    // El de la sección va después: puede ajustar el de los componentes.
    ...(context.css.size > 0 ? { cssComponent: [...context.css.values(), section.cssComponent ?? ''].join('\n') } : {}),
    ...(formMappings.length > 0 ? { formMappings } : {}),
    ...(buttonConfigs.length > 0 ? { buttonConfigs } : {}),
  };
}

function hasForm(html: string, selector = 'form', hint = /<form[\s>]/i): boolean {
  if (!hint.test(html)) return false;
  if (typeof document === 'undefined') return true;
  const template = document.createElement('template');
  template.innerHTML = html;
  return !!template.content.querySelector(selector);
}

/** HTML escrito por la pantalla, directamente o en un componente suyo que no es un campo. */
function isTemplate(component: UIComponent): boolean {
  const custom = definitionOf(component);
  return component.type === 'html' || (!!custom && !custom.field);
}

function renderAll(components: unknown, context: Context): string {
  return listOf(components as UIComponent[])
    .map((component) => render(component, context))
    .join('');
}

function render(component: UIComponent, context: Context): string {
  switch (component?.type) {
    case 'text': {
      const tag = component.as && TEXT_TAGS.includes(component.as) ? component.as : 'p';
      return `<${tag}${attributes({ id: component.id, class: classes('ux-text', component.class), role: component.role })}>${escape(component.text)}</${tag}>`;
    }
    case 'container': {
      const direction = component.direction === 'row' ? 'ux-container ux-row' : 'ux-container';
      const tag = component.as && CONTAINER_TAGS.includes(component.as) ? component.as : 'div';
      return `<${tag}${attributes({ id: component.id, class: classes(direction, component.class) })}>${renderAll(component.children, context)}</${tag}>`;
    }
    case 'input':
    case 'select':
    case 'checkbox':
    case 'radio':
    case 'file':
      return component.name ? renderField(component, context) : '';
    case 'button':
      return renderButton(component, context);
    case 'link':
      return renderLink(component, context);
    case 'image':
      return renderImage(component);
    case 'piece':
      return renderPiece(component);
    case 'html':
      return renderHtml(component.html, component.children, context);
    case 'steps':
      return renderSteps(component, context);
    case 'step':
      return renderStep(component, context);
    case 'table':
      return renderTable(component, context);
    default:
      return renderCustom(component, context);
  }
}

function renderCustom(component: CustomComponent, context: Context): string {
  const definition = definitionOf(component);
  if (!definition) return '';
  if (context.depth >= MAX_DEPTH) {
    context.onError(`El componente "${component.type}" se incluye a sí mismo sin fin.`);
    return '';
  }

  context.depth++;
  try {
    const props = propsOf(component, definition);
    const template = definition.template(props);
    if (globalThis.UX_DEV !== false) warnMissingHtml(template);
    // Lo que escribe la plantilla es un componente; lo que solo devuelve de sus propiedades puede ser un dato.
    const accept = (value: unknown): value is UIComponent => (contains(props, value) ? isMade(value) : isComponent(value));
    const content = renderAll(toComponents(template, accept), context);
    for (const css of [definition.css ?? []].flat()) context.css.set(css, css);
    if (!definition.field) return content;
    const field = component as unknown as CustomField;
    return field.name ? renderField({ ...field, type: 'custom', control: content }, context) : '';
  } catch (error) {
    context.onError(`La plantilla del componente "${component.type}" falló: ${error instanceof Error ? error.message : String(error)}`);
    return '';
  } finally {
    context.depth--;
  }
}

/** Si `value` es uno de los objetos que hay dentro de `data`, a cualquier profundidad. */
function contains(data: unknown, value: unknown): boolean {
  if (typeof data !== 'object' || data === null || typeof value !== 'object') return false;
  return Object.values(data).some((item) => item === value || contains(item, value));
}

function propsOf(component: CustomComponent, definition: ComponentDefinition): Record<string, unknown> & { children: UIComponent[] } {
  const { type, [DEFINITION]: own, ...props } = component;
  const content = (list: unknown) => listOf(list as UIComponent[]).map((child) => (isComponent(child) ? made(child) : child));
  for (const [name, prop] of Object.entries(definition.props ?? {})) {
    const { type: kind, values, default: initial } = typeof prop === 'object' ? prop : { type: prop };
    const value = props[name];
    if (value === undefined || (values && !values.includes(value as string))) props[name] = initial;
    else if (kind === 'icon' && typeof value === 'string') props[name] = customIcon(value);
    else if (kind === 'content') props[name] = content(value);
    else if (kind === 'items') props[name] = itemsOf(value, content).map((item) => (typeof item['icon'] === 'string' ? { ...item, icon: customIcon(item['icon']) } : item));
  }
  return { ...props, children: content(component.children) };
}

function renderField(field: Field, context: Context): string {
  const ownName = `${context.prefix}-${toId(field.name)}`;
  const id = usableId(field.id, field.type === 'radio' ? 'div' : 'input') ?? ownName;
  const errorId = `${id}-error`;
  const helpId = `${id}-help`;

  const mapping: FormFieldMapping = {
    controlName: field.name,
    domSelector: byId(id),
    errorDisplaySelector: byId(errorId),
    validatorConfig: validatorsOf(field),
  };
  if (field.value !== undefined && field.value !== null) mapping.defaultValue = field.value;
  for (const option of MAPPING_OPTIONS) {
    const value = (field as InputComponent)[option];
    if (value !== undefined) (mapping as unknown as Record<string, unknown>)[option] = value;
  }
  // El motor decide si un control está activo: el `disabled` que escriba la plantilla no duraría.
  if (field.type === 'custom' && (field as { disabled?: unknown }).disabled === true) mapping.alwaysDisabled = true;
  context.mappings.push(mapping);

  const shared = { id, name: field.name, 'aria-describedby': field.help ? `${helpId} ${errorId}` : errorId };
  const mark = field.required ? ' <span class="ux-required" aria-hidden="true">*</span>' : '';
  const label = (className: string) =>
    field.label ? `<label${attributes({ for: id, class: className })}>${escape(field.label)}${mark}</label>` : '';
  const footer =
    (field.help ? `<small${attributes({ id: helpId, class: 'ux-help form-text' })}>${escape(field.help)}</small>` : '') +
    // Bootstrap solo muestra `invalid-feedback` junto al control, y en un grupo no lo está.
    `<div${attributes({ id: errorId, class: `ux-field-error ${field.type === 'radio' || field.type === 'custom' ? 'text-danger' : 'invalid-feedback'}`, 'aria-live': 'polite' })}></div>`;

  // `field-container` es lo que busca la lógica condicional para ocultar el campo entero.
  if (field.type === 'checkbox') {
    const input = `<input${attributes({ ...shared, type: 'checkbox', class: classes('ux-check-input form-check-input', field.inputClass) })}>`;
    const wrapper = classes('ux-field ux-check form-check field-container', field.class);
    return `<div${attributes({ class: wrapper })}>${input}${label('ux-check-label form-check-label')}${footer}</div>`;
  }
  if (field.type === 'custom') return renderCustomField(field, shared, mapping, mark, footer);
  if (field.type === 'radio') return renderRadio(field, { ...shared, name: ownName }, mapping, mark, footer);
  if (field.type === 'file') {
    return `<div${attributes({ class: classes('ux-field field-container', field.class) })}>${label('ux-label form-label')}${renderFile(field, shared, mapping)}${footer}</div>`;
  }
  const control = field.type === 'select' ? renderSelect(field, shared) : renderInput(field, shared);
  return `<div${attributes({ class: classes('ux-field field-container', field.class) })}>${label('ux-label form-label')}${control}${footer}</div>`;
}

/** Conecta los controles que pintó la plantilla: uno, o varios si es un grupo de opciones. */
function renderCustomField(
  field: CustomField,
  shared: Record<string, string>,
  mapping: FormFieldMapping,
  mark: string,
  footer: string,
): string {
  const { id } = shared;
  mapping.domSelector = byId(id, 'data-ux-field');
  const [control, isGroup] = controls.connect(field.control, shared);
  const labelAttributes = isGroup ? { id: `${id}-label`, class: 'ux-label form-label' } : { for: id, class: 'ux-label form-label' };
  const tag = isGroup ? 'div' : 'label';
  const label = field.label ? `<${tag}${attributes(labelAttributes)}>${escape(field.label)}${mark}</${tag}>` : '';
  const group = isGroup ? { role: 'group', 'aria-labelledby': field.label ? `${id}-label` : undefined } : {};
  return `<div${attributes({ class: classes('ux-field field-container', field.class), ...group })}>${label}${control}${footer}</div>`;
}

/** La compilación, que no tiene DOM, pone aquí su propia versión: ver projects/runtime/src/prerender.ts. */
export const controls = { connect: connectControls };

function connectControls(html: string, shared: Record<string, string>): [html: string, isGroup: boolean] {
  if (typeof document === 'undefined') return [html, false];
  const template = document.createElement('template');
  template.innerHTML = html;
  const controls = template.content.querySelectorAll('input:not([type="hidden"]), select, textarea');
  controls.forEach((control) => {
    const values = controls.length > 1 ? { ...shared, id: control.id } : shared;
    for (const [name, value] of Object.entries(values)) if (value) control.setAttribute(name, value);
    control.setAttribute('data-ux-field', shared['id']);
  });
  return [template.innerHTML, controls.length > 1];
}

function renderInput(field: InputComponent, shared: Record<string, string>): string {
  const common = {
    ...shared,
    class: classes('ux-input form-control', field.inputClass),
    placeholder: field.placeholder,
    autocomplete: field.autocomplete,
  };
  if (field.multiline) return `<textarea${attributes({ ...common, rows: field.rows ?? 4 })}></textarea>`;
  return `<input${attributes({ ...common, type: inputTypeOf(field) })}>`;
}

function renderSelect(field: SelectComponent, shared: Record<string, string>): string {
  const option = (value: unknown, label: unknown) => `<option${attributes({ value })}>${escape(label)}</option>`;
  const options = optionsOf(field).map(({ value, label }) => option(value, label));
  // Sin una opción vacía el navegador muestra la primera como elegida.
  if (field.placeholder !== undefined || field.value === undefined) options.unshift(option('', field.placeholder ?? ''));
  return `<select${attributes({ ...shared, class: classes('ux-input form-select', field.inputClass) })}>${options.join('')}</select>`;
}

/** Las opciones van dentro de un grupo con nombre, ayuda y error propios; el teclado es el nativo. */
function renderRadio(field: RadioComponent, shared: Record<string, string>, mapping: FormFieldMapping, mark: string, footer: string): string {
  // El `name` nativo incluye la sección: dos con el mismo campo no comparten grupo.
  const { id, name } = shared;
  mapping.domSelector = `[name="${name}"]`;
  const options = optionsOf(field).map(({ value, label }, i) => {
    const input = attributes({ type: 'radio', id: `${id}-${i + 1}`, name, value, class: classes('ux-check-input form-check-input', field.inputClass) });
    return `<label class="ux-check form-check"><input${input}><span class="form-check-label">${escape(label)}</span></label>`;
  });
  const group = {
    id: id === name ? undefined : id,
    class: classes('ux-field field-container', field.class),
    role: 'radiogroup',
    'aria-labelledby': field.label ? `${id}-label` : undefined,
    'aria-describedby': shared['aria-describedby'],
    'aria-required': field.required ? 'true' : undefined,
  };
  const label = field.label ? `<div${attributes({ id: `${id}-label`, class: 'ux-label form-label' })}>${escape(field.label)}${mark}</div>` : '';
  const list = field.direction === 'row' ? 'ux-options ux-row' : 'ux-options';
  return `<div${attributes(group)}>${label}<div class="${list}">${options.join('')}</div>${footer}</div>`;
}

/** El motor valida, sube y lista los archivos: ver `fileUploadConfig`. */
function renderFile(field: FileComponent, shared: Record<string, string>, mapping: FormFieldMapping): string {
  const { id } = shared;
  const find = (part: string) => byId(`${id}-${part}`);
  const config: FileUploadConfig = { fileListSelector: find('files'), clearSelector: find('clear') };
  for (const option of FILE_OPTIONS) if (field[option] !== undefined) (config as Record<string, unknown>)[option] = field[option];
  const maxSize = bytesOf(field.maxSize);
  if (maxSize) config.maxSize = maxSize;
  const uploads = field.uploadUrl || field.upload;
  if (uploads) config.progressSelector = find('progress');
  mapping.fileUploadConfig = config;

  const clear = { id: `${id}-clear`, type: 'button', class: 'ux-button ux-file-clear btn btn-sm btn-outline-secondary', hidden: '' };
  return (
    `<input${attributes({ ...shared, type: 'file', class: classes('ux-input form-control', field.inputClass) })}>` +
    (uploads ? `<progress${attributes({ id: `${id}-progress`, class: 'ux-progress', max: 100, value: 0, 'aria-label': text('file.uploading', { label: field.label ?? '' }).trim(), hidden: '' })}></progress>` : '') +
    `<div class="ux-files"><ul${attributes({ id: `${id}-files`, class: 'list-unstyled mb-0', 'aria-live': 'polite' })}></ul>` +
    `<button${attributes(clear)}>${escape(field.clearText ?? text('remove'))}</button></div>`
  );
}

/** `"5MB"` en bytes. Un número ya lo está. */
export function bytesOf(size: unknown): number | undefined {
  if (typeof size === 'number') return size;
  const [, amount, unit] = /^\s*(\d+(?:\.\d+)?)\s*([KMG]?)B\s*$/i.exec(String(size ?? '')) ?? [];
  return amount ? Math.round(Number(amount) * 1024 ** ' KMG'.indexOf(unit.toUpperCase() || ' ')) : undefined;
}

function optionsOf(field: { options?: unknown[] }): Array<{ value: unknown; label: unknown }> {
  return listOf<unknown>(field.options).map((item) => {
    if (item === null || typeof item !== 'object') return { value: item, label: item };
    const { value, label } = item as { value: unknown; label?: unknown };
    return { value, label: label ?? value };
  });
}

/** El HTML que ya entiende `FormStepper` (ver docs/steppers.md). */
function renderSteps(steps: StepsComponent, context: Context): string {
  const button = (text: string, on: string, action?: string, variant?: ButtonComponent['variant']) =>
    renderButton({ type: 'button', text, action, variant }, context, { 'data-show-on-step': on });
  const content = renderAll(steps.children, context);
  // Los pasos pueden salir de unos datos que aún no llegan: sin ninguno, los botones no harían nada.
  if (!content.includes('data-dynamic-step=')) return content;
  return (
    `<div${attributes({ class: classes('ux-container ux-steps', steps.class), 'data-dynamic-stepper': '' })}>` +
    `<ol${attributes({ class: 'ux-steps-nav list-unstyled mb-0', 'data-dynamic-stepper-nav': '', 'aria-label': steps.label ?? text('steps') })}></ol>` +
    content +
    '<div class="ux-container ux-row">' +
    button(steps.previousText ?? text('previous'), 'not-first', STEPPER_PREVIOUS_ACTION, 'secondary') +
    button(steps.nextText ?? text('next'), 'not-last', STEPPER_NEXT_ACTION, 'primary') +
    button(steps.submitText ?? text('submit'), 'last') +
    '</div></div>'
  );
}

/** Puede recibir el foco: al cambiar de paso, un lector de pantalla sigue desde ahí. */
function renderStep(step: StepComponent, context: Context): string {
  const values = {
    id: `${context.prefix}-step-${++context.stepCount}`,
    class: classes('ux-container ux-step', step.class),
    'data-dynamic-step': step.id ?? '',
    'data-step-title': step.title,
    role: 'group',
    'aria-label': step.title,
    tabindex: -1,
  };
  return `<div${attributes(values)}>${renderAll(step.children, context)}</div>`;
}

/** Con la clase de Bootstrap: sus reglas para `th` ganarían a las nuestras. */
const ALIGNMENT = { left: 'ux-left', center: 'ux-center text-center', right: 'ux-right text-end' };

function renderTable(table: TableComponent, context: Context): string {
  const captionId = `${context.prefix}-table-${++context.tableCount}`;
  const columns = listOf(table.columns).filter((column) => column && typeof column === 'object');
  const actions = listOf(table.actions).filter((action) => action && typeof action === 'object');
  const formats = columns.map((column) => formatterFor(column, table.locale));
  const styles = columns.map(({ align, format }) =>
    classes(ALIGNMENT[align ?? (format === 'number' || format === 'money' ? 'right' : 'left')], format && 'ux-nowrap'),
  );

  const head = columns.map((column, i) => `<th${attributes({ scope: 'col', class: styles[i] })}>${escape(column.label)}</th>`);
  if (actions.length > 0) head.push(`<th scope="col" class="${ALIGNMENT.right}">${escape(table.actionsLabel ?? text('actions'))}</th>`);

  const rows = listOf(table.rows).map((row, rowIndex) => {
    const texts = columns.map(({ key }, i) => formats[i](key === undefined ? undefined : valueAt(row, key)));
    const cells = columns.map((column, i) => {
      const content = column.cells ? renderAll(column.cells[rowIndex], context) : escape(texts[i]);
      // La primera celda da nombre a la fila.
      return i === 0
        ? `<th${attributes({ scope: 'row', class: styles[i] })}>${content}</th>`
        : `<td${attributes({ class: styles[i] })}>${content}</td>`;
    });
    if (actions.length > 0) {
      const buttons = actions.map(({ text, action, params, variant, class: className }) => {
        const values = Object.entries(params ?? { id: 'id' }).map(([name, path]) => [name, valueAt(row, String(path))]);
        return renderButton(
          { type: 'button', text, action, variant, class: classes('btn-sm', className), params: Object.fromEntries(values) },
          context,
          // "Quitar Café": con solo "Quitar" en cada fila no se distinguen al oírlos.
          { 'aria-label': texts[0] ? `${text} ${texts[0]}` : undefined },
        );
      });
      cells.push(`<td class="${ALIGNMENT.right} ux-nowrap">${buttons.join(' ')}</td>`);
    }
    const key = valueAt(row, 'id');
    return `<tr${attributes({ 'data-key': typeof key === 'object' ? undefined : key })}>${cells.join('')}</tr>`;
  });
  if (rows.length === 0) rows.push(`<tr><td class="ux-empty" colspan="${head.length}">${escape(table.empty ?? text('empty'))}</td></tr>`);

  // En pantallas estrechas se desplaza la tabla, no la página. Con `tabindex`, también desde el teclado.
  const region = table.caption ? { role: 'region', 'aria-labelledby': captionId } : {};
  return (
    `<div${attributes({ id: `${captionId}-scroll`, class: 'ux-table-scroll', tabindex: 0, ...region })}>` +
    `<table${attributes({ class: classes('ux-table table caption-top', table.class) })}>` +
    (table.caption ? `<caption id="${captionId}">${escape(table.caption)}</caption>` : '') +
    `<thead><tr>${head.join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`
  );
}

const BUTTON_STYLES = { primary: 'ux-button ux-button-primary btn btn-primary', secondary: 'ux-button btn btn-outline-secondary' };

/** `extra` son atributos que solo ponen los componentes del motor. */
function renderButton(button: ButtonComponent, context: Context, extra: Record<string, unknown> = {}): string {
  const action = button.action || 'submit_form';
  const submits = isSubmitAction(action);
  const variant = button.variant ?? (submits ? 'primary' : 'secondary');
  // El numerado, solo si hace falta: al quitar una fila cambiaría el de todas las siguientes.
  const id = usableId(button.id, 'button') ?? ((button.id || button.disableWhen) && `${context.prefix}-button-${++context.buttonCount}`);
  if (id && button.disableWhen) context.buttons.push({ selector: byId(id), disableWhen: button.disabled === true ? 'alwaysDisable' : button.disableWhen });

  return `<button${attributes({
    id: id || undefined,
    type: submits ? 'submit' : 'button',
    class: classes(BUTTON_STYLES[variant] ?? BUTTON_STYLES.secondary, button.class),
    ...dataAttributes(button.params),
    'data-dynamic-action': action,
    disabled: button.disabled === true ? '' : undefined,
    ...extra,
  })}>${escape(button.text)}</button>`;
}

function renderLink({ href, text, children, variant, newTab, class: className }: LinkComponent, context: Context): string {
  // Sin dato todavía, sin `href`: vacío llevaría a esta misma página.
  const target = newTab === true ? { target: '_blank', rel: 'noopener' } : {};
  const values = { class: classes('ux-link', variant && BUTTON_STYLES[variant], className), href: href || undefined, ...target };
  return `<a${attributes(values)}>${children ? renderAll(children, context) : escape(text)}</a>`;
}

const renderImage = ({ src, alt, width, height, lazy, class: className }: ImageComponent): string =>
  `<img${attributes({ class: classes('ux-image', className), src: src || undefined, alt, width, height, loading: lazy === true ? 'lazy' : undefined })}>`;

function renderPiece({ name, options, props, action, class: className }: PieceComponent): string {
  if (!name) return '';
  return `<div${attributes({
    ...dataAttributes(options),
    class: className,
    'data-piece': name,
    'data-props': props && typeof props === 'object' ? jsonOf(props) : undefined,
    'data-dynamic-change': action,
  })}></div>`;
}

function validatorsOf(field: Field): NonNullable<FormFieldMapping['validatorConfig']> {
  const validators: NonNullable<FormFieldMapping['validatorConfig']> = [];
  // Sin mensaje propio queda vacío, y el motor usa el suyo (o el de `defaultErrorMessages`).
  const add = (rule: FieldRule, type: string, value?: unknown) =>
    validators.push({ type, ...(value === undefined ? {} : { value }), message: field.messages?.[rule] ?? '' });

  if (field.required) add('required', 'required');
  if (field.type === 'input') addInputRules(field, add);
  for (const item of listOf(field.validators)) {
    if (typeof item === 'string') validators.push({ type: item, message: '' });
    else if (item?.type) validators.push({ ...item, message: item.message ?? '' });
  }
  return validators;
}

function addInputRules(field: InputComponent, add: (rule: FieldRule, type: string, value?: unknown) => void): void {
  const inputType = inputTypeOf(field);
  if (inputType === 'email' && !field.multiline) add('email', 'email');
  if (field.minLength !== undefined) add('minLength', 'minLength', field.minLength);
  if (field.maxLength !== undefined) add('maxLength', 'maxLength', field.maxLength);
  if (field.pattern) add('pattern', 'pattern', field.pattern);
  if (inputType === 'number' && field.min !== undefined) add('min', 'min', field.min);
  if (inputType === 'number' && field.max !== undefined) add('max', 'max', field.max);
  if (field.matches) add('matches', 'matchControl', field.matches);
}

const inputTypeOf = (field: InputComponent): string =>
  field.inputType && INPUT_TYPES.includes(field.inputType) ? field.inputType : 'text';

const listOf = <T>(value: T[] | undefined): T[] => (Array.isArray(value) ? value : []);

const classes = (...names: Array<string | undefined>): string => names.filter(Boolean).join(' ');

/** Solo letras, números, `-` y `_`: el resultado se usa también dentro de selectores. */
const toId = (value: unknown): string => String(value ?? '').replace(/[^\p{L}\p{N}_-]+/gu, '-');

/**
 * El `id` que pide la pantalla, o `undefined` si el saneado lo quitaría y el
 * campo se quedaría sin conectar: entonces se usa el de siempre. `validateSchema` avisa.
 */
function usableId(id: unknown, tag: string): string | undefined {
  if (typeof id !== 'string' || !id || /\s/.test(id)) return undefined;
  return typeof document === 'undefined' || isSafeName(id, tag) ? id : undefined;
}

const byId = (id: string, attribute = 'id'): string => `[${attribute}="${id.replace(/["\\]/g, '\\$&')}"]`;

function attributes(values: Record<string, unknown>): string {
  return Object.entries(values)
    .filter(([, value]) => value !== undefined && value !== null)
    .map(([name, value]) => ` ${name}="${escape(value)}"`)
    .join('');
}

function dataAttributes(params: PieceComponent['options']): Record<string, unknown> {
  const entries = Object.entries(params && typeof params === 'object' ? params : {}).filter(([name]) => /^[a-zA-Z][\w-]*$/.test(name));
  // `idProducto` se escribe `data-id-producto`, y `dataset` lo devuelve como `idProducto`.
  return Object.fromEntries(entries.map(([name, value]) => [`data-${name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`, value]));
}

/**
 * Pinta HTML escrito a mano y pone cada hijo en su hueco. Pasa por el
 * navegador para cerrar lo que venga sin cerrar: un HTML incompleto no debe
 * tragarse a los componentes siguientes.
 */
function renderHtml(html: unknown, children: UIComponent[] | undefined, context: Context): string {
  const source = String(html ?? '');
  const rendered = listOf(children).map((child) => render(child, context));
  // `validateSchema` también puede correr en un backend, sin DOM.
  if (typeof document === 'undefined') return source.split(SLOT).reduce((result, part, i) => result + (rendered[i - 1] ?? '') + part);

  const template = document.createElement('template');
  template.innerHTML = source;
  const walker = document.createTreeWalker(template.content, NodeFilter.SHOW_COMMENT);
  const slots: Comment[] = [];
  while (walker.nextNode()) if (walker.currentNode.nodeValue === 'ux-slot') slots.push(walker.currentNode as Comment);
  slots.forEach((slot, i) => {
    const content = document.createElement('template');
    content.innerHTML = rendered[i] ?? '';
    slot.replaceWith(content.content);
  });
  return template.innerHTML;
}
