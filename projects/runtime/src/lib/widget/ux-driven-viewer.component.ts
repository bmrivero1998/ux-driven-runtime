import {
  AbstractControl,
  ChangeDetectorRef,
  ComponentDef,
  ComponentFactory,
  ComponentRef,
  ElementRef,
  EventEmitter,
  FormGroup,
  HttpErrorResponse,
  Injector,
  OnChanges,
  OnDestroy,
  OnInit,
  SimpleChanges,
  View,
  booleanAttribute,
  inject,
  numberAttribute,
} from '@uxdriven/core';
import { Observable, Subscription, filter, finalize, take, debounceTime } from 'rxjs';

// Imports de tu librería
import { DynamicViewerComponent, ControlChangeEvent, DYNAMIC_CONFIG, Observer, frameworkText, keepFocus, languageVersion, localize, moveBefore, resolveTrustedUrl, smoothScroll, UntrustedUrlError } from '@uxdriven/engine';
import { loadStylesheets, toUrlList } from '../styles/stylesheet-loader';
import { ActionHandler, ApiDrivenContent, DescribedScreen, DynamicClickPayload, ScreenContext, ScreenModule, customAction, http } from '@uxdriven/engine';
import { ContentChange, DynamicViewerService } from '../content/dynamic-viewer.service';
import { isCloseAction, isResetAction, isSubmitAction, RETRY_LOAD_ACTION } from '../actions/action-names';
import { ActionScope, isFormSubmit } from '../actions/action-scope';
import { trackLoad } from '../app/loads';
import { state as dialogState } from '../dialogs/state';
import { fillFields, showFieldErrors, showLooseErrors } from '../actions/field-errors';
import { ActionPayload, isScrolling, pieceFailure, runAction } from '../actions/run-action';
import { warnUnknownAction } from '../actions/unknown-action';
import { ScreenInstance, importScreen, standaloneContext } from '../screen/screen-instance';
import { ErrorCode } from './log-errors';
import { toast } from '../dialogs/toast';
import { ModalAction } from '../modal/modal-frame.component';
import { ModalService } from '../modal/modal.service';
import { FilePayload, FileUploadChange, StepChange } from '@uxdriven/engine';
import { FormStateSnapshot, ViewerEvents, ViewerOutputs, ViewerProperties } from './viewer-element';

/**
 * Los atributos HTML llegan como texto: sin conversión, `show-back-to-top="false"`
 * valdría el texto "false" (que cuenta como verdadero) y `scroll-offset="72"`
 * un texto en vez de un número. Estas funciones los convierten; un valor
 * inválido cae al valor por defecto del input.
 */
function toOffset(value: unknown): number {
  return numberAttribute(value, 0);
}
function toThreshold(value: unknown): number {
  return numberAttribute(value, 400);
}
function toDebounce(value: unknown): number {
  return numberAttribute(value, 150);
}
/** `allowed-origins="https://a.com, https://b.com"` (texto) o un arreglo asignado por JS. */
function toOrigins(value: unknown): string[] {
  const list = Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : [];
  return list.map((origin) => String(origin).trim()).filter(Boolean);
}

/** Se pintó la pantalla entera: es la primera carga, o una recarga. */
const isWhole = ({ mode }: ContentChange): boolean => mode === 'initial' || mode === 'reloaded';

/** `@input` y `@change`: cada cambio cuenta, aunque lo anterior no haya terminado. */
const isTyping = ({ originalEvent }: DynamicClickPayload): boolean => originalEvent?.type === 'input' || originalEvent?.type === 'change';

/**
 * El widget: carga el contenido, pinta una sección por cada elemento del JSON y
 * reúne sus eventos y formularios.
 *
 * El diseño de cada sección viene de su `cssComponent`. Aquí solo hay
 * estructura (un grid de 12 columnas), con estilos en línea para no imponer
 * clases a la página host.
 */
export class UXDrivenViewerWidgetComponent implements View, OnInit, OnDestroy, OnChanges, ViewerProperties, ViewerOutputs {
  static readonly component: ComponentDef<UXDrivenViewerWidgetComponent> = {
    selector: 'ux-driven-viewer-widget',
    inputs: {
      apiUrl: true,
      localSchema: true,
      screen: true,
      screenContext: true,
      externalForm: true,
      initialData: true,
      modalEndpoint: true,
      modalContext: true,
      modalSchema: true,
      scrollOffset: { transform: toOffset },
      gridGap: { transform: toOffset },
      showBackToTop: { transform: booleanAttribute },
      backToTopThreshold: { transform: toThreshold },
      allowedOrigins: { transform: toOrigins },
      stylesheets: { transform: toUrlList },
      errorClass: true,
      successClass: true,
      showErrorPage: { transform: booleanAttribute },
      debug: { transform: booleanAttribute },
      formStateDebounce: { transform: toDebounce },
    } satisfies Record<keyof ViewerProperties, true | object>,
    outputs: [
      'formSubmit',
      'actionTriggered',
      'modalResult',
      'errorOccurred',
      'ready',
      'fileSelected',
      'fileUploadChanged',
      'stepChanged',
      'contentUpdated',
      'controlChanged',
      'formStateChanged',
    ] satisfies (keyof ViewerEvents)[],
    // Un servicio de contenido por widget: dos <ux-driven-viewer> en la misma
    // página no comparten secciones en memoria.
    providers: [DynamicViewerService],
    // Un @keyframes no puede ir en línea.
    styles: '@keyframes ux-spin { to { transform: rotate(360deg); } }',
  };

  static readonly deps = [DynamicViewerService, ModalService, ElementRef];

  // --------------------------------------------------------
  // Inputs de Configuración y Datos
  // --------------------------------------------------------
  apiUrl!: string;
  localSchema?: any;
  /** Un archivo de pantalla: su URL (del mismo origen) o el módulo ya importado. */
  screen?: string | ScreenModule;
  /** Lo asigna `createApp`, antes que `screen`: la ruta, los datos compartidos y `go`. */
  screenContext?: ScreenContext;
  externalForm?: FormGroup;
  initialData?: any;

