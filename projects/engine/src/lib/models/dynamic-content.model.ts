import { SafeHtml } from '@uxdriven/core';
import { UIComponent } from './component.model';
import {
  ButtonConfig,
  FormFieldMapping,
} from './form-field-mapping.model';

export interface ApiDrivenContent {
  /** Componentes de la sección, en lugar de `htmlComponent` (ver docs/components.md) */
  components?: UIComponent[];
  /** El HTML crudo. Obligatorio si no hay `components` */
  htmlComponent?: string;
  /** El CSS para este contenido */
  cssComponent?: string;
  /** Hojas de estilo externas que necesita la sección (Bootstrap, Tailwind compilado...). Solo se cargan desde orígenes de confianza. */
  cssLinks?: string[];
  /** Un ID único para este bloque de contenido/CSS */
  id_DocumentHTMLCSS: string;
  /** Configuración adicional, como un ID de formulario o nombre */
  configuracion?: string;
  /** Un ID específico para el formulario (si es diferente de id_DocumentHTMLCSS) */
  formId?: string;
  /** Los mapeos para el FormDomSynchronizerService */
  formMappings?: FormFieldMapping[];
  /** Datos iniciales para el FormGroup */
  formInitialData?: any;
  /** Validadores para el FormGroup */
  validators?: any[];
  /** Otros datos adicionales */
  otros?: any;
  /** Configuración de botones */
  buttonConfigs?: ButtonConfig[];
  /** Mapeos de datos para actualizar el DOM */
  dataBindings?: DataBinding[];
  /** Mapeos de tablas para renderizar datos */
  tableBindings?: TableBinding[];
  /** Tipo de renderizado: 'static' para contenido estático, 'dynamic' para contenido dinámico */
  renderType: 'static' | 'dynamic';
  /** Un ID opcional para identificar el contenido dinámico */
  dynamicContentId?: string;
}

export interface DataBinding {
  selector: string; // El ID del elemento en el DOM que se va a actualizar
  value: string | number | boolean | null | undefined; // El valor a mostrar
}

export interface DisplayableDynamicContent extends ApiDrivenContent {
  safeHtml: SafeHtml; // Contenido HTML seguro
  styleId?: string; // ID generado para la etiqueta <style>
}

export interface DynamicApiResponse {
  ok: boolean; // Indica si la petición fue exitosa
  doc: DynamicContentPayload[]; // Un array de objetos DynamicContentPayload
}
export interface DynamicContentPayload {
  url?: string; // La URL de la API
  htmlComponent?: string; // El HTML crudo
  cssComponent?: string; // El CSS para este contenido
  id_DocumentHTMLCSS: string; // Un ID único para este bloque de contenido/CSS
  formId?: string; // Un ID específico para el formulario (si es diferente de id_DocumentHTMLCSS)
  formMappings?: FormFieldMapping[]; // Los mapeos para el FormDomSynchronizerService
  formInitialData?: any; // Datos iniciales para el FormGroup
  validators?: any[]; // Validadores para el FormGroup
  otros?: any; // Otros datos adicionales
  buttonConfigs?: ButtonConfig[]; // Configuración de botones
  dataBindings?: DataBinding[]; // Mapeos de datos para actualizar el DOM
  tableBindings?: TableBinding[]; // Mapeos de tablas para renderizar datos
  renderType: 'static' | 'dynamic'; // Tipo de renderizado: 'static' para contenido estático, 'dynamic' para contenido dinámico
  dynamicContentId?: string; // Un ID opcional para identificar el contenido dinámico
}

export interface DynamicClickPayload {
  sourceId?: string; // Un identificador opcional para saber de qué contenido dinámico vino el clic
  action: string; // El nombre de la acción (ej. el 'name' o 'data-action' del botón)
  clickedElement?: HTMLElement; // El elemento HTML que fue clickeado (opcional)
  originalEvent?: Event; // El evento original del DOM (opcional)
  args?: Array<string | number | boolean | null>; // Los argumentos: en `@click="borrar(5)"`, `[5]`
  value?: any; // Con `@input` o `@change`, el valor del campo
  payload?: any; // Cualquier dato adicional que se quiera enviar con el clic
  formId?: string; // Un ID de formulario asociado al clic, si aplica
  formData?: { [key: string]: any }; // Datos del formulario asociados al clic, si aplica
  // --- MEJORAS PRO: Metadatos de estado ---
  formIsValid?: boolean; // Indica si el formulario es válido en el momento del clic
  formErrors?: any; // Lista de errores actuales (si es inválido)
}

export interface DynamicFormSubmited {
  formId?: string;
  data: any;
}

export interface DynamicFormDataPayload {
  sourceId?: string; // Un identificador opcional para el origen del formulario
  formName?: string; // El 'name' del formulario, si lo tiene
  data: { [key: string]: any }; // Los datos del formulario como un objeto clave-valor
}

export interface TableBindingAction {
  label: string; // Texto del botón (ej. 'Editar')
  action: string; // La acción a emitir (ej. 'edit-user')
  cssClass?: string; // Clases CSS para el botón (ej. 'btn btn-sm btn-primary')
}

export interface TableBinding {
  tableSelector: string; // El selector CSS para encontrar la <table> en el htmlComponent
  columns: TableBindingColumn[]; // La definición de las columnas
  data: any[]; // El array de objetos a renderizar
  actions?: TableBindingAction[]; // Opcional: acciones para cada fila
}

export interface TableBindingColumn {
  key: string; // La clave del objeto de datos (ej. 'firstName')
  header: string; // El texto que se mostrará en el <thead> (ej. 'Nombre')
  isHtml?: boolean; // Opcional: si el contenido es HTML y no texto plano
}


export interface DisplayableInAppComponent extends ApiDrivenContent {
  // Hereda de ApiDrivenContent
  safeHtml: SafeHtml;
}