import { FormControl, FormGroup, inject } from '@uxdriven/core';
import { Subscription } from 'rxjs';
import { FormFieldMapping } from '../../models/form-field-mapping.model';
import { FormConditionalLogicService } from '../conditional/form-conditional-logic.service';
import { FormSpecialControlsService } from '../controls/form-special-controls.service';
import { deepEqual } from '../../util/deep-equal';
import { isValueProperty } from '../../dom/sanitize-html';
import { FormDomValueSyncService, choicesOf, isChoiceGone } from './form-dom-value-sync.service';

interface ConnectedField {
  mapping: FormFieldMapping;
  control: FormControl;
  elements: NodeListOf<HTMLElement>;
  subscription: Subscription;
  domListeners: Array<() => void>;
  externalInstances: Map<string, any>;
  /** El valor que trae el HTML, y si el control lo tomó de ahí. */
  htmlValue: string;
  usesHtmlValue: boolean;
  /** Las opciones de unos radios o de un `<select>`. */
  choices: string[];
}

interface ManagedFormInstance {
  formGroup: FormGroup;
  formContainer: HTMLElement;
  fieldMappings: FormFieldMapping[];
  fields: ConnectedField[];
  conditionalLogic: Subscription;
}

/** Con esto, `connect` solo rehace lo que cambió en un formulario ya conectado. */
export interface FormUpdate {
  /** Los elementos que siguen y tienen otros atributos u opciones. */
  updated: Set<Element>;
  /** Un campo que el usuario no ha cambiado tomó el valor que ahora trae el HTML. */
  onHtmlValue: (controlName: string) => void;
}

/**
 * Orquestador de la sincronización DOM <-> FormGroup. Delega cada
 * responsabilidad concreta a un servicio dedicado:
 * - FormConditionalLogicService: visibilidad condicional (showIf/hideIf).
 * - FormSpecialControlsService: editores/widgets externos (Quill, Flatpickr,
 *   reCAPTCHA, range/color/multi-select, autocomplete, password toggle).
 * - FormDomValueSyncService: lectura/escritura de valores y clases de
 *   validación entre el FormControl y el elemento del DOM.
 *
 * Este servicio solo administra el ciclo de vida de cada formulario
 * conectado (conexión, desconexión y forzado de actualización).
 */
export class FormDomSynchronizerService {
  private managedForms = new Map<string, ManagedFormInstance>();

  private conditionalLogic = inject(FormConditionalLogicService);
  private specialControls = inject(FormSpecialControlsService);
  private valueSync = inject(FormDomValueSyncService);

