import { FormGroup } from '@ux-driven-viewer/core';

export interface FormFieldMapping {
  controlName: string; // Nombre del FormControl en tu FormGroup (ej. 'username')
  domSelector: string; // Cómo encontrar el campo en el HTML de la API (ej. '#inputApiUsuario', 'input[name="usuario"]')
  eventType?: string; // Evento del DOM a escuchar para cambios (ej. 'input', 'change'; por defecto podría ser 'input')
  errorDisplaySelector?: string | null; // Opcional: Selector para un elemento donde mostrar mensajes de error para este campo
  defaultValue?: any; // Valor por defecto para el campo, si es necesario
  validatorConfig?: Array<{
    type: string; // Tipo de validador (ej. 'required', 'pattern')
    value?: any; // Valor adicional para el validador (ej. patrón regex)
    message: string; // Mensaje de error a mostrar si la validación falla
  }>;
  keyFilter?: string; // Filtro de clave para el campo, si es necesario
  inputMask?: string; // Máscara de entrada para el campo, si es necesario
  hideIf?: string; // Ejemplo: "form.tipoPersona === 'FISICA'"
  showIf?: string; // Ejemplo: "form.edad >= 18"
  // --- MEJORAS PARA WEB COMPONENTS ---
  valueProperty?: string; // Propiedad del elemento a sincronizar. Por defecto 'value'
  useEventDetail?: boolean; // Si es true, busca el valor en event.detail en lugar de event.target.value
  asyncValidator?: AsyncValidatorConfig; // Nueva propiedad PRO
  toggleConfig?: ToggleConfig;
  rangeConfig?: RangeConfig;
  colorConfig?: ColorConfig;
  dateTimeConfig?: DateTimeConfig;
  multiSelectConfig?: MultiSelectConfig;
  captchaConfig?: CaptchaConfig;
  passwordConfig?: PasswordConfig;
  sliderInputConfig?: SliderInputConfig;
  richTextConfig?: RichTextConfig;
  autoCompleteConfig?: AutoCompleteConfig;
  fileUploadConfig?: FileUploadConfig;
  sliderConfig?: SliderConfig;
  visibilityGroup?:string
  alwaysDisabled?:boolean
}

export interface ButtonConfig {
  /**
   * El selector CSS para encontrar el botón dentro del HTML inyectado.
   * Ejemplo: '#miBotonSubmit', 'button[data-action="guardarBorrador"]'
   */
  selector: string;

  /**
   * Define la condición bajo la cual el botón DEBERÍA ESTAR DESHABILITADO.
   * - Si es una CADENA, se pueden interpretar condiciones predefinidas.
   * - Si es una FUNCIÓN, esta función se evaluará pasándole el FormGroup.
   * Deberá devolver `true` si el botón debe deshabilitarse, `false` si debe habilitarse.
   * Ejemplos de strings: 'formIsInvalid', 'formIsPristine', 'formIsInvalidOrPristine'
   */
  disableWhen?: string | ((form: FormGroup) => boolean);
}


export interface AsyncValidatorConfig {
  /** Ruta relativa a la apiUrl (ej: '/validate-user') */
  endpoint: string;
  /** Método HTTP a usar */
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  /** Tiempo de espera en ms (default: 500) */
  debounceTime?: number;
  /** Clave del error (ej: 'userTaken') */
  errorKey: string;
  /** Mensaje a mostrar si falla */
  message: string;
}

/** Estado de la subida de un campo con `fileUploadConfig.uploadUrl`. */
export interface FileUploadChange {
  controlName: string;
  formId: string;
  status: 'uploading' | 'done' | 'error';
  /** Avance de 0 a 100. */
  progress: number;
  /** Con `done`: la respuesta del servidor (un arreglo si hay varios archivos). */
  result?: unknown;
  /** Con `error`: el motivo, listo para mostrar. */
  error?: string;
}

export interface FilePayload {
  controlName: string;
  file: File | File[];
  formId: string;
  isMultiple?: boolean;
}

 export interface ToggleConfig {
    checkedClass?: string;
    uncheckedClass?: string;
    trueValue?: any;  // Valor cuando está activado (default: true)
    falseValue?: any; // Valor cuando está desactivado (default: false)
  };
  
  // Para range inputs
   export interface RangeConfig {
    displaySelector?: string; // Selector para mostrar el valor actual
    displayFormat?: string;   // Formato para mostrar (ej: "{value}%")
    step?: number;           // Incremento del range (default: 1)
  };
  
  // Para color inputs
   export interface ColorConfig {
    previewSelector?: string; // Selector para mostrar preview del color
    defaultColor?: string;    // Color por defecto (default: "#000000")
  };
  
  // Para date/time inputs
   export interface DateTimeConfig {
    format?: string;          // Formato para display (ej: "DD/MM/YYYY")
    pickerType?: 'native' | 'flatpickr' | 'bootstrap'; // Tipo de picker
    showTime?: boolean;       // Mostrar selector de tiempo
    minDate?: string | Date;  // Fecha mínima
    maxDate?: string | Date;  // Fecha máxima
  };
  
  // Para multi-select
   export interface MultiSelectConfig {
    separator?: string;       // Separador para valores múltiples
    maxSelections?: number;   // Máximo número de selecciones
    displaySelector?: string; // Donde mostrar selecciones actuales
  };
  
  // Para rich text editors
   export interface RichTextConfig {
    editorType?: 'quill' | 'tinymce' | 'ckeditor'; // Tipo de editor
    toolbar?: any;            // Configuración de toolbar
    height?: number;         // Altura del editor
  };
  
  // Para autocomplete/combobox