  // --------------------------------------------------------
  // Inputs de Modal
  // --------------------------------------------------------
  modalEndpoint?: string;
  modalContext?: any;
  modalSchema?: any;

  // --------------------------------------------------------
  // Inputs de Navegación
  // --------------------------------------------------------
  /** Compensación en px para el scroll suave de los anchors (#seccion). Útil si tienes un header sticky que tapa el top de la sección destino. Se propaga a cada <app-dynamic-viewer>. */
  scrollOffset = 0;
  /** Gap en px entre secciones del grid estructural de 12 columnas. Puramente layout, no diseño — el diseño real vive en cssComponent de cada item. */
  gridGap = 0;

  // --------------------------------------------------------
  // Inputs del botón "volver arriba"
  // --------------------------------------------------------
  /** Si es false, no se renderiza el botón "volver arriba" en absoluto. */
  showBackToTop = true;
  /** Píxeles de scroll antes de que aparezca el botón. */
  backToTopThreshold = 400;

  // --------------------------------------------------------
  // Input de subida de archivos
  // --------------------------------------------------------
  /**
   * Orígenes (separados por coma) a los que el contenido puede enviar datos del
   * usuario (subida de archivos, sugerencias de autocompletado) además del de
   * la página y del de `api-url`. Una URL absoluta hacia otro origen se rechaza.
   */
  allowedOrigins: string[] = [];

  // --------------------------------------------------------
  // Inputs de estilos
  // --------------------------------------------------------
  /**
   * Hojas de estilo que carga el widget (separadas por espacio o coma): la de
   * Bootstrap, un Tailwind ya compilado, la de tu marca... Las declara el host,
   * así que no pasan por la regla de orígenes. Aplican a toda la página.
   */
  stylesheets: string[] = [];
  /** Clases (separadas por espacio) para un campo inválido. Por defecto `is-invalid`; con Tailwind, por ejemplo, `border-red-500`. Un texto vacío: ninguna. */
  errorClass?: string;
  /** Clases (separadas por espacio) para un campo válido. Por defecto `is-valid`. Un texto vacío: ninguna. */
  successClass?: string;

  // --------------------------------------------------------
  // Input de errores de carga
  // --------------------------------------------------------
  /**
   * Si es false, un fallo en la primera carga por `api-url` solo se informa
   * por `errorOccurred` y no se pinta la página de error. Útil si el host
   * quiere mostrar la suya.
   */
  showErrorPage = true;

  // --------------------------------------------------------
  // Inputs de Telemetría / Debug
  // --------------------------------------------------------
  /** Si es true, hace console.group de cada evento interno (control, form, acción). Útil embebido en un host externo sin devtools cómodos. */
  debug = false;
  /** Debounce en ms para `formStateChanged`. 0 = sin debounce (emite en cada tecla). */
  formStateDebounce = 150;

  // --------------------------------------------------------
  // Outputs (Eventos)
  // --------------------------------------------------------
  formSubmit = new EventEmitter<any>();
  actionTriggered = new EventEmitter<DynamicClickPayload>();
  modalResult = new EventEmitter<any>();
  errorOccurred = new EventEmitter<string>();
  ready = new EventEmitter<boolean>();
  fileSelected = new EventEmitter<FilePayload>();
  /**
   * Avance y resultado de la subida de un archivo (campos con
   * `fileUploadConfig.uploadUrl`): `{ controlName, formId, status, progress, result?, error? }`.
   */
  fileUploadChanged = new EventEmitter<FileUploadChange>();
  /**
   * Cambio de paso en una sección que es un formulario de varios pasos
   * (`data-dynamic-stepper`): `{ formId, stepId, index, total, direction, completed }`.
   */
  stepChanged = new EventEmitter<StepChange>();
  /**
   * Cada vez que cambia el contenido en pantalla. `detail.mode` indica qué
   * pasó: `initial` (primera carga), `patched` (solo se actualizaron las
   * secciones dynamic de `detail.changedIds`) o `reloaded` (cambió una
   * sección static: se recargó toda la pantalla). Si el contenido recibido es
   * idéntico al que hay, no se emite nada.
   */
  contentUpdated = new EventEmitter<ContentChange>();

  /** Cada vez que CUALQUIER control de CUALQUIER sub-form cambia (valor o estado). */
  controlChanged = new EventEmitter<ControlChangeEvent>();
  /** Snapshot del FormGroup completo (todos los sub-forms combinados), debounced. */
  formStateChanged = new EventEmitter<FormStateSnapshot>();

  // --------------------------------------------------------
  // Estado Interno
  // --------------------------------------------------------
  /** Secciones a pintar, en el orden del JSON. */
  public content$: Observable<ApiDrivenContent[]>;
  /** Solo es verdadero durante la primera carga por API, cuando todavía no hay nada que mostrar. */
  public isLoading = false;
  /** Las secciones pintadas: se usan para llevar cada formulario de varios pasos a su primer paso inválido. */
  private viewers: DynamicViewerComponent[] = [];
  /** Orígenes de confianza para las URLs del JSON: `allowedOrigins`, el de `api-url` y los de `http`. */
  public trustedOrigins: string[] = [];
  /** Evita pedir el contenido dos veces: lo dispara tanto ngOnChanges como ngOnInit. */
  private initialContentRequested = false;
  private readonly engineConfig = inject(DYNAMIC_CONFIG, { optional: true });
  public formGroup: FormGroup = new FormGroup({});
  /** Controla la visibilidad del botón "volver arriba" — vive en el propio widget (código confiable), no en el HTML dinámico del JSON, porque ese HTML pasa por DOMPurify y nunca ejecuta <script>. */
  public showBackToTopButton = false;
  private subs = new Subscription();
  private formStateSub?: Subscription;
  private activeScreen: ScreenInstance | null = null;
  /** La pantalla abierta es una descripción que llegó por `api-url` o `localSchema`. */
  private isContent = false;
  /** Las acciones de la pantalla abierta: con otra pantalla se empieza de cero. */
  private scope = this.newScope();
  private readonly language = new Observer(() => this.changeLanguage());
  private scrollListenerTicking = false;