  /**
   * Conecta un FormGroup con elementos del DOM
   */
  public connect(
    formInstanceId: string,
    formGroup: FormGroup,
    formContainer: HTMLElement,
    fieldMappings: FormFieldMapping[],
    allowedOrigins: string[] = [],
    onError: (message: string) => void = (message) => console.warn(message),
    update?: FormUpdate,
  ): void {
    if (!update) this.disconnect(formInstanceId);
    const instance = this.managedForms.get(formInstanceId);
    instance?.conditionalLogic.unsubscribe();
    const keyOf = ({ controlName, domSelector }: FormFieldMapping) => `${controlName} ${domSelector}`;
    const previous = new Map(instance?.fields.map((field) => [keyOf(field.mapping), field]));

    const fields = fieldMappings.flatMap((mapping): ConnectedField[] => {
      const control = formGroup.get(mapping.controlName) as FormControl | null;
      const elements = formContainer.querySelectorAll(
        mapping.domSelector,
      ) as NodeListOf<HTMLElement>;

      if (!control) {
        console.warn(
          `SYNC_SVC (${formInstanceId} - ${mapping.controlName}): FormControl no encontrado.`,
        );
        return [];
      }
      if (elements.length === 0) {
        console.warn(
          `SYNC_SVC (${formInstanceId} - ${mapping.controlName}): Elemento DOM no encontrado para el selector '${mapping.domSelector}'.`,
        );
        return [];
      }

      const old = previous.get(keyOf(mapping));
      const isSame = old?.control === control && old.elements.length === elements.length && [...elements].every((element, i) => element === old.elements[i]);
      if (old) {
        if (isSame && deepEqual(old.mapping, mapping)) {
          previous.delete(keyOf(mapping));
          this.refreshField(old, formContainer, update!);
          return [old];
        }
        this.releaseField(old);
      }

      if (mapping.valueProperty && !isValueProperty(elements[0], mapping.valueProperty)) {
        onError(`${mapping.controlName}: "valueProperty" no puede ser "${mapping.valueProperty}" en <${elements[0].localName}>.`);
      }
      const field = this.connectField(control, elements, mapping, formContainer, allowedOrigins, !isSame);
      if (old && update) {
        // Otro elemento, u otras reglas, para el mismo campo: si el HTML trae ahora otro valor, cuenta igual.
        Object.assign(field, { usesHtmlValue: old.usesHtmlValue, htmlValue: old.htmlValue, choices: old.choices });
        this.refreshField(field, formContainer, update, true);
      }
      return [field];
    });
    previous.forEach((field) => this.releaseField(field));

    // La lógica condicional va AL FINAL: su primera evaluación es síncrona y
    // necesita que cada control ya tenga su valor inicial (el del HTML, el
    // defaultValue o los datos iniciales). Si corriera antes, evaluaría
    // condiciones con valores todavía vacíos.
    const conditionalLogic = this.conditionalLogic.setupConditionalLogic(formGroup, formContainer, fieldMappings);
    this.managedForms.set(formInstanceId, { formGroup, formContainer, fieldMappings, fields, conditionalLogic });
  }

  private connectField(
    control: FormControl,
    elements: NodeListOf<HTMLElement>,
    mapping: FormFieldMapping,
    formContainer: HTMLElement,
    allowedOrigins: string[],
    withValue: boolean,
  ): ConnectedField {
    const externalInstances = new Map<string, any>();

    // 1. Inicializar controles especiales ANTES de los listeners
    this.specialControls.initializeSpecialControls(elements, mapping, control, formContainer, externalInstances);

    // 2. Configurar atributos de validación nativos
    this.valueSync.setupNativeValidationAttributes(elements, mapping);

    // 3. Configurar listeners del DOM
    const domListeners = this.valueSync.setupDomToFormSync(control, elements, mapping);

    // 4. Configurar suscripciones al FormGroup
    const subscription = this.valueSync.setupFormToDomSync(control, elements, mapping, formContainer, externalInstances);

    // 5. Adoptar el valor que ya trae el HTML (si el control no tiene uno
    //    propio) y aplicar el estado inicial
    const usesHtmlValue = control.value === '' && mapping.defaultValue === undefined && !mapping.valueProperty;
    this.valueSync.adoptInitialDomValue(control, elements, mapping);
    this.valueSync.updateSingleControlDomState(control, elements, mapping, formContainer, externalInstances, withValue);

    // 6. Configurar autocomplete si existe
    if (mapping.autoCompleteConfig) {
      this.specialControls.setupAutocomplete(control, elements, mapping, formContainer, externalInstances, allowedOrigins);
    }

    // 7. Configurar password si existe
    if (mapping.passwordConfig) {
      this.specialControls.setupPasswordToggle(elements, mapping, formContainer);
    }
    return { mapping, control, elements, subscription, domListeners, externalInstances, usesHtmlValue, htmlValue: this.valueSync.htmlValue(elements), choices: choicesOf(elements) };
  }

