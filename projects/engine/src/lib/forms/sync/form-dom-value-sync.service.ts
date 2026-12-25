import { AbstractControl, FormControl, Renderer2, RendererFactory2, ValidationErrors, inject } from '@uxdriven/core';
import { Subscription } from 'rxjs';
import { FormFieldMapping } from '../../models/form-field-mapping.model';
import { DYNAMIC_CONFIG } from '../../config/dynamic-config.token';
import { FormSpecialControlsService } from '../controls/form-special-controls.service';
import { InputMaskingService } from '../controls/input-masking.service';
import { es } from '../../i18n/es';
import { text } from '../../i18n/i18n';
import { afterPress } from '../../dom/after-press';
import { isValueProperty, sanitizeHtml } from '../../dom/sanitize-html';
import { serverErrorOf, serverErrorWins } from '../validation/field-errors';

/** Mensaje de último recurso, por la clave del error en minúsculas. Recibe lo que informa el validador: `{requiredLength}`, por ejemplo. */
const defaultMessage = (key: string, details?: unknown): string | undefined =>
  Object.hasOwn(es.errors, key) ? text(`errors.${key as keyof typeof es.errors}`, Object(details)) : undefined;

/** Los que avisan con `change` y no con cada paso intermedio. */
const CHANGES_AT_ONCE = ['checkbox', 'radio', 'file', 'date', 'datetime-local', 'month', 'week', 'time', 'color'];

/** El evento con el que un elemento avisa de que el usuario cambió su valor. */
export const changeEventOf = (element: Element): 'input' | 'change' =>
  element instanceof HTMLInputElement && CHANGES_AT_ONCE.includes(element.type) ? 'change' : 'input';
export const isCheckable = (el: Element): boolean => el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio');

/** Lo que se puede elegir en unos radios o en un `<select>`. */
export const choicesOf = (elements: ArrayLike<Element>): string[] =>
  Array.from(elements).flatMap((el) =>
    el instanceof HTMLSelectElement ? Array.from(el.options, ({ value }) => value) : (el as HTMLInputElement).type === 'radio' ? [(el as HTMLInputElement).value] : [],
  );

/** ¿Lo elegido estaba entre las opciones y ya no? Sin ninguna opción aún no se sabe: pueden estar llegando. */
export function isChoiceGone(value: unknown, before: string[], now: string[]): boolean {
  const chosen = [value ?? []].flat().map(String);
  return now.length > 0 && chosen.some((item) => before.includes(item)) && !chosen.some((item) => now.includes(item));
}

/**
 * Sincronización bidireccional de valores entre el DOM y un FormControl:
 * lee el valor del elemento nativo hacia el control (DOM -> Form), y aplica
 * valor/estado/clases de validación del control hacia el elemento
 * (Form -> DOM). Delega la actualización de controles especiales
 * (range/color/multi-select/editores externos) a FormSpecialControlsService.
 */
export class FormDomValueSyncService {
  private renderer: Renderer2;
  private config = inject(DYNAMIC_CONFIG, { optional: true });
  private specialControls = inject(FormSpecialControlsService);
  private inputMasking = inject(InputMaskingService);

  // Se leen en cada uso (no al construir): el widget puede cambiar las clases
  // (`error-class` / `success-class`) después de arrancar.
  private get ERROR_CLASSES(): string[] {
    return (this.config?.errorClassName ?? 'is-invalid').split(/\s+/).filter(Boolean);
  }
  private get SUCCESS_CLASSES(): string[] {
    return (this.config?.successClassName ?? 'is-valid').split(/\s+/).filter(Boolean);
  }

  static readonly deps = [RendererFactory2];

  constructor(rendererFactory: RendererFactory2) {
    this.renderer = rendererFactory.createRenderer(null, null);
  }

