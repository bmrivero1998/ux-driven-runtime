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
import { keepFocus } from '../screen/keep-focus';
import { ActionScope } from '../actions/action-scope';
import { isCloseAction, isSaveAction, isSubmitAction } from '../actions/action-names';
import { DynamicViewerComponent, DynamicClickPayload, frameworkText, localize } from '@uxdriven/engine';
import { ApiDrivenContent, DynamicFormSubmited, ViewerState } from '@uxdriven/engine';

export interface ModalActions {
  scope: ActionScope;
  form: () => DynamicViewerComponent | undefined;
}
export type ModalAction = (payload: DynamicClickPayload, modal: ModalActions) => void;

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
  private titleElement!: HTMLElement;
  private bodyElement!: HTMLElement;
  private viewer: ComponentRef<DynamicViewerComponent> | null = null;
  private restored: ViewerState | null = null;

  createView(host: HTMLElement): void {
    host.innerHTML = `
      <div class="modal-backdrop fade show"></div>
      <div class="modal fade show d-block" tabindex="-1" role="dialog">
        <div class="modal-dialog modal-dialog-centered">
          <div class="modal-content">
            <div class="modal-header">
              <h5 class="modal-title"></h5>
              <button type="button" class="btn-close"></button>
            </div>
            <div class="modal-body"></div>
          </div>
        </div>
      </div>`;
    this.titleElement = host.querySelector('.modal-title')!;
    this.bodyElement = host.querySelector('.modal-body')!;
    host.querySelector('.modal-backdrop')!.addEventListener('click', () => this.onClose());
    localize(host.querySelector<HTMLElement>('.btn-close')!, 'close', 'uxLabel');
    host.querySelector('.btn-close')!.addEventListener('click', () => this.onClose());
  }

  /** Ejecuta la acción registrada por el host, si la hay. */
  onAction?: ModalAction;
  /** Lo que necesita una acción de este modal, que no está dentro del visor. */
  private readonly actions: ModalActions = { scope: new ActionScope(() => this.bodyElement), form: () => this.viewer?.instance };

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
      if (this.restored) this.viewer.instance.restoreState(this.restored);
      this.restored = null;
      this.viewer.setInput('parentForm', this.modalForm);
      this.viewer.instance.formSubmitted.subscribe((event) => this.onFormSubmit(event));
      this.viewer.instance.actionClicked.subscribe((event) => this.onActionClick(event));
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
    const previous = this.viewer!;
    const state = previous.instance.takeState();
    content.formInitialData = previous.instance.getFormValues();
    keepFocus(this.bodyElement, () => {
      previous.destroy();
      this.viewer = null;
      this.restored = state;
      this.contentConfig = content;
      this.modalTitle = frameworkText('information');
      this.ngOnInit(); // el título del contenido, si lo tiene
      this.updateView();
      this.actions.scope.paint();
    });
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

    // 1. CERRAR / CANCELAR (Se va el modal inmediatamente). Se compara por
    // palabras completas: `disclose` o `closet` no cierran nada.
    if (isCloseAction(action)) {
      this.onClose(null); 
      return;
    }

    if (this.actions.scope.isRunning(payload)) return;

    // Preparar el paquete de datos para el padre
    const dataToEmit = {
        action: payload.action, 
        data: payload.data || null, 
        formValue: this.modalForm.value,
        isValid: this.modalForm.valid
    };

    // 2. VALIDACIÓN DE FORMULARIO (Solo si es Submit/Save)
    if (isSubmitAction(action) || isSaveAction(action)) {
        if (!this.modalForm.valid) {
            this.modalForm.markAllAsTouched();
            this.viewer?.instance.focusFirstInvalid();
            return; // Si hay error, no emitimos nada
        }
        this.viewer?.instance.setServerErrors({}); // eran de lo que se envió antes
    }

    // 3. EMITIR ACCIÓN (Persistencia: El modal sigue abierto)
    this.triggerAction.emit(dataToEmit);
    this.onAction?.(payload, this.actions);
  }
}