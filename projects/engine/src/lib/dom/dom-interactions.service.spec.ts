import { FormControl, FormGroup, Validators } from '@uxdriven/core';
import { TestBed, fakeAsync, tick } from '@uxdriven/core/testing';
import { DomInteractionsService, DomInteractionsContext } from './dom-interactions.service';

describe('DomInteractionsService', () => {
  let service: DomInteractionsService;
  let container: HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(DomInteractionsService);
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => container.remove());

  function ctx(overrides: Partial<DomInteractionsContext> = {}): DomInteractionsContext {
    return {
      container,
      dynamicForm: new FormGroup({}),
      formMappings: [],
      isForm: false,
      formId: 'form-1',
      contentId: 'content-1',
      ...overrides,
    };
  }

  describe('setupFormSubmitPrevention', () => {
    it('previene el submit nativo y delega en el callback', () => {
      const form = document.createElement('form');
      container.appendChild(form);
      const onSubmit = jasmine.createSpy('onSubmit');

      service.setupFormSubmitPrevention(ctx(), onSubmit);

      const event = new Event('submit', { cancelable: true });
      form.dispatchEvent(event);

      expect(event.defaultPrevented).toBeTrue();
      expect(onSubmit).toHaveBeenCalled();
    });

    it('marca el form como novalidate para que la validación nativa no bloquee el submit', () => {
      const form = document.createElement('form');
      container.appendChild(form);

      service.setupFormSubmitPrevention(ctx({ isForm: true }), () => {});

      expect(form.hasAttribute('novalidate')).toBeTrue();
    });

    it('sin formMappings el motor no valida nada: lo sigue haciendo el navegador', () => {
      const form = document.createElement('form');
      form.innerHTML = '<input required><button>Enviar</button>';
      container.appendChild(form);
      const onSubmit = jasmine.createSpy('onSubmit');
      service.setupFormSubmitPrevention(ctx(), onSubmit);

      form.querySelector('button')!.click();
      expect(onSubmit).not.toHaveBeenCalled();
      form.querySelector('input')!.value = 'x';
      form.querySelector('button')!.click();
      expect(onSubmit).toHaveBeenCalledTimes(1);
    });

    it('los demás scripts ven el submit antes que el motor, y solo si se va a enviar', () => {
      container.innerHTML = '<form><input name="correo"><button>Enviar</button></form>';
      const form = container.querySelector('form')!;
      const log: string[] = [];
      let ready = false;
      const unlisten = service.setupFormSubmitPrevention(ctx({ isForm: true }), () => log.push('motor'), undefined, undefined, () => ready);
      const watch = (where: string) => (event: Event) => (log.push(where), event.preventDefault());
      const captured = watch('document, captura');
      const bubbled = watch('document');
      document.addEventListener('submit', captured, true);
      document.addEventListener('submit', bubbled);
      form.addEventListener('submit', watch('form'));

      form.querySelector('button')!.click();
      form.requestSubmit(); // sin botón, como Enter en un formulario que no lo tiene
      expect(log).toEqual(['motor', 'motor']);
      log.length = 0;
      ready = true;
      form.querySelector('button')!.click();
      expect(log).toEqual(['document, captura', 'form', 'document', 'motor']);

      document.removeEventListener('submit', captured, true);
      document.removeEventListener('submit', bubbled);
      unlisten.forEach((stop) => stop());
    });

    it('envía igualmente, y una sola vez, si otro script detiene el evento o en un shadow DOM', async () => {
      const root = container.attachShadow({ mode: 'open' });
      const inside = root.appendChild(document.createElement('div'));
      inside.innerHTML = '<form><button>Enviar</button></form>';
      const onSubmit = jasmine.createSpy('onSubmit');
      service.setupFormSubmitPrevention(ctx({ container: inside }), onSubmit);
      inside.querySelector('button')!.click();
      expect(onSubmit).toHaveBeenCalledTimes(1);

      inside.querySelector('form')!.addEventListener('submit', (event) => event.stopPropagation());
      inside.querySelector('button')!.click();
      await new Promise((resolve) => setTimeout(resolve, 5));
      expect(onSubmit).toHaveBeenCalledTimes(2);
    });

    it('no delega el submit cuando lo dispara un botón con data-dynamic-action', () => {
      const form = document.createElement('form');
      const button = document.createElement('button');
      button.setAttribute('data-dynamic-action', 'submit_form');
      form.appendChild(button);
      container.appendChild(form);
      const onSubmit = jasmine.createSpy('onSubmit');

      service.setupFormSubmitPrevention(ctx(), onSubmit);

      const event = new SubmitEvent('submit', { cancelable: true, submitter: button });
      form.dispatchEvent(event);

      expect(event.defaultPrevented).toBeTrue();
      expect(onSubmit).not.toHaveBeenCalled();
    });
  });

  describe('setupActionClickListeners', () => {
    it('emite la acción cuando se hace click en un botón con data-dynamic-action', () => {
      const button = document.createElement('button');
      button.setAttribute('data-dynamic-action', 'delete-item');
      container.appendChild(button);
      const onAction = jasmine.createSpy('onAction');

      service.setupActionClickListeners(ctx({ formId: 'f1' }), onAction);
      button.click();

      expect(onAction).toHaveBeenCalledWith(jasmine.objectContaining({ action: 'delete-item', formId: 'f1' }));
    });

    it('ignora clicks fuera de un botón con data-dynamic-action', () => {
      const div = document.createElement('div');
      container.appendChild(div);
      const onAction = jasmine.createSpy('onAction');

      service.setupActionClickListeners(ctx(), onAction);
      div.click();

      expect(onAction).not.toHaveBeenCalled();
    });
  });

  it('la acción puede estar en cualquier elemento, y en `<a href="#">` no vuelve arriba', () => {
    container.innerHTML = '<div data-dynamic-action="abrir"><b>x</b></div><a href="#" data-dynamic-action="ver">y</a>';
    const actions: string[] = [];
    const scroll = spyOn(window, 'scrollTo');
    service.setupNavigationLinks(ctx(), 0, ({ action }) => actions.push(action), () => undefined);
    service.setupActionClickListeners(ctx(), ({ action }) => actions.push(action));
    container.querySelector('b')!.click();
    container.querySelector('a')!.click();
    expect(actions).toEqual(['abrir', 'ver']);
    expect(scroll).not.toHaveBeenCalled();
  });

  describe('setupKeyFiltering', () => {
    it('bloquea teclas no numéricas para keyFilter: int', () => {
      const input = document.createElement('input');
      input.id = 'phone';
      container.appendChild(input);

      service.setupKeyFiltering(ctx({ formMappings: [{ controlName: 'phone', domSelector: '#phone', keyFilter: 'int' }] }));

      // El listener está delegado en el container, así que el evento debe
      // poder burbujear (bubbles:true) para que lo capture — a diferencia de
      // .click(), un KeyboardEvent construido a mano no burbujea por default.
      const badEvent = new KeyboardEvent('keydown', { key: 'A', cancelable: true, bubbles: true });
      input.dispatchEvent(badEvent);
      expect(badEvent.defaultPrevented).toBeTrue();

      const goodEvent = new KeyboardEvent('keydown', { key: '5', cancelable: true, bubbles: true });
      input.dispatchEvent(goodEvent);
      expect(goodEvent.defaultPrevented).toBeFalse();
    });

    it('bloquea un segundo punto decimal', () => {
      const input = document.createElement('input');
      input.id = 'price';
      input.value = '10.5';
      container.appendChild(input);

      service.setupKeyFiltering(ctx({ formMappings: [{ controlName: 'price', domSelector: '#price', keyFilter: 'decimal' }] }));

      const event = new KeyboardEvent('keydown', { key: '.', cancelable: true, bubbles: true });
      input.dispatchEvent(event);

      expect(event.defaultPrevented).toBeTrue();
    });
  });

  describe('setupKeyFiltering (casos límite)', () => {
    function setup(html: string, mapping: { domSelector: string; keyFilter: string }): HTMLInputElement {
      container.innerHTML = html;
      service.setupKeyFiltering(ctx({ formMappings: [{ controlName: 'campo', ...mapping }] }));
      return container.querySelector('input') as HTMLInputElement;
    }

    function press(input: HTMLInputElement, init: KeyboardEventInit): KeyboardEvent {
      const event = new KeyboardEvent('keydown', { cancelable: true, bubbles: true, ...init });
      input.dispatchEvent(event);
      return event;
    }

    it('encuentra el mapping por domSelector aunque el name del HTML no coincida con controlName', () => {
      const input = setup('<input id="el_1" name="otro_nombre">', { domSelector: '#el_1', keyFilter: 'int' });

      expect(press(input, { key: 'A' }).defaultPrevented).toBeTrue();
    });

    it('no bloquea teclas que no escriben un carácter (F5, Shift) ni atajos con Alt', () => {
      const input = setup('<input id="el_1">', { domSelector: '#el_1', keyFilter: 'int' });

      expect(press(input, { key: 'F5' }).defaultPrevented).toBeFalse();
      expect(press(input, { key: 'Shift' }).defaultPrevented).toBeFalse();
      expect(press(input, { key: 'a', altKey: true }).defaultPrevented).toBeFalse();
    });

    it('ignora un domSelector inválido en vez de romper el listener', () => {
      const input = setup('<input id="el_1">', { domSelector: '###', keyFilter: 'int' });

      expect(() => press(input, { key: 'A' })).not.toThrow();
    });
  });

  describe('setupNavigationLinks', () => {
    it('hace scroll al top con href="#" sin llamar a onError', () => {
      const link = document.createElement('a');
      link.href = '#';
      container.appendChild(link);
      spyOn(window, 'scrollTo');
      const onAction = jasmine.createSpy('onAction');
      const onError = jasmine.createSpy('onError');

      service.setupNavigationLinks(ctx(), 0, onAction, onError);
      link.click();

      expect(window.scrollTo as jasmine.Spy).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
      expect(onError).not.toHaveBeenCalled();
      expect(onAction).toHaveBeenCalledWith(jasmine.objectContaining({ action: 'navigate', payload: { route: '#', scrolled: true } }));
    });

    it('reporta error si la sección ancla no existe', () => {
      const link = document.createElement('a');
      link.href = '#no-existe-1234';
      container.appendChild(link);
      const onAction = jasmine.createSpy('onAction');
      const onError = jasmine.createSpy('onError');

      service.setupNavigationLinks(ctx(), 0, onAction, onError);
      link.click();

      expect(onError).toHaveBeenCalledWith(jasmine.stringMatching(/no-existe-1234/));
    });

    it('delega rutas normales al callback de acción sin tocar el scroll', () => {
      const link = document.createElement('a');
      link.href = '/some/route';
      container.appendChild(link);
      spyOn(window, 'scrollTo');
      const onAction = jasmine.createSpy('onAction');

      service.setupNavigationLinks(ctx(), 0, onAction, jasmine.createSpy());
      link.click();

      expect(window.scrollTo as jasmine.Spy).not.toHaveBeenCalled();
      expect(onAction).toHaveBeenCalledWith(jasmine.objectContaining({ payload: { route: '/some/route', scrolled: false } }));
    });

    it('lo que abre el navegador no se cancela ni se informa, y el clic sigue su camino', () => {
      container.innerHTML = `
        <a href="https://otra.example.com/">Fuera</a><a href="mailto:a@b.co">Correo</a><a href="tel:1">Tel</a>
        <a href="/x" target="_blank">Pestaña</a><a href="/x" download>Bajar</a><a href="blob:${location.origin}/1">Blob</a><a href="/x">Ctrl</a>`;
      const onAction = jasmine.createSpy('onAction');
      service.setupNavigationLinks(ctx(), 0, onAction, jasmine.createSpy());
      const prevented: boolean[] = [];
      document.body.append(container);
      const outside = (event: Event) => {
        prevented.push(event.defaultPrevented);
        event.preventDefault();
      };
      document.addEventListener('click', outside);

      container.querySelectorAll('a').forEach((link) => link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: link.textContent === 'Ctrl' })));
      document.removeEventListener('click', outside);
      container.remove();

      expect(prevented).toEqual([false, false, false, false, false, false, false]);
      expect(onAction).not.toHaveBeenCalled();
    });

    it('no hace nada si otro script ya anuló el clic', () => {
      container.innerHTML = '<a href="/x">x</a>';
      const onAction = jasmine.createSpy('onAction');
      service.setupNavigationLinks(ctx(), 0, onAction, jasmine.createSpy());
      const link = container.querySelector('a')!;
      link.addEventListener('click', (event) => event.preventDefault());
      link.click();
      expect(onAction).not.toHaveBeenCalled();
    });

    it('un ancla lleva también el foco del teclado, sin dejar rastro', () => {
      container.innerHTML = '<a href="#d%C3%B3nde">Ir</a><section id="dónde"><p>x</p></section>';
      document.body.append(container);
      const target = container.querySelector<HTMLElement>('section')!;
      let focused = 0;
      target.addEventListener('focus', () => focused++);
      const onError = jasmine.createSpy('onError');
      service.setupNavigationLinks(ctx(), 0, jasmine.createSpy(), onError);
      container.querySelector('a')!.click();
      expect([focused, target.hasAttribute('tabindex')]).toEqual([1, false]);
      expect(onError).not.toHaveBeenCalled();
      container.remove();
    });
  });

  describe('setupFileInputs', () => {
    it('emite onFileSelected cuando el archivo pasa la validación', () => {
      const dynamicForm = new FormGroup({ avatar: new FormControl<File | null>(null) });
      const input = document.createElement('input');
      input.type = 'file';
      input.id = 'avatar';
      container.appendChild(input);
      const onFileSelected = jasmine.createSpy('onFileSelected');
      const onControlError = jasmine.createSpy('onControlError');

      service.setupFileInputs(
        ctx({ dynamicForm, formMappings: [{ controlName: 'avatar', domSelector: '#avatar', fileUploadConfig: { maxSize: 1000 } }] }),
        onFileSelected,
        onControlError
      );

      const file = new File(['x'], 'a.png');
      Object.defineProperty(input, 'files', { value: [file] });
      input.dispatchEvent(new Event('change'));

      expect(dynamicForm.get('avatar')?.value).toBe(file);
      expect(onFileSelected).toHaveBeenCalled();
      expect(onControlError).not.toHaveBeenCalled();
    });

    it('reporta error de control y no actualiza el form si el archivo excede maxSize', () => {
      const dynamicForm = new FormGroup({ avatar: new FormControl<File | null>(null) });
      const input = document.createElement('input');
      input.type = 'file';
      input.id = 'avatar';
      container.appendChild(input);
      const onFileSelected = jasmine.createSpy('onFileSelected');
      const onControlError = jasmine.createSpy('onControlError');

      service.setupFileInputs(
        ctx({ dynamicForm, formMappings: [{ controlName: 'avatar', domSelector: '#avatar', fileUploadConfig: { maxSize: 1 } }] }),
        onFileSelected,
        onControlError
      );

      const largeFile = new File(['a'.repeat(200)], 'big.png');
      Object.defineProperty(input, 'files', { value: [largeFile] });
      input.dispatchEvent(new Event('change'));

      expect(dynamicForm.get('avatar')?.value).toBeNull();
      expect(onControlError).toHaveBeenCalled();
      expect(onFileSelected).not.toHaveBeenCalled();
    });
  });

  describe('syncDomAttributes', () => {
    it('agrega el atributo name si falta y autocomplete=off si hay máscara', () => {
      const input = document.createElement('input');
      container.appendChild(input);

      service.syncDomAttributes(ctx({ formMappings: [{ controlName: 'card', domSelector: 'input', inputMask: '9999' }] }));

      expect(input.getAttribute('name')).toBe('card');
      expect(input.getAttribute('autocomplete')).toBe('off');
    });

    it('no sobrescribe un name ya existente', () => {
      const input = document.createElement('input');
      input.setAttribute('name', 'original');
      container.appendChild(input);

      service.syncDomAttributes(ctx({ formMappings: [{ controlName: 'card', domSelector: 'input' }] }));

      expect(input.getAttribute('name')).toBe('original');
    });
  });

  describe('processIdDomBindings', () => {
    it('actualiza el textContent del elemento indicado', () => {
      const span = document.createElement('span');
      span.id = 'target';
      container.appendChild(span);

      service.processIdDomBindings(container, [{ selector: '#target', value: 'Hola' }], jasmine.createSpy());

      expect(span.textContent).toBe('Hola');
    });

    it('reporta error si el selector no existe', () => {
      const onError = jasmine.createSpy('onError');
      service.processIdDomBindings(container, [{ selector: '#no-existe', value: 'x' }], onError);
      expect(onError).toHaveBeenCalledWith(jasmine.stringMatching(/no-existe/));
    });

    it('no hace nada si no hay container o dataBindings', () => {
      expect(() => service.processIdDomBindings(undefined, undefined, jasmine.createSpy())).not.toThrow();
    });
  });
});
