import {
  ButtonComponent,
  CheckboxComponent,
  FieldRule,
  InputComponent,
  SelectComponent,
  UIComponent,
} from '../models/component.model';
import { ButtonConfig, FormFieldMapping } from '../models/form-field-mapping.model';

/** Lo que se necesita de una sección para convertir sus componentes. */
interface ComponentSection {
  id_DocumentHTMLCSS: string;
  formId?: string;
  components?: UIComponent[];
  htmlComponent?: string;
  formMappings?: FormFieldMapping[];
  buttonConfigs?: ButtonConfig[];
}

interface Context {
  /** Prefijo de los ids: evita que dos secciones con un campo del mismo nombre choquen. */
  prefix: string;
  mappings: FormFieldMapping[];
  buttons: ButtonConfig[];
  buttonCount: number;
}

type Field = InputComponent | SelectComponent | CheckboxComponent;

export const INPUT_TYPES = [
  'text', 'email', 'password', 'number', 'tel', 'url', 'search', 'date', 'time', 'datetime-local',
];
export const TEXT_TAGS = ['p', 'span', 'small', 'strong', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'];

/** Opciones de un campo que se copian tal cual a su `formMapping`. */
const MAPPING_OPTIONS = [
  'showIf', 'hideIf', 'alwaysDisabled', 'asyncValidator', 'keyFilter', 'inputMask', 'autoCompleteConfig',
] as const;

/**
 * Convierte los `components` de una sección en lo que el motor ya sabe pintar:
 * `htmlComponent`, `formMappings` y `buttonConfigs`. Así heredan todo lo demás
 * (saneado, validación, condiciones, actualización parcial).
 *
 * Es una función pura. Si la sección no declara `components`, se devuelve la
 * misma. Un componente mal formado o desconocido se omite sin lanzar un error:
 * de avisar se encarga `validateSchema`.
 */
export function expandComponents<T extends ComponentSection>(section: T): T {
  if (!Array.isArray(section.components)) return section;

  const context: Context = { prefix: toId(section.id_DocumentHTMLCSS), mappings: [], buttons: [], buttonCount: 0 };
  const content = renderAll(section.components, context);
  const formMappings = [...context.mappings, ...listOf(section.formMappings)];
  const buttonConfigs = [...context.buttons, ...listOf(section.buttonConfigs)];
  // Un <form> hace que Enter envíe y que el navegador ofrezca autorrellenar.
  const htmlComponent =
    formMappings.length > 0
      ? `<form${attributes({ class: 'ux-container', 'data-dynamic-form': section.formId || section.id_DocumentHTMLCSS })}>${content}</form>`
      : `<div class="ux-container">${content}</div>`;

  return {
    ...section,
    htmlComponent,
    ...(formMappings.length > 0 ? { formMappings } : {}),
    ...(buttonConfigs.length > 0 ? { buttonConfigs } : {}),
  };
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
      return `<${tag}${attributes({ id: component.id, class: classes('ux-text', component.class) })}>${escape(component.text)}</${tag}>`;
    }
    case 'container': {
      const direction = component.direction === 'row' ? 'ux-container ux-row' : 'ux-container';
      return `<div${attributes({ id: component.id, class: classes(direction, component.class) })}>${renderAll(component.children, context)}</div>`;
    }
    case 'input':
    case 'select':
    case 'checkbox':
      return component.name ? renderField(component, context) : '';
    case 'button':
      return renderButton(component, context);
    case 'html':
      return balance(component.html);
    default:
      return '';
  }
}