  private readonly components = inject(ComponentFactory);
  private readonly injector = inject(Injector);
  private readonly changeDetector = inject(ChangeDetectorRef);
  private readonly scrollListener = () => this.onWindowScroll();
  private host!: HTMLElement;
  private grid!: HTMLElement;
  private spinner: HTMLElement | null = null;
  private backToTop: HTMLElement | null = null;
  private contentSubscribed = false;
  private destroyed = false;
  /** Cambia cada vez que se pide otro contenido: descarta un archivo de pantalla que llega tarde. */
  private screenRequest = 0;
  private readonly ownContext = standaloneContext();
  private sections: ApiDrivenContent[] = [];
  /** Los cambios recibidos que aún no están en la página. */
  private unpainted: ContentChange[] = [];
  private readonly styles = new WeakMap<HTMLElement, string>();
  /** El componente de cada sección en pantalla, por su identidad. */
  private readonly sectionRefs = new Map<string, ComponentRef<DynamicViewerComponent>>();

  onWindowScroll(): void {
    // Throttle simple con requestAnimationFrame: evita recalcular en cada
    // evento de scroll (que puede dispararse decenas de veces por segundo).
    if (this.scrollListenerTicking || !this.showBackToTop) return;
    this.scrollListenerTicking = true;
    requestAnimationFrame(() => {
      this.scrollListenerTicking = false;
      const visible = window.scrollY > this.backToTopThreshold;
      if (visible === this.showBackToTopButton) return;
      this.showBackToTopButton = visible;
      this.changeDetector.markForCheck();
    });
  }

  public scrollToTop(): void {
    window.scrollTo({ top: 0, behavior: smoothScroll() });
  }

  constructor(
    private dws: DynamicViewerService,
    private modalService: ModalService,
    private hostRef: ElementRef<HTMLElement>
  ) {
    this.content$ = this.dws.content$;
    this.dws.describe = (screen) => this.openDescription(screen);
    this.exposeHostApi(hostRef.nativeElement);
  }

  /** El origen de `api-url` y los de tu API (`http`) son de confianza para las URLs del JSON; el resto lo declara el host. */
  private updateTrustedOrigins(): void {
    const origins = [...this.allowedOrigins];
    for (const url of [this.apiUrl, http.config.baseUrl, ...(http.config.origins ?? [])]) {
      try {
        if (url) origins.push(new URL(url, location.href).origin);
      } catch {
        // No es una URL válida: no aporta ningún origen.
      }
    }
    this.trustedOrigins = Array.from(new Set(origins));
  }

  /**
   * `error-class` / `success-class` cambian las clases de validación del motor.
   * Son de todo el bundle (el motor las comparte entre los widgets de la página).
   */
  private applyValidationClasses(): void {
    if (!this.engineConfig) return;
    if (this.errorClass != null) this.engineConfig.errorClassName = this.errorClass.trim();
    if (this.successClass != null) this.engineConfig.successClassName = this.successClass.trim();
  }

  /** Carga las `cssLinks` de las secciones. Las de un origen no permitido se informan y no se cargan. */
  private loadSectionStyles(sections: ApiDrivenContent[]): void {
    const links: string[] = [];
    for (const section of sections ?? []) {
      for (const link of section.cssLinks ?? []) {
        try {
          links.push(resolveTrustedUrl(link, this.engineConfig, this.trustedOrigins, 'hoja de estilos'));
        } catch (error) {
          const reason = error instanceof UntrustedUrlError ? error.message : String(error);
          this.errorOccurred.emit(`La sección "${section.id_DocumentHTMLCSS}" pide una hoja de estilos no permitida (${link}): ${reason}`);
        }
      }
    }
    if (links.length) void loadStylesheets(Array.from(new Set(links)));
  }

  /** Identidad de cada sección: mientras no cambie, conserva su componente. */
  public trackSection = (index: number, item: ApiDrivenContent): string => this.dws.trackSection(index, item);

  /**
   * Los métodos de un componente no son accesibles desde el custom element,
   * solo sus inputs y outputs. Se publican en el propio elemento para que el
   * host pueda llamarlos:
   *
   *   viewer.updateSections([...])   // actualiza secciones concretas
   *   viewer.refresh()               // vuelve a pedir el contenido a api-url
   */
  private exposeHostApi(element: HTMLElement): void {
    Object.defineProperties(element, {
      updateSections: { value: (sections: unknown) => this.updateSections(sections), configurable: true },
      refresh: { value: () => this.refresh(), configurable: true },
    });
  }

  // --------------------------------------------------------
  // Vista
  // --------------------------------------------------------

  createView(host: HTMLElement): void {
    this.host = host;
    this.grid = document.createElement('div');
    host.appendChild(this.grid);
    window.addEventListener('scroll', this.scrollListener, { passive: true });
  }

  updateView(): void {
    if (!this.contentSubscribed) {
      this.contentSubscribed = true;
      this.subs.add(
        this.content$.subscribe((sections) => {
          this.sections = sections ?? [];
          this.changeDetector.markForCheck();
        }),
      );
    }

    this.setStyle(this.grid, `display: grid; grid-template-columns: repeat(12, 1fr); gap: ${this.gridGap}px; width: 100%;`);
    try {
      this.updateSectionViews();
    } finally {
      this.unpainted.splice(0).forEach((change) => this.reportPainted(change));
    }
    this.spinner = this.toggle(this.spinner, this.isLoading, this.grid, () => this.createSpinner());
    this.backToTop = this.toggle(this.backToTop, this.showBackToTop && this.showBackToTopButton, this.host, () =>
      this.createBackToTopButton(),
    );
    this.scope.paint();
  }

