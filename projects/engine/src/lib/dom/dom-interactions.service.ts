import { FormControl, FormGroup, Injector, Renderer2, RendererFactory2 } from '@uxdriven/core';
import { ReplaySubject } from 'rxjs';
import { DynamicClickPayload } from '../models/dynamic-content.model';
import { OWN_FORMS, TemplateEvent, actionElementOf, actionNameOf, argumentsOf } from './template-events';
import { FormFieldMapping, FilePayload, FileUploadChange, FileUploadConfig } from '../models/form-field-mapping.model';
import { InputMaskingService } from '../forms/controls/input-masking.service';
import { FileUploadService } from '../forms/controls/file-upload.service';
import { FileUploadTransferService, UploadState } from '../forms/controls/file-upload-transfer.service';
import { resolveTrustedUrl } from '../forms/controls/trusted-url';
import { deepEqual } from '../util/deep-equal';
import { FileFieldState, bindFileField } from '../forms/controls/file-field';
import { hasPiece } from '../extensions/pieces';
import { isSubmitAction } from '../extensions/registry';
import { isSafeName } from './safe-names';
import { findAnchor, hasLinkRouter, localLink, scrollToAnchor } from './links';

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
  /** La sección no se pudo preparar: no se envía nada desde ella. */
  isBroken?: boolean;
  /** Sus `<form>` con `action` los envía el navegador, aunque `isForm`. */
  keepsAction?: boolean;
  formId: string;
  contentId: string;
  /** Orígenes, además del de la página, a los que el contenido puede enviar datos (ver `resolveTrustedUrl`). */
  allowedOrigins?: string[];
  /** El estado de cada campo de archivo, por su control. Lo guarda quien llama, para poder pasarlo a otro HTML. */
  fileFields?: Map<string, FileFieldState>;
  /** El `<form @submit>` donde está ese elemento, si está en uno. */
  ownerOf?(element: Element): DomInteractionsContext | undefined;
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
   *
   * Los demás scripts de la página ven el evento `submit` solo si se va a enviar
   * de verdad (`isReady`), y antes que el motor: `onSubmit` puede vaciar el
   * formulario. Que uno llame a `preventDefault()` no detiene el envío: es lo que
   * hacen los que envían los datos por su cuenta.
   */
  public setupFormSubmitPrevention(
    ctx: DomInteractionsContext,
    onSubmit: (form?: HTMLFormElement) => void,
    onError: (message: string) => void = (message) => console.warn(message),
    onAction: (payload: DynamicClickPayload) => void = () => undefined,
    isReady: (button: HTMLElement | null, form: HTMLFormElement) => boolean = () => true,
  ): Array<() => void> {
    this.prepareForms(ctx, onError);
    const listener = (event: SubmitEvent) => {
      const form = event.target as HTMLFormElement;
      if (!ctx.container.contains(form)) return;
      if (ctx.isBroken) {
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      // Si conserva su `action`, lo envía el navegador.
      if (form.hasAttribute('action')) return;
      event.preventDefault();

      const button = event.submitter;
      let last: EventTarget = first;
      const finish = () => {
        clearTimeout(timer);
        last.removeEventListener('submit', finish);
        const action = button?.getAttribute('data-dynamic-action');
        if (!action) onSubmit(form);
        else if (isSubmitAction(action)) onAction(this.actionPayload(ctx, action, button!, event));
      };
      let timer: ReturnType<typeof setTimeout> | undefined;
      if (!isReady(button, form)) {
        event.stopImmediatePropagation();
        finish();
        return;
      }
      if (!event.bubbles) last = form;
      last.addEventListener('submit', finish);
      timer = setTimeout(finish); // otro script detuvo el evento
    };
    // Lo primero que recorre el evento. Dentro de un shadow DOM no sale de él.
    const root = ctx.container.getRootNode();
    const first: EventTarget = root === document ? window : root;
    first.addEventListener('submit', listener as EventListener, true);
    return [() => first.removeEventListener('submit', listener as EventListener, true)];
  }

  /** Deja cada `<form>` del HTML listo para que lo envíe el motor. Hay que repetirlo al volver a pintar: el HTML puede traer otro `action`. */
  public prepareForms(ctx: DomInteractionsContext, onError: (message: string) => void): void {
    ctx.container.querySelectorAll('form').forEach((form) => {
      const action = form.getAttribute('action');
      const isOwn = form.matches(OWN_FORMS);
      if (action && !isOwn && (!ctx.isForm || ctx.keepsAction)) {
        try {
          resolveTrustedUrl(action, null, ctx.allowedOrigins ?? [], 'envío');
          return;
        } catch (error) {
          onError((error as Error).message);
        }
      }
      this.renderer.removeAttribute(form, 'action');

      // La validación la hace el motor. Sin `novalidate`, el navegador
      // bloquea el submit de un campo `required` vacío con su propio globo y
      // el evento `submit` nunca llega, así que no se pintarían los errores.
      // Sin `formMappings` el motor no valida nada: lo sigue haciendo el navegador.
      if (ctx.isForm || isOwn) this.renderer.setAttribute(form, 'novalidate', '');
    });
  }

  public setupActionClickListeners(
    ctx: DomInteractionsContext,
    onActionClicked: (payload: DynamicClickPayload) => void,
  ): Array<() => void> {
    const listen = (type: TemplateEvent) => this.renderer.listen(ctx.container, type, (event: Event) => {
      const target = event.target as HTMLInputElement;
      // En cualquier elemento, no solo en un botón.
      const button = actionElementOf(target, type) as HTMLButtonElement | null;
      const action = button && actionNameOf(button, type);
      if (!action) return;
      // El `@change` de una pieza es para su `send`, no para los campos que tenga dentro.
      if (type === 'change' && button !== target && hasPiece(button.dataset['piece'])) return;

      // El que envía sigue el camino del navegador: su `submit` llega a `setupFormSubmitPrevention`, y los demás scripts lo ven.
      const { form } = button;
      const sends = type === 'click' && button.type === 'submit';
      if (sends && isSubmitAction(action) && form?.isConnected && ctx.container.contains(form) && !form.hasAttribute('action')) return;
      // El navegador enviaría también el formulario, y la acción pudo haberlo quitado ya de la página.
      // Y con `<a href="#">` volvería arriba.
      if (sends || (type === 'click' && button.getAttribute('href') === '#')) event.preventDefault();

      onActionClicked({
        ...this.actionPayload(ctx, action, button, event),
        ...(type === 'click' ? {} : { value: target.type === 'checkbox' ? target.checked : (target.value ?? target.textContent) }),
      });
    });
    return [listen('click'), listen('input'), listen('change')];
  }

  /** El `send` de una pieza: como si cambiara un campo con su `@change`. */
  public changePayload(ctx: DomInteractionsContext, element: HTMLElement, value: unknown): DynamicClickPayload {
    return { ...this.actionPayload(ctx, actionNameOf(element, 'change'), element, new Event('change')), value };
  }

  private actionPayload(ctx: DomInteractionsContext, action: string, button: HTMLElement, event: Event): DynamicClickPayload {
    // Los de `@click` también valen para el `submit` que produce.
    const args = argumentsOf(button, event.type === 'submit' ? 'click' : event.type);
    const { isForm, dynamicForm, formId } = ctx.ownerOf?.(button) ?? ctx;
    return {
      action,
      sourceId: ctx.formId || ctx.contentId,
      clickedElement: button,
      originalEvent: event,
      formData: isForm ? dynamicForm.getRawValue() : null,
      formIsValid: isForm ? dynamicForm.valid : true,
      formId: formId || ctx.contentId,
      ...(args.length > 0 ? { args } : {}),
    };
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
   * Los enlaces del contenido, salvo que la página tenga un router (`createApp`),
   * que se encarga de todos:
   * - `#seccion` va a ese elemento, esté en la sección que esté; `#`, arriba del todo.
   * - Otra dirección de este sitio se deja al host: no navega y se informa con
   *   `onActionClicked`, con `action: 'navigate'`.
   * - Los demás son del navegador (ver `localLink`).
   *
   * Se escucha en el contenedor, así que el clic llega antes al enlace. Nunca se
   * detiene: otros scripts de la página también lo reciben.
   */
  public setupNavigationLinks(
    ctx: DomInteractionsContext,
    scrollOffset: number,
    onActionClicked: (payload: DynamicClickPayload) => void,
    onError: (message: string) => void,
  ): Array<() => void> {
    const unlisten = this.renderer.listen(ctx.container, 'click', (event: MouseEvent) => {
      const found = hasLinkRouter() ? null : localLink(event);
      if (!found) return;
      const { link, href } = found;
      const isAnchor = href.startsWith('#');
      event.preventDefault();
      if (href === '#' && link.hasAttribute('data-dynamic-action')) return; // es un botón
      if (!href) return;

      const target = isAnchor ? findAnchor(href) : null;
      // "Arriba" es arriba del todo: no cuenta `scrollOffset`.
      if (target) scrollToAnchor(target, scrollOffset);
      else if (isAnchor) onError(`No se encontró la sección con id "${href.slice(1)}" para hacer scroll.`);

      onActionClicked({
        action: 'navigate',
        payload: { route: href, scrolled: !!target },
        sourceId: ctx.contentId,
        clickedElement: link,
        originalEvent: event,
        formData: ctx.isForm ? ctx.dynamicForm.getRawValue() : null,
        formIsValid: ctx.isForm ? ctx.dynamicForm.valid : false,
      });
    });
    return [unlisten];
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

      if (!element.getAttribute('name') && isSafeName(mapping.controlName, element.nodeName)) {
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
