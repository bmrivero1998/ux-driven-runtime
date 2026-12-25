import { AsyncValidatorConfig, AutoCompleteConfig } from './form-field-mapping.model';

/**
 * Componentes que una sección puede declarar en `components`, en vez de
 * escribir el HTML a mano. Ver `docs/components.md`.
 */
export type UIComponent =
  | TextComponent
  | InputComponent
  | SelectComponent
  | CheckboxComponent
  | ButtonComponent
  | ContainerComponent
  | HtmlComponent
  | CustomComponent;

interface BaseComponent {
  /** Clases CSS del elemento exterior. Se suman a las del componente. */
  class?: string;
}

/** Texto plano: nunca se interpreta como HTML. */
export interface TextComponent extends BaseComponent {
  type: 'text';
  text: string;
  /** Etiqueta con la que se pinta. Por defecto `p`. */
  as?: 'p' | 'span' | 'small' | 'strong' | 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
  /** Para enlazarlo (`#id`) o cambiarlo con `dataBindings`. */
  id?: string;
}

interface FieldComponent extends BaseComponent {
  /** Nombre del campo en los datos del formulario. */
  name: string;
  label?: string;
  /** Ayuda que se muestra bajo el campo. */
  help?: string;
  required?: boolean;
  /** Mensajes de error propios, por regla: `{ "required": "Escribe tu correo" }`. */
  messages?: Partial<Record<FieldRule, string>>;
  /** Clases CSS del campo en sí (el `<input>`, `<select>`...). */
  inputClass?: string;
  // Igual que en `formMappings`:
  showIf?: string;
  hideIf?: string;
  alwaysDisabled?: boolean;
  asyncValidator?: AsyncValidatorConfig;
  /** Validadores propios (ver `UXDriven.validator`): su nombre, o con opciones. */
  validators?: Array<string | { type: string; value?: unknown; message?: string }>;
}

export type FieldRule = 'required' | 'email' | 'minLength' | 'maxLength' | 'pattern' | 'min' | 'max' | 'matches';

export interface InputComponent extends FieldComponent {
  type: 'input';
  /** Por defecto `text`. Con `email` se valida además el formato. */
  inputType?: 'text' | 'email' | 'password' | 'number' | 'tel' | 'url' | 'search' | 'date' | 'time' | 'datetime-local';
  /** Varias líneas (`<textarea>`). */
  multiline?: boolean;
  rows?: number;
  value?: string | number;
  placeholder?: string;
  /** Pista para el autorrelleno del navegador (`email`, `new-password`...). */
  autocomplete?: string;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  /** Solo con `inputType: "number"`. */
  min?: number;
  /** Solo con `inputType: "number"`. */
  max?: number;
  /** Nombre de otro campo cuyo valor debe ser igual ("confirmar contraseña"). */
  matches?: string;
  keyFilter?: string;
  inputMask?: string;
  autoCompleteConfig?: AutoCompleteConfig;
}

export interface SelectComponent extends FieldComponent {
  type: 'select';
  /** Una lista de textos, o de `{ value, label }`. */
  options: Array<string | { value: string | number; label: string }>;
  /** Primera opción, vacía. Ej.: "Elige un país". */
  placeholder?: string;
  value?: string | number;
}

export interface CheckboxComponent extends FieldComponent {
  type: 'checkbox';
  value?: boolean;
}

export interface ButtonComponent extends BaseComponent {
  type: 'button';
  text: string;
  /** Nombre de la acción que recibe el host. Por defecto `submit_form`: valida y envía. */
  action?: string;
  /** Por defecto `primary` si envía el formulario y `secondary` si no. */
  variant?: 'primary' | 'secondary';
  /** Como en `buttonConfigs`. */
  disableWhen?: string;
  /** Se escribe como atributos `data-*`: `{ id: 5 }` llega a la acción como `params.id`. */
  params?: Record<string, string | number | boolean>;
}

export interface ContainerComponent extends BaseComponent {
  type: 'container';
  children: UIComponent[];
  /** `column` (por defecto) apila; `row` reparte en fila y baja de línea si no caben. */
  direction?: 'column' | 'row';
  id?: string;
}

/** Salida de emergencia: HTML a mano entre componentes. Se sanea igual que `htmlComponent`. */
export interface HtmlComponent {
  type: 'html';
  html: string;
  /** Componentes que van dentro: cada `<!--ux-slot-->` del HTML se sustituye por el siguiente. */
  children?: UIComponent[];
}

/** Un componente registrado por la página con `UXDriven.component`. */
export interface CustomComponent {
  type: `${string}-${string}`;
  children?: UIComponent[];
  [prop: string]: unknown;
}