export interface AutoCompleteConfig {
  /**
   * Sugerencias: una lista fija o, solo usando el motor como librería (una función
   * no cabe en un JSON), una función que las devuelve para lo escrito.
   */
  source?: string[] | ((query: string) => Promise<Array<string | AutoCompleteSuggestion>>);
  /**
   * Endpoint que devuelve las sugerencias (`GET <sourceUrl>?q=<lo escrito>`),
   * para usarlo desde el JSON. Responde con un arreglo de textos o de objetos
   * `{ value, label? }`. Una URL relativa se resuelve contra `apiUrl`; una
   * absoluta solo si su origen es de confianza (ver `resolveTrustedUrl`).
   */
  sourceUrl?: string;
  /** Nombre del parámetro con lo escrito. Por defecto `q`. */
  queryParam?: string;
  /** Mínimo de caracteres para buscar. Por defecto 2. */
  minChars?: number;
  /** Espera, en ms, tras la última tecla antes de buscar. Por defecto 300. */
  debounceTime?: number;
}

/** Una sugerencia con texto de ayuda: `value` es lo que se escribe en el campo, `label` lo que se muestra junto a él. */
export interface AutoCompleteSuggestion {
  value: string;
  label?: string;
}
  
  // Para upload de archivos
export interface FileUploadConfig {
  /** Tipos de archivo aceptados (ej: ".pdf,.docx", "image/*"). */
  accept?: string;
  /** Tamaño máximo por archivo, en bytes. */
  maxSize?: number;
  /** Permitir elegir varios archivos. */
  multiple?: boolean;
  /** Cantidad máxima de archivos (con `multiple`). */
  maxCount?: number;

  /**
   * Si se indica, los archivos válidos se SUBEN a esta URL apenas se eligen
   * (multipart/form-data, una petición por archivo). Una URL relativa se
   * resuelve contra `DYNAMIC_CONFIG.apiUrl`. Una absoluta solo se acepta si su
   * origen es el de la página, el de `apiUrl`/`api-url` o está permitido
   * explícitamente (ver `allowedOrigins`). Sin `uploadUrl`, el motor solo
   * valida y avisa con `fileSelected`, y la subida la hace el host.
   */
  uploadUrl?: string;
  /** Método HTTP de la subida. Por defecto `POST`. */
  method?: 'POST' | 'PUT' | 'PATCH';
  /** Nombre del campo del formulario multipart que lleva el archivo. Por defecto `file`. */
  fieldName?: string;
  /** Qué se envía: un formulario `multipart` (por defecto), o `binary`, solo el contenido del archivo (URLs prefirmadas de S3 y similares). */
  bodyType?: 'multipart' | 'binary';
  /** Cabeceras de la petición. Desde JavaScript puede ser una función, por ejemplo para leer un token en ese momento. */
  headers?: UploadValues;
  /** Más campos para el formulario `multipart`, junto al archivo. También admite una función. */
  data?: UploadValues;
  /** Qué parte de la respuesta es el valor del campo: `data.url`. Por defecto, la respuesta entera. */
  resultPath?: string;
  /** Dónde viene el motivo en una respuesta de error: `error.message`. Sin él se usa un mensaje según el código HTTP. */
  errorPath?: string;
  /**
   * Sustituye a la petición: el nombre de una función registrada con
   * `UXDriven.uploader` o, desde JavaScript, la propia función.
   */
  upload?: string | FileUploader;
  /** Elemento donde mostrar el avance: un `<progress>` (se le asigna `value`) o cualquier otro (se escribe `45%`). */
  progressSelector?: string;
  /** Elemento donde listar los archivos elegidos: un `<ul>`/`<ol>` (un `<li>` por archivo) o cualquier otro (texto separado por comas). */
  fileListSelector?: string;
  /** Botón que quita lo elegido y cancela la subida. Solo se ve si hay algo que quitar. */
  clearSelector?: string;
}

/** Lo que valga `null` o `undefined` no se envía. */
type Values = Record<string, string | number | boolean | null | undefined>;
export type UploadValues = Values | ((file: File) => Values | Promise<Values>);

/**
 * Sube un archivo como haga falta y devuelve el valor que tendrá el campo. Si
 * lanza un `Error`, su mensaje se muestra en el campo.
 */
export type FileUploader = (
  file: File,
  context: {
    /** Informa del avance, de 0 a 100. Opcional. */
    onProgress: (percent: number) => void;
    /** Se activa si el usuario quita el archivo o sale de la pantalla: pásalo a `fetch`. */
    signal: AbortSignal;
  },
) => unknown;

  // Para sliders/carousels
    export interface SliderConfig {
    min?: number;             // Valor mínimo
    max?: number;             // Valor máximo
    step?: number;            // Incremento
    orientation?: 'horizontal' | 'vertical'; // Orientación
  }
  // Para captchas
    export interface CaptchaConfig {
    siteKey: string;          // Clave del sitio
    theme?: 'light' | 'dark'; // Tema del captcha
    size?: 'normal' | 'compact'; // Tamaño del captcha
  } 
  // Para inputs de tipo password
    export interface PasswordConfig {
    strengthMeter?: boolean;  // Mostrar medidor de fuerza
    toggleVisibility?: boolean; // Permitir mostrar/ocultar contraseña
  }
  // Para inputs de tipo slider
    export interface SliderInputConfig {
    min?: number;             // Valor mínimo
    max?: number;             // Valor máximo
    step?: number;            // Incremento
    showValue?: boolean;      // Mostrar valor actual
  }
