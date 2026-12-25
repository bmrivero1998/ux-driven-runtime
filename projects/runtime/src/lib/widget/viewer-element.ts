import { EventEmitter } from '@uxdriven/core';
import {
  ApiDrivenContent,
  ControlChangeEvent,
  DynamicClickPayload,
  FilePayload,
  FileUploadChange,
  ScreenContext,
  ScreenDescription,
  ScreenModule,
  StepChange,
} from '@uxdriven/engine';
import { ContentChange } from '../content/dynamic-viewer.service';
import { ErrorCode } from './log-errors';

/**
 * `<ux-driven-viewer>` visto desde la página. El componente comprueba al
 * compilar que tiene estas propiedades y estos eventos, ni más ni menos.
 */

/** Sus propiedades. Las de texto, número y booleanas también son atributos: `apiUrl` es `api-url`. */
export interface ViewerProperties {
  /** De dónde pedir la pantalla: su descripción (`{ title, data, components }`) o un arreglo de secciones. */
  apiUrl?: string;
  /** La pantalla, descrita: `{ data, components }`, o un arreglo de secciones. */
  localSchema?: ScreenDescription | ApiDrivenContent | ApiDrivenContent[] | object;
  /** Un archivo de pantalla: su URL (del mismo origen) o el módulo ya importado. */
  screen?: string | ScreenModule;
  /** La ruta, los datos comunes y los `stores` que ve la pantalla. Se asigna antes que `screen`; `createApp` lo hace solo. */
  screenContext?: ScreenContext;
  /** Un `FormGroup` propio (también de Angular) donde reunir los formularios. */
  externalForm?: object;
  /** Valores iniciales de los campos, por su nombre. */
  initialData?: any;
  modalEndpoint?: string;
  modalContext?: any;
  modalSchema?: any;
  /** Píxeles que se dejan libres arriba al ir a un ancla, si la página tiene un menú fijo. */
  scrollOffset?: number;
  /** Separación en píxeles entre secciones. */
  gridGap?: number;
  /** El botón "volver arriba". Por defecto `true`. */
  showBackToTop?: boolean;
  /** Píxeles de scroll antes de que aparezca ese botón. Por defecto 400. */
  backToTopThreshold?: number;
  /** Otros orígenes a los que el contenido puede enviar datos del usuario. */
  allowedOrigins?: string[];
  /** Hojas de estilo que carga el widget: Bootstrap, la tuya... */
  stylesheets?: string[];
  /** Clases para un campo inválido. Por defecto `is-invalid`; con un texto vacío, ninguna. */
  errorClass?: string;
  /** Clases para un campo válido. Por defecto `is-valid`; con un texto vacío, ninguna. */
  successClass?: string;
  /** Con `false`, un fallo al cargar solo se informa con `errorOccurred`. */
  showErrorPage?: boolean;
  /** Escribe en la consola cada evento interno. */
  debug?: boolean;
  /** Milisegundos de espera antes de `formStateChanged`. Por defecto 150. */
  formStateDebounce?: number;
}

/** Los valores de todos los formularios y su estado. */
export interface FormStateSnapshot {
  value: any;
  valid: boolean;
  invalid: boolean;
  dirty: boolean;
  pristine: boolean;
  touched: boolean;
  pending: boolean;
}

/** Sus eventos: cada uno, con lo que lleva en `event.detail`. */
export interface ViewerEvents {
  /** Se envió un formulario válido: `{ [formId]: { campo: valor } }`. */
  formSubmit: any;
  /** Se pulsó un botón con una acción. */
  actionTriggered: DynamicClickPayload;
  modalResult: any;
  /** Algo falló: el motivo. */
  errorOccurred: string;
  /** La pantalla ya está pintada. */
  ready: boolean;
  fileSelected: FilePayload;
  /** Avance y resultado de la subida de un archivo. */
  fileUploadChanged: FileUploadChange;
  /** Cambió el paso de un formulario por pasos. */
  stepChanged: StepChange;
  /** Cambió el contenido en pantalla: `detail.mode` dice cómo. */
  contentUpdated: ContentChange;
  /** Cambió un campo. */
  controlChanged: ControlChangeEvent;
  /** Cambió algún formulario: los valores de todos. */
  formStateChanged: FormStateSnapshot;
}

/** El evento que recibe quien escucha. En `errorOccurred`, `code` dice qué pasó sin depender del idioma. */
export type ViewerEvent<K extends keyof ViewerEvents> = CustomEvent<ViewerEvents[K]> & (K extends 'errorOccurred' ? { readonly code?: ErrorCode } : unknown);

/** Lo mismo, visto desde el componente. */
export type ViewerOutputs = { [Name in keyof ViewerEvents]: EventEmitter<ViewerEvents[Name]> };

/** El elemento `<ux-driven-viewer>`. */
export interface UXDrivenViewerElement extends HTMLElement, ViewerProperties {
  /** Actualiza las secciones recibidas, por su `id_DocumentHTMLCSS`, sin tocar las demás. */
  updateSections(sections: unknown): ContentChange;
  /** Vuelve a pedir el contenido a `apiUrl`. */
  refresh(): void;
  addEventListener<K extends keyof ViewerEvents>(
    type: K,
    listener: (this: UXDrivenViewerElement, event: ViewerEvent<K>) => unknown,
    options?: boolean | AddEventListenerOptions,
  ): void;
  addEventListener<K extends keyof HTMLElementEventMap>(
    type: K,
    listener: (this: UXDrivenViewerElement, event: HTMLElementEventMap[K]) => unknown,
    options?: boolean | AddEventListenerOptions,
  ): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void;
  removeEventListener<K extends keyof ViewerEvents>(
    type: K,
    listener: (this: UXDrivenViewerElement, event: ViewerEvent<K>) => unknown,
    options?: boolean | EventListenerOptions,
  ): void;
  removeEventListener<K extends keyof HTMLElementEventMap>(
    type: K,
    listener: (this: UXDrivenViewerElement, event: HTMLElementEventMap[K]) => unknown,
    options?: boolean | EventListenerOptions,
  ): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions): void;
}
