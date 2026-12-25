import { FormControl, FormGroup, Injector, Renderer2, RendererFactory2 } from '@uxdriven/core';
import { ReplaySubject } from 'rxjs';
import { DynamicClickPayload } from '../models/dynamic-content.model';
import { FormFieldMapping, FilePayload, FileUploadChange, FileUploadConfig } from '../models/form-field-mapping.model';
import { InputMaskingService } from '../forms/controls/input-masking.service';
import { FileUploadService } from '../forms/controls/file-upload.service';
import { FileUploadTransferService, UploadState } from '../forms/controls/file-upload-transfer.service';
import { resolveTrustedUrl } from '../forms/controls/trusted-url';
import { deepEqual } from '../util/deep-equal';
import { FileFieldState, bindFileField } from '../forms/controls/file-field';

/**
 * Snapshot de lo que un DynamicViewerComponent necesita para cablear los
 * listeners sobre su HTML inyectado en un momento dado. Se toma "fresco" en
 * cada llamada porque `dynamicForm`/`formMappings` pueden reemplazarse
 * (rebuild) durante la vida del componente.
 */
export interface DomInteractionsContext {
  container: HTMLElement;
  dynamicForm: FormGroup;
  formMappings?: FormFieldMapping[];
  isForm: boolean;
  formId: string;
  contentId: string;
  /** Orígenes, además del de la página, a los que el contenido puede enviar datos (ver `resolveTrustedUrl`). */
  allowedOrigins?: string[];
  /** El estado de cada campo de archivo, por su control. Lo guarda quien llama, para poder pasarlo a otro HTML. */
  fileFields?: Map<string, FileFieldState>;
}

/**
 * Cablea los listeners de interacción sobre el HTML inyectado dinámicamente
 * por DynamicViewerComponent: submit de formularios, clicks de acción,
 * filtrado de teclas, navegación/scroll de anclas e inputs de archivo.
 *
 * Cada método devuelve las funciones de "unlisten" para que el componente las administre
 * junto al resto de su ciclo de vida — este servicio no guarda estado propio.
 */
export class DomInteractionsService {
  private renderer: Renderer2;

  static readonly deps = [RendererFactory2, InputMaskingService, FileUploadService, Injector];

  constructor(
    rendererFactory: RendererFactory2,
    private inputMasking: InputMaskingService,
    private fileUpload: FileUploadService,
    private injector: Injector,
  ) {
    this.renderer = rendererFactory.createRenderer(null, null);
  }

  /**
   * El envío lo hace el motor. Solo un formulario sin `formMappings` puede usar
   * su `action`, y hacia un origen de confianza (ver `resolveTrustedUrl`).
   */
  public setupFormSubmitPrevention(
    ctx: DomInteractionsContext,
    onSubmit: () => void,
    onError: (message: string) => void = (message) => console.warn(message),
  ): Array<() => void> {
    this.prepareForms(ctx, onError);
    const listener = (event: SubmitEvent) => {
      if (this.nativeForms.has(event.target as Element)) return;
      event.preventDefault();

      // Un botón con `data-dynamic-action` ya se reporta como acción (ver
      // setupActionClickListeners). Si además disparara el submit nativo,
      // el mismo click produciría dos eventos distintos.
      if (event.submitter?.hasAttribute('data-dynamic-action')) return;

      onSubmit();
    };
    // En el contenedor: vale también para un formulario que llegue después. En captura, por si el evento no burbujea.
    ctx.container.addEventListener('submit', listener, true);
    return [() => ctx.container.removeEventListener('submit', listener, true)];
  }

  /** Los que envía el navegador, a un origen de confianza. */
  private readonly nativeForms = new WeakSet<Element>();

  /** Hay que repetirlo al volver a pintar: el HTML puede traer otro `action`. */
  public prepareForms(ctx: DomInteractionsContext, onError: (message: string) => void): void {
    ctx.container.querySelectorAll('form').forEach((form) => {
      this.nativeForms.delete(form);
      const action = form.getAttribute('action');
      if (action && !ctx.isForm) {
        try {
          resolveTrustedUrl(action, null, ctx.allowedOrigins ?? [], 'envío');
          this.nativeForms.add(form);
          return;
        } catch (error) {
          onError((error as Error).message);
        }
      }
      this.renderer.removeAttribute(form, 'action');

      // La validación la hace el motor. Sin `novalidate`, el navegador
      // bloquea el submit de un campo `required` vacío con su propio globo y
      // el evento `submit` nunca llega, así que no se pintarían los errores.
      this.renderer.setAttribute(form, 'novalidate', '');
    });
  }

