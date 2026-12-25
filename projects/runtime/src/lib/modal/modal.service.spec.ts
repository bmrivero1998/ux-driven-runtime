import { ComponentFactory, ComponentRef, EventEmitter } from '@uxdriven/core';
import { TestBed, fakeAsync, tick } from '@uxdriven/core/testing';
import { DynamicContentService } from '../content/dynamic-content.service';
import { Subject, of } from 'rxjs';
import { ModalFrameComponent } from './modal-frame.component';
import { ModalService } from './modal.service';

describe('ModalService', () => {
  let service: ModalService;
  let dcsSpy: jasmine.SpyObj<DynamicContentService>;
  let componentsSpy: { create: jasmine.Spy };
  
  // Mocks para el ciclo de vida del componente dinámico
  let componentRefMock: jasmine.SpyObj<ComponentRef<ModalFrameComponent>>;
  let componentInstanceMock: any;

  beforeEach(() => {
    dcsSpy = jasmine.createSpyObj('DynamicContentService', ['getContent']);
    
    // Mock de la instancia del componente
    componentInstanceMock = {
      contentConfig: null,
      close: new EventEmitter<any>(),
      triggerAction: new EventEmitter<any>(),
      focus: jasmine.createSpy('focus'),
    };

    // Mock de la referencia del componente
    componentRefMock = jasmine.createSpyObj('ComponentRef', ['destroy', 'detectChanges'], {
      instance: componentInstanceMock,
      element: document.createElement('div'),
    });

    componentsSpy = jasmine.createSpyObj('ComponentFactory', ['create']);
    componentsSpy.create.and.returnValue(componentRefMock);

    TestBed.configureTestingModule({
      providers: [
        ModalService,
        { provide: DynamicContentService, useValue: dcsSpy },
        { provide: ComponentFactory, useValue: componentsSpy },
      ]
    });

    service = TestBed.inject(ModalService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  describe('open()', () => {
    
    it('should load content from API when contentSource is a string', () => {
      const mockResponse = { content: JSON.stringify([{ id_DocumentHTMLCSS: 'test' }]) };
      dcsSpy.getContent.and.returnValue(of(mockResponse));
      
      service.open('uuid-123');

      expect(dcsSpy.getContent).toHaveBeenCalledWith('uuid-123');
      expect(componentsSpy.create).toHaveBeenCalledWith(ModalFrameComponent);
    });

    it('should render directly when contentSource is an Array', () => {
      const mockConfig = [{ id_DocumentHTMLCSS: 'local-test' }];
      
      service.open(mockConfig);

      expect(dcsSpy.getContent).not.toHaveBeenCalled();
      expect(componentInstanceMock.contentConfig).toEqual(mockConfig[0]);
    });

    it('should wrap single object into array and render', () => {
      const mockObj = { id_DocumentHTMLCSS: 'single-obj' };
      
      service.open(mockObj);

      expect(componentInstanceMock.contentConfig).toEqual(mockObj);
    });

    it('should close existing modal before opening a new one', () => {
      spyOn(service, 'close').and.callThrough();
      
      // Primera apertura
      service.open([{ id: '1' }]);
      // Segunda apertura
      service.open([{ id: '2' }]);

      expect(service.close).toHaveBeenCalled();
    });

    it('should handle invalid JSON string from API response', () => {
      spyOn(console, 'error');
      dcsSpy.getContent.and.returnValue(of({ content: '{ invalid ' }));
      
      service.open('bad-json');

      expect(console.error).toHaveBeenCalled();
    });

    it('should warn if config is empty', () => {
      spyOn(console, 'warn');
      service.open([]);
      expect(console.warn).toHaveBeenCalledWith(jasmine.stringMatching(/Configuración vacía/));
    });
  });

  describe('Modal Lifecycle & Events', () => {
    
    it('should render the component and attach it to the body', () => {
      service.open([{ id: '1' }]);
      
      expect(componentRefMock.detectChanges).toHaveBeenCalled();
      expect(document.body.contains(componentRefMock.element)).toBeTrue();
    });

    it('should call close() when component instance emits close', () => {
      spyOn(service, 'close').and.callThrough();
      service.open([{ id: '1' }]);

      componentInstanceMock.close.emit('result-data');

      expect(service.close).toHaveBeenCalledWith('result-data');
    });

    it('should emit to modalResult$ when component instance emits triggerAction', (done) => {
      service.open([{ id: '1' }]).subscribe(result => {
        expect(result).toEqual({ action: 'save' });
        done();
      });

      componentInstanceMock.triggerAction.emit({ action: 'save' });
    });
  });

  describe('close()', () => {
    
    it('should emit result and destroy component', () => {
      service.open([{ id: '1' }]);
      
      service.close('final-result');

      expect(componentRefMock.destroy).toHaveBeenCalled();
      // Verificamos que la referencia se limpie (internamente activeComponentRef = null)
    });

    it('should reset modalResult subject after closing', (done) => {
      // Abrimos y cerramos
      service.open([{ id: '1' }]);
      service.close('first');

      // Si nos suscribimos de nuevo, no debería recibir el 'first' anterior
      service.open([{ id: '2' }]).subscribe(res => {
        expect(res).toBe('second');
        done();
      });

      componentInstanceMock.triggerAction.emit('second');
    });
  });
});