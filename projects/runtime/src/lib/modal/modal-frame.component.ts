import {
  ComponentDef,
  ComponentFactory,
  ComponentRef,
  EventEmitter,
  FormGroup,
  Injector,
  OnDestroy,
  OnInit,
  View,
  inject,
} from '@uxdriven/core';
import { ActionScope, isFormSubmit } from '../actions/action-scope';
import { ActionPayload, pieceFailure } from '../actions/run-action';
import { isCloseAction, isSaveAction, isSubmitAction } from '../actions/action-names';
import { DynamicViewerComponent, frameworkText, keepFocus, localize } from '@uxdriven/engine';
import { ApiDrivenContent, DynamicFormSubmited } from '@uxdriven/engine';

export interface ModalActions {
  scope: ActionScope;
  /** El formulario de esa acción, que puede ser un `<form @submit>`. */
  form: (formId?: string) => DynamicViewerComponent | undefined;
}
/** Para que cada título tenga su propio `id`. */
let count = 0;

export type ModalAction = (payload: ActionPayload, modal: ModalActions) => void;

export class ModalFrameComponent implements View, OnInit, OnDestroy {
  static readonly component: ComponentDef<ModalFrameComponent> = {
    selector: 'app-modal-frame',
    inputs: { contentConfig: true },
    outputs: ['close', 'triggerAction'],
    // Solo hijos directos (`>`): el contenido del modal puede traer sus propias clases `modal-*`.
    styles: `
      app-modal-frame {
        position: fixed; top: 0; left: 0; width: 100%; height: 100%;
        z-index: 1050; display: flex; align-items: center; justify-content: center;
      }
      app-modal-frame > .modal-backdrop {
        position: absolute; top: 0; left: 0; width: 100%; height: 100%;
        background-color: rgba(0, 0, 0, 0.5);
      }
      app-modal-frame > .modal > .modal-dialog {
        position: relative; z-index: 1051; max-width: 600px; width: 90%;
      }
    `,
  };

  contentConfig!: ApiDrivenContent;
  
  // Canal para cerrar/destruir
  close = new EventEmitter<any>();
  // Canal para avisar al padre (Persistencia)
  triggerAction = new EventEmitter<any>();

  modalForm = new FormGroup({});
  modalTitle = frameworkText('information');

  private readonly components = inject(ComponentFactory);
  private readonly injector = inject(Injector);
  private dialogElement!: HTMLElement;
  private titleElement!: HTMLElement;
  private bodyElement!: HTMLElement;
  private viewer: ComponentRef<DynamicViewerComponent> | null = null;