  /** El campo es el mismo, pero algo a su alrededor pudo cambiar. No toca lo que se esté escribiendo. */
  private refreshField(field: ConnectedField, formContainer: HTMLElement, { updated, onHtmlValue }: FormUpdate, isNew = false): void {
    const { control, elements, mapping, externalInstances } = field;
    if (isNew || Array.from(elements).some((element) => updated.has(element))) {
      this.valueSync.setupNativeValidationAttributes(elements, mapping);
      const htmlValue = this.valueSync.htmlValue(elements);
      const hasPartialInput = Array.from(elements).some((element) => (element as HTMLInputElement).validity?.badInput);
      const choices = choicesOf(elements);
      if (isChoiceGone(control.value, field.choices, choices)) {
        // Lo elegido ya no existe: vuelve a contar lo que dice la pantalla.
        const { defaultValue } = mapping;
        if (defaultValue === undefined) this.valueSync.adoptHtmlValue(control, elements, mapping);
        else control.setValue(isChoiceGone(defaultValue, [String(defaultValue)], choices) ? '' : defaultValue);
        control.markAsPristine();
      } else if (field.usesHtmlValue && htmlValue !== field.htmlValue && control.pristine && !hasPartialInput) {
        this.valueSync.adoptHtmlValue(control, elements, mapping);
        onHtmlValue(mapping.controlName);
      } else {
        this.valueSync.adoptInitialDomValue(control, elements, mapping);
        this.valueSync.reapplyChoice(control, elements, mapping, externalInstances);
      }
      field.htmlValue = htmlValue;
      if (choices.length > 0) field.choices = choices;
    }
    this.valueSync.updateSingleControlDomState(control, elements, mapping, formContainer, externalInstances, false);
  }

  private releaseField({ subscription, domListeners, externalInstances }: ConnectedField): void {
    subscription.unsubscribe();
    domListeners.forEach((unlistenFn) => unlistenFn());
    this.specialControls.destroyExternalInstances(externalInstances);
  }

  /**
   * Método auxiliar para forzar reevaluación de lógica condicional
   */
  public reevaluateConditionalLogic(formInstanceId: string): void {
    const instance = this.managedForms.get(formInstanceId);
    if (!instance) return;

    instance.formGroup.updateValueAndValidity({ onlySelf: false, emitEvent: true });
  }

  /**
   * Verifica si un campo es actualmente visible
   */
  public isFieldVisible(formInstanceId: string, controlName: string): boolean {
    const instance = this.managedForms.get(formInstanceId);
    if (!instance) return false;

    const mapping = instance.fieldMappings.find((m) => m.controlName === controlName);
    if (!mapping || (!mapping.showIf && !mapping.hideIf)) return true;

    const element = instance.formContainer.querySelector(mapping.domSelector) as HTMLElement;
    if (!element) return true;

    const target = this.conditionalLogic.findVisibilityTarget(element, mapping, {
      container: instance.formContainer,
      mappings: instance.fieldMappings,
    });
    return target ? target.style.display !== 'none' : true;
  }

  /**
   * Desconecta un formulario
   */
  public disconnect(formInstanceId: string): void {
    const instance = this.managedForms.get(formInstanceId);
    if (instance) {
      instance.conditionalLogic.unsubscribe();
      instance.fields.forEach((field) => this.releaseField(field));
      this.managedForms.delete(formInstanceId);
    }
  }

  /**
   * Desconecta todos los formularios
   */
  public disconnectAll(): void {
    this.managedForms.forEach((_instance, id) => {
      this.disconnect(id);
    });
  }

  /**
   * Fuerza actualización del DOM. Con `withValue` en `false`, solo el estado y los mensajes.
   */
  public forceDomUpdateForForm(formInstanceId: string, withValue = true): void {
    const instance = this.managedForms.get(formInstanceId);
    if (!instance) {
      console.warn(`SYNC_SVC (${formInstanceId}): No se encontró instancia para forzar la actualización.`);
      return;
    }

    instance.fields.forEach(({ control, elements, mapping, externalInstances }) =>
      this.valueSync.updateSingleControlDomState(control, elements, mapping, instance.formContainer, externalInstances, withValue),
    );
  }
}
