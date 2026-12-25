import { AsyncValidatorConfig, AutoCompleteConfig, FileUploadConfig } from './form-field-mapping.model';

/**
 * Componentes que una sección puede declarar en `components`, en vez de
 * escribir el HTML a mano. Ver `docs/components.md`.
 */
export type UIComponent =
  | TextComponent
  | InputComponent
  | SelectComponent
  | CheckboxComponent
  | RadioComponent
  | FileComponent
  | ButtonComponent
  | LinkComponent
  | ImageComponent
  | PieceComponent
  | ContainerComponent
  | StepsComponent
  | StepComponent
  | TableComponent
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
  /** Que un lector de pantalla lo lea al aparecer: `alert`, enseguida (un error); `status`, cuando termine lo que dice. */
  role?: 'alert' | 'status';
}

interface FieldComponent extends BaseComponent {
  /** Nombre del campo en los datos del formulario. */
  name: string;
  /** El `id` del `<input>`, `<select>`..., para tus scripts o tu CSS. En `radio`, el del grupo. Por defecto `<sección>-<name>`. */
  id?: string;
  /** El texto que lo presenta. */
  label?: string;
  /** Ayuda que se muestra bajo el campo. */
  help?: string;
  /** Sin valor no se puede enviar el formulario. */
  required?: boolean;
  /** Mensajes de error propios, por regla: `{ "required": "Escribe tu correo" }`. */
  messages?: Partial<Record<FieldRule, string>>;
  /** Clases CSS del campo en sí (el `<input>`, `<select>`...). */
  inputClass?: string;
  // Igual que en `formMappings`:
  /** Se ve solo si se cumple: `"envio === 'A domicilio'"`. Oculto, no se valida. */
  showIf?: string;
  /** Lo contrario de `showIf`. */
  hideIf?: string;
  alwaysDisabled?: boolean;
  /** Pregunta a tu servidor si el valor es válido. */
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
  /** Líneas a la vista, con `multiline`. */
  rows?: number;
  /** Valor inicial. */
  value?: string | number;
  placeholder?: string;
  /** Pista para el autorrelleno del navegador (`email`, `new-password`...). */
  autocomplete?: string;
  minLength?: number;
  maxLength?: number;
  /** Expresión regular que debe cumplir: `"\\d{5}"`. */
  pattern?: string;
  /** Solo con `inputType: "number"`. */
  min?: number;
  /** Solo con `inputType: "number"`. */
  max?: number;
  /** Nombre de otro campo cuyo valor debe ser igual ("confirmar contraseña"). */
  matches?: string;
  /** Qué teclas acepta. Ver `docs/validators.md`. */
  keyFilter?: string;
  /** Formato que se aplica al escribir. Ver `docs/validators.md`. */
  inputMask?: string;
  /** Sugerencias mientras se escribe. */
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

/** Una opción a elegir entre varias, todas a la vista. */
export interface RadioComponent extends FieldComponent {
  type: 'radio';
  /** Como en `select`. */
  options: Array<string | { value: string | number; label: string }>;
  /** `column` (por defecto) o `row`. */
  direction?: 'column' | 'row';
  value?: string | number;
}

/**
 * Uno o varios archivos. Sin `uploadUrl` ni `upload`, el valor del campo es el
 * propio archivo. Las opciones de la subida son las de `fileUploadConfig`.
 */
export interface FileComponent
  extends FieldComponent,
    Omit<FileUploadConfig, 'maxSize' | 'progressSelector' | 'fileListSelector' | 'clearSelector'> {
  type: 'file';
  /** Tamaño máximo por archivo: en bytes, o `"500KB"`, `"5MB"`. */
  maxSize?: number | string;
  /** El archivo que ya estaba guardado: su URL, o lo que devolvió la subida. */
  value?: unknown;
  /** Texto del botón que quita lo elegido. Por defecto "Quitar". */
  clearText?: string;
}

export interface ButtonComponent extends BaseComponent {
  type: 'button';
  text: string;
  id?: string;
  /** Nombre de la acción que recibe el host. Por defecto `submit_form`: valida y envía. */
  action?: string;
  /** Por defecto `primary` si envía el formulario y `secondary` si no. */
  variant?: 'primary' | 'secondary';
  /** Apagado, según tus datos: `disabled: !token`. Con `disableWhen`, basta que se cumpla uno de los dos. */
  disabled?: boolean;
  /** Como en `buttonConfigs`. */
  disableWhen?: string;
  /** Se escribe como atributos `data-*`: `{ id: 5 }` llega a la acción como `params.id`. */
  params?: Record<string, string | number | boolean>;
}

/** Un enlace. Lleva `text` o `children`. En una app, a otra de sus pantallas va sin recargar. */
export interface LinkComponent extends BaseComponent {
  type: 'link';
  href: string;
  text?: string;
  /** En lugar de `text`: una imagen, por ejemplo. */
  children?: UIComponent[];
  /** Con el aspecto de un botón. */
  variant?: 'primary' | 'secondary';
  /** En otra pestaña. */
  newTab?: boolean;
}

export interface ImageComponent extends BaseComponent {
  type: 'image';
  src: string;
  /** Lo que se lee a quien no la ve. Vacío (`''`) si es de adorno. */
  alt: string;
  /** En píxeles. Con los dos, la página no salta al cargarla. */
  width?: number;
  height?: number;
  /** Se descarga al acercarse a ella. */
  lazy?: boolean;
}

/** Una pieza registrada con `UXDriven.piece`. Ver `docs/piezas.md`. */
export interface PieceComponent extends BaseComponent {
  type: 'piece';
  name: string;
  /** Sus `data-*`: `{ zoom: 12 }` llega como `options.zoom`, un texto. */
  options?: Record<string, string | number | boolean | null | undefined>;
  /** Objetos y listas: llegan en `options.props`. */
  props?: object;
  /** La acción que ejecuta su `send`. */
  action?: string;
}

export interface ContainerComponent extends BaseComponent {
  type: 'container';
  /** Su etiqueta. Por defecto `div`. */
  as?: 'div' | 'section' | 'article' | 'header' | 'footer' | 'nav' | 'main' | 'aside' | 'ul' | 'ol' | 'li';
  /** Sin nada, está vacío. */
  children?: UIComponent[];
  /** `column` (por defecto) apila; `row` reparte en fila y baja de línea si no caben. */
  direction?: 'column' | 'row';
  id?: string;
}

/** Un formulario por pasos: uno a la vista, con indicador y botones. Uno por sección. */
export interface StepsComponent extends BaseComponent {
  type: 'steps';
  /** Los `step`. Cualquier otro componente se ve en todos los pasos. */
  children: UIComponent[];
  /** Nombre del indicador para los lectores de pantalla. Por defecto "Pasos". */
  label?: string;
  /** Por defecto "Atrás". */
  previousText?: string;
  /** Por defecto "Siguiente". */
  nextText?: string;
  /** Por defecto "Enviar". */
  submitText?: string;
}

/** Un paso de `steps`. Solo se puede avanzar si sus campos son válidos. */
export interface StepComponent extends BaseComponent {
  type: 'step';
  /** Se ve en el indicador. */
  title: string;
  children: UIComponent[];
  /** El `stepId` del evento `stepChanged`. Por defecto `step-1`, `step-2`... */
  id?: string;
}

export interface TableComponent {
  type: 'table';
  columns: TableColumn[];
  /** Un objeto por fila. */
  rows: object[];
  /** Botones de cada fila. */
  actions?: TableAction[];
  /** Encabezado de la columna de botones. Por defecto "Acciones". */
  actionsLabel?: string;
  /** Título de la tabla. */
  caption?: string;
  /** Lo que se ve si no hay filas. Por defecto "No hay datos.". */
  empty?: string;
  /** Idioma de los formatos (`es-MX`). Por defecto, el de la página. */
  locale?: string;
  /** Clases CSS de la `<table>`. */
  class?: string;
}

export interface TableColumn {
  label: string;
  /** Qué dato de la fila se muestra: `nombre`, o `cliente.nombre` si está dentro de otro. */
  key?: string;
  /** Por defecto `left`; `right` si es un número o dinero. */
  align?: 'left' | 'center' | 'right';
  format?: 'number' | 'money' | 'date' | 'datetime';
  /** Código de la moneda (`MXN`, `EUR`), con `format: "money"`. */
  currency?: string;
  /** El contenido de cada celda, en el orden de `rows`, en lugar del dato. Lo genera `cell` de `UXDriven.table`. */
  cells?: UIComponent[][];
}

export interface TableAction {
  text: string;
  /** Nombre de la acción. */
  action: string;
  /** Datos de la fila que recibe la acción: `{ id: "_id" }` es `params.id`, con el `_id` de la fila. Por defecto `{ id: "id" }`. */
  params?: Record<string, string>;
  variant?: 'primary' | 'secondary';
  class?: string;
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
