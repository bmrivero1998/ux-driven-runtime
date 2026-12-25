import { FormControl, FormGroup, Validators } from '@uxdriven/core';
import { ComponentFixture, TestBed } from '@uxdriven/core/testing';
import { ModalFrameComponent } from './modal-frame.component';
import { ApiDrivenContent } from '@uxdriven/engine';

/**
 * DynamicViewerComponent y sus colaboradores son todos `providedIn: 'root'`
 * (sin side effects riesgosos en el constructor), así que no hace falta
 * mockearlo ni usar `overrideComponent` para "aligerar" el test: Angular lo
 * resuelve solo a partir del `imports` standalone de ModalFrameComponent.
 * El intento anterior de mockearlo vía overrideComponent rompía la
 * compilación del propio TestBed ("ModalFrameComponent class doesn't have
 * @Component decorator or is missing metadata"), así que se removió.
 */
describe('ModalFrameComponent', () => {
  let component: ModalFrameComponent;
  let fixture: ComponentFixture<ModalFrameComponent>;

  beforeEach(async () => {
    TestBed.configureTestingModule({
    });

    fixture = TestBed.createComponent(ModalFrameComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  // --- 1. INICIALIZACIÓN ---
  describe('Initialization (ngOnInit)', () => {
    it('should use default title if no config provided', () => {
      component.contentConfig = undefined as any;
      component.ngOnInit();
      expect(component.modalTitle).toBe('Información');
    });

    it('should use default title if dataBindings is empty or selector not found', () => {
      component.contentConfig = { 
        dataBindings: [{ selector: '#other', value: 'Ignored' }] 
      } as ApiDrivenContent;
      
      component.ngOnInit();
      expect(component.modalTitle).toBe('Información');
    });

    it('should update title from #modal-title-display binding', () => {
      component.contentConfig = { 
        dataBindings: [
          { selector: '#modal-title-display', value: 'Título Personalizado' }
        ] 
      } as ApiDrivenContent;
      
      component.ngOnInit();
      expect(component.modalTitle).toBe('Título Personalizado');
    });
  });

  // --- 2. CIERRE ---
  describe('Closing Logic', () => {
    it('should emit close event with result', () => {
      spyOn(component.close, 'emit');
      const result = { success: true };
      
      component.onClose(result);
      
      expect(component.close.emit).toHaveBeenCalledWith(result);
    });

    it('should emit close event with null if no result provided', () => {
      spyOn(component.close, 'emit');
      component.onClose();
      expect(component.close.emit).toHaveBeenCalledWith(null);
    });
  });

  // --- 3. SUBMIT DEL FORMULARIO HIJO ---
  describe('Form Submission from Child', () => {
    it('should normalize payload and emit triggerAction', () => {
      spyOn(component.triggerAction, 'emit');
      
      // 'as any' para permitir controles dinámicos en la prueba
      component.modalForm = new FormGroup({ testControl: new FormControl('testValue') }) as any;
      
      const childPayload = { formId: 'test', data: { extra: 123 } };
      
      component.onFormSubmit(childPayload);

      expect(component.triggerAction.emit).toHaveBeenCalledWith({
        action: 'submit',
        data: { extra: 123 },
        formValue: { testControl: 'testValue' },
        isValid: true 
      });
    });
  });

  // --- 4. MANEJO DE ACCIONES ---
  describe('Action Handling (onActionClick)', () => {
    
    // CASO A: Cerrar/Cancelar
    it('should call onClose when action implies closing', () => {
      spyOn(component, 'onClose'); 
      spyOn(component.triggerAction, 'emit'); 

      component.onActionClick({ action: 'close-modal' });
      expect(component.onClose).toHaveBeenCalled();
      expect(component.triggerAction.emit).not.toHaveBeenCalled();

      (component.onClose as jasmine.Spy).calls.reset();
      
      component.onActionClick({ action: 'btn-cancel' });
      expect(component.onClose).toHaveBeenCalled();
    });

    // Las acciones se comparan por palabras completas, no por texto suelto.
    it('no cierra con acciones que solo contienen "close" o "cancel" dentro de otra palabra', () => {
      spyOn(component, 'onClose');
      spyOn(component.triggerAction, 'emit');

      ['disclose', 'closet', 'cancellation'].forEach((action) => component.onActionClick({ action }));

      expect(component.onClose).not.toHaveBeenCalled();
      expect(component.triggerAction.emit).toHaveBeenCalledTimes(3);
    });

    it('reconoce close y cancel escritos de distintas formas', () => {
      spyOn(component, 'onClose');

      ['close', 'closeModal', 'close_modal', 'CANCEL', 'cancel-order'].forEach((action) =>
        component.onActionClick({ action }),
      );

      expect(component.onClose).toHaveBeenCalledTimes(5);
    });

    it('una acción de abrir otro modal llega al host y no cierra el actual', () => {
      spyOn(component, 'onClose');
      spyOn(component.triggerAction, 'emit');

      component.onActionClick({ action: 'open_modal_help' });

      expect(component.onClose).not.toHaveBeenCalled();
      expect(component.triggerAction.emit).toHaveBeenCalled();
    });

    it('una palabra que solo contiene submit o save (resubmit, autosave) no exige validar', () => {
      spyOn(component.triggerAction, 'emit');
      component.modalForm = new FormGroup({ req: new FormControl('', Validators.required) }) as any;

      component.onActionClick({ action: 'autosave' });
      component.onActionClick({ action: 'resubmit' });

      expect(component.triggerAction.emit).toHaveBeenCalledTimes(2);
    });

    // CASO B: Submit Inválido
    it('should block emission and mark touched if form is invalid on submit/save', () => {
      spyOn(component.triggerAction, 'emit');
      
      component.modalForm = new FormGroup({
        reqField: new FormControl('', Validators.required)
      }) as any;

      component.onActionClick({ action: 'save-changes' });

      expect(component.modalForm.touched).toBeTrue(); 
      expect(component.triggerAction.emit).not.toHaveBeenCalled(); 
    });

    // CASO C: Submit Válido
    it('should emit triggerAction if form is valid on submit/save', () => {
      spyOn(component.triggerAction, 'emit');
      
      component.modalForm = new FormGroup({
        reqField: new FormControl('Valid', Validators.required)
      }) as any;

      const payload = { action: 'submit-data', data: { id: 1 } };
      component.onActionClick(payload);

      expect(component.triggerAction.emit).toHaveBeenCalledWith(jasmine.objectContaining({
        action: 'submit-data',
        isValid: true
      }));
    });

    // CASO D: Acción Genérica
    it('should emit triggerAction immediately for generic actions', () => {
      spyOn(component.triggerAction, 'emit');
      
      component.modalForm = new FormGroup({
        reqField: new FormControl('', Validators.required)
      }) as any;

      component.onActionClick({ action: 'print-report' });

      expect(component.triggerAction.emit).toHaveBeenCalledWith(jasmine.objectContaining({
        action: 'print-report'
      }));
    });

    // CASO E: Payload sin acción
    it('should handle payload with missing action property safely', () => {
      spyOn(component.triggerAction, 'emit');
      
      component.onActionClick({}); 

      expect(component.triggerAction.emit).toHaveBeenCalledWith(jasmine.objectContaining({
        action: undefined 
      }));
    });

    it('cada `<form @submit>` valida y envía lo suyo, aunque la acción se llame como una integrada', () => {
      const emitted: unknown[] = [];
      component.triggerAction.subscribe(({ action, formValue }: any) => emitted.push([action, formValue]));
      spyOn(component, 'onClose');
      const inputs = '<input name="a" required>';
      component.contentConfig = { id_DocumentHTMLCSS: 'm', htmlComponent: `<form @submit="close">${inputs}<button type="button" @click="submit"></button></form><form @submit="add">${inputs}</form>` } as ApiDrivenContent;
      document.body.append(fixture.nativeElement);
      component.updateView();
      const [first, second] = fixture.nativeElement.querySelectorAll('form') as NodeListOf<HTMLFormElement>;
      first.requestSubmit();
      expect(emitted).toEqual([]);
      for (const form of [first, second]) {
        const input = form.querySelector('input')!;
        input.value = form === first ? '1' : '2';
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
      first.querySelector('button')!.click();
      second.requestSubmit();
      expect(emitted).toEqual([['close', { a: '1' }], ['add', { a: '2' }]]);
      expect(component.onClose).not.toHaveBeenCalled();
      fixture.nativeElement.remove();
    });
  });
});