  /**
   * Configura atributos nativos HTML5 basándose en la configuración de validación
   */
  public setupNativeValidationAttributes(elements: NodeListOf<HTMLElement>, mapping: FormFieldMapping): void {
    if (!mapping.validatorConfig) return;

    elements.forEach((el) => {
      if (el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement) {
        mapping.validatorConfig?.forEach((validator) => {
          // Mismo criterio que resolveValidator: el tipo no distingue mayúsculas.
          switch (validator.type.toLowerCase()) {
            case 'required':
              this.renderer.setAttribute(el, 'required', '');
              // En un radio lo lleva el grupo: el rol `radio` no lo admite.
              if (el.type !== 'radio') this.renderer.setAttribute(el, 'aria-required', 'true');
              break;
            case 'min':
              this.renderer.setAttribute(el, 'min', String(validator.value));
              break;
            case 'max':
              this.renderer.setAttribute(el, 'max', String(validator.value));
              break;
            case 'minlength':
              // Con máscara, el validador mide el valor limpio (sin literales)
              // y el atributo nativo mediría el texto con guiones/paréntesis:
              // truncaría lo que el usuario escribe. El largo lo da la máscara.
              if (!mapping.inputMask) this.renderer.setAttribute(el, 'minlength', String(validator.value));
              break;
            case 'maxlength':
              if (!mapping.inputMask) this.renderer.setAttribute(el, 'maxlength', String(validator.value));
              break;
            case 'pattern':
              this.renderer.setAttribute(el, 'pattern', String(validator.value));
              break;
            case 'email':
              if (el instanceof HTMLInputElement && el.type === 'text') {
                this.renderer.setAttribute(el, 'type', 'email');
              }
              break;
          }
        });
      }
    });
  }

  /**
   * Configura listeners DOM -> FormGroup
   */
  public setupDomToFormSync(
    control: FormControl,
    elements: NodeListOf<HTMLElement>,
    mapping: FormFieldMapping,
  ): Array<() => void> {
    const listeners: Array<() => void> = [];

    elements.forEach((el) => {
      const eventToListen = mapping.eventType || changeEventOf(el);

      const unlisten = this.renderer.listen(el, eventToListen, (event: Event) => {
        // Un radio que se desmarca (perdió el check frente a otro del mismo
        // grupo) no debe "vaciar" el control: solo el radio que SÍ quedó
        // marcado es la fuente de verdad del nuevo valor.
        if (!mapping.valueProperty && el instanceof HTMLInputElement && el.type === 'radio' && !el.checked) {
          return;
        }

        let newValue: any;

        if (mapping.valueProperty) {
          newValue = mapping.useEventDetail
            ? (event as CustomEvent).detail
            : (event.target as Record<string, any>)[mapping.valueProperty];
        } else if (el instanceof HTMLInputElement && this.isMaskable(el, mapping)) {
          newValue = this.applyMaskToInput(el, mapping.inputMask!);
        } else if (el instanceof HTMLInputElement) {
          newValue = this.getInputValue(el, mapping);
        } else if (el instanceof HTMLSelectElement) {
          newValue = this.getSelectValue(el);
        } else if (el instanceof HTMLTextAreaElement) {
          newValue = el.value;
        } else if (mapping.toggleConfig) {
          newValue = this.getToggleValue(el, mapping);
        } else {
          // El elemento no es un control del que se pueda leer un valor (p. ej.
          // un contenedor mapeado por error). El `input` de sus hijos burbujea
          // hasta aquí: sin esta salida, cada tecla vaciaría el control.
          return;
        }

        if (!this.valuesEqual(control.value, newValue)) {
          control.setValue(newValue, { emitEvent: true });
          // Un cambio hecho por el usuario ensucia el control (igual que hace
          // Angular con sus ControlValueAccessor). Va DESPUÉS de setValue:
          // markAsDirty refresca el DOM, y antes de setValue reescribiría el
          // input con el valor viejo.
          control.markAsDirty();
        }
      });
      listeners.push(unlisten);

      // Salir del campo lo marca como tocado: es lo que permite mostrar el
      // error de un campo obligatorio que el usuario dejó vacío.
      listeners.push(
        this.renderer.listen(el, 'blur', () => {
          // El mensaje de error mueve lo que hay debajo: quizá, el botón que se está pulsando.
          if (control.touched) return;
          // Si lo que se pulsa vacía el formulario, el campo queda como recién abierto.
          let isReset = false;
          const changes = control.valueChanges.subscribe(() => (isReset = control.pristine));
          afterPress(() => {
            changes.unsubscribe();
            if (!isReset) control.markAsTouched();
          });
        }),
      );
    });

    return listeners;
  }