  public setupActionClickListeners(
    ctx: DomInteractionsContext,
    onActionClicked: (payload: DynamicClickPayload) => void,
  ): Array<() => void> {
    const unlisten = this.renderer.listen(ctx.container, 'click', (event: Event) => {
      const target = event.target as HTMLElement;
      const button = target.closest('button[data-dynamic-action]') as HTMLButtonElement;
      if (!button) return;

      const action = button.getAttribute('data-dynamic-action');
      if (!action) return;

      // El navegador enviaría también el formulario, y la acción pudo haberlo quitado ya de la página.
      if (button.type === 'submit') event.preventDefault();

      onActionClicked({
        action,
        sourceId: ctx.formId || ctx.contentId,
        clickedElement: button,
        originalEvent: event,
        formData: ctx.isForm ? ctx.dynamicForm.getRawValue() : null,
        formIsValid: ctx.isForm ? ctx.dynamicForm.valid : true,
        formId: ctx.formId || ctx.contentId,
      });
    });
    return [unlisten];
  }

  public setupKeyFiltering(ctx: DomInteractionsContext): Array<() => void> {
    const unlisten = this.renderer.listen(ctx.container, 'keydown', (event: KeyboardEvent) => {
      const target = event.target as HTMLInputElement;
      if (!target || !['INPUT', 'TEXTAREA'].includes(target.tagName)) return;

      const mapping = this.findMappingForElement(ctx, target, (m) => !!m.keyFilter);
      if (!mapping?.keyFilter) return;

      if (mapping.keyFilter === 'decimal' && event.key === '.' && target.value.includes('.')) {
        event.preventDefault();
        return;
      }

      if (this.inputMasking.shouldBlockKey(event, mapping.keyFilter)) {
        event.preventDefault();
      }
    });
    return [unlisten];
  }

  /**
   * Intercepta todos los <a href="..."> del contenido inyectado.
   *
   * Convención: si el href empieza con "#" (ej. "#musica"), se interpreta
   * como link de anclaje IN-PAGE y se hace scroll suave automáticamente al
   * elemento con ese id — sin necesidad de configurar nada extra, porque el
   * propio href="#seccion_id" ya es la fuente de verdad del mapeo
   * link -> sección (misma convención que usa el navegador nativamente).
   *
   * Se busca con `document.getElementById` (no solo dentro de este
   * contenedor) porque el menú y la sección destino suelen vivir en
   * <app-dynamic-viewer> distintos — son componentes hermanos, no el mismo.
   *
   * Cualquier otro href (ruta real, URL externa) se sigue delegando al host
   * vía `onActionClicked` con action: 'navigate', para que decida (router,
   * window.location, etc.).
   */
  public setupNavigationLinks(
    ctx: DomInteractionsContext,
    scrollOffset: number,
    onActionClicked: (payload: DynamicClickPayload) => void,
    onError: (message: string) => void,
  ): Array<() => void> {
    // En el contenedor: vale también para un enlace que llegue después.
    return [
      this.renderer.listen(ctx.container, 'click', (event: Event) => {
        const link = (event.target as Element).closest<HTMLElement>('a[href]');
        if (!link) return;
        event.preventDefault();
        const href = link.getAttribute('href');
        if (!href) return;

        let scrolled = false;
        if (href === '#') {
          // Convención estándar de HTML: href="#" (sin id) = volver al top
          // absoluto de la página. Ignora `scrollOffset` a propósito, porque
          // "top" significa top de verdad, no "top menos el navbar".
          window.scrollTo({ top: 0, behavior: 'smooth' });
          scrolled = true;
        } else if (href.startsWith('#') && href.length > 1) {
          scrolled = this.scrollToSection(href.slice(1), scrollOffset, onError);
        }

        onActionClicked({
          action: 'navigate',
          payload: { route: href, scrolled },
          sourceId: ctx.contentId,
          clickedElement: link,
          originalEvent: event,
          formData: ctx.isForm ? ctx.dynamicForm.getRawValue() : null,
          formIsValid: ctx.isForm ? ctx.dynamicForm.valid : false,
        });
      }),
    ];
  }

  /**
   * Hace scroll suave al elemento con el id dado, respetando `scrollOffset`
   * (para headers sticky). Regresa `false` si no encontró el elemento, para
   * que el caller pueda decidir (ej. loguear un warning si el id no existe).
   */
  private scrollToSection(sectionId: string, scrollOffset: number, onError: (message: string) => void): boolean {
    const target = document.getElementById(sectionId);
    if (!target) {
      onError(`No se encontró la sección con id "${sectionId}" para hacer scroll.`);
      return false;
    }

    if (scrollOffset === 0) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return true;
    }

