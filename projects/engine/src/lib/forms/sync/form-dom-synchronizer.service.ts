import { FormControl, FormGroup, inject } from '@uxdriven/core';
import { Subscription } from 'rxjs';
import { FormFieldMapping } from '../../models/form-field-mapping.model';
import { FormConditionalLogicService } from '../conditional/form-conditional-logic.service';
import { FormSpecialControlsService } from '../controls/form-special-controls.service';
import { isValueProperty } from '../../dom/sanitize-html';
import { FormDomValueSyncService } from './form-dom-value-sync.service';

interface ManagedFormInstance {
  formGroup: FormGroup;
  formContainer: HTMLElement;
  fieldMappings: FormFieldMapping[];
  subscriptions: Subscription;
  domListeners: Array<() => void>;
  externalInstances: Map<string, any>;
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
  ): void {
    this.disconnect(formInstanceId);

    const instanceSubscriptions = new Subscription();
    const instanceDomListeners: Array<() => void> = [];
    const externalInstances = new Map<string, any>();

    // Configurar los mappings individuales
    fieldMappings.forEach((mapping) => {
      const control = formGroup.get(mapping.controlName) as FormControl | null;
      const elements = formContainer.querySelectorAll(
        mapping.domSelector,
      ) as NodeListOf<HTMLElement>;

      if (!control) {
        console.warn(
          `SYNC_SVC (${formInstanceId} - ${mapping.controlName}): FormControl no encontrado.`,
        );
        return;
      }
      if (elements.length === 0) {
        console.warn(
          `SYNC_SVC (${formInstanceId} - ${mapping.controlName}): Elemento DOM no encontrado para el selector '${mapping.domSelector}'.`,
        );
        return;
      }

      if (mapping.valueProperty && !isValueProperty(elements[0], mapping.valueProperty)) {
        onError(`${mapping.controlName}: "valueProperty" no puede ser "${mapping.valueProperty}" en <${elements[0].localName}>.`);
      }

      // 1. Inicializar controles especiales ANTES de los listeners
      this.specialControls.initializeSpecialControls(elements, mapping, control, formContainer, externalInstances);

      // 2. Configurar atributos de validación nativos
      this.valueSync.setupNativeValidationAttributes(elements, mapping);

      // 3. Configurar listeners del DOM
      const domToFormListeners = this.valueSync.setupDomToFormSync(control, elements, mapping);
      instanceDomListeners.push(...domToFormListeners);

      // 4. Configurar suscripciones al FormGroup
      const formToDomSubscriptions = this.valueSync.setupFormToDomSync(
        control,
        elements,
        mapping,
        formContainer,
        externalInstances,
      );
      instanceSubscriptions.add(formToDomSubscriptions);

      // 5. Adoptar el valor que ya trae el HTML (si el control no tiene uno
      //    propio) y aplicar el estado inicial
      this.valueSync.adoptInitialDomValue(control, elements, mapping);
      this.valueSync.updateSingleControlDomState(control, elements, mapping, formContainer, externalInstances);

      // 6. Configurar autocomplete si existe
      if (mapping.autoCompleteConfig) {
        this.specialControls.setupAutocomplete(control, elements, mapping, formContainer, externalInstances, allowedOrigins);
      }

      // 7. Configurar password si existe
      if (mapping.passwordConfig) {
        this.specialControls.setupPasswordToggle(elements, mapping, formContainer);
      }
    });

    // La lógica condicional va AL FINAL: su primera evaluación es síncrona y
    // necesita que cada control ya tenga su valor inicial (el del HTML, el
    // defaultValue o los datos iniciales). Si corriera antes, evaluaría
    // condiciones con valores todavía vacíos.
    instanceSubscriptions.add(
      this.conditionalLogic.setupConditionalLogic(formGroup, formContainer, fieldMappings),
    );

    this.managedForms.set(formInstanceId, {
      formGroup,
      formContainer,
      fieldMappings,
      subscriptions: instanceSubscriptions,
      domListeners: instanceDomListeners,
      externalInstances,
    });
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
      instance.subscriptions.unsubscribe();
      instance.domListeners.forEach((unlistenFn) => unlistenFn());
      this.specialControls.destroyExternalInstances(instance.externalInstances);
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
   * Fuerza actualización del DOM
   */
  public forceDomUpdateForForm(formInstanceId: string): void {
    const instance = this.managedForms.get(formInstanceId);
    if (!instance) {
      console.warn(`SYNC_SVC (${formInstanceId}): No se encontró instancia para forzar la actualización.`);
      return;
    }

    instance.fieldMappings.forEach((mapping) => {
      const control = instance.formGroup.get(mapping.controlName) as FormControl | null;
      const elements = instance.formContainer.querySelectorAll(mapping.domSelector) as NodeListOf<HTMLElement>;
      if (control && elements.length > 0) {
        this.valueSync.updateSingleControlDomState(
          control,
          elements,
          mapping,
          instance.formContainer,
          instance.externalInstances,
        );
      }
    });
  }
}
