import {
  AbstractControl,
  AfterViewInit,
  ComponentDef,
  DomSanitizer,
  ElementRef,
  EventEmitter,
  FormBuilder,
  FormGroup,
  OnChanges,
  OnDestroy,
  OnInit,
  Renderer2,
  SafeHtml,
  SimpleChanges,
  ValidatorFn,
  View,
  inject,
} from '@uxdriven/core';
import { COMPONENT_STYLES } from '../components/component-styles';
import { Subscription, filter } from 'rxjs';

import { DataBinding, DynamicClickPayload } from '../models/dynamic-content.model';
import { text } from '../i18n/i18n';

/**
 * Snapshot completo de un control cada vez que cambia su valor o su estado
 * (touched/dirty/valid). Es más rico que un simple {controlName, value} para
 * que el consumidor (el widget orquestador) no tenga que ir a buscar el
 * control por su cuenta para saber si es válido.
 */
export interface ControlChangeEvent {
  controlName: string;
  value: any;
  formId: string;
  valid: boolean;
  invalid: boolean;
  dirty: boolean;
  touched: boolean;
  pending: boolean;
  errors: any;
}
import { FormFieldMapping, ButtonConfig, FilePayload, FileUploadChange } from '../models/form-field-mapping.model';
import { DynamicInyectCssService } from '../dom/dynamic-inyect-css.service';
import { scopeClassFor } from '../dom/css-scoper';
import { extractStyles, sanitizeHtml } from '../dom/sanitize-html';
import { FormStepper, STEPPER_NEXT_ACTION, STEPPER_PREVIOUS_ACTION, StepChange, StepperState } from '../forms/stepper/form-stepper';
import { isSubmitAction } from '../extensions/registry';
import { FileFieldState } from '../forms/controls/file-field';
import { FormStepperService } from '../forms/stepper/form-stepper.service';
import { FormDomSynchronizerService } from '../forms/sync/form-dom-synchronizer.service';
import { DYNAMIC_CONFIG } from '../config/dynamic-config.token';
import { DynamicValidationService } from '../forms/validation/dynamic-validation.service';

import { resolveValidator } from '../forms/validation/validators.helper';
import { messageOf, serverErrorOf, setServerError } from '../forms/validation/field-errors';
import { TimerManagerService } from '../dom/timer-manager.service';
import { ButtonStateService } from '../forms/buttons/button-state.service';
import { ExternalLibsCleanupService } from '../dom/external-libs-cleanup.service';
import { DomInteractionsService, DomInteractionsContext } from '../dom/dom-interactions.service';

/** Lo que el usuario ve en una sección y no está en los valores de su formulario. */
export interface ViewerState {
  touched: string[];
  dirty: string[];
  step: StepperState | null;
  files: Map<string, FileFieldState>;
  /** Con qué valor empezó cada campo, y el `defaultValue` que tenía entonces. */
  initial: Map<string, InitialValue>;
  serverErrors: Array<[controlName: string, message: string]>;
}

interface InitialValue {
  value: unknown;
  declared: unknown;
}

const isSame = (one: unknown, other: unknown) => JSON.stringify(one) === JSON.stringify(other);

/**
 * @description
 * Componente de alto nivel para renderizar HTML/CSS dinámico y sincronizarlo
 * con un FormGroup construido a partir de configuración JSON ("Backend-Driven UI").
 *
 * @remarks
 * Este componente actúa como ORQUESTADOR: coordina el ciclo de vida y el DOM,
 * y delega la lógica en servicios especializados. El HTML recibido se sanea con
 * DOMPurify antes de insertarlo.
 */