  /**
   * Configura suscripciones FormGroup -> DOM
   */
  public setupFormToDomSync(
    control: AbstractControl,
    elements: NodeListOf<HTMLElement>,
    mapping: FormFieldMapping,
    container: HTMLElement,
    externalInstances: Map<string, any>,
  ): Subscription {
    const update = () =>
      this.updateSingleControlDomState(control, elements, mapping, container, externalInstances);

    // `events` unifica valor, estado, touched y pristine. Con solo
    // valueChanges/statusChanges el DOM no se enteraba de markAsTouched /
    // markAllAsTouched (p. ej. tras un submit inválido) y los errores no se pintaban.
    return control.events.subscribe(update);
  }

  /**
   * Actualiza estado del DOM (valor, disabled, clases de validación,
   * controles especiales y mensaje de error) a partir del estado actual del control.
   * Con `withValue` en `false` no escribe el valor: puede haber algo a medio escribir.
   */
  public updateSingleControlDomState(
    control: AbstractControl,
    elements: NodeListOf<HTMLElement>,
    mapping: FormFieldMapping,
    container: HTMLElement,
    externalInstances: Map<string, any>,
    withValue = true,
  ): void {
    if (elements.length === 0) return;

    const isDisabled = control.disabled;
    const serverError = serverErrorOf(control);
    const isInvalid = (control.invalid && (control.dirty || control.touched)) || serverError !== undefined;
    const isValid = control.valid && (control.dirty || control.touched) && !isInvalid;
    const value = control.value;

    elements.forEach((el) => {
      if (withValue) this.applyValueToElement(el, value, mapping, externalInstances);
      this.renderer.setProperty(el, 'disabled', isDisabled);
      this.applyValidationClasses(el, isDisabled, isInvalid, isValid);
      // En un radio lo lleva el grupo, si lo hay.
      const described = ((el as HTMLInputElement).type === 'radio' && el.closest('[role="radiogroup"]')) || el;
      if (isInvalid) {
        this.renderer.setAttribute(described, 'aria-invalid', 'true');
      } else {
        this.renderer.removeAttribute(described, 'aria-invalid');
      }
      this.specialControls.updateSpecialElements(el, value, mapping, container);
    });

    this.updateErrorMessages(control, mapping, container, serverError);
  }

  /**
   * Si el control no tiene valor propio (ni `defaultValue` ni datos
   * iniciales), adopta el que ya trae el HTML: `checked`, `<option selected>`,
   * `value="..."`. Sin esto, conectar el formulario borraba lo que el HTML
   * mostraba (un <select> quedaba en blanco y un checkbox valía '' en vez de
   * false).
   */
  public adoptInitialDomValue(
    control: AbstractControl,
    elements: NodeListOf<HTMLElement>,
    mapping: FormFieldMapping,
  ): void {
    if (mapping.defaultValue !== undefined || mapping.valueProperty) return;
    if (control.value !== '' || control.dirty) return;

    const domValue = this.readDomValue(elements, mapping);
    if (domValue === '' || domValue === null || domValue === undefined) return;
    control.setValue(domValue, { emitEvent: false });
  }

  private readDomValue(elements: NodeListOf<HTMLElement>, mapping: FormFieldMapping): any {
    const first = elements[0];
    if (first instanceof HTMLInputElement) {
      if (first.type === 'file') return undefined;
      if (first.type === 'radio') return (Array.from(elements) as HTMLInputElement[]).find((el) => el.checked)?.value;
      if (this.isMaskable(first, mapping)) return this.inputMasking.applyMask(first.value, mapping.inputMask!).clean;
      return this.getInputValue(first, mapping);
    }
    if (first instanceof HTMLSelectElement) return this.getSelectValue(first);
    return first instanceof HTMLTextAreaElement ? first.value : undefined;
  }