  /**
   * Una sección conserva su componente (y lo que el usuario escribió) mientras
   * no cambie su identidad (`trackSection`). Las que ya no están se destruyen
   * ANTES de crear las nuevas: así una sección que reemplaza a otra puede
   * registrar su formulario con el mismo nombre.
   */
  private updateSectionViews(): void {
    const keys = this.sections.map((section, index) => this.trackSection(index, section));
    const wanted = new Set(keys);
    for (const [key, ref] of this.sectionRefs) {
      if (wanted.has(key)) continue;
      this.sectionRefs.delete(key);
      ref.destroy();
    }

    const refs = keys.map((key) => {
      let ref = this.sectionRefs.get(key);
      if (!ref) {
        ref = this.createSection();
        this.sectionRefs.set(key, ref);
      }
      return ref;
    });

    // Solo se mueve lo que está fuera de sitio: mover un elemento le quita el foco.
    let next: Node | null = this.spinner;
    for (const ref of [...refs].reverse()) {
      if (ref.element.nextSibling !== next || !ref.element.parentNode) moveBefore(this.grid, ref.element, next);
      next = ref.element;
    }

    this.viewers = refs.map((ref) => ref.instance);
    refs.forEach((ref, index) => this.updateSection(ref, this.sections[index]));
  }

  private createSection(): ComponentRef<DynamicViewerComponent> {
    const ref = this.components.create(DynamicViewerComponent, { injector: this.injector });
    const viewer = ref.instance;
    const painted = this.screenContext?.prerendered;
    if (painted?.isConnected) viewer.prerendered = painted.querySelector('app-dynamic-viewer > div');
    viewer.actionClicked.subscribe((event) => this.handleViewerActionClick(event));
    viewer.componentError.subscribe((event) => {
      const { code } = viewer.componentError;
      this.errorOccurred.emitWithCode(event, code);
      if (code === 'form-pending') this.tellPending();
      if (code === 'form-invalid') showLooseErrors(viewer.generalErrors); // el envío nativo no llega a `submitAllForms`
    });
    viewer.pieceFailed.subscribe((failure) => this.runCustomAction(pieceFailure(failure)));
    viewer.formSubmitted.subscribe((event) => this.onFormSubmitted(event));
    viewer.fileSelected.subscribe((event) => this.fileSelected.emit(event));
    viewer.fileUploadChanged.subscribe((event) => this.fileUploadChanged.emit(event));
    viewer.stepChanged.subscribe((event) => this.stepChanged.emit(event));
    viewer.controlValueChange.subscribe((event) => this.handleControlValueChange(event));
    return ref;
  }

  private updateSection(ref: ComponentRef<DynamicViewerComponent>, section: ApiDrivenContent): void {
    this.setStyle(ref.element, `grid-column: span ${section.otros?.source?.colSpan || 12};`);
    ref.setInput('contentId', section.id_DocumentHTMLCSS);
    ref.setInput('htmlContentString', section.htmlComponent);
    ref.setInput('cssContentString', section.cssComponent);
    ref.setInput('dataBindings', section.dataBindings);
    ref.setInput('buttonConfigs', section.buttonConfigs);
    ref.setInput('formMappings', section.formMappings);
    ref.setInput('formInitialData', section.formInitialData);
    ref.setInput('formId', section.formId || section.id_DocumentHTMLCSS);
    ref.setInput('parentForm', this.formGroup);
    ref.setInput('scrollOffset', this.scrollOffset);
    ref.setInput('allowedOrigins', this.trustedOrigins);
    if (section.id_DocumentHTMLCSS === this.activeScreen?.id && !this.activeScreen.sections) {
      ref.setInput('validate', this.activeScreen.validate);
      ref.setInput('screen', this.activeScreen);
    }
    ref.detectChanges();
  }

  /** Sin repetir lo que ya tiene: avisaría a quien observa la página. */
  private setStyle(element: HTMLElement, style: string): void {
    if (this.styles.get(element) !== style) element.style.cssText = style;
    this.styles.set(element, style);
  }

  /** Crea o quita un elemento opcional. */
  private toggle(
    current: HTMLElement | null,
    visible: boolean,
    parent: HTMLElement,
    create: () => HTMLElement,
  ): HTMLElement | null {
    if (visible) return current ?? parent.appendChild(create());
    current?.remove();
    return null;
  }

  /** Solo se ve en la primera carga por API. No depende de ningún framework CSS. */
  private createSpinner(): HTMLElement {
    const spinner = document.createElement('div');
    spinner.style.cssText =
      'grid-column: span 12; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 48px 0;';
    spinner.innerHTML = `
      <div role="status" style="width: 48px; height: 48px; border: 4px solid rgba(0,0,0,0.1);
        border-top-color: currentColor; border-radius: 50%; animation: ux-spin 0.8s linear infinite;"></div>
      <p style="margin-top: 12px;"></p>`;
    localize(spinner.querySelector<HTMLElement>('[role="status"]')!, 'loading', 'uxLabel');
    localize(spinner.querySelector('p')!, 'loadingForm');
    return spinner;
  }

  /** Va fuera del grid: `position: fixed` se ancla a la ventana. */
  private createBackToTopButton(): HTMLElement {
    const button = document.createElement('button');
    button.type = 'button';
    localize(button, 'backToTop', 'uxLabel');
    button.textContent = '\u2191';
    button.style.cssText =
      'position: fixed; bottom: 24px; inset-inline-end: 24px; width: 48px; height: 48px; border-radius: 50%; border: none; ' +
      'background-color: rgba(0,0,0,0.75); color: #ffffff; font-size: 20px; cursor: pointer; z-index: 9999; ' +
      'box-shadow: 0 2px 10px rgba(0,0,0,0.3);';
    button.addEventListener('click', () => this.scrollToTop());
    return button;
  }