function renderField(field: Field, context: Context): string {
  const id = `${context.prefix}-${toId(field.name)}`;
  const errorId = `${id}-error`;
  const helpId = `${id}-help`;

  const mapping: FormFieldMapping = {
    controlName: field.name,
    domSelector: `[id="${id}"]`,
    errorDisplaySelector: `[id="${errorId}"]`,
    validatorConfig: validatorsOf(field),
  };
  if (field.value !== undefined && field.value !== null) mapping.defaultValue = field.value;
  for (const option of MAPPING_OPTIONS) {
    const value = (field as InputComponent)[option];
    if (value !== undefined) (mapping as unknown as Record<string, unknown>)[option] = value;
  }
  context.mappings.push(mapping);

  const shared = { id, name: field.name, 'aria-describedby': field.help ? `${helpId} ${errorId}` : errorId };
  const mark = field.required ? ' <span class="ux-required" aria-hidden="true">*</span>' : '';
  const label = (className: string) =>
    field.label ? `<label${attributes({ for: id, class: className })}>${escape(field.label)}${mark}</label>` : '';
  const footer =
    (field.help ? `<small${attributes({ id: helpId, class: 'ux-help form-text' })}>${escape(field.help)}</small>` : '') +
    `<div${attributes({ id: errorId, class: 'ux-field-error invalid-feedback', 'aria-live': 'polite' })}></div>`;

  // `field-container` es lo que busca la lógica condicional para ocultar el campo entero.
  if (field.type === 'checkbox') {
    const input = `<input${attributes({ ...shared, type: 'checkbox', class: classes('ux-check-input form-check-input', field.inputClass) })}>`;
    const wrapper = classes('ux-field ux-check form-check field-container', field.class);
    return `<div${attributes({ class: wrapper })}>${input}${label('ux-check-label form-check-label')}${footer}</div>`;
  }
  const control = field.type === 'select' ? renderSelect(field, shared) : renderInput(field, shared);
  return `<div${attributes({ class: classes('ux-field field-container', field.class) })}>${label('ux-label form-label')}${control}${footer}</div>`;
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
  const options = listOf<unknown>(field.options).map((item) => {
    if (item === null || typeof item !== 'object') return option(item, item);
    const { value, label } = item as { value: unknown; label?: unknown };
    return option(value, label ?? value);
  });
  // Sin una opción vacía el navegador muestra la primera como elegida.
  if (field.placeholder !== undefined || field.value === undefined) options.unshift(option('', field.placeholder ?? ''));
  return `<select${attributes({ ...shared, class: classes('ux-input form-select', field.inputClass) })}>${options.join('')}</select>`;
}

function renderButton(button: ButtonComponent, context: Context): string {
  const action = button.action || 'submit_form';
  const submits = /(^|[^a-z])submit(?![a-z])/.test(action);
  const variant = button.variant ?? (submits ? 'primary' : 'secondary');
  const id = `${context.prefix}-button-${++context.buttonCount}`;
  if (button.disableWhen) context.buttons.push({ selector: `[id="${id}"]`, disableWhen: button.disableWhen });

  const style = variant === 'primary' ? 'ux-button ux-button-primary btn btn-primary' : 'ux-button btn btn-outline-secondary';
  return `<button${attributes({
    id,
    type: submits ? 'submit' : 'button',
    class: classes(style, button.class),
    'data-dynamic-action': action,
  })}>${escape(button.text)}</button>`;
}

function validatorsOf(field: Field): NonNullable<FormFieldMapping['validatorConfig']> {
  const validators: NonNullable<FormFieldMapping['validatorConfig']> = [];
  // Sin mensaje propio queda vacío, y el motor usa el suyo (o el de `defaultErrorMessages`).
  const add = (rule: FieldRule, type: string, value?: unknown) =>
    validators.push({ type, ...(value === undefined ? {} : { value }), message: field.messages?.[rule] ?? '' });

  if (field.required) add('required', 'required');
  if (field.type !== 'input') return validators;

  const inputType = inputTypeOf(field);
  if (inputType === 'email' && !field.multiline) add('email', 'email');
  if (field.minLength !== undefined) add('minLength', 'minLength', field.minLength);
  if (field.maxLength !== undefined) add('maxLength', 'maxLength', field.maxLength);
  if (field.pattern) add('pattern', 'pattern', field.pattern);
  if (inputType === 'number' && field.min !== undefined) add('min', 'min', field.min);
  if (inputType === 'number' && field.max !== undefined) add('max', 'max', field.max);
  if (field.matches) add('matches', 'matchControl', field.matches);
  return validators;
}

const inputTypeOf = (field: InputComponent): string =>
  field.inputType && INPUT_TYPES.includes(field.inputType) ? field.inputType : 'text';

const listOf = <T>(value: T[] | undefined): T[] => (Array.isArray(value) ? value : []);

const classes = (...names: Array<string | undefined>): string => names.filter(Boolean).join(' ');

/** Solo letras, números, `-` y `_`: el resultado se usa también dentro de selectores. */
const toId = (value: unknown): string => String(value ?? '').replace(/[^\p{L}\p{N}_-]+/gu, '-');

function escape(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function attributes(values: Record<string, unknown>): string {
  return Object.entries(values)
    .filter(([, value]) => value !== undefined && value !== null)
    .map(([name, value]) => ` ${name}="${escape(value)}"`)
    .join('');
}

/** Cierra las etiquetas sin cerrar, para que un HTML incompleto no se trague a los componentes siguientes. */
function balance(html: unknown): string {
  // `validateSchema` también puede correr en un backend, sin DOM.
  if (typeof document === 'undefined') return String(html ?? '');
  const template = document.createElement('template');
  template.innerHTML = String(html ?? '');
  return template.innerHTML;
}