  /** El valor que trae el HTML (`value`, `checked`, `selected`), sin contar lo que haya escrito el usuario. */
  public htmlValue(elements: ArrayLike<HTMLElement>): string {
    return JSON.stringify(
      (Array.from(elements) as HTMLInputElement[]).map((el) =>
        el instanceof HTMLSelectElement ? Array.from(el.options).flatMap((o) => (o.defaultSelected ? [o.value] : [])) : isCheckable(el) ? el.defaultChecked : el.defaultValue,
      ),
    );
  }

  /** El HTML trae ahora otro valor: el campo pasa a tenerlo. */
  public adoptHtmlValue(control: AbstractControl, elements: NodeListOf<HTMLElement>, mapping: FormFieldMapping): void {
    this.useHtmlValue(elements);
    control.setValue(this.readDomValue(elements, mapping) ?? '');
  }

  /** Deja en los elementos el valor que trae el HTML. */
  public useHtmlValue(elements: ArrayLike<HTMLElement>): void {
    (Array.from(elements) as HTMLInputElement[]).forEach((el) => {
      if (el instanceof HTMLSelectElement) Array.from(el.options).forEach((option) => (option.selected = option.defaultSelected));
      else if (isCheckable(el)) el.checked = el.defaultChecked;
      else el.value = el.defaultValue;
    });
  }

  /** El valor de un control del navegador, como lo guarda el formulario. */
  public valueOf(el: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement, mapping: Partial<FormFieldMapping> = {}): any {
    if (el instanceof HTMLInputElement) return this.getInputValue(el, mapping);
    return el instanceof HTMLSelectElement ? this.getSelectValue(el) : el.value;
  }

  public writeValue(el: HTMLElement, value: any): void {
    this.applyValueToElement(el, value, {}, new Map());
  }

  /** Vuelve a elegir lo que tiene el control: cambiaron las opciones, no el valor. */
  public reapplyChoice(control: AbstractControl, elements: NodeListOf<HTMLElement>, mapping: FormFieldMapping, externalInstances: Map<string, any>): void {
    elements.forEach((el) => {
      if (el instanceof HTMLSelectElement || isCheckable(el)) this.applyValueToElement(el, control.value, mapping, externalInstances);
    });
  }

  /** La máscara solo aplica a inputs de texto (no a checkbox, number, date...). */
  private isMaskable(input: HTMLInputElement, mapping: Partial<FormFieldMapping>): boolean {
    return !!mapping.inputMask && ['text', 'tel', 'search', 'password', ''].includes(input.type);
  }

  /**
   * Reformatea el input según la máscara, conserva la posición del cursor y
   * devuelve el valor limpio (sin literales), que es el que guarda el control
   * y el que ven los validadores.
   */
  private applyMaskToInput(input: HTMLInputElement, mask: string): string {
    const raw = input.value;
    const caret = input.selectionStart;
    const { formatted, clean } = this.inputMasking.applyMask(raw, mask);

    if (raw !== formatted) {
      input.value = formatted;
      if (caret !== null) {
        // Sin contar lo que se descartó antes del cursor.
        const before = this.inputMasking.applyMask(raw.slice(0, caret), mask).formatted;
        const position = this.inputMasking.computeCaretPosition(before, before.length, formatted);
        try {
          input.setSelectionRange(position, position);
        } catch {
          // Algunos tipos de input no admiten selección; no es un error.
        }
      }
    }

    return clean;
  }

  private getInputValue(input: HTMLInputElement, mapping: Partial<FormFieldMapping>): any {
    switch (input.type) {
      case 'checkbox':
        return input.checked;
      case 'radio':
        return input.checked ? input.value : undefined;
      case 'range':
        return parseFloat(input.value);
      case 'number':
        return input.value === '' ? null : parseFloat(input.value);
      case 'date':
      case 'datetime-local':
      case 'month':
      case 'week':
      case 'time':
        return input.value || null;
      case 'color':
        return input.value;
      case 'file':
        return this.getFileValue(input, mapping);
      default:
        return input.value;
    }
  }