    const top = target.getBoundingClientRect().top + window.scrollY - scrollOffset;
    window.scrollTo({ top, behavior: 'smooth' });
    return true;
  }

  /**
   * Busca el mapping que corresponde a un elemento del DOM por su
   * `domSelector`, que es la fuente de verdad del enlace campo <-> control
   * (el atributo `name` del HTML puede no coincidir con `controlName`).
   */
  private findMappingForElement(
    ctx: DomInteractionsContext,
    element: Element,
    predicate: (mapping: FormFieldMapping) => boolean,
  ): FormFieldMapping | undefined {
    return ctx.formMappings?.find((mapping) => {
      if (!predicate(mapping)) return false;
      try {
        return element.matches(mapping.domSelector);
      } catch {
        return false; // selector inválido en la configuración
      }
    });
  }

  /** Se puede repetir al volver a pintar: un campo que sigue igual no se toca. */
  public setupFileInputs(
    ctx: DomInteractionsContext,
    onFileSelected: (payload: FilePayload) => void,
    onControlError: (controlName: string, error: any) => void,
    onUploadChange?: (change: FileUploadChange) => void,
  ): Array<() => void> {
    const formId = ctx.formId || ctx.contentId;
    const fields = ctx.fileFields ?? new Map<string, FileFieldState>();
    const removed = new Map(fields);

    ctx.formMappings?.forEach((mapping) => {
      const { controlName, fileUploadConfig: config } = mapping;
      const element = ctx.container.querySelector<HTMLInputElement>(mapping.domSelector);
      const control = ctx.dynamicForm.get(controlName) as FormControl | null;
      if (!element || !control || (element.getAttribute('type') !== 'file' && !config)) return;

      const state = fields.get(controlName) ?? { files: [] };
      fields.set(controlName, state);
      removed.delete(controlName);

      const find = (selector?: string) => (selector ? ctx.container.querySelector(selector) : null);
      const parts = [element, control, find(config?.progressSelector), find(config?.fileListSelector), find(config?.clearSelector)];
      if (state.bound && parts.every((part, i) => part === state.bound!.parts[i]) && deepEqual(config, state.bound.config)) return;
      if (state.bound) {
        state.handedOver = true;
        state.bound.release();
      }
      state.bound = { parts, config, release: bindFileField({
          element,
          container: ctx.container,
          config,
          control,
          state,
          renderer: this.renderer,
          service: this.fileUpload,
          startUpload: (files) => this.startUpload(files, config!, ctx.allowedOrigins),
          onSelected: (file) => onFileSelected({ controlName, file, formId, isMultiple: config?.multiple || false }),
          onError: (error) => onControlError(controlName, error),
          onUploadChange: (change) => onUploadChange?.({ controlName, formId, ...change }),
        }) };
    });

    // Campos que había antes de volver a pintar y ya no están.
    removed.forEach((field, name) => {
      field.bound?.release();
      field.upload?.cancel();
      fields.delete(name);
    });

    return [
      () =>
        fields.forEach((field) => {
          field.bound?.release();
          field.bound = undefined;
        }),
    ];
  }

  /** La subida sigue aunque nadie la escuche, hasta que termine o se llame a `cancel`. */
  private startUpload(files: File[], config: FileUploadConfig, allowedOrigins: string[] = []): FileFieldState['upload'] {
    let transfer: FileUploadTransferService;
    try {
      transfer = this.injector.get(FileUploadTransferService);
    } catch {
      throw new Error('La subida de archivos necesita que la aplicación provea HttpClient.');
    }
    const state$ = new ReplaySubject<UploadState>(1);
    const subscription = transfer.upload(files, config, allowedOrigins).subscribe(state$);
    return { state$, cancel: () => subscription.unsubscribe() };
  }

  public syncDomAttributes(ctx: DomInteractionsContext): void {
    if (!ctx.formMappings) return;

    ctx.formMappings.forEach((mapping) => {
      const element = ctx.container.querySelector(mapping.domSelector) as HTMLElement;
      if (!element) return;

      if (!element.getAttribute('name')) {
        this.renderer.setAttribute(element, 'name', mapping.controlName);
      }
      if (mapping.inputMask) {
        this.renderer.setAttribute(element, 'autocomplete', 'off');
      }
    });
  }

  public processIdDomBindings(
    container: HTMLElement | undefined,
    dataBindings: Array<{ selector: string; value: any }> | undefined,
    onError: (message: string) => void,
  ): void {
    if (!container || !dataBindings) return;

    dataBindings.forEach((binding) => {
      if (!binding.selector) return;
      const element = container.querySelector(binding.selector);
      if (element) {
        this.renderer.setProperty(element, 'textContent', String(binding.value ?? ''));
      } else {
        onError(`El elemento con idDom "${binding.selector}" para dataBinding no fue encontrado.`);
      }
    });
  }
}