export class DynamicViewerComponent<T = any>
  implements View, OnInit, OnChanges, AfterViewInit, OnDestroy
{
  static readonly component: ComponentDef<DynamicViewerComponent> = {
    selector: 'app-dynamic-viewer',
    inputs: {
      contentId: true,
      htmlContentString: true,
      cssContentString: true,
      formId: true,
      formMappings: true,
      formInitialData: true,
      buttonConfigs: true,
      parentForm: true,
      dataBindings: true,
      scrollOffset: true,
      allowedOrigins: true,
      validate: true,
    },
    outputs: [
      'formSubmitted',
      'actionClicked',
      'componentError',
      'fileSelected',
      'stepChanged',
      'fileUploadChanged',
      'controlValueChange',
    ],
    providers: [TimerManagerService], // instancia aislada por componente
    styles: `app-dynamic-viewer { display: block; min-width: 0; } ${COMPONENT_STYLES}`,
  };

  static readonly deps = [
    DomSanitizer,
    DynamicInyectCssService,
    FormBuilder,
    FormDomSynchronizerService,
    Renderer2,
    DynamicValidationService,
    TimerManagerService,
    ButtonStateService,
    ExternalLibsCleanupService,
    DomInteractionsService,
    FormStepperService,
  ];

  contentId!: string;
  htmlContentString: string = '';
  cssContentString?: string;
  formId: string = 'genericForm';
  formMappings?: FormFieldMapping[];
  formInitialData?: any;
  buttonConfigs?: ButtonConfig[];
  parentForm?: FormGroup;
  dataBindings?: DataBinding[];
  /** Compensación en px para scroll suave (útil con headers sticky que tapan el top de la sección destino). */
  scrollOffset = 0;
  /** Orígenes, además del de la página y de `DYNAMIC_CONFIG.apiUrl`, a los que el contenido puede enviar datos (subida de archivos, sugerencias). */
  allowedOrigins: string[] = [];
  /** Valida el formulario entero: devuelve el mensaje de cada campo que esté mal. Se llama con cada cambio. */
  validate?: (values: Record<string, unknown>) => Record<string, unknown>;

  formSubmitted = new EventEmitter<{ formId: string; data: T }>();
  actionClicked = new EventEmitter<DynamicClickPayload>();
  componentError = new EventEmitter<string>();
  fileSelected = new EventEmitter<FilePayload>();
  /** Cambio de paso de un formulario de varios pasos (`data-dynamic-stepper`). Ver docs/steppers.md. */
  stepChanged = new EventEmitter<StepChange>();
  /** Avance y resultado de la subida de un campo con `fileUploadConfig.uploadUrl`. */
  fileUploadChanged = new EventEmitter<FileUploadChange>();
  controlValueChange = new EventEmitter<ControlChangeEvent>();

  safeHtmlContent!: SafeHtml;
  dynamicForm!: FormGroup;
  isForm = false;

  private buttonElements = new Map<string, HTMLButtonElement | null>();
  private viewInitialized = false;
  private styleId?: string;
  private activeMutationObserver: MutationObserver | null = null;
  private subscriptions = new Subscription();
  private domListeners: Array<() => void> = [];
  /** Presente si el HTML de la sección es un formulario de varios pasos. */
  private stepper: FormStepper | null = null;
  private fileFields = new Map<string, FileFieldState>();
  private initial: ViewerState['initial'] = new Map();
  /** Lo último que dijo `validate`. */
  private formErrors: Record<string, string> = {};
  private validating = false;
  /** Lo que tenía el componente al que este sustituye, hasta que se aplica. */
  private restored: ViewerState | null = null;
  private config = inject(DYNAMIC_CONFIG, { optional: true });
  private host!: HTMLElement;
  private renderedHtml?: SafeHtml;
  private renderedScopeClass = '';

  /** El elemento donde se inserta el HTML de la sección. */
  htmlContainerRef!: ElementRef<HTMLDivElement>;

  /**
   * Clase `dynamic-<contentId>` del elemento anfitrión. Es la que identifica
   * la sección: el `cssComponent` se aísla contra ella, y los selectores que
   * ya vienen prefijados con `.dynamic-<id>` (formato histórico del backend)
   * apuntan a este mismo elemento.
   */
  get scopeClass(): string {
    return this.contentId ? scopeClassFor(this.contentId) : '';
  }

  constructor(
    private sanitizer: DomSanitizer,
    private cssInjector: DynamicInyectCssService,
    private formBuilder: FormBuilder,
    private synchronizer: FormDomSynchronizerService,
    private renderer: Renderer2,
    private validationService: DynamicValidationService,
    private timers: TimerManagerService,
    private buttonState: ButtonStateService,
    private externalLibsCleanup: ExternalLibsCleanupService,
    private domInteractions: DomInteractionsService,
    private stepperFactory: FormStepperService
  ) {}

  // --- VISTA ---

  createView(host: HTMLElement): void {
    this.host = host;
    this.htmlContainerRef = new ElementRef(document.createElement('div'));
    host.appendChild(this.htmlContainerRef.nativeElement);
  }

  updateView(): void {
    if (this.renderedScopeClass !== this.scopeClass) {
      if (this.renderedScopeClass) this.host.classList.remove(this.renderedScopeClass);
      if (this.scopeClass) this.host.classList.add(this.scopeClass);
      this.renderedScopeClass = this.scopeClass;
    }
    // Se compara la referencia: solo se vuelve a insertar si llegó otro HTML,
    // porque hacerlo borra lo que el usuario escribió.
    if (this.renderedHtml !== this.safeHtmlContent) {
      this.htmlContainerRef.nativeElement.innerHTML = String(this.safeHtmlContent);
      this.renderedHtml = this.safeHtmlContent;
    }
  }

  // --- LIFECYCLE ---

  ngOnInit(): void {
    this.buildAndInitializeForm();
  }

  ngOnChanges(changes: SimpleChanges): void {
    let needsFullRebuild = false;

    if (changes['htmlContentString']) {
      this.safeHtmlContent = this.sanitizer.bypassSecurityTrustHtml(sanitizeHtml(this.htmlContentString));
      needsFullRebuild = true;
    }
    if (changes['formMappings']) {
      needsFullRebuild = true;
    }

    if (!this.viewInitialized) return;

    if (needsFullRebuild) {
      this.rebuildAndReconnect();
      return;
    }

    if (changes['formInitialData'] && this.dynamicForm) {
      this.dynamicForm.patchValue(this.formInitialData, { emitEvent: false });
    }
    if (changes['buttonConfigs']) {
      this.timers.safeTimeout(() => this.updateButtonStates(), 0, (e) => this.emitError(String(e)));
    }
    if (changes['cssContentString'] || changes['contentId']) {
      this.injectCss();
    }
    if (changes['dataBindings']) {
      this.timers.safeTimeout(
        () => this.domInteractions.processIdDomBindings(this.htmlContainerRef?.nativeElement, this.dataBindings, (m) => this.emitError(m)),
        0,
        (e) => this.emitError(String(e))
      );
    }
  }

  ngAfterViewInit(): void {
    this.viewInitialized = true;
    this.injectCss();
    this.initializeInjectedContentInteractions();
  }

  ngOnDestroy(): void {
    if (this.styleId && this.htmlContainerRef) {
      this.cssInjector.removeCss(this.styleId, this.htmlContainerRef.nativeElement);
    }
    if (this.isForm) {
      this.parentForm?.removeControl(this.formId || this.contentId);
      this.synchronizer.disconnect(this.formId || this.contentId);
    }
    this.cleanupDomInteractions();
    this.subscriptions.unsubscribe();
    this.timers.cancelAll();
  }

  // --- API PÚBLICA (sin cambios de contrato) ---

  public triggerSubmit(): void {
    if (!this.dynamicForm) {
      this.emitError(`triggerSubmit llamado pero dynamicForm no está definido.`);
      return;
    }
    if (this.dynamicForm.pending) {
      // Una subida (o un validador asíncrono) sigue en curso: aún no se sabe si es válido.
      this.emitError(`Intento de submit con operaciones en curso (por ejemplo, un archivo subiéndose).`, 'form-pending');
      return;
    }

    this.dynamicForm.markAllAsTouched();
    this.dynamicForm.updateValueAndValidity();

    if (this.dynamicForm.valid) {
      this.formSubmitted.emit({
        formId: this.formId || this.contentId,
        data: this.dynamicForm.getRawValue(),
      });
    } else {
      // Con varios pasos, el error puede estar en uno que ya no se ve: se vuelve a él.
      this.focusFirstInvalid();
      this.emitError(`Intento de submit con formulario inválido.`, 'form-invalid');
    }
  }

  public disableFormField(controlName: string): void {
    this.dynamicForm.get(controlName)?.disable();
  }

  public enableFormField(controlName: string): void {
    this.dynamicForm.get(controlName)?.enable();
  }

  public disableElementBySelector(selector: string): void {
    this.toggleElementBySelector(selector, true);
  }

  public enableElementBySelector(selector: string): void {
    this.toggleElementBySelector(selector, false);
  }

  /**
   * Entrega el estado a otro componente que va a pintar la misma sección, ya
   * modificada: el paso, lo que se tocó y los archivos. Al destruir este, las
   * subidas en curso no se cancelan.
   */
  public takeState(): ViewerState {
    const named = (condition: 'touched' | 'dirty') =>
      (this.formMappings ?? []).map((mapping) => mapping.controlName).filter((name) => this.dynamicForm.get(name)?.[condition]);
    this.fileFields.forEach((field) => (field.handedOver = true));
    return {
      touched: named('touched'),
      dirty: named('dirty'),
      step: this.stepper?.state ?? null,
      files: this.fileFields,
      initial: this.initial,
      serverErrors: this.controls().flatMap(([name, control]) => {
        const message = serverErrorOf(control);
        return message === undefined ? [] : [[name, message]];
      }),
    };
  }

  /** Continúa con el estado de otro componente. Hay que llamarlo antes de pintar este. */
  public restoreState(state: ViewerState): void {
    this.restored = state;
    this.fileFields = state.files;
  }

  public getFormValues(): T {
    return this.dynamicForm.getRawValue() as T;
  }

  get values(): T {
    return this.dynamicForm.value as T;
  }

  public setFormValue(controlName: string, value: any): void {
    this.dynamicForm.get(controlName)?.setValue(value);
  }

  public resetForm(values?: any): void {
    if (values) {
      this.dynamicForm.reset(values);
      return;
    }
    this.dynamicForm.reset();
    this.formMappings?.forEach((mapping) => {
      if (mapping.defaultValue !== undefined) {
        this.dynamicForm.get(mapping.controlName)?.setValue(mapping.defaultValue);
      }
    });
  }

  /**
   * Muestra lo que dijo el servidor de cada campo, en lugar de lo que hubiera
   * dicho antes, y lleva el foco al primero. No toca los errores de los
   * validadores. Devuelve los campos que no tienen dónde mostrarlo.
   */
  public setServerErrors(errors: Record<string, unknown>): string[] {
    const container = this.htmlContainerRef.nativeElement;
    const find = (selector?: string | null) => (selector ? container.querySelector<HTMLElement>(selector) : null);
    const pending = new Map(Object.entries(errors));
    const hadErrors = this.controls().some(([, control]) => serverErrorOf(control) !== undefined);
    const fields: string[] = [];
    this.controls().forEach(([name, control]) => {
      const mapping = this.formMappings?.find((candidate) => candidate.controlName === name);
      const visible = pending.has(name) && control.enabled && find(mapping?.domSelector) && find(mapping?.errorDisplaySelector);
      setServerError(control, visible ? messageOf(pending.get(name)) : undefined);
      if (!visible) return;
      pending.delete(name);
      fields.push(mapping!.domSelector);
    });
    if (hadErrors || fields.length > 0) this.synchronizer.forceDomUpdateForForm(this.formId);

    const first = find(fields.join(','));
    if (first) {
      this.stepper?.reveal(first);
      first.focus();
    }
    return [...pending.keys()];
  }

  /**
   * Lleva el foco al primer campo con un error y, si hay varios pasos, va al
   * suyo. Devuelve `false` si no hay ninguno que lo admita.
   */
  public focusFirstInvalid(): boolean {
    if (this.stepper) return this.stepper.revealFirstInvalid() >= 0;
    const container = this.htmlContainerRef.nativeElement;
    const invalid = (this.formMappings ?? []).filter(({ controlName }) => this.dynamicForm.get(controlName)?.invalid);
    const fields = new Set(invalid.flatMap(({ domSelector }) => {
      try {
        return [...container.querySelectorAll<HTMLElement>(domSelector)];
      } catch {
        return []; // el selector está mal escrito: ya se informó
      }
    }));
    // En el orden de la pantalla, que puede no ser el del JSON.
    for (const field of container.querySelectorAll<HTMLElement>('*')) {
      if (!fields.has(field)) continue;
      field.focus();
      if (field === document.activeElement) return true;
    }
    return false;
  }

  /**
   * Vuelve a los valores con los que se abrió el formulario, o a los de
   * `values`, como recién abierto: sin tocar, sin errores, sin archivos y en el
   * primer paso. No mueve el foco, salvo que su paso deje de verse.
   */
  public restart(values: Record<string, unknown> = {}): void {
    this.controls().forEach(([, control]) => setServerError(control, undefined));
    const initial = Object.fromEntries([...this.initial].map(([name, { value }]) => [name, value]));
    this.dynamicForm.reset({ ...initial, ...values });
    this.stepper?.restart();
  }

  /** Lo que hay ahora en los campos que el usuario no ha cambiado es su valor inicial. */
  public rememberInitialValues(): void {
    this.controls().forEach(([name, control]) => {
      if (control.pristine) this.initial.set(name, { value: control.value, declared: this.initial.get(name)?.declared });
    });
  }

  /** Vuelve a validar el formulario entero: cambió algo de lo que depende `validate`. */
  public validateForm(): void {
    // Lo que se revalida aquí avisa de un cambio en el formulario, que volvería a entrar.
    if (!this.validate || !this.isForm || this.validating) return;
    this.validating = true;
    try {
      const previous = this.formErrors;
      this.formErrors = {};
      for (const [name, error] of Object.entries(this.validate(this.dynamicForm.value))) {
        // `{ monto: valor > tope && 'Es demasiado' }`: sin error si no se cumple.
        if (error) this.formErrors[name] = messageOf(error) || text('form.invalidValue');
      }
      const changed = (name: string) => previous[name] !== this.formErrors[name];
      const names = Object.keys({ ...previous, ...this.formErrors }).filter(changed);
      names.forEach((name) => this.dynamicForm.get([name])?.updateValueAndValidity());
      // Los que no son de ningún campo invalidan el formulario.
      if (names.some((name) => !this.dynamicForm.get([name]))) this.dynamicForm.updateValueAndValidity();
    } finally {
      this.validating = false;
    }
  }

  /** Los errores de `validate` que no son de ningún campo de la pantalla: quien la muestra decide dónde se ven. */
  get generalErrors(): Record<string, string> {
    return Object.fromEntries(Object.entries(this.formErrors).filter(([name]) => !this.dynamicForm.get([name])));
  }

  private controls(): Array<[string, AbstractControl]> {
    return Object.entries(this.dynamicForm.controls);
  }

  public getControlStatus(controlName: string) {
    const control = this.dynamicForm.get(controlName);
    if (!control) {
      return { valid: false, invalid: true, touched: false, dirty: false, errors: null };
    }
    return {
      valid: control.valid,
      invalid: control.invalid,
      touched: control.touched,
      dirty: control.dirty,
      errors: control.errors,
    };
  }

  public validateControl(controlName: string): void {
    const control = this.dynamicForm.get(controlName);
    control?.markAsTouched();
    control?.updateValueAndValidity();
  }

  public updateSelectOptions(controlName: string, options: Array<{ value: any; label: string }>): void {
    const mapping = this.formMappings?.find((m) => m.controlName === controlName);
    if (!mapping) return;

    const select = this.htmlContainerRef.nativeElement.querySelector(
      mapping.domSelector
    ) as HTMLSelectElement;
    if (!select) return;

    const currentValue = select.value;
    while (select.options.length > 0) select.remove(0);

    options.forEach((option) => {
      const opt = document.createElement('option');
      opt.value = option.value;
      opt.text = option.label;
      select.add(opt);
    });

    if (options.some((opt) => opt.value === currentValue)) {
      select.value = currentValue;
    }
    this.dynamicForm.get(controlName)?.setValue(select.value);
  }

  public updateAutocompleteSuggestions(controlName: string, suggestions: string[]): void {
    const mapping = this.formMappings?.find((m) => m.controlName === controlName);
    if (!mapping?.autoCompleteConfig) return;

    const input = this.htmlContainerRef.nativeElement.querySelector(
      mapping.domSelector
    ) as HTMLInputElement;
    if (input) this.updateDatalist(input, suggestions, controlName);
  }

  private updateDatalist(input: HTMLInputElement, suggestions: string[], controlName: string): void {
    const datalistId = `datalist-${controlName}`;
    let datalist = this.htmlContainerRef.nativeElement.querySelector(
      `#${datalistId}`
    ) as HTMLDataListElement;

    if (!datalist) {
      datalist = document.createElement('datalist');
      datalist.id = datalistId;
      this.htmlContainerRef.nativeElement.appendChild(datalist);
      input.setAttribute('list', datalistId);
    }

    datalist.innerHTML = '';
    suggestions.forEach((s) => {
      const option = document.createElement('option');
      option.value = s;
      datalist.appendChild(option);
    });
  }

  // --- CONSTRUCCIÓN Y SINCRONIZACIÓN DEL FORMULARIO ---

  private rebuildAndReconnect(): void {
    this.cleanupDomInteractions();
    this.subscriptions.unsubscribe();
    this.subscriptions = new Subscription();
    this.fileFields = new Map(); // el formulario empieza de cero

    this.buildAndInitializeForm();

    this.timers.safeTimeout(
      () => {
        this.injectCss(); // el HTML nuevo borró el <style>, que va dentro
        this.initializeInjectedContentInteractions();
      },
      0,
      (e) => this.emitError(String(e))
    );
  }

  private buildAndInitializeForm(): void {
    this.isForm = !!(this.formMappings && this.formMappings.length > 0);
    this.buildFormGroup();

    if (this.formInitialData) {
      this.dynamicForm.patchValue(this.formInitialData, { emitEvent: false });
    }
    this.takeNewDefaults();
    if (this.parentForm && this.isForm) {
      const controlName = this.formId || this.contentId;
      this.parentForm.removeControl(controlName);
      this.parentForm.addControl(controlName, this.dynamicForm);
    }
    this.restored?.touched.forEach((name) => this.dynamicForm.get(name)?.markAsTouched({ emitEvent: false }));
    this.restored?.dirty.forEach((name) => this.dynamicForm.get(name)?.markAsDirty({ emitEvent: false }));
    this.restored?.serverErrors.forEach(([name, message]) => {
      const control = this.dynamicForm.get(name);
      if (control) setServerError(control, message);
    });

    this.setupFormSubscriptions();
  }

  /**
   * Al volver a pintar, lo escrito manda. Un campo que nadie ha tocado toma en
   * cambio su nuevo valor declarado: llegaron los datos de lo que se edita.
   */
  private takeNewDefaults(): void {
    const { initial, dirty } = this.restored ?? {};
    this.formMappings?.forEach(({ controlName, defaultValue }) => {
      const known = initial?.get(controlName);
      const control = this.dynamicForm.get(controlName);
      if (!known || !control || dirty!.includes(controlName)) return;
      if (isSame(known.declared, defaultValue) || !isSame(known.value, control.value)) return;
      control.setValue(defaultValue ?? '', { emitEvent: false });
    });
  }

  private buildFormGroup(): void {
    if (!this.formMappings) {
      this.dynamicForm = this.formBuilder.group({});
      return;
    }

    const groupConfig: { [key: string]: any } = {};
    this.formMappings.forEach((map) => {
      const validators = (map.validatorConfig || [])
        .map((c) => resolveValidator(c.type, c.value, (t) => this.emitError(`Validador no reconocido: ${t}`)))
        .filter((v): v is ValidatorFn => v !== null);
      // El último: si el campo ya está mal por sí mismo, se ve ese error.
      if (this.validate) validators.push(() => (this.formErrors[map.controlName] ? { form: this.formErrors[map.controlName] } : null));

      const asyncValidators = map.asyncValidator
        ? [this.validationService.createAsyncValidator(map.asyncValidator, this.allowedOrigins, (message) => this.emitError(`${map.controlName}: ${message}`))]
        : [];

      groupConfig[map.controlName] = [map.defaultValue ?? '', { validators, asyncValidators }];
    });

    this.dynamicForm = this.formBuilder.group(groupConfig);
    if (this.validate) {
      this.dynamicForm.setValidators(() => (Object.keys(this.generalErrors).length > 0 ? { form: this.generalErrors } : null));
    }
  }

  private setupFormSubscriptions(): void {
    if (!this.isForm) return;

    const updateAll = () => this.updateButtonStates();
    this.subscriptions.add(this.dynamicForm.valueChanges.subscribe(() => this.validateForm()));
    this.subscriptions.add(this.dynamicForm.valueChanges.subscribe(updateAll));
    this.subscriptions.add(this.dynamicForm.statusChanges.subscribe(updateAll));

    this.timers.safeTimeout(updateAll, 0, (e) => this.emitError(String(e)));

    this.subscribeIndividualControlChanges();
    this.subscribeMatchControlRevalidation();
  }

  /**
   * Un campo con `matchControl` depende del valor de OTRO control, y los formularios
   * solo revalidan un control cuando cambia el suyo. Sin esto, corregir la
   * contraseña original no quitaría el error de "confirmar contraseña".
   */
  private subscribeMatchControlRevalidation(): void {
    this.formMappings?.forEach((mapping) => {
      mapping.validatorConfig?.forEach((config) => {
        if (config.type.toLowerCase() !== 'matchcontrol') return;

        const dependent = this.dynamicForm.get(mapping.controlName);
        const source = this.dynamicForm.get(String(config.value));
        if (!dependent || !source) {
          this.emitError(
            `matchControl en "${mapping.controlName}": no existe el control "${config.value}" en este formulario.`,
          );
          return;
        }

        this.subscriptions.add(source.valueChanges.subscribe(() => dependent.updateValueAndValidity()));
      });
    });
  }

  /**
   * Emite `controlValueChange` por CADA control, en CADA cambio (valor,
   * validez, dirty o touched).
   */
  private subscribeIndividualControlChanges(): void {
    if (!this.formMappings) return;

    this.formMappings.forEach((mapping) => {
      const control = this.dynamicForm.get(mapping.controlName);
      if (!control) return;

      const emitSnapshot = () => {
        this.controlValueChange.emit({
          controlName: mapping.controlName,
          value: control.value,
          formId: this.formId || this.contentId,
          valid: control.valid,
          invalid: control.invalid,
          dirty: control.dirty,
          touched: control.touched,
          pending: control.pending,
          errors: control.errors,
        });
      };

      this.subscriptions.add(control.valueChanges.subscribe(emitSnapshot));
      this.subscriptions.add(control.statusChanges.subscribe(emitSnapshot));

      // touched/dirty no pasan por valueChanges ni statusChanges. Se escuchan
      // aparte para avisar al host y para recalcular los botones cuyas
      // condiciones dependen de ellos (formIsPristine, controlsDoNotMatch...).
      this.subscriptions.add(
        control.events
          .pipe(filter((event) => 'touched' in event || 'pristine' in event))
          .subscribe(() => {
            emitSnapshot();
            this.updateButtonStates();
          }),
      );
    });
  }

  // --- CONEXIÓN CON EL DOM INYECTADO ---

  private buildInteractionsContext(): DomInteractionsContext {
    return {
      container: this.htmlContainerRef.nativeElement,
      dynamicForm: this.dynamicForm,
      formMappings: this.formMappings,
      isForm: this.isForm,
      formId: this.formId,
      contentId: this.contentId,
      allowedOrigins: this.allowedOrigins,
      fileFields: this.fileFields,
    };
  }

  private initializeInjectedContentInteractions(): void {
    this.cleanupDomInteractions();

    const setupLogic = (): boolean => {
      if (!this.htmlContainerRef?.nativeElement?.childElementCount) return false;

      this.checkAndLoadExternalDependencies();
      const ctx = this.buildInteractionsContext();

      if (this.isForm && this.formMappings) {
        this.synchronizer.connect(
          this.formId,
          this.dynamicForm,
          this.htmlContainerRef.nativeElement,
          this.formMappings,
          this.allowedOrigins,
          (message) => this.emitError(message),
        );
        // Aquí los campos ya tienen el valor que trae el HTML.
        this.captureInitialValues();
        this.validateForm();

        this.domListeners.push(...this.domInteractions.setupKeyFiltering(ctx));
        this.domInteractions.syncDomAttributes(ctx);
      }
      // También sin `formMappings`: un <form> suelto enviaría los datos adonde diga el JSON.
      this.domListeners.push(
        ...this.domInteractions.setupFormSubmitPrevention(
          ctx,
          () => this.onNativeSubmit(),
          (message) => this.emitError(message),
          (payload) => this.handleAction(payload),
          (button) => this.isReadyToSend(button),
        ),
      );
      // Aunque ya no quede ningún campo: cancela las subidas de los que había antes.
      this.domListeners.push(
        ...this.domInteractions.setupFileInputs(
          ctx,
          (payload) => this.fileSelected.emit(payload),
          (controlName, error) => this.setControlError(controlName, error),
          (change) => this.fileUploadChanged.emit(change),
        ),
      );

      // Después de conectar el formulario: la lógica condicional ya dejó
      // deshabilitados los campos ocultos, que el stepper no debe contar.
      this.setupStepper();
      this.restored = null;

      this.domListeners.push(
        ...this.domInteractions.setupNavigationLinks(
          ctx,
          this.scrollOffset,
          (payload) => this.actionClicked.emit(payload),
          (message) => this.emitError(message),
        ),
      );
      this.domListeners.push(
        ...this.domInteractions.setupActionClickListeners(ctx, (payload) => this.handleAction(payload)),
      );
      this.cacheButtonElements();
      this.updateButtonStates();
      this.domInteractions.processIdDomBindings(this.htmlContainerRef.nativeElement, this.dataBindings, (m) =>
        this.emitError(m),
      );

      return true;
    };

    if (!setupLogic()) {
      this.activeMutationObserver = new MutationObserver((_, obs) => {
        if (setupLogic()) {
          obs.disconnect();
          this.activeMutationObserver = null;
        }
      });
      this.activeMutationObserver.observe(this.htmlContainerRef.nativeElement, {
        childList: true,
        subtree: true,
      });
    }
  }

  /** Al volver a pintar la pantalla, un campo que ya estaba conserva su valor inicial, salvo que la pantalla ahora declare otro. */
  private captureInitialValues(): void {
    const previous = this.restored?.initial;
    this.initial = new Map(
      this.formMappings!.map(({ controlName, defaultValue: declared }) => {
        const known = previous?.get(controlName);
        if (known && isSame(known.declared, declared)) return [controlName, known];
        return [controlName, { value: known ? (declared ?? '') : this.dynamicForm.get(controlName)?.value, declared }];
      }),
    );
  }

  private cleanupDomInteractions(): void {
    this.stepper?.destroy();
    this.stepper = null;

    this.activeMutationObserver?.disconnect();
    this.activeMutationObserver = null;

    if (this.isForm) {
      this.synchronizer.disconnect(this.formId);
    }

    this.domListeners.forEach((unlisten) => unlisten());
    this.domListeners = [];

    this.timers.cancelAll();

    if (this.htmlContainerRef?.nativeElement) {
      this.externalLibsCleanup.cleanupAll(this.htmlContainerRef.nativeElement);
      this.cleanupDynamicElements();
    }
  }

  private cleanupDynamicElements(): void {
    const el = this.htmlContainerRef.nativeElement;
    el.querySelectorAll('style[data-dynamic-style]').forEach((s) => s.remove());
    el.querySelectorAll('script[data-dynamic-script]').forEach((s) => s.remove());
    el.querySelectorAll('[data-dynamic-element]').forEach((e) => e.remove());
  }

  // --- FORMULARIO DE VARIOS PASOS ---

  private setupStepper(): void {
    const container = this.htmlContainerRef.nativeElement;
    const root = container.querySelector<HTMLElement>('[data-dynamic-stepper]');
    if (!root) return;

    this.stepper = this.stepperFactory.create({
      root,
      container,
      form: this.dynamicForm,
      mappings: this.formMappings ?? [],
      restore: this.restored?.step,
      onChange: (change) => this.stepChanged.emit({ formId: this.formId || this.contentId, ...change }),
    });
  }

  /** Los botones `next_step` / `previous_step` mueven el stepper; cualquier otra acción llega al host. */
  private handleAction(payload: DynamicClickPayload): void {
    if (this.stepper && payload.action === STEPPER_NEXT_ACTION) {
      this.stepper.next();
      return;
    }
    if (this.stepper && payload.action === STEPPER_PREVIOUS_ACTION) {
      this.stepper.previous();
      return;
    }
    if (this.stepper && isSubmitAction(payload.action) && this.onlyAdvances(payload.clickedElement)) {
      this.stepper.next();
      return;
    }
    this.actionClicked.emit(payload);
  }

  /** Enter en un paso intermedio: el navegador pulsa el botón de envío aunque esté oculto. */
  private onlyAdvances(button?: HTMLElement | null): boolean {
    return !!this.stepper && !this.stepper.isLast() && (!button?.dataset['dynamicAction'] || !!button.closest('[data-step-hidden]'));
  }

  /** Enter dentro de un paso intermedio avanza al siguiente; solo en el último envía. */
  private onNativeSubmit(): void {
    if (this.stepper && this.onlyAdvances()) {
      this.stepper.next();
      return;
    }
    this.triggerSubmit();
  }

  /**
   * ¿Se enviaría ahora? No si falta algo en cualquiera de los formularios que se
   * envían juntos, si aún quedan pasos o si el envío anterior sigue en marcha.
   */
  private isReadyToSend(button: HTMLElement | null): boolean {
    return !this.onlyAdvances(button) && (this.parentForm ?? this.dynamicForm).valid && button?.getAttribute('aria-disabled') !== 'true';
  }

  /**
   * Lleva al primer paso con un campo inválido (y muestra sus errores).
   * Devuelve `true` si había alguno. Sin stepper no hace nada.
   */
  public revealFirstInvalidStep(): boolean {
    return (this.stepper?.revealFirstInvalid() ?? -1) >= 0;
  }

  // --- BOTONES ---

  private updateButtonStates(): void {
    if (!this.dynamicForm) return;
    const update = (button: HTMLElement | null | undefined, config: ButtonConfig) => {
      if (!button) return;
      const isDisabled = this.buttonState.evaluate(this.dynamicForm, config, (msg) => this.emitError(msg));
      this.renderer.setProperty(button, 'disabled', isDisabled);
    };

    this.buttonConfigs?.forEach((config) => update(this.buttonElements.get(config.selector), config));
    // Los que lo dicen en su propio HTML.
    this.htmlContainerRef?.nativeElement.querySelectorAll<HTMLElement>('[data-disable-when]').forEach((button) => {
      const disableWhen = button.dataset['disableWhen']!;
      update(button, { selector: `[data-disable-when="${disableWhen}"]`, disableWhen });
    });
  }

  private cacheButtonElements(): void {
    this.buttonElements.clear();
    this.buttonConfigs?.forEach((config) => {
      const element = this.htmlContainerRef.nativeElement.querySelector(
        config.selector
      ) as HTMLButtonElement | null;
      this.buttonElements.set(config.selector, element);
      if (!element) {
        this.emitError(`Botón con selector "${config.selector}" no encontrado.`);
      }
    });
  }

  private toggleElementBySelector(selector: string, disable: boolean): void {
    const element = this.htmlContainerRef?.nativeElement.querySelector(selector) as HTMLElement;
    if (element) {
      this.renderer.setProperty(element, 'disabled', disable);
    } else {
      this.emitError(
        `Elemento no encontrado con selector [${selector}] para ${disable ? 'deshabilitar' : 'habilitar'}.`
      );
    }
  }

  // --- ESTILOS ---

  private injectCss(): void {
    if (this.styleId && this.htmlContainerRef) {
      this.cssInjector.removeCss(this.styleId, this.htmlContainerRef.nativeElement);
    }
    const css = [this.cssContentString, extractStyles(this.htmlContentString)].filter(Boolean).join('\n');
    if (css && this.contentId && this.htmlContainerRef) {
      this.styleId = this.cssInjector.generateStyleId(`viewer-${this.contentId}`);
      this.cssInjector.injectCss(css, this.styleId, this.htmlContainerRef.nativeElement, {
        scopeClass: this.scopeClass,
      });
    }
  }

  /** Los estilos de Quill y Flatpickr, solo si la página cargó la librería y no puso ya su hoja. */
  private checkAndLoadExternalDependencies(): void {
    this.formMappings?.forEach((mapping) => {
      if (mapping.richTextConfig?.editorType === 'quill') {
        this.loadCss('Quill', 'https://cdn.quilljs.com/1.3.6/quill.snow.css');
      }
      if (mapping.dateTimeConfig?.pickerType === 'flatpickr') {
        this.loadCss('flatpickr', 'https://cdn.jsdelivr.net/npm/flatpickr@4.6.13/dist/flatpickr.min.css');
      }
    });
  }

  private loadCss(library: 'Quill' | 'flatpickr', href: string): void {
    if (!(library in window) || document.querySelector(`link[href*="${library}" i]`)) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    this.timers.safeTimeout(() => document.head.appendChild(link), 0);
  }

  /** Con `code` es algo que hizo el usuario, no un fallo de la pantalla: se ve como `info`. */
  private emitError(message: string, code?: 'form-invalid' | 'form-pending'): void {
    console[code ? 'info' : 'warn'](`DynamicViewer (${this.contentId}): ${message}`);
    this.componentError.emitWithCode(`[${this.contentId}] ${message}`, code);
  }

  private setControlError(controlName: string, error: any): void {
    const control = this.dynamicForm.get(controlName);
    if (control) {
      control.setErrors(error);
      control.markAsTouched();
    }
  }
}