  ngOnInit(): void {
    if (this.externalForm) {
      this.formGroup = this.externalForm;
    }
    this.updateTrustedOrigins();
    this.applyValidationClasses();
    if (this.stylesheets.length) void loadStylesheets(this.stylesheets);
    // Las hojas que pide el JSON (`cssLinks`) se cargan solo si son de confianza.
    this.subs.add(this.content$.subscribe((sections) => this.loadSectionStyles(sections)));
    this.initContentStrategy();
    this.subscribeToFormState();
    this.language.track(languageVersion);
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['apiUrl'] || changes['allowedOrigins']) this.updateTrustedOrigins();
    if (changes['errorClass'] || changes['successClass']) this.applyValidationClasses();
    if (changes['stylesheets'] && !changes['stylesheets'].isFirstChange() && this.stylesheets.length) {
      void loadStylesheets(this.stylesheets);
    }

    const jsonChange = changes['localSchema'];
    const apiChange = changes['apiUrl'];

    if (changes['screen'] && this.screen) {
       this.initialContentRequested = true;
       void this.openScreen(this.screen);
    }
    else if (jsonChange && this.localSchema) {
       if (!this.isContent) this.closeScreen();
       this.screenRequest++;
       // Lo recibido se compara contra lo que ya hay en memoria: no se recarga
       // todo cada vez que el host vuelve a asignar localSchema.
       this.initialContentRequested = true;
       this.applyChange(this.dws.setLocalContent(this.localSchema));
    }
    else if (apiChange && !this.localSchema && !this.screen) {
       if (this.apiUrl && this.apiUrl.trim().length > 0) {
          this.initialContentRequested = true;
          this.loadDataFromApi();
       }
    }

    if (changes['externalForm'] && this.externalForm) {
       this.formGroup = this.externalForm;
       this.subscribeToFormState(); // el FormGroup cambió de instancia, hay que re-suscribir
    }

    if (changes['initialData'] && this.initialData) {
       this.handleDataPatching();
    }

    const modalKeys = ['modalSchema', 'modalEndpoint', 'modalContext'];
    const modalTriggered = modalKeys.some(key =>
        changes[key] && !changes[key].isFirstChange()
    );