  private getSelectValue(select: HTMLSelectElement): any {
    if (select.multiple) {
      return Array.from(select.selectedOptions).map((option) => option.value);
    }
    return select.value;
  }

  private getToggleValue(el: HTMLElement, mapping: FormFieldMapping): any {
    const config = mapping.toggleConfig!;
    const isChecked =
      el.classList.contains(config.checkedClass || 'active') ||
      el.getAttribute('aria-checked') === 'true' ||
      el.hasAttribute('checked');

    return isChecked ? config.trueValue ?? true : config.falseValue ?? false;
  }

  private getFileValue(input: HTMLInputElement, mapping: Partial<FormFieldMapping>): any {
    if (!input.files || input.files.length === 0) {
      return null;
    }

    const fileConfig = mapping.fileUploadConfig;
    if (fileConfig?.multiple) {
      return Array.from(input.files);
    }

    return input.files[0];
  }

  private valuesEqual(a: any, b: any): boolean {
    if (Array.isArray(a) && Array.isArray(b)) {
      return JSON.stringify(a) === JSON.stringify(b);
    }
    return a === b;
  }

  private applyValueToElement(
    el: HTMLElement,
    value: any,
    mapping: Partial<FormFieldMapping>,
    externalInstances: Map<string, any>,
  ): void {
    if (mapping.valueProperty) {
      if (!isValueProperty(el, mapping.valueProperty)) return;
      const safe = mapping.valueProperty === 'innerHTML' ? sanitizeHtml(value) : value;
      // Reescribir el HTML movería el cursor de un `contenteditable`.
      if (mapping.valueProperty !== 'innerHTML' || el.innerHTML !== safe) this.renderer.setProperty(el, mapping.valueProperty, safe);
    } else if (el instanceof HTMLInputElement && this.isMaskable(el, mapping)) {
      // El control guarda el valor limpio; el input muestra el formateado.
      const formatted = this.inputMasking.applyMask(String(value ?? ''), mapping.inputMask!).formatted;
      if (el.value !== formatted) {
        this.renderer.setProperty(el, 'value', formatted);
      }
    } else if (el instanceof HTMLInputElement) {
      this.applyInputValue(el, value);
    } else if (el instanceof HTMLSelectElement) {
      this.applySelectValue(el, value);
    } else if (el instanceof HTMLTextAreaElement) {
      // El navegador normaliza los saltos de línea: se comparan igual, para no mover el cursor.
      const text = String(value ?? '').replace(/\r\n?/g, '\n');
      if (el.value !== text) this.renderer.setProperty(el, 'value', text);
    } else if (mapping.toggleConfig) {
      this.applyToggleValue(el, value, mapping);
    }

    if (mapping.richTextConfig || (mapping.dateTimeConfig?.pickerType && mapping.dateTimeConfig.pickerType !== 'native')) {
      this.specialControls.updateExternalWidgets(mapping as FormFieldMapping, value, externalInstances);
    }
  }

  private applyInputValue(input: HTMLInputElement, value: any): void {
    switch (input.type) {
      case 'checkbox':
        this.renderer.setProperty(input, 'checked', !!value);
        break;
      case 'radio':
        this.renderer.setProperty(input, 'checked', value !== null && value !== undefined && input.value === String(value));
        break;
      case 'file':
        // Un input de archivo no admite que se le asigne un valor (lanza
        // InvalidStateError); lo único permitido es vaciarlo.
        if (value == null && input.value !== '') {
          this.renderer.setProperty(input, 'value', '');
        }
        break;
      case 'range':
      case 'number': {
        const numValue = value != null ? value : '';
        // Es el mismo número: escribir "1.0" de camino a "1.05" no debe dejar "1".
        if (input.value !== String(numValue) && (input.value === '' || numValue === '' || Number(input.value) !== Number(numValue))) {
          this.renderer.setProperty(input, 'value', numValue);
        }
        break;
      }
      default:
        // Un control vacío puede valer `null`: escribir '' borraría una fecha a medio poner.
        if (input.value !== (value ?? '')) {
          this.renderer.setProperty(input, 'value', value ?? '');
        }
    }
  }

