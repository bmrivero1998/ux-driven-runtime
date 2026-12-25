import {
  AbstractControl,
  AfterViewInit,
  ComponentDef,
  ElementRef,
  EventEmitter,
  FormBuilder,
  FormControl,
  FormGroup,
  Injector,
  OnChanges,
  OnDestroy,
  OnInit,
  Renderer2,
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
import { confine } from '../dom/confine';
import { extractStyles } from '../dom/sanitize-html';
import { resolveTrustedUrl } from '../forms/controls/trusted-url';
import { FormStepper, STEPPER_NEXT_ACTION, STEPPER_PREVIOUS_ACTION, StepChange } from '../forms/stepper/form-stepper';
import { PieceFailure, Pieces } from '../extensions/pieces';
import { isSubmitAction } from '../extensions/registry';
import { focusField, reveal } from '../dom/reveal';
import { warnUnseenErrors } from '../forms/validation/unseen-errors';
import { OWN_FORMS, argumentsOf } from '../dom/template-events';
import { warnOnce } from '../util/warn-once';
import { FileFieldState } from '../forms/controls/file-field';
import { HtmlChanges, LiveHtml } from '../dom/live-html';
import { restoreFocus } from '../dom/keep-focus';
import { deepEqual } from '../util/deep-equal';
import { FormStepperService } from '../forms/stepper/form-stepper.service';
import { FormDomSynchronizerService } from '../forms/sync/form-dom-synchronizer.service';
import { FormDomValueSyncService, isCheckable } from '../forms/sync/form-dom-value-sync.service';
import { NativeFields, ScreenForm } from '../forms/sync/native-fields';
import { DYNAMIC_CONFIG } from '../config/dynamic-config.token';
import { DynamicValidationService } from '../forms/validation/dynamic-validation.service';

import { resolveValidator } from '../forms/validation/validators.helper';
import { messageOf, serverErrorOf, setServerError } from '../forms/validation/field-errors';
import { TimerManagerService } from '../dom/timer-manager.service';
import { ButtonStateService } from '../forms/buttons/button-state.service';
import { ExternalLibsCleanupService } from '../dom/external-libs-cleanup.service';
import { DomInteractionsService, DomInteractionsContext } from '../dom/dom-interactions.service';

/** Para que cada `<form @submit>` de la página tenga su propio nombre. */
let ownFormCount = 0;

/** Con qué valor empezó un campo. */
interface InitialValue {
  value: unknown;
  /** El `defaultValue` o el dato de `formInitialData` que tenía entonces. */
  declared: unknown;
}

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
      screen: true,
    },
    outputs: [
      'formSubmitted',
      'actionClicked',
      'componentError',
      'fileSelected',
      'stepChanged',
      'fileUploadChanged',
      'controlValueChange',
      'pieceFailed',
    ],
    providers: [TimerManagerService], // instancia aislada por componente
    styles: `app-dynamic-viewer { display: block; min-width: 0; } ${COMPONENT_STYLES}`,
  };

  static readonly deps = [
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
  /** La sección es de un archivo de pantalla: cuentan también los campos escritos a mano en su HTML. */
  screen?: ScreenForm;
  /** El contenido de esta sección, ya pintado en la página: el primer pintado sigue con él. */
  prerendered?: Element | null;

  formSubmitted = new EventEmitter<{ formId: string; data: T }>();
  actionClicked = new EventEmitter<DynamicClickPayload>();
  componentError = new EventEmitter<string>();
  fileSelected = new EventEmitter<FilePayload>();
  /** Cambio de paso de un formulario de varios pasos (`data-dynamic-stepper`). Ver docs/steppers.md. */
  stepChanged = new EventEmitter<StepChange>();
  /** Avance y resultado de la subida de un campo con `fileUploadConfig.uploadUrl`. */
  fileUploadChanged = new EventEmitter<FileUploadChange>();
  controlValueChange = new EventEmitter<ControlChangeEvent>();
  /** Falló una pieza (`UXDriven.piece`). Si nadie lo escucha, se informa con `componentError`. */
  pieceFailed = new EventEmitter<PieceFailure>();

  dynamicForm!: FormGroup;
  isForm = false;

  /** Cada `<form @submit>` de la sección, con sus campos, sus errores y su envío: por dentro es otro visor, sin su propio HTML. */
  readonly ownForms = new Map<Element, DynamicViewerComponent>();
  /** Su plantilla lleva `novalidate`: se envía aunque no sea válido. */
  skipsValidation = false;
  /** Este visor es uno de ellos. */
  private ownForm?: HTMLFormElement;
  /** Los `formMappings` recibidos. En `formMappings` quedan los que no están en un `<form @submit>`. */
  private allMappings?: FormFieldMapping[];
  private readonly injector = inject(Injector);

  private buttonElements = new Map<string, HTMLButtonElement | null>();
  private viewInitialized = false;
  private styleId?: string;
  private activeMutationObserver: MutationObserver | null = null;
  private subscriptions = new Subscription();
  private domListeners: Array<() => void> = [];
  /** El del envío. Está siempre puesto, aunque falle todo lo demás. */
  private submitListeners: Array<() => void> = [];
  /** Los `action` no permitidos de los que ya se informó. */
  private readonly rejectedActions = new Set<string>();
  /** Presente si el HTML de la sección es un formulario de varios pasos. */
  private stepper: FormStepper | null = null;
  private fileFields = new Map<string, FileFieldState>();
  private initial = new Map<string, InitialValue>();
  /** Lo último que dijo `validate`. */
  private formErrors: Record<string, string> = Object.create(null);
  private validating = false;
  /** Con qué se construyó el formulario: al llegar otro contenido se compara. */
  private built: { formId: string; mappings: FormFieldMapping[] } = { formId: '', mappings: [] };
  /** Los avisos de cada control. */
  private controlSubscriptions = new Map<string, Subscription>();
  private matchSubscription = new Subscription();
  /** Compartido por los listeners del contenedor, que ven siempre lo último. */
  private readonly context = {} as DomInteractionsContext;
  private isListening = false;
  /** Los campos escritos a mano. Solo en un archivo de pantalla. */
  private native?: NativeFields;
  private readonly valueSync = inject(FormDomValueSyncService);
  /** Cambió algo que hay que llevar al formulario o al DOM en la próxima actualización. */
  private outdated = false;
  private config = inject(DYNAMIC_CONFIG, { optional: true });
  private host!: HTMLElement;
  private content!: LiveHtml;
  private pieces!: Pieces;
  private renderedCss?: string;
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
    const container = this.htmlContainerRef.nativeElement;
    this.content = new LiveHtml(container, (html) => confine(html, container, (action) => this.isTrustedAction(action)));
    this.pieces = new Pieces({
      container,
      list: () => this.content.written('[data-piece]'),
      restore: (element, written) => this.content.restore(element, written),
      send: (element, value) => !this.context.isBroken && this.handleAction(this.domInteractions.changePayload(this.context, element, value)),
      onError: (failure) => this.reportPiece(failure),
    });
    host.appendChild(this.htmlContainerRef.nativeElement);
  }

  updateView(): void {
    if (this.renderedScopeClass !== this.scopeClass) {
      if (this.renderedScopeClass) this.host.classList.remove(this.renderedScopeClass);
      if (this.scopeClass) this.host.classList.add(this.scopeClass);
      this.renderedScopeClass = this.scopeClass;
    }
    if (this.prerendered) {
      this.content.adopt(this.prerendered);
      this.prerendered = null;
      this.takeTyped();
    }
    // Solo se escribe lo que cambió: el resto de la sección sigue como lo dejó el usuario.
    const changes = this.content.update(this.htmlContentString ?? '');
    if (changes) {
      restoreFocus();
      this.pieces.release();
    }
    if (this.splitForms()) {
      if (this.viewInitialized) this.outdated = true;
      else this.attempt(() => this.updateForm());
    }
    try {
      if (this.viewInitialized && (changes || this.outdated)) this.attempt(() => this.applyUpdate(changes));
    } finally {
      this.outdated = false;
      if (this.viewInitialized && changes) this.pieces.mount();
    }
  }

  /** Lo que el usuario escribió o eligió antes de que la sección estuviera lista. */
  private typed: Array<() => void> = [];

  /** Conectar el formulario pone en cada campo de `formMappings` su valor inicial: lo escrito se guarda aparte. */
  private takeTyped(): void {
    type Field = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
    const stateOf = (field: Field) => JSON.stringify(field instanceof HTMLSelectElement ? Array.from(field.selectedOptions, (option) => option.value) : isCheckable(field) ? (field as HTMLInputElement).checked : field.value);
    const write = (field: Field, state: string) => {
      const value = JSON.parse(state);
      if (field instanceof HTMLSelectElement) Array.from(field.options).forEach((option) => (option.selected = value.includes(option.value)));
      else if (isCheckable(field)) (field as HTMLInputElement).checked = value;
      else if (field.type !== 'file') field.value = value;
    };
    for (const field of this.htmlContainerRef.nativeElement.querySelectorAll<Field>('input, select, textarea')) {
      const initial = field.cloneNode(true) as Field;
      this.valueSync.useHtmlValue([initial]);
      const written = stateOf(field);
      if (written === stateOf(initial)) continue;
      const isMapped = this.formMappings?.some(({ domSelector }) => field.matches(domSelector));
      const { selectionStart, selectionEnd } = field as HTMLInputElement;
      if (isMapped) write(field, stateOf(initial));
      this.typed.push(() => {
        if (!field.isConnected) return;
        const hasFocus = field === document.activeElement;
        if (isMapped) {
          write(field, written);
          if (hasFocus && typeof selectionStart === 'number') (field as HTMLInputElement).setSelectionRange(selectionStart, selectionEnd);
        }
        if (field.type === 'radio' && !(field as HTMLInputElement).checked) return; // avisa el que quedó marcado
        const isTyping = hasFocus && !isCheckable(field) && !(field instanceof HTMLSelectElement);
        for (const type of isTyping ? ['input'] : ['input', 'change']) field.dispatchEvent(new Event(type, { bubbles: true }));
      });
    }
  }

  /** Con todo listo, lo que ya se había escrito cuenta como si se escribiera ahora. */
  public replayTyped(): void {
    this.typed.splice(0).forEach((replay) => replay());
  }

  // --- LIFECYCLE ---

  ngOnInit(): void {
    this.attempt(() => this.buildAndInitializeForm());
  }

  /**
   * Una sección mal escrita (un selector o un validador que no lo son) no puede
   * quedar a medias: se ve, pero no envía nada ni responde hasta que llegue otra
   * versión. Tampoco impide que se pinten las demás.
   */
  private attempt(setup: () => void): void {
    try {
      setup();
    } catch (error) {
      this.context.isBroken = true;
      this.cleanupDomInteractions();
      this.unsubscribeForm();
      this.parentForm?.removeControl(this.built.formId);
      this.dynamicForm = this.formBuilder.group({});
      this.isForm = false;
      this.injectCss();
      // De una pantalla en JavaScript informa quien la abre.
      if (this.screen) throw error;
      this.emitError(`No se pudo preparar la sección: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /** ¿Puede el HTML enviar un formulario ahí? Se informa una vez, y solo si no lo iba a enviar el motor. */
  private isTrustedAction(action: string): boolean {
    try {
      if (action) resolveTrustedUrl(action, null, this.allowedOrigins ?? [], 'envío');
      return true;
    } catch (error) {
      if (!this.formMappings?.length && !this.screen?.submits && !this.rejectedActions.has(action)) {
        this.rejectedActions.add(action);
        this.emitError((error as Error).message);
      }
      return false;
    }
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['formMappings']) this.allMappings = this.formMappings;
    if (!this.viewInitialized) return;

    this.outdated ||= !!(changes['formMappings'] || changes['formInitialData'] || changes['formId'] || this.context.isBroken);
    if (changes['buttonConfigs']) {
      this.timers.safeTimeout(() => this.cacheButtonElements(), 0, (e) => this.emitError(String(e)));
    }
    if (changes['cssContentString'] || changes['contentId'] || changes['htmlContentString']) {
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
    if (!this.context.isBroken) this.attempt(() => this.initializeInjectedContentInteractions());
    restoreFocus();
    this.pieces.mount();
  }

  ngOnDestroy(): void {
    this.pieces.destroy();
    this.submitListeners.forEach((unlisten) => unlisten());
    if (this.styleId && this.htmlContainerRef) {
      this.cssInjector.removeCss(this.styleId, this.htmlContainerRef.nativeElement);
    }
    if (this.isForm) {
      this.parentForm?.removeControl(this.built.formId);
    }
    this.cleanupDomInteractions();
    this.unsubscribeForm();
    this.timers.cancelAll();
  }

  // --- API PÚBLICA (sin cambios de contrato) ---

  public triggerSubmit(): void {
    if (this.ownForm) {
      // Quien recibe la acción comprueba antes si es válido.
      const action = this.ownForm.dataset['dynamicSubmit'];
      const args = argumentsOf(this.ownForm, 'submit');
      if (action) {
        this.actionClicked.emit({
          action, sourceId: this.contentId, formId: this.formId, clickedElement: this.ownForm,
          formData: this.dynamicForm.value, formIsValid: this.dynamicForm.valid,
          ...(args.length > 0 ? { args } : {}),
        });
      }
      return;
    }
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
    this.native?.clearErrors();
    this.controls().forEach(([name, control]) => {
      const mapping = this.formMappings?.find((candidate) => candidate.controlName === name);
      const visible = pending.has(name) && control.enabled && find(mapping?.domSelector) && find(mapping?.errorDisplaySelector);
      setServerError(control, visible ? messageOf(pending.get(name)) : undefined, this.skipsValidation);
      if (!visible) return;
      pending.delete(name);
      fields.push(mapping!.domSelector);
    });
    if (hadErrors || fields.length > 0) this.synchronizer.forceDomUpdateForForm(this.built.formId);

    const first = find(fields.join(','));
    if (first) {
      this.stepper?.reveal(first);
      focusField(first);
    }
    const native = [...pending].flatMap(([name, error]) => {
      const element = this.native?.setError(name, messageOf(error) || text('form.invalidValue'));
      if (element) pending.delete(name);
      return element ?? [];
    });
    if (native.length > 0) this.native!.show(native[0]);
    return [...pending.keys()];
  }

  /**
   * Lleva el foco al primer campo con un error y, si hay varios pasos, va al
   * suyo. Devuelve `false` si no hay ninguno que lo admita.
   */
  public focusFirstInvalid(): boolean {
    if (this.context.isBroken) return false;
    const found = this.goToInvalid();
    if (globalThis.UX_DEV !== false) warnUnseenErrors(this.htmlContainerRef.nativeElement, this.dynamicForm, this.formMappings ?? [], this.native);
    return found;
  }

  private goToInvalid(): boolean {
    if (this.stepper) {
      const found = this.stepper.revealFirstInvalid() >= 0;
      if (found) this.reportFocused();
      return found || !!this.native?.report();
    }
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
      if (fields.has(field) && focusField(field)) return true;
    }
    return !!this.native?.report();
  }

  /** El paso llevó el foco a un campo escrito a mano: el navegador dice qué le pasa. */
  private reportFocused(): void {
    if (document.activeElement) this.native?.report([document.activeElement]);
  }

  /**
   * Vuelve a los valores con los que se abrió el formulario, o a los de
   * `values`, como recién abierto: sin tocar, sin errores, sin archivos y en el
   * primer paso. No mueve el foco, salvo que su paso deje de verse.
   */
  public restart(values: Record<string, unknown> = {}): void {
    this.controls().forEach(([, control]) => setServerError(control, undefined));
    this.native?.clear();
    const initial = Object.fromEntries([...this.initial].map(([name, { value }]) => [name, value]));
    this.dynamicForm.reset({ ...initial, ...values });
    this.stepper?.restart();
  }

  /** Escribe en esos campos y quita sus errores. Los demás siguen igual. Devuelve los que no están en la pantalla. */
  public fill(values: Record<string, unknown>): string[] {
    return Object.keys(values).filter((name) => {
      if (this.native?.fill(name, values[name])) return false;
      const control = Object.hasOwn(this.dynamicForm.controls, name) && this.dynamicForm.controls[name];
      if (!control) return true;
      setServerError(control, undefined);
      control.reset(values[name]);
      return false;
    });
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
      this.formErrors = Object.create(null);
      for (const [name, error] of Object.entries(this.validate(this.dynamicForm.value))) {
        // `{ monto: valor > tope && 'Es demasiado' }`: sin error si no se cumple.
        if (error) this.formErrors[name] = messageOf(error) || text('form.invalidValue');
      }
      const changed = (name: string) => previous[name] !== this.formErrors[name];
      const names = [...new Set([...Object.keys(previous), ...Object.keys(this.formErrors)])].filter(changed);
      names.forEach((name) => this.dynamicForm.get([name])?.updateValueAndValidity());
      // Los que no son de ningún campo invalidan el formulario.
      if (names.some((name) => !this.dynamicForm.get([name]))) this.dynamicForm.updateValueAndValidity();
    } finally {
      this.validating = false;
    }
  }

  /** Los errores de `validate` que no son de ningún campo de la pantalla: quien la muestra decide dónde se ven. */
  get generalErrors(): Record<string, string> {
    return Object.fromEntries(Object.entries(this.formErrors).filter(([name]) => !this.dynamicForm.get([name]) || this.native?.isMute(name)));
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

  /** El formulario con ese nombre: este o uno de sus `<form @submit>`. */
  public formOf(formId?: string): DynamicViewerComponent | undefined {
    return [this, ...this.ownForms.values()].find((form) => (form.formId || form.contentId) === formId);
  }

  /** El `<form @submit>` donde está ese elemento. */
  public ownFormOf(element?: Element | null): DynamicViewerComponent | undefined {
    const form = this.ownForms.size > 0 && element?.closest(OWN_FORMS);
    return form ? this.ownForms.get(form) : undefined;
  }

  /** ¿Es de este formulario, y no de un `<form @submit>` que hay dentro? */
  private readonly owns = (element: Element): boolean => (element.closest(OWN_FORMS) ?? undefined) === this.ownForm;

  /** Busca los `<form @submit>` y reparte los campos de `fields`. Devuelve si cambió cuáles son de la pantalla. */
  private splitForms(): boolean {
    const container = this.htmlContainerRef.nativeElement;
    const forms = new Set(container.querySelectorAll<HTMLFormElement>(OWN_FORMS));
    if (forms.size + this.ownForms.size === 0) return false;
    for (const [form, viewer] of this.ownForms) {
      if (forms.has(form as HTMLFormElement)) continue;
      this.ownForms.delete(form);
      viewer.closeOwnForm();
    }
    const mappings = new Map<Element, FormFieldMapping[]>();
    const rest = forms.size === 0 ? this.allMappings : this.allMappings?.filter((mapping) => {
      let form: Element | null | undefined;
      try {
        form = container.querySelector(mapping.domSelector)?.closest(OWN_FORMS);
      } catch {
        // El selector está mal escrito: se informa al conectarlo.
      }
      if (form) mappings.set(form, [...(mappings.get(form) ?? []), mapping]);
      return !form;
    });
    const written = this.content.written<HTMLFormElement>(OWN_FORMS);
    for (const form of forms) {
      const viewer = this.ownForms.get(form) ?? this.openOwnForm(form);
      viewer.skipsValidation = !!written.get(form)?.noValidate;
      viewer.formMappings = mappings.get(form);
    }
    const isSame = deepEqual(rest, this.formMappings);
    if (!isSame) this.formMappings = rest;
    return !isSame;
  }

  private openOwnForm(form: HTMLFormElement): DynamicViewerComponent {
    const viewer = new Injector(DynamicViewerComponent.component.providers, this.injector).instantiate(DynamicViewerComponent);
    const { actionClicked, fileSelected, stepChanged, fileUploadChanged, controlValueChange, contentId } = this;
    Object.assign(viewer, { actionClicked, fileSelected, stepChanged, fileUploadChanged, controlValueChange, contentId });
    viewer.emitError = (message) => this.emitError(message);
    viewer.ownForm = form;
    viewer.htmlContainerRef = new ElementRef<HTMLDivElement>(form as HTMLElement as HTMLDivElement);
    viewer.formId = `${this.formId || this.contentId}/${++ownFormCount}`;
    viewer.screen = { declared: [], submits: true, setValues: () => undefined };
    this.ownForms.set(form, viewer);
    return viewer;
  }

  private closeOwnForm(): void {
    this.fileFields.forEach((field) => field.upload?.cancel());
    this.cleanupDomInteractions();
    this.unsubscribeForm();
  }

  /** Lleva a cada `<form @submit>` lo que cambió. */
  private connectOwnForms(updated?: Set<Element>): void {
    const container = this.htmlContainerRef.nativeElement;
    for (const viewer of this.ownForms.values()) {
      viewer.formInitialData = this.formInitialData;
      viewer.allowedOrigins = this.allowedOrigins;
      viewer.buttonConfigs = this.buttonConfigs?.filter(({ selector }) => {
        const button = container.querySelector(selector);
        return button && viewer.owns(button);
      });
      if (viewer.dynamicForm) viewer.updateForm();
      else viewer.buildAndInitializeForm();
      viewer.connectContent(updated);
    }
    if (globalThis.UX_DEV === false || !this.screen?.submits || this.ownForms.size === 0 || Object.keys(this.dynamicForm.controls).length > 0) return;
    const isPlaced = (name: string) => this.allMappings?.some(({ controlName }) => controlName === name);
    // Uno que ahora no se ve puede salir después.
    if (!this.screen.declared.every(isPlaced) || [...this.ownForms.keys()].some((form) => (form as HTMLElement).dataset['dynamicSubmit'] === 'submit')) return;
    warnOnce(`[UXWidget] La pantalla "${this.contentId}" tiene la acción "submit" y formularios con @submit, pero ningún campo fuera de ellos: "submit" no recibe nada. Usa una cosa o la otra.`);
  }

  /** Lleva a la sección lo que cambió, sin rehacer lo que sigue igual. `changes`: lo que se tocó en el DOM. */
  private applyUpdate(changes: HtmlChanges | null): void {
    if (this.context.isBroken || this.built.formId !== (this.formId || this.contentId)) {
      // Es otro formulario, o el anterior no se pudo preparar: empieza de cero.
      this.parentForm?.removeControl(this.built.formId);
      this.cleanupDomInteractions();
      this.unsubscribeForm();
      this.fileFields = new Map();
      this.initial = new Map();
      this.buildAndInitializeForm();
      this.initializeInjectedContentInteractions();
      return;
    }

    const isElement = (node: Node) => node.nodeType === Node.ELEMENT_NODE;
    const formChanged = this.outdated && this.updateForm();
    if (formChanged || (this.outdated && this.ownForms.size > 0) || (changes && (changes.updated.size > 0 || changes.added.some(isElement) || changes.removed.some(isElement)))) {
      this.connectContent(changes?.updated ?? new Set());
    } else if (changes) this.bindData();

    if (changes && changes.removed.length > 0) {
      const removed = document.createElement('div');
      removed.append(...changes.removed.filter((node) => !node.isConnected));
      this.externalLibsCleanup.cleanupAll(removed);
    }
  }

  private unsubscribeForm(): void {
    this.subscriptions.unsubscribe();
    this.subscriptions = new Subscription();
    this.matchSubscription.unsubscribe();
    this.controlSubscriptions.forEach((subscription) => subscription.unsubscribe());
    this.controlSubscriptions.clear();
    this.native?.destroy();
    this.native = undefined;
  }

  private buildAndInitializeForm(): void {
    this.dynamicForm = this.formBuilder.group({});
    if (this.validate) {
      this.dynamicForm.setValidators(() => (Object.keys(this.generalErrors).length > 0 ? { form: this.generalErrors } : null));
    }
    this.built = { formId: this.formId || this.contentId, mappings: [] };
    if (this.ownForm) this.prepareContext();
    else this.listenToSubmit();
    this.updateForm();
    this.registerForm();

    const updateAll = () => this.updateButtonStates();
    this.subscriptions.add(this.dynamicForm.valueChanges.subscribe(() => this.validateForm()));
    this.subscriptions.add(this.dynamicForm.valueChanges.subscribe((values) => this.screen?.setValues(values)));
    this.subscriptions.add(this.dynamicForm.valueChanges.subscribe(updateAll));
    this.subscriptions.add(this.dynamicForm.statusChanges.subscribe(updateAll));
    if (this.isForm) this.timers.safeTimeout(updateAll, 0, (e) => this.emitError(String(e)));
  }

  /**
   * Deja en el formulario los campos de `formMappings`. Uno que ya estaba
   * conserva su control: lo escrito, sus errores y si se tocó. Si el usuario no
   * lo ha cambiado y ahora se declara otro valor, toma el nuevo. Devuelve si
   * cambió algún campo.
   */
  private updateForm(): boolean {
    const { mappings: before } = this.built;
    const mappings = this.formMappings ?? [];
    if (deepEqual(mappings, before) && mappings.every(({ controlName }) => !this.isRedeclared(controlName))) return false;

    const controls = this.dynamicForm.controls;
    const previous = new Map(before.map((mapping) => [mapping.controlName, mapping]));
    const names = new Set(mappings.map(({ controlName }) => controlName));
    if (names.has('__proto__')) throw new Error('Un campo no se puede llamar "__proto__".');
    names.forEach((name) => this.native?.release(name));
    for (const name of Object.keys(controls)) {
      if (names.has(name) || this.native?.has(name)) continue;
      delete controls[name];
      this.initial.delete(name);
      this.controlSubscriptions.get(name)?.unsubscribe();
      this.controlSubscriptions.delete(name);
    }

    for (const mapping of mappings) {
      const { controlName: name } = mapping;
      const old = previous.get(name);
      const control = controls[name];
      if (!control) {
        controls[name] = new FormControl(this.declaredValue(mapping), this.validatorsOf(mapping));
        if (mapping.alwaysDisabled) controls[name].disable();
        controls[name].setParent(this.dynamicForm);
        this.controlSubscriptions.set(name, this.watchControl(name));
      } else if (!deepEqual([old?.validatorConfig, old?.asyncValidator], [mapping.validatorConfig, mapping.asyncValidator])) {
        const { validators, asyncValidators } = this.validatorsOf(mapping);
        control.setValidators(validators);
        control.setAsyncValidators(asyncValidators);
        control.updateValueAndValidity();
      }
      if (control && !!old?.alwaysDisabled !== !!mapping.alwaysDisabled) mapping.alwaysDisabled ? control.disable() : control.enable();
    }
    // En el orden de la pantalla, que es el de los valores que se envían.
    for (const name of names) {
      const control = controls[name];
      delete controls[name];
      controls[name] = control;
    }
    this.dynamicForm.updateValueAndValidity({ emitEvent: before.length > 0 });

    for (const mapping of mappings) {
      const { controlName: name } = mapping;
      if (!this.isRedeclared(name)) continue;
      const declared = this.declaredValue(mapping);
      const field = this.htmlContainerRef.nativeElement.querySelector<HTMLInputElement>(mapping.domSelector);
      this.initial.set(name, { value: declared, declared });
      // Una fecha a medio poner aún no ha cambiado el control.
      if (controls[name].pristine && !field?.validity?.badInput) controls[name].setValue(declared);
    }

    this.built.mappings = mappings;
    this.registerForm();
    this.subscribeMatchControlRevalidation();
    return true;
  }

  /** ¿La sección es un formulario? Lo une a los demás de la página, o lo quita. */
  private registerForm(): void {
    const { formId, mappings } = this.built;
    const wasForm = this.isForm;
    this.isForm = mappings.length > 0 || !!this.screen?.submits || !!this.native?.size;
    if (this.isForm && this.parentForm && this.parentForm.controls[formId] !== this.dynamicForm) {
      this.parentForm.removeControl(formId);
      this.parentForm.addControl(formId, this.dynamicForm);
    } else if (!this.isForm && wasForm) {
      this.parentForm?.removeControl(formId);
      this.synchronizer.disconnect(formId);
    }
  }

  /** Lleva al formulario los campos escritos a mano que hay ahora en la página. */
  private scanNative(emitEvent: boolean): void {
    if (!this.screen) return;
    this.native ??= new NativeFields({
      container: this.htmlContainerRef.nativeElement,
      form: this.dynamicForm,
      owns: this.owns,
      valueSync: this.valueSync,
      setInitial: (name, value) => this.initial.set(name, { value, declared: undefined }),
      watch: (name, control) => this.watchControl(name, control),
      errorOf: (name) => this.formErrors[name],
      reveal: (element) => {
        this.stepper?.reveal(element);
        reveal(element);
      },
    });
    const elsewhere = this.ownForms.size > 0 ? this.allMappings?.filter((mapping) => !this.formMappings!.includes(mapping)) : [];
    const declared = this.screen.declared.filter((name) => !elsewhere?.some(({ controlName }) => controlName === name));
    this.native.scan(this.formMappings ?? [], declared, emitEvent);
    this.registerForm();
  }

  /** El valor con el que la pantalla abre el campo. */
  private declaredValue({ controlName, defaultValue }: FormFieldMapping): unknown {
    const initial = this.formInitialData;
    return initial && Object.hasOwn(initial, controlName) ? initial[controlName] : (defaultValue ?? '');
  }

  /** La pantalla declara ahora otro valor para el campo. */
  private isRedeclared(name: string): boolean {
    const known = this.initial.get(name);
    const mapping = this.formMappings!.find(({ controlName }) => controlName === name)!;
    return !!known && !deepEqual(known.declared, this.declaredValue(mapping));
  }

  private validatorsOf(map: FormFieldMapping) {
    const validators = (map.validatorConfig || [])
      .map((c) => resolveValidator(c.type, c.value, (t) => this.emitError(`Validador no reconocido: ${t}`)))
      .filter((v): v is ValidatorFn => v !== null);
    // El último: si el campo ya está mal por sí mismo, se ve ese error.
    if (this.validate) validators.push(() => (this.formErrors[map.controlName] ? { form: this.formErrors[map.controlName] } : null));

    const asyncValidators = map.asyncValidator
      ? [this.validationService.createAsyncValidator(map.asyncValidator, this.allowedOrigins, (message) => this.emitError(`${map.controlName}: ${message}`))]
      : [];
    return { validators, asyncValidators };
  }

  /**
   * Un campo con `matchControl` depende del valor de OTRO control, y los formularios
   * solo revalidan un control cuando cambia el suyo. Sin esto, corregir la
   * contraseña original no quitaría el error de "confirmar contraseña".
   */
  private subscribeMatchControlRevalidation(): void {
    this.matchSubscription.unsubscribe();
    this.matchSubscription = new Subscription();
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

        this.matchSubscription.add(source.valueChanges.subscribe(() => dependent.updateValueAndValidity()));
      });
    });
  }

  /**
   * Emite `controlValueChange` en CADA cambio de un control (valor, validez,
   * dirty o touched).
   */
  private watchControl(controlName: string, control = this.dynamicForm.controls[controlName]): Subscription {
    const emitSnapshot = () => {
      this.controlValueChange.emit({
        controlName,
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

    const subscription = control.valueChanges.subscribe(emitSnapshot);
    subscription.add(control.statusChanges.subscribe(emitSnapshot));

    // touched/dirty no pasan por valueChanges ni statusChanges. Se escuchan
    // aparte para avisar al host y para recalcular los botones cuyas
    // condiciones dependen de ellos (formIsPristine, controlsDoNotMatch...).
    subscription.add(
      control.events
        .pipe(filter((event) => 'touched' in (event as object) || 'pristine' in (event as object)))
        .subscribe(() => {
          emitSnapshot();
          this.updateButtonStates();
        }),
    );
    return subscription;
  }

  // --- CONEXIÓN CON EL DOM INYECTADO ---

  private initializeInjectedContentInteractions(): void {
    if (this.htmlContainerRef.nativeElement.childElementCount > 0) {
      this.connectContent();
      return;
    }
    // El contenido puede ponerlo otro script.
    this.activeMutationObserver = new MutationObserver(() => {
      if (this.htmlContainerRef.nativeElement.childElementCount > 0) this.attempt(() => this.connectContent());
    });
    this.activeMutationObserver.observe(this.htmlContainerRef.nativeElement, { childList: true, subtree: true });
  }

  /** `connectContent` pone lo demás. */
  private prepareContext(): void {
    const ownerOf = (element: Element) => this.ownFormOf(element)?.context;
    Object.assign(this.context, { container: this.htmlContainerRef.nativeElement, dynamicForm: this.dynamicForm, isForm: false, isBroken: false, allowedOrigins: this.allowedOrigins, ownerOf });
  }

  /** Antes que nada que pueda fallar: sin esto, el navegador enviaría un <form> de la sección. */
  private listenToSubmit(): void {
    this.submitListeners.forEach((unlisten) => unlisten());
    this.prepareContext();
    this.submitListeners = this.domInteractions.setupFormSubmitPrevention(
      this.context,
      (form) => (this.ownFormOf(form) ?? this).onNativeSubmit(),
      (message) => this.emitError(message),
      (payload) => (this.ownFormOf(payload.clickedElement) ?? this).handleAction(payload),
      (button, form) => (this.ownFormOf(form) ?? this).isReadyToSend(button),
    );
  }

  /**
   * Conecta el HTML con el formulario y con los eventos. Al volver a pintar se
   * repite con lo que cambió (`updated`): lo que ya estaba conectado sigue igual.
   */
  private connectContent(updated?: Set<Element>): void {
    this.activeMutationObserver?.disconnect();
    this.activeMutationObserver = null;
    const isUpdate = this.isListening;
    if (!isUpdate && !this.ownForm) this.splitForms(); // al empezar de cero se cerraron
    const onError = (message: string) => this.emitError(message);
    this.scanNative(isUpdate);
    const ctx = Object.assign(this.context, {
      container: this.htmlContainerRef.nativeElement,
      dynamicForm: this.dynamicForm,
      formMappings: this.formMappings,
      isForm: this.isForm,
      // Un <form action> escrito a mano en una pantalla sin acción `submit` lo envía el navegador.
      keepsAction: !!this.screen && !this.screen.submits && !this.formMappings?.length,
      formId: this.formId,
      contentId: this.contentId,
      allowedOrigins: this.allowedOrigins,
      fileFields: this.fileFields,
    });
    this.checkAndLoadExternalDependencies();

    if (this.isForm) {
      const update = isUpdate
        ? [{
            updated: updated ?? new Set<Element>(),
            onHtmlValue: (name: string) => this.initial.set(name, { value: this.dynamicForm.controls[name].value, declared: this.initial.get(name)?.declared }),
          }]
        : [];
      this.synchronizer.connect(this.built.formId, this.dynamicForm, ctx.container, this.formMappings ?? [], this.allowedOrigins, onError, ...update);
      // Aquí los campos ya tienen el valor que trae el HTML.
      this.captureInitialValues();
      this.validateForm();
      this.domInteractions.syncDomAttributes(ctx);
    }
    this.screen?.setValues(this.dynamicForm.value);

    const { domInteractions } = this;
    domInteractions.prepareForms(ctx, onError);
    if (!isUpdate) {
      this.isListening = true;
      this.domListeners.push(...domInteractions.setupKeyFiltering(ctx));
    }
    // Aunque ya no quede ningún campo: cancela las subidas de los que había antes.
    const releaseFiles = domInteractions.setupFileInputs(
      ctx,
      (payload) => this.fileSelected.emit(payload),
      (controlName, error) => this.setControlError(controlName, error),
      (change) => this.fileUploadChanged.emit(change),
    );

    // Después de conectar el formulario: la lógica condicional ya dejó
    // deshabilitados los campos ocultos, que el stepper no debe contar.
    this.setupStepper();

    if (!isUpdate) this.domListeners.push(...releaseFiles);
    if (!isUpdate && !this.ownForm) {
      this.domListeners.push(
        ...this.listenToLooseFields(),
        ...domInteractions.setupNavigationLinks(ctx, this.scrollOffset, (payload) => this.actionClicked.emit(payload), onError),
        ...domInteractions.setupActionClickListeners(ctx, (payload) => (this.ownFormOf(payload.clickedElement) ?? this).handleAction(payload)),
      );
    }
    this.tolerate(() => this.cacheButtonElements());
    this.bindData();
    this.connectOwnForms(isUpdate ? updated : undefined);
  }

  /** Con formularios `@submit`, los demás campos de la pantalla no van en un <form>: el botón y Enter los envían desde aquí. */
  private listenToLooseFields(): Array<() => void> {
    const container = this.htmlContainerRef.nativeElement;
    const isLoose = (field: HTMLInputElement | null) => !!this.screen?.submits && !!field && !field.form && !container.querySelector(`form:not(${OWN_FORMS})`);
    const isButton = (field: HTMLInputElement) => field.type === 'submit' && !field.dataset['dynamicAction'];
    return [
      this.renderer.listen(container, 'click', ({ target }: Event) => {
        const button = (target as Element).closest<HTMLInputElement>('button, input');
        if (!isLoose(button) || !isButton(button!)) return;
        this.scanNative(true);
        this.onNativeSubmit();
      }),
      this.renderer.listen(container, 'keypress', (event: KeyboardEvent) => {
        const field = event.target as HTMLInputElement;
        if (event.key !== 'Enter' || event.defaultPrevented || !field.matches('input[name]') || !isLoose(field)) return;
        [...container.querySelectorAll<HTMLInputElement>('button, input')].find((other) => other.type === 'submit' && !other.form)?.click();
      }),
    ];
  }

  private bindData(): void {
    this.tolerate(() => this.domInteractions.processIdDomBindings(this.htmlContainerRef.nativeElement, this.dataBindings, (m) => this.emitError(m)));
  }

  /** Un selector mal escrito en un botón o en un dato no impide usar la sección. */
  private tolerate(step: () => void): void {
    try {
      step();
    } catch (error) {
      this.emitError(String(error));
    }
  }

  /** Un campo que ya estaba conserva su valor inicial. */
  private captureInitialValues(): void {
    for (const mapping of this.formMappings ?? []) {
      const { controlName } = mapping;
      if (!this.initial.has(controlName)) {
        this.initial.set(controlName, { value: this.dynamicForm.get(controlName)?.value, declared: this.declaredValue(mapping) });
      }
    }
  }

  /** Cambió el idioma: vuelve a escribir los textos que pone el motor fuera del HTML de la sección. */
  public changeLanguage(): void {
    if (this.isForm) this.synchronizer.forceDomUpdateForForm(this.built.formId, false);
    this.ownForms.forEach((viewer) => viewer.changeLanguage());
    this.fileFields.forEach((field) => field.paint?.());
  }

  private cleanupDomInteractions(): void {
    this.isListening = false;
    this.ownForms.forEach((viewer) => viewer.closeOwnForm());
    this.ownForms.clear();
    this.stepper?.destroy();
    this.stepper = null;

    this.activeMutationObserver?.disconnect();
    this.activeMutationObserver = null;

    if (this.isForm) {
      this.synchronizer.disconnect(this.built.formId);
    }

    this.domListeners.forEach((unlisten) => unlisten());
    this.domListeners = [];

    this.timers.cancelAll();

    if (this.htmlContainerRef?.nativeElement) {
      this.externalLibsCleanup.cleanupAll(this.htmlContainerRef.nativeElement);
      this.cleanupDynamicElements();
    }
    this.renderedCss = undefined; // el <style> va dentro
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
    const root = [...container.querySelectorAll<HTMLElement>('[data-dynamic-stepper]')].find(this.owns);
    const options = { root: root!, container, mappings: [...(this.formMappings ?? []), ...(this.native?.mappings ?? [])] };
    if (root && this.stepper?.refresh(options)) return;

    const restore = this.stepper?.state;
    this.stepper?.destroy();
    this.stepper = !root ? null : this.stepperFactory.create({
      ...options,
      form: this.dynamicForm,
      restore,
      onChange: (change) => this.stepChanged.emit({ formId: this.formId || this.contentId, ...change }),
    });
  }

  /** Los botones `next_step` / `previous_step` mueven el stepper; cualquier otra acción llega al host. */
  private handleAction(payload: DynamicClickPayload): void {
    if (this.stepper && payload.action === STEPPER_NEXT_ACTION) {
      this.advance();
      return;
    }
    if (this.stepper && payload.action === STEPPER_PREVIOUS_ACTION) {
      this.stepper.previous();
      return;
    }
    if (this.stepper && isSubmitAction(payload.action) && this.onlyAdvances(payload.clickedElement)) {
      this.advance();
      return;
    }
    this.actionClicked.emit(payload);
  }

  private advance(): void {
    if (!this.stepper!.next()) this.reportFocused();
  }

  /** Enter en un paso intermedio: el navegador pulsa el botón de envío aunque esté oculto. */
  private onlyAdvances(button?: HTMLElement | null): boolean {
    return !!this.stepper && !this.stepper.isLast() && (!button?.dataset['dynamicAction'] || !!button.closest('[data-step-hidden]'));
  }

  /** Enter dentro de un paso intermedio avanza al siguiente; solo en el último envía. */
  private onNativeSubmit(): void {
    if (this.stepper && this.onlyAdvances()) {
      this.advance();
      return;
    }
    this.triggerSubmit();
  }

  /**
   * ¿Se enviaría ahora? No si falta algo en cualquiera de los formularios que se
   * envían juntos, si aún quedan pasos o si el envío anterior sigue en marcha.
   */
  private isReadyToSend(button: HTMLElement | null): boolean {
    this.scanNative(true); // otro script pudo cambiar un valor sin avisar
    return !this.onlyAdvances(button) && (this.skipsValidation || (this.parentForm ?? this.dynamicForm).valid) && button?.getAttribute('aria-disabled') !== 'true';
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
      if (!button || !this.owns(button)) return;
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
    this.updateButtonStates();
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
    if (!this.contentId || !this.htmlContainerRef) return;
    const css = [this.cssContentString, extractStyles(this.htmlContentString)].filter(Boolean).join('\n');
    const id = this.cssInjector.generateStyleId(`viewer-${this.contentId}`);
    if (css === this.renderedCss && id === this.styleId) return;
    // También el que traía la página ya pintada.
    this.cssInjector.removeCss(this.styleId ?? id, this.htmlContainerRef.nativeElement);
    this.styleId = id;
    this.renderedCss = css;
    if (css) this.cssInjector.injectCss(css, id, this.htmlContainerRef.nativeElement, { scopeClass: this.scopeClass });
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

  private reportPiece(failure: PieceFailure): void {
    if (this.pieceFailed.observed) return this.pieceFailed.emit(failure);
    console.error(failure.error);
    this.emitError(`La pieza "${failure.name}" falló: ${failure.error instanceof Error ? failure.error.message : String(failure.error)}`);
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