  createView(host: HTMLElement): void {
    host.innerHTML = `
      <div class="modal-backdrop fade show"></div>
      <span tabindex="0"></span>
      <div class="modal fade show d-block" tabindex="-1" role="dialog" aria-modal="true" aria-labelledby="ux-modal-title-${++count}">
        <div class="modal-dialog modal-dialog-centered">
          <div class="modal-content">
            <div class="modal-header">
              <h5 class="modal-title" id="ux-modal-title-${count}"></h5>
              <button type="button" class="btn-close"></button>
            </div>
            <div class="modal-body"></div>
          </div>
        </div>
      </div>
      <span tabindex="0"></span>`;
    this.dialogElement = host.querySelector('[role="dialog"]')!;
    this.titleElement = host.querySelector('.modal-title')!;
    this.bodyElement = host.querySelector('.modal-body')!;
    host.querySelector('.modal-backdrop')!.addEventListener('click', () => this.onClose());
    localize(host.querySelector<HTMLElement>('.btn-close')!, 'close', 'uxLabel');
    host.querySelector('.btn-close')!.addEventListener('click', () => this.onClose());
    host.addEventListener('keydown', (event) => {
      // Esc también cierra una lista de sugerencias o cancela un acento a medias.
      if (event.key === 'Escape' && !event.defaultPrevented && !event.isComposing) this.onClose();
    });
    // El tabulador no sale a la página de debajo: al pasar del final vuelve al principio, y al revés.
    const [first, last] = host.querySelectorAll<HTMLElement>(':scope > span');
    const controls = () => [...this.dialogElement.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, [tabindex="0"]')];
    first.addEventListener('focus', () => this.focusOneOf(controls().reverse()));
    last.addEventListener('focus', () => this.focusOneOf(controls()));
  }

  /** Al abrirse: el foco va al primer campo o, si no hay, a la ventana. Si una pieza ya lo tomó, es suyo. */
  focus(): void {
    if (this.bodyElement.contains(document.activeElement)) return;
    this.focusOneOf(this.bodyElement.querySelectorAll('input, select, textarea'));
  }

  /** El primero que admita el foco: puede haber campos ocultos o desactivados. */
  private focusOneOf(controls: Iterable<HTMLElement>): void {
    for (const control of controls) {
      control.focus();
      if (control === document.activeElement) return;
    }
    this.dialogElement.focus();
  }

  /** ¿La pantalla tiene una acción con ese nombre? Gana a cerrar. */
  isOwnAction: (action: string) => boolean = () => false;
  /** Ejecuta la acción registrada por el host, si la hay. */
  onAction?: ModalAction;
  /** Lo que necesita una acción de este modal, que no está dentro del visor. */
  private readonly actions: ModalActions = { scope: new ActionScope(() => this.bodyElement), form: (formId) => (formId ? this.viewer?.instance.formOf(formId) : this.viewer?.instance) };

  updateView(): void {
    this.titleElement.textContent = this.modalTitle;

    const config = this.contentConfig;
    if (!config) {
      this.viewer?.destroy();
      this.viewer = null;
      return;
    }

    if (!this.viewer) {
      this.viewer = this.components.create(DynamicViewerComponent, { injector: this.injector });
      this.viewer.setInput('parentForm', this.modalForm);
      this.viewer.instance.formSubmitted.subscribe((event) => this.onFormSubmit(event));
      this.viewer.instance.actionClicked.subscribe((event) => this.onActionClick(event));
      this.viewer.instance.pieceFailed.subscribe((failure) => this.onAction?.(pieceFailure(failure), this.actions));
      this.bodyElement.appendChild(this.viewer.element);
    }
    this.viewer.setInput('contentId', config.id_DocumentHTMLCSS);
    this.viewer.setInput('htmlContentString', config.htmlComponent);
    this.viewer.setInput('cssContentString', config.cssComponent);
    this.viewer.setInput('formMappings', config.formMappings);
    this.viewer.setInput('formInitialData', config.formInitialData);
    this.viewer.setInput('dataBindings', config.dataBindings);
    this.viewer.setInput('buttonConfigs', config.buttonConfigs);
    this.viewer.detectChanges();
  }

  /** Pinta el mismo contenido en otro idioma, con lo que el usuario ya había escrito. */
  changeLanguage(content: ApiDrivenContent): void {
    content.formInitialData = this.contentConfig.formInitialData;
    this.contentConfig = content;
    this.modalTitle = frameworkText('information');
    this.ngOnInit(); // el título del contenido, si lo tiene
    keepFocus(this.bodyElement, () => this.updateView());
    this.viewer!.instance.changeLanguage();
    this.actions.scope.paint();
  }

  ngOnDestroy(): void {
    this.actions.scope.close();
    this.viewer?.destroy();
  }

  ngOnInit(): void {
    if (this.contentConfig?.dataBindings) {
      const titleBinding = this.contentConfig.dataBindings.find(
        (b) => b.selector === '#modal-title-display'
      );
      if (titleBinding) {
        this.modalTitle = String(titleBinding.value);
      }
    }
  }

  onClose(result: any = null): void {
    this.close.emit(result);
  }

  // Manejo de submit nativo (Enter en el form)
  onFormSubmit(payload: DynamicFormSubmited): void {
    // Normalizamos para que el padre reciba la misma estructura que en los botones
    const dataToEmit = {
        action: 'submit',
        data: payload.data,
        formValue: this.modalForm.value,
        isValid: this.modalForm.valid
    };
    this.triggerAction.emit(dataToEmit);
  }

  onActionClick(payload: any): void {
    const action: string = payload.action || '';
    const own = this.viewer?.instance.ownFormOf(payload.clickedElement);
    const isOwnSubmit = isFormSubmit(payload);
    if (own && !isOwnSubmit && isSubmitAction(action) && !this.isOwnAction(action)) return own.triggerSubmit();

    // 1. CERRAR / CANCELAR (Se va el modal inmediatamente). Se compara por
    // palabras completas: `disclose` o `closet` no cierran nada.
    if (!isOwnSubmit && isCloseAction(action) && !this.isOwnAction(action)) {
      this.onClose(null); 
      return;
    }

    const isTyping = ['input', 'change'].includes(payload.originalEvent?.type);
    if (!isTyping && this.actions.scope.isRunning(payload)) return;

    // Preparar el paquete de datos para el padre
    const dataToEmit = {
        action: payload.action, 
        data: payload.data || null, 
        formValue: isOwnSubmit ? own!.dynamicForm.value : this.modalForm.value,
        isValid: isOwnSubmit ? own!.dynamicForm.valid : this.modalForm.valid
    };

    // 2. VALIDACIÓN DE FORMULARIO (Solo si es Submit/Save)
    if (isOwnSubmit || isSubmitAction(action) || isSaveAction(action)) {
        const form = own?.dynamicForm ?? this.modalForm;
        const viewer = own ?? this.viewer?.instance;
        if (!form.valid && !own?.skipsValidation) {
            form.markAllAsTouched();
            viewer?.focusFirstInvalid();
            return; // Si hay error, no emitimos nada
        }
        viewer?.setServerErrors({}); // eran de lo que se envió antes
    }

    // 3. EMITIR ACCIÓN (Persistencia: El modal sigue abierto)
    this.triggerAction.emit(dataToEmit);
    this.onAction?.(payload, this.actions);
  }
}