  private applySelectValue(select: HTMLSelectElement, value: any): void {
    if (select.multiple && Array.isArray(value)) {
      Array.from(select.options).forEach((option) => {
        this.renderer.setProperty(option, 'selected', value.includes(option.value));
      });
    } else {
      this.renderer.setProperty(select, 'value', value ?? '');
    }
  }

  private applyToggleValue(el: HTMLElement, value: any, mapping: Partial<FormFieldMapping>): void {
    const config = mapping.toggleConfig!;
    const targetValue = config.trueValue ?? true;
    const shouldBeChecked = value === targetValue;

    const checkedClass = config.checkedClass || 'active';
    if (shouldBeChecked) {
      this.renderer.addClass(el, checkedClass);
      this.renderer.setAttribute(el, 'aria-checked', 'true');
    } else {
      this.renderer.removeClass(el, checkedClass);
      this.renderer.setAttribute(el, 'aria-checked', 'false');
    }
  }

  private applyValidationClasses(el: HTMLElement, isDisabled: boolean, isInvalid: boolean, isValid: boolean): void {
    const wanted = isDisabled ? ['disabled'] : isInvalid ? this.ERROR_CLASSES : isValid ? this.SUCCESS_CLASSES : [];
    for (const cls of [...this.ERROR_CLASSES, ...this.SUCCESS_CLASSES, 'disabled']) {
      if (!wanted.includes(cls)) this.renderer.removeClass(el, cls);
    }
    wanted.forEach((cls) => this.renderer.addClass(el, cls));
  }

  private updateErrorMessages(control: AbstractControl, mapping: FormFieldMapping, container: HTMLElement, serverError?: string): void {
    if (!mapping.errorDisplaySelector) return;

    const errorEl = container.querySelector(mapping.errorDisplaySelector);
    if (!(errorEl instanceof HTMLElement)) return;

    const isInvalid = control.invalid && (control.dirty || control.touched);

    if (isInvalid && control.errors && !serverErrorWins(control)) {
      const finalMessage = this.resolveErrorMessage(control.errors, mapping);

      this.renderer.setProperty(errorEl, 'textContent', finalMessage);
    } else {
      this.renderer.setProperty(errorEl, 'textContent', serverError === undefined ? '' : serverError || text('form.invalidValue'));
    }
  }

  /**
   * Elige el mensaje del primer error del control. Prioridad: mensaje del
   * validador en el JSON > mensaje del validador asíncrono > mensaje que trae
   * el propio error (archivos) > `defaultErrorMessages` global > genérico.
   *
   * Se busca por la CLAVE del error que reporta el validador, que no siempre
   * coincide con el `type` del JSON: `requiredTrue` reporta `required`.
   */
  private resolveErrorMessage(errors: ValidationErrors, mapping: FormFieldMapping): string {
    const errorKey = Object.keys(errors)[0];
    const key = errorKey.toLowerCase();

    const fromValidatorConfig = mapping.validatorConfig?.find((v) => {
      const type = v.type.toLowerCase();
      return type === key || (key === 'required' && type === 'requiredtrue');
    })?.message;

    const fromAsyncValidator =
      mapping.asyncValidator?.errorKey.toLowerCase() === key ? mapping.asyncValidator.message : undefined;

    const errorValue = errors[errorKey];
    // Los errores que traen su propio motivo: una lista de textos (archivos
    // rechazados) o un texto (fallo de una subida).
    const fromErrorItself =
      Array.isArray(errorValue) && typeof errorValue[0] === 'string'
        ? errorValue[0]
        : typeof errorValue === 'string'
          ? errorValue
          : undefined;

    const defaults = this.config?.defaultErrorMessages;

    return (
      fromValidatorConfig ||
      fromAsyncValidator ||
      fromErrorItself ||
      defaults?.[key] ||
      defaults?.[errorKey] ||
      defaultMessage(key, errorValue) ||
      defaults?.['generic'] ||
      text('errors.generic')
    );
  }
}