    if (modalTriggered) {
       const source = this.modalSchema || this.modalEndpoint;
       if (source) {
          this.openModal(source, undefined, this.modalContext);
       } else {
          this.modalService.close();
       }
    }
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.language.stop();
    this.closeScreen();
    this.scope.close();
    window.removeEventListener('scroll', this.scrollListener);
    this.sectionRefs.forEach((ref) => ref.destroy());
    this.sectionRefs.clear();
    this.subs.unsubscribe();
    this.formStateSub?.unsubscribe();
  }

  /**
   * Vuelve a pedir el contenido a `api-url` y lo compara con lo que hay en
   * pantalla: solo se actualiza lo que cambió (ver `contentUpdated`).
   */
  public refresh(): void {
    if (this.apiUrl) this.loadData();
  }

  /**
   * Actualiza secciones concretas sin reenviar toda la pantalla. Cada sección
   * recibida reemplaza a la que tiene su mismo `id_DocumentHTMLCSS` (las
   * nuevas se agregan al final):
   * - si es `dynamic`, solo se actualiza esa sección y las demás conservan su
   *   estado;
   * - si es `static`, se recarga la pantalla completa.
   */
  public updateSections(sections: unknown): ContentChange {
    const change = this.dws.updateSections(sections);
    this.applyChange(change);
    return change;
  }

  // --- TELEMETRÍA CENTRALIZADA ---

  /**
   * Suscribe UNA sola vez a valueChanges/statusChanges del FormGroup raíz
   * (que agrupa todos los sub-forms de cada <app-dynamic-viewer> vía
   * parentForm.addControl). Así, sin importar cuántas secciones dinámicas
   * haya en el JSON, siempre hay UN solo stream con el estado global.
   */
  private subscribeToFormState(): void {
    this.formStateSub?.unsubscribe();

    const emit = () => {
      const snapshot: FormStateSnapshot = {
        value: this.formGroup.getRawValue(),
        valid: this.formGroup.valid,
        invalid: this.formGroup.invalid,
        dirty: this.formGroup.dirty,
        pristine: this.formGroup.pristine,
        touched: this.formGroup.touched,
        pending: this.formGroup.pending,
      };
      this.formStateChanged.emit(snapshot);
      this.logDebug('formStateChanged', snapshot);
    };

    const merged$ = this.formStateDebounce > 0
      ? this.formGroup.valueChanges.pipe(debounceTime(this.formStateDebounce))
      : this.formGroup.valueChanges;

    this.formStateSub = merged$.subscribe(emit);
    this.formStateSub.add(this.formGroup.statusChanges.subscribe(emit));
    // touched/dirty no pasan por valueChanges ni statusChanges.
    this.formStateSub.add(
      this.formGroup.events
        .pipe(filter((event) => 'touched' in event || 'pristine' in event))
        .subscribe(emit),
    );
  }

  /** Escucha `controlValueChange` de cada <app-dynamic-viewer>. */
  public handleControlValueChange(event: ControlChangeEvent): void {
    this.controlChanged.emit(event);
    this.logDebug('controlChanged', event);
  }

  private logDebug(label: string, payload: any): void {
    if (!this.debug) return;
    console.groupCollapsed(`%c[UXDrivenViewerWidget] ${label}`, 'color:#3b82f6;font-weight:bold;');
    console.log(payload);
    console.groupEnd();
  }

  // --- LOGICA DE CARGA ---
  private loadData(): void {
    // El spinner solo tiene sentido la primera vez: al volver a cargar, lo que
    // ya está en pantalla se queda hasta que llegue la respuesta.
    const firstLoad = !this.dws.hasContent();
    if (firstLoad) {
      // Un reintento desde la página de error: se quita para dejar solo el spinner.
      if (this.dws.isShowingErrorPage()) this.dws.clearContent();
      this.isLoading = true;
      this.changeDetector.markForCheck();
    }

    let readyEmitted = false;
    const sub = this.dws.loadInitialContent(this.apiUrl!)
      .pipe(finalize(() => {
        this.isLoading = false;
        this.changeDetector.markForCheck();
        // Compatibilidad: `ready` también se emitía cuando la primera carga fallaba.
        if (firstLoad && !readyEmitted) this.ready.emit(true);
      }))
      .subscribe({
        next: (change) => {
          readyEmitted = isWhole(change);
          this.applyChange(change);
        },
        error: (err) => {
          console.error('[UXWidget] Error:', err);
          const status = err instanceof HttpErrorResponse && err.status > 0 ? ` (HTTP ${err.status})` : '';
          this.reportError(`${frameworkText('load.failed')}${status}`, 'load-failed');

          // Solo la primera carga: si ya hay una pantalla funcionando, un fallo
          // al volver a cargar no la reemplaza por una página de error.
          if (firstLoad && this.showErrorPage) {
            const change = this.dws.showErrorPage(err);
            readyEmitted = change.mode === 'initial';
            this.applyChange(change);
          }
        }
      });
    this.subs.add(sub);
  }

  /**
   * Informa al host de lo que pasó con el contenido recibido: de los problemas,
   * ya; del cambio, con él en la página, que se pinta aquí mismo.
   */
  private applyChange(change: ContentChange): void {
    change.issues.forEach((issue) => this.errorOccurred.emit(issue));
    if (change.mode === 'unchanged') return;

    this.unpainted.push(change);
    if (isWhole(change)) this.handleDataPatching();
    this.changeDetector.detectChanges();
  }

  private reportPainted(change: ContentChange): void {
    this.contentUpdated.emit(change);
    this.logDebug('contentUpdated', change);
    if (isWhole(change)) this.ready.emit(true);
  }

  /** Carga un archivo de pantalla. También admite uno que exporte por defecto un arreglo de secciones. */
  private async openScreen(source: string | ScreenModule): Promise<void> {
    const context = this.screenContext ?? this.ownContext;
    try {
      const request = ++this.screenRequest;
      const module = await (typeof source === 'string' ? importScreen(source) : { ...source });
      if (request !== this.screenRequest || this.destroyed) return;
      if ('default' in module) {
        this.closeScreen();
        this.applyChange(this.dws.setLocalContent(module['default']));
        return;
      }
      const screen = this.createScreen(module as unknown as ScreenModule);
      const section = screen.render((message) => this.errorOccurred.emit(message));
      this.closeScreen();
      this.scope.close();
      this.scope = this.newScope();
      this.activeScreen = screen;
      // Otra pantalla empieza de cero, aunque tenga el mismo id que la anterior.
      this.dws.clearContent();
      const content = screen.sections ?? (section && [section]);
      if (content) this.applyChange(this.dws.setLocalContent(content));
      this.changeDetector.detectChanges(); // `load` ya encuentra el formulario de esta pantalla
      if (screen.action('load')) this.runCustomAction({ action: 'load' });
      if (screen.action('scroll') && !this.host.closest('dialog, [role="dialog"]')) this.watchScroll(this.scope.signal);
      this.viewers.forEach((viewer) => viewer.replayTyped());
    } catch (error) {
      console.error('[UXWidget] Error:', error);
      const name = typeof source === 'string' ? ` "${source}"` : '';
      this.reportError(`No se pudo abrir la pantalla${name}: ${error instanceof Error ? error.message : String(error)}`, 'screen-failed');
    } finally {
      context.prerendered?.remove(); // sus nodos ya están en la sección, o no sirven
    }
  }

  private createScreen(module: ScreenModule): ScreenInstance {
    const screen = new ScreenInstance(module, this.screenContext ?? this.ownContext, (changed) => this.updateScreen(changed), () => this.viewerOf(screen.formId)?.validateForm());
    return screen;
  }

  /** Lo que llegó por `api-url` o `localSchema` es una descripción: sus secciones. Si ya había otra, sigue siendo la misma pantalla. */
  private openDescription(module: DescribedScreen | null): unknown[] {
    if (!module) {
      if (this.isContent) this.closeScreen();
      return [];
    }
    let screen = this.activeScreen;
    if (screen && this.isContent) screen.replace(module);
    else {
      screen = this.createScreen(module);
      this.closeScreen();
      this.activeScreen = screen;
      this.isContent = true;
    }
    return screen.sections ?? [screen.render((message) => this.errorOccurred.emit(message))!];
  }

  /**
   * La acción `scroll` recibe la posición al abrir y al moverse la página, una
   * vez por fotograma como mucho. También la primera: en ese fotograma la app
   * coloca la página, y así lo primero que se ve ya corresponde a su sitio.
   */
  private watchScroll(signal: AbortSignal): void {
    let isWaiting = false;
    let last: number | undefined;
    let failure = '';
    const isRepeated = (message: string) => {
      const isSame = message === failure;
      failure = message;
      return isSame;
    };
    const next = () => {
      if (isWaiting) return;
      isWaiting = true;
      requestAnimationFrame(() => {
        isWaiting = false;
        const y = window.scrollY;
        if (signal.aborted || y === last) return;
        last = y;
        this.runCustomAction({ action: 'scroll', args: [y] }, undefined, isRepeated);
      });
    };
    window.addEventListener('scroll', next, { passive: true, signal });
    if (!signal.aborted) next();
  }

  private reportError(message: string, code: ErrorCode): void {
    this.errorOccurred.emitWithCode(message, code);
  }

  private closeScreen(): void {
    this.isContent = false;
    if (!this.activeScreen) return;
    this.activeScreen.close();
    this.activeScreen = null;
    this.scope.close();
    this.scope = this.newScope();
  }

  private newScope(): ActionScope {
    return new ActionScope(() => this.host, (action) => !!this.activeScreen?.action(action));
  }

  private viewerOf(formId: string | undefined): DynamicViewerComponent | undefined {
    return this.viewers.map((viewer) => viewer.formOf(formId)).find(Boolean);
  }

  /** Lleva a la pantalla los datos que cambiaron. */
  private updateScreen(screen: ScreenInstance): void {
    if (screen !== this.activeScreen || this.destroyed) return;
    try {
      const section = screen.render((message) => this.errorOccurred.emit(message));
      if (!section) return;
      keepFocus(this.hostRef.nativeElement, () => {
        this.updateSections([section]);
        this.changeDetector.detectChanges(); // ya, sin esperar: el foco se devuelve al terminar
      });
    } catch (error) {
      console.error('[UXWidget] Error:', error);
      this.errorOccurred.emit(`No se pudo actualizar la pantalla: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /** La pantalla se pinta antes: sus textos pueden venir de `t()`. El resto lleva los del motor. */
  private changeLanguage(): void {
    if (this.activeScreen) this.updateScreen(this.activeScreen);
    keepFocus(this.hostRef.nativeElement, () => {
      this.dws.changeLanguage();
      this.changeDetector.detectChanges();
    });
    this.viewers.forEach((viewer) => viewer.changeLanguage());
  }

  private loadDataFromApi(): void {
    this.loadData();
  }

  // --- LOGICA DE EVENTOS ---
  handleViewerActionClick(payload: DynamicClickPayload): void {
    const action = payload.action;
    this.logDebug('actionTriggered (raw)', payload);

    // Botón "Reintentar" de la página de error: vuelve a pedir el contenido.
    if (action === RETRY_LOAD_ACTION) {
      this.refresh();
      return;
    }

    const isSubmit = isFormSubmit(payload);
    /** El `<form @submit>` donde está lo que se pulsó. */
    const form = this.viewers.map((viewer) => viewer.ownFormOf(payload.clickedElement)).find(Boolean);
    if (form && !isSubmit && isSubmitAction(action) && (action === 'submit' || !this.activeScreen?.action(action))) {
      form.triggerSubmit();
      return;
    }

    // Aún no ha terminado: es como si no se hubiera pulsado. Lo que se escribe, en cambio, no se pierde.
    if (!isTyping(payload) && this.scope.isRunning(payload)) return;
    if (form && isSubmit) {
      this.submitAllForms(payload, form);
      return;
    }
    /** La acción de la pantalla con ese nombre exacto gana. `submit` es la del envío: primero se valida. */
    const isOwn = action !== 'submit' && !!this.activeScreen?.action(action);

    // Las acciones integradas se reconocen por palabras completas (ver
    // action-names.ts): `open_modal` ya no se confunde con cerrar un modal ni
    // `reset_password` con vaciar el formulario.
    if (isSubmitAction(action) && !isOwn) {
      this.submitAllForms(payload);
      return;
    }

    if (isCloseAction(action) && !isOwn) {
      const closeWindow = this.screenContext?.close;
      if (!closeWindow) this.modalService.close();
      // En una ventana de `UXDriven.modal`, salvo que ese nombre tenga su propia acción.
      else if (!customAction(action)) closeWindow();
    }

    if (isResetAction(action) && !isOwn) {
      (form?.dynamicForm ?? this.formGroup).reset();
    }

    // Las integradas (cerrar, vaciar) también se reportan al host: antes
    // `close` y todo lo que contuviera "modal" se tragaba el evento.

    const enrichedPayload = {
      ...payload,
      context: {
        formValue: this.formGroup.value,
        formValid: this.formGroup.valid
      }
    };

    this.actionTriggered.emit(enrichedPayload);
    this.runCustomAction(payload);
  }

  /** Ejecuta la acción de la pantalla o, si no la tiene, la registrada con `UXDriven.action`. */
  private readonly runCustomAction = (payload: ActionPayload, modal?: Parameters<ModalAction>[1], isRepeated?: (message: string) => boolean): void => {
    const screen = this.activeScreen;
    const scope = modal?.scope ?? this.scope;
    const context = this.screenContext ?? this.ownContext;
    const { failed } = payload;
    const fail = failed && (() => { throw failed.error; });
    const handler = fail ?? screen?.action(payload.action) ?? customAction(payload.action);
    if (!handler) {
      if (!modal) this.warnUnknown(payload);
      return;
    }
    // Con `@input`, lo que se escribe sustituye a lo anterior: lo que aún se estuviera buscando ya no sirve.
    const signal = payload.originalEvent?.type === 'input' && payload.clickedElement ? scope.renew(payload.clickedElement) : scope.signal;
    const onForm = (run: (form?: DynamicViewerComponent) => unknown): unknown => {
      if (scope.signal.aborted) return undefined; // ya se cambió de pantalla
      // Con los datos de ahora ya pintados: la acción pudo cambiar qué campos hay.
      if (screen) this.updateScreen(screen);
      return run(modal ? modal.form(payload.formId) : this.viewerOf(payload.formId ?? payload.sourceId ?? screen?.formId));
    };
    const task = scope.newTask();
    const tracked: ActionHandler = (...args) => {
      const outer = dialogState.task;
      dialogState.task = task;
      try {
        return handler(...args);
      } finally {
        dialogState.task = outer;
      }
    };
    const pending = runAction(tracked, payload, {
      viewer: this.hostRef.nativeElement,
      data: screen?.data ?? {},
      route: context.route,
      close: context.close,
      // Una acción que termina cuando ya se cambió de pantalla no debe llevarse al usuario.
      go: (path, options) => {
        if (screen === this.activeScreen && !this.destroyed) context.go(path, options);
      },
      signal,
      screenId: screen?.id,
      updateSections: (sections) => {
        if (signal.aborted) return;
        this.updateSections(sections);
        this.changeDetector.detectChanges();
      },
      setErrors: (errors) => onForm((form) => showFieldErrors(form, errors)),
      setValues: (values) => onForm((form) => fillFields(form, values)),
      reset: (values) => onForm((form) => form?.restart(values)),
      onError: (message) => this.errorOccurred.emit(message),
      isRepeated,
      tellUser: context.onError,
    });
    const isOpening = payload.action === 'load' && !payload.clickedElement;
    if (pending && isOpening) trackLoad(pending, scope.signal);
    if (pending && !isOpening && !isScrolling(payload) && !isTyping(payload)) scope.run(payload, pending, task);
  };

  /** Suelta y sin `actions`, puede que la página escuche los eventos. En una app o con `actions`, es un error. */
  private warnUnknown(payload: DynamicClickPayload): void {
    if (globalThis.UX_DEV !== false) {
      const screen = this.activeScreen;
      const names = screen?.actionNames ?? (this.screenContext ? [] : undefined);
      if (screen && names && !screen.hasBadActions) warnUnknownAction(payload, screen.id, names);
    }
  }

  // --- LOGICA DEL MODAL ---
  private openModal(source: string | any[], branch?: string, data?: any): void {
    this.modalService.isOwnAction = (action) => !!this.activeScreen?.action(action);
    this.modalService
      .open(source, branch, data, this.runCustomAction)
      .pipe(take(1))
      .subscribe((result) => {
        if (result) {
          this.handleModalResult(result);
        }
      });
  }

  private handleModalResult(result: any): void {
    const formData = result.genericForm || result;
    this.modalResult.emit(formData);
  }

  // --- PARCHEO INTELIGENTE DE VALORES ---

  public setFormValues(data: any): void {
    if (!data || !this.formGroup) return;

    Object.keys(data).forEach(key => {
      const value = data[key];

      if (this.formGroup.contains(key)) {
         this.formGroup.get(key)?.patchValue(value);
      } else {
         const control = this.findControlDeep(this.formGroup, key);
         if (control) {
             control.patchValue(value);
         }
      }
    });
  }

  private handleDataPatching(): void {
      if (this.initialData) {
          setTimeout(() => {
            this.setFormValues(this.initialData);
            this.viewers.forEach((viewer) => viewer.rememberInitialValues());
          }, 50);
      }
  }

  /** Submit nativo de una sección (Enter o un botón submit sin acción). */
  public onFormSubmitted({ formId }: { formId: string, data: any}): void {
      this.submitAllForms(undefined, undefined, formId);
  }

  /**
   * Único camino de submit del widget, venga de un submit nativo o de un botón
   * con una acción "submit". Valida TODOS los formularios de la página y emite
   * siempre la misma forma: `{ [formId]: { campo: valor } }`.
   * Con `form`, solo ese `<form @submit>`, que ejecuta su acción.
   */
  private submitAllForms(pressed?: DynamicClickPayload, form?: DynamicViewerComponent, sentId = pressed?.formId): void {
      if (!form && this.scope.isRunning({ action: 'submit' })) return;
      const group = form?.dynamicForm ?? this.formGroup;
      const viewers = form ? [form] : this.viewers;
      if (group.pending && !form?.skipsValidation) {
        // Una subida de archivos (o un validador asíncrono) sigue en curso.
        this.reportError(frameworkText('form.pending'), 'form-pending');
        this.tellPending();
        return;
      }
      if (group.valid || form?.skipsValidation) {
        // Lo que dijo el servidor era de lo que se envió antes.
        viewers.forEach((viewer) => viewer.setServerErrors({}));
        if (form) {
          this.actionTriggered.emit(pressed!);
          this.runCustomAction(pressed!);
          return;
        }
        this.formSubmit.emit(this.formGroup.value);
        const screen = this.activeScreen;
        // Una descripción con secciones puede tener varios formularios: la acción recibe el que se envió.
        const formId = screen?.sections ? [sentId ?? '', ...Object.keys(this.formGroup.controls)].find((id) => this.formGroup.contains(id)) : screen?.formId;
        const values = formId !== undefined && this.formGroup.contains(formId) && this.formGroup.value[formId];
        // En una app nadie más escucha: el formulario se perdería sin decir nada.
        if (this.screenContext && !this.activeScreen?.action('submit')) this.warnUnknown(pressed ?? { action: 'submit' });
        if (values) this.runCustomAction({ action: 'submit', formData: values, formIsValid: true, formId });
      } else {
        group.markAllAsTouched();
        // Con formularios de varios pasos el error puede estar en un paso que ya no se ve.
        viewers.forEach((viewer) => {
          viewer.revealFirstInvalidStep();
          showLooseErrors(viewer.generalErrors);
        });
        viewers.some((viewer) => viewer.focusFirstInvalid());
        this.reportError(frameworkText('form.invalid'), 'form-invalid');
      }
  }

  /** En una app nadie escucha `errorOccurred`: sin aviso, el botón parecería roto. */
  private tellPending(): void {
    if (this.screenContext?.onError) toast(frameworkText('form.pending'));
  }

  private findControlDeep(form: FormGroup, controlName: string, depth = 0): AbstractControl | null {
      if (depth > 10) return null;
      for (const key of Object.keys(form.controls)) {
          const control = form.controls[key];

          if (key === controlName) {
              return control;
          }

          if ('controls' in control) {
              const found = this.findControlDeep(control as FormGroup, controlName, depth + 1);
              if (found) return found;
          }
      }
      return null;
  }

  private initContentStrategy(): void {
      if (this.initialContentRequested) return;

      if (this.localSchema) {
          this.initialContentRequested = true;
          this.applyChange(this.dws.setLocalContent(this.localSchema));
      } else if (this.apiUrl && this.apiUrl.trim().length > 0) {
          this.initialContentRequested = true;
          this.loadDataFromApi();
      }
  }
}