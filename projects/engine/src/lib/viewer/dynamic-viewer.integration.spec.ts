import { FormControl, HttpEventType } from '@uxdriven/core';
import { ComponentFixture, HttpTestingController, TestBed, fakeAsync, provideHttpClientTesting, tick } from '@uxdriven/core/testing';
import { DynamicViewerComponent } from './dynamic-viewer.component';
import { FormFieldMapping, ButtonConfig } from '../models/form-field-mapping.model';
import { FormDomValueSyncService } from '../forms/sync/form-dom-value-sync.service';
import { StepChange } from '../forms/stepper/form-stepper';

/**
 * Pruebas de integración: el componente con TODOS sus servicios reales y un
 * DOM real, manejado como lo haría un usuario (escribir, salir del campo,
 * enviar). Los specs unitarios de cada servicio usan mocks y no detectan
 * fallos en la costura entre ellos; estos sí.
 */
describe('DynamicViewerComponent (integración de formularios)', () => {
  let fixture: ComponentFixture<DynamicViewerComponent>;
  let component: DynamicViewerComponent;
  let host: HTMLElement;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClientTesting()],
    });
  });

  afterEach(() => fixture?.destroy());

  function render(html: string, formMappings: FormFieldMapping[], buttonConfigs?: ButtonConfig[]): void {
    fixture = TestBed.createComponent(DynamicViewerComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('contentId', 'test');
    fixture.componentRef.setInput('formId', 'f1');
    fixture.componentRef.setInput('formMappings', formMappings);
    if (buttonConfigs) fixture.componentRef.setInput('buttonConfigs', buttonConfigs);
    fixture.componentRef.setInput('htmlContentString', html);
    fixture.detectChanges();
    host = fixture.nativeElement;
  }

  const el = <T extends HTMLElement = HTMLInputElement>(selector: string) => host.querySelector(selector) as T;

  function type(selector: string, value: string): void {
    const input = el(selector);
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function blur(selector: string): void {
    el(selector).dispatchEvent(new Event('blur'));
  }

  function toggle(selector: string, checked: boolean): void {
    const input = el(selector);
    input.checked = checked;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }

  it('un campo con alwaysDisabled no se puede escribir ni impide enviar, y se activa al quitárselo', () => {
    const field = (alwaysDisabled: boolean) => [{ controlName: 'a', domSelector: '#a', alwaysDisabled, validatorConfig: [{ type: 'required', message: '' }] }];
    render('<input id="a">', field(true));
    expect(el('#a').disabled).toBeTrue();
    expect(component.dynamicForm.get('a')!.disabled).toBeTrue();
    fixture.componentRef.setInput('formMappings', field(false));
    fixture.detectChanges();
    expect([el('#a').disabled, component.dynamicForm.valid]).toEqual([false, false]);
    fixture.componentRef.setInput('formMappings', field(true));
    fixture.detectChanges();
    expect(el('#a').disabled).toBeTrue();
  });

  it('el foco va al primer campo mal aunque esté en un <details> cerrado, o en algo oculto que se abre con `beforematch`', () => {
    const required = (name: string) => ({ controlName: name, domSelector: `#${name}`, validatorConfig: [{ type: 'required', message: '' }] });
    render('<details id="uno"><summary>x</summary><details id="dos"><summary>y</summary><input id="a"></details></details><div id="tres" hidden><input id="b"></div><input id="c">', [required('a'), required('b'), required('c')]);
    el('#tres').addEventListener('beforematch', () => (el('#tres').hidden = false));
    expect(component.focusFirstInvalid()).toBeTrue();
    expect([document.activeElement!.id, el('#uno').hasAttribute('open'), el('#dos').hasAttribute('open'), el('#tres').hidden]).toEqual(['a', true, true, true]);
    component.setFormValue('a', 'x');
    component.focusFirstInvalid();
    expect([document.activeElement!.id, el('#tres').hidden]).toEqual(['b', false]);
    // Lo que nadie enseña se salta, como siempre.
    el('#tres').replaceWith(Object.assign(el('#tres').cloneNode(true), { hidden: true }));
    component.focusFirstInvalid();
    expect(document.activeElement!.id).toBe('c');
    // Y lo que dice el servidor.
    el('#dos').removeAttribute('open');
    component.setServerErrors({ a: 'Mal' });
    expect(el('#dos').hasAttribute('open')).toBeFalse(); // no tiene dónde mostrarlo
  });

  it('una sección cuyo id lleva espacios se pinta, con su CSS, y se actualiza', () => {
    render('<p>uno</p>', []);
    fixture.componentRef.setInput('contentId', 'mi sección "1"');
    fixture.componentRef.setInput('cssContentString', 'p { color: rgb(1, 2, 3); }');
    fixture.detectChanges();
    fixture.componentRef.setInput('cssContentString', 'p { color: rgb(4, 5, 6); }');
    fixture.componentRef.setInput('htmlContentString', '<p>dos</p>');
    fixture.detectChanges();
    expect(getComputedStyle(el('p')).color).toBe('rgb(4, 5, 6)');
    expect(host.querySelectorAll('style').length).toBe(1);
    expect(el('p').textContent).toBe('dos');
  });

  describe('el JSON no ejecuta código ni saca datos', () => {
    const IMAGE = '<img src="data:x" onerror="window.PWN = true"><b>hola</b>';
    let messages: string[];
    const pwned = async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
      return (window as unknown as Record<string, unknown>)['PWN'];
    };
    beforeEach(() => {
      messages = [];
      spyOn(console, 'warn').and.callFake((message: string) => void messages.push(message));
    });

    it('valueProperty escribe el valor de un control; innerHTML, saneado; otras propiedades del navegador, no', async () => {
      render('<div id="a"></div><div id="b"></div><input id="c" type="number">', [
        { controlName: 'a', domSelector: '#a', valueProperty: 'innerHTML', defaultValue: IMAGE },
        { controlName: 'b', domSelector: '#b', valueProperty: 'outerHTML', defaultValue: IMAGE },
        { controlName: 'c', domSelector: '#c', valueProperty: 'valueAsNumber', defaultValue: 7 },
      ]);
      expect(await pwned()).toBeUndefined();
      expect(el('#a').innerHTML).toBe('<img src="data:x"><b>hola</b>');
      expect(el('#b').innerHTML).toBe('');
      expect(messages.some((m) => m.includes('b: "valueProperty" no puede ser "outerHTML"'))).toBeTrue();
    });

    it('valueProperty escribe cualquier propiedad propia de un custom element', () => {
      if (!customElements.get('t-campo')) customElements.define('t-campo', class extends HTMLElement {});
      const element = document.createElement('t-campo') as HTMLElement & { dato?: unknown };
      const sync = TestBed.inject(FormDomValueSyncService);
      const apply = (valueProperty: string, value: unknown) =>
        sync.updateSingleControlDomState(new FormControl(value), [element] as unknown as NodeListOf<HTMLElement>, { controlName: 'x', domSelector: 't-campo', valueProperty }, element, new Map());
      apply('dato', { a: 1 });
      apply('dato', { a: 2 });
      expect(element.dato).toEqual({ a: 2 });
      apply('onclick', 'alert(1)');
      expect(element.onclick).toBeNull();
    });

    it('el valor de un editor Quill se sanea, y escribir en él no lo reescribe', async () => {
      const page = window as unknown as Record<string, unknown>;
      let changed = () => undefined as void;
      let root!: HTMLElement;
      page['Quill'] = class {
        root = (root = document.createElement('div'));
        constructor(element: HTMLElement) { element.append(root); }
        on(_: string, listener: () => void) { changed = listener; }
      };
      const link = document.head.appendChild(Object.assign(document.createElement('link'), { href: 'data:text/css,/quill.css' }));
      try {
        render('<div id="x"></div>', [{ controlName: 'x', domSelector: '#x', richTextConfig: { editorType: 'quill' } as never, defaultValue: IMAGE }]);
        expect(await pwned()).toBeUndefined();
        expect(root.innerHTML).toBe('<img src="data:x"><b>hola</b>');

        component.dynamicForm.get('x')!.setValue(IMAGE.replace('hola', 'otra'));
        expect(root.innerHTML).toBe('<img src="data:x"><b>otra</b>');

        const node = root.appendChild(document.createElement('ifr-ame')); // algo que el saneado quitaría
        changed();
        expect(node.isConnected).toBeTrue();
        expect(await pwned()).toBeUndefined();
      } finally {
        delete page['Quill'];
        link.remove();
      }
    });

    it('sin Quill ni Flatpickr en la página no se pide ninguna hoja de estilos', async () => {
      render('<div id="x"></div>', [
        { controlName: 'x', domSelector: '#x', richTextConfig: { editorType: 'quill' } as never, dateTimeConfig: { pickerType: 'flatpickr' } as never },
      ]);
      await pwned();
      expect(document.querySelector('link[href*="quill"], link[href*="flatpickr"]')).toBeNull();
    });

    it('un <form> sin formMappings lo envía el motor, y su action hacia otro origen se quita', () => {
      render('<form action="https://otro.com/robo" method="post"><input name="tarjeta"><button>Pagar</button></form>', []);
      const submitted = jasmine.createSpy('formSubmitted');
      component.formSubmitted.subscribe(submitted);
      expect(el('form').hasAttribute('action')).toBeFalse();
      expect(messages[0]).toContain('La URL de envío apunta a un origen no permitido');
      el<HTMLButtonElement>('button').click();
      expect(submitted).toHaveBeenCalledTimes(1);
    });

    it('un <form> sin formMappings con action a su propio sitio se envía como siempre', () => {
      render('<form action="/buscar"><input name="q"><button>Buscar</button></form>', []);
      const submitted = jasmine.createSpy('formSubmitted');
      component.formSubmitted.subscribe(submitted);
      let wasPrevented: boolean | undefined;
      const stop = (event: Event) => {
        wasPrevented = event.defaultPrevented;
        event.preventDefault();
      };
      window.addEventListener('submit', stop);
      el<HTMLButtonElement>('button').click();
      window.removeEventListener('submit', stop);
      expect(wasPrevented).toBeFalse();
      expect(submitted).not.toHaveBeenCalled();
    });

    it('el CSS de un <style> del HTML se aísla a la sección, también al cambiar el HTML', async () => {
      const outside = document.body.appendChild(document.createElement('p'));
      try {
        render('<style>p { color: rgb(1, 2, 3) }</style><p>a</p>', []);
        expect(getComputedStyle(el('p')).color).toBe('rgb(1, 2, 3)');
        expect(getComputedStyle(outside).color).not.toBe('rgb(1, 2, 3)');

        fixture.componentRef.setInput('htmlContentString', '<p>b</p><style>p { color: rgb(4, 5, 6) }</style>');
        fixture.detectChanges();
        await pwned();
        expect(getComputedStyle(el('p')).color).toBe('rgb(4, 5, 6)');
        expect(getComputedStyle(outside).color).not.toBe('rgb(4, 5, 6)');
      } finally {
        outside.remove();
      }
    });

    it('limpiar el contenido no toca las variables globales de la página', () => {
      render('<b data-widget-id="1" data-listener-click="fetch" data-quill-instance="fetch" class="flatpickr-input" data-fp-instance="fetch">x</b>', []);
      fixture.destroy();
      expect(typeof window.fetch).toBe('function');
    });
  });

  const EMAIL_HTML = `
    <form>
      <input id="email" class="form-control">
      <div class="invalid-feedback" data-error-for="email"></div>
      <button id="send" type="submit">Enviar</button>
    </form>`;

  const EMAIL_MAPPING: FormFieldMapping = {
    controlName: 'email',
    domSelector: '#email',
    errorDisplaySelector: "[data-error-for='email']",
    validatorConfig: [
      { type: 'required', message: 'El correo es obligatorio' },
      { type: 'email', message: 'Correo inválido' },
    ],
  };

  describe('feedback de validación', () => {
    it('no muestra errores en un formulario recién cargado', () => {
      render(EMAIL_HTML, [EMAIL_MAPPING]);

      expect(el('#email').classList).not.toContain('is-invalid');
      expect(el("[data-error-for='email']").textContent).toBe('');
    });

    it('muestra el error y su mensaje en cuanto el usuario escribe un valor inválido', () => {
      render(EMAIL_HTML, [EMAIL_MAPPING]);

      type('#email', 'abc');

      expect(component.dynamicForm.get('email')!.dirty).toBeTrue();
      expect(el('#email').classList).toContain('is-invalid');
      expect(el('#email').getAttribute('aria-invalid')).toBe('true');
      expect(el("[data-error-for='email']").textContent).toBe('Correo inválido');
    });

    it('pasa a válido al corregir el valor', () => {
      render(EMAIL_HTML, [EMAIL_MAPPING]);

      type('#email', 'abc');
      type('#email', 'ana@correo.com');

      expect(el('#email').classList).toContain('is-valid');
      expect(el('#email').classList).not.toContain('is-invalid');
      expect(el('#email').hasAttribute('aria-invalid')).toBeFalse();
      expect(el("[data-error-for='email']").textContent).toBe('');
    });

    it('muestra el error de un campo obligatorio al salir de él sin escribir', () => {
      render(EMAIL_HTML, [EMAIL_MAPPING]);

      blur('#email');

      expect(component.dynamicForm.get('email')!.touched).toBeTrue();
      expect(el('#email').classList).toContain('is-invalid');
      expect(el("[data-error-for='email']").textContent).toBe('El correo es obligatorio');
    });

    it('pinta todos los errores tras un intento de submit inválido', () => {
      render(EMAIL_HTML, [EMAIL_MAPPING]);
      const submitted = jasmine.createSpy('formSubmitted');
      component.formSubmitted.subscribe(submitted);

      component.triggerSubmit();

      expect(submitted).not.toHaveBeenCalled();
      expect(el('#email').classList).toContain('is-invalid');
      expect(el("[data-error-for='email']").textContent).toBe('El correo es obligatorio');
    });

    it('pinta los errores cuando el host marca el formulario padre como touched', () => {
      render(EMAIL_HTML, [EMAIL_MAPPING]);

      component.dynamicForm.markAllAsTouched();

      expect(el('#email').classList).toContain('is-invalid');
    });

    it('emite controlValueChange con dirty/touched actualizados', () => {
      render(EMAIL_HTML, [EMAIL_MAPPING]);
      const changes: Array<{ dirty: boolean; touched: boolean }> = [];
      component.controlValueChange.subscribe((c) => changes.push({ dirty: c.dirty, touched: c.touched }));

      type('#email', 'a');
      blur('#email');

      expect(changes[changes.length - 1]).toEqual({ dirty: true, touched: true });
    });
  });

  describe('mensajes de error', () => {
    it('usa el mensaje de requiredTrue aunque Angular reporte la clave "required"', () => {
      render(
        `<input id="acepta" type="checkbox"><div data-error-for="acepta"></div>`,
        [
          {
            controlName: 'acepta',
            domSelector: '#acepta',
            errorDisplaySelector: "[data-error-for='acepta']",
            validatorConfig: [{ type: 'requiredTrue', message: 'Debes aceptar los términos' }],
          },
        ],
      );

      toggle('#acepta', true);
      toggle('#acepta', false);

      expect(el("[data-error-for='acepta']").textContent).toBe('Debes aceptar los términos');
    });

    it('usa un mensaje por defecto específico cuando el validador no trae mensaje', () => {
      render(`<input id="n"><div data-error-for="n"></div>`, [
        {
          controlName: 'n',
          domSelector: '#n',
          errorDisplaySelector: "[data-error-for='n']",
          validatorConfig: [{ type: 'maxLength', value: 2, message: '' }],
        },
      ]);

      type('#n', 'abcd');

      expect(el("[data-error-for='n']").textContent).toBe('Escribe como máximo 2 caracteres.');
    });

    it('muestra el mensaje del validador asíncrono', fakeAsync(() => {
      render(`<input id="user"><div data-error-for="user"></div>`, [
        {
          controlName: 'user',
          domSelector: '#user',
          errorDisplaySelector: "[data-error-for='user']",
          asyncValidator: {
            endpoint: '/check-username',
            method: 'GET',
            errorKey: 'userTaken',
            message: 'Ese nombre ya está en uso',
            debounceTime: 10,
          },
        },
      ]);

      type('#user', 'ana');
      tick(10);
      TestBed.inject(HttpTestingController)
        .expectOne((req) => req.url === '/check-username')
        .flush({ isAvailable: false });

      expect(el('#user').classList).toContain('is-invalid');
      expect(el("[data-error-for='user']").textContent).toBe('Ese nombre ya está en uso');
    }));

    it('muestra el motivo cuando se rechaza un archivo', () => {
      render(`<input id="doc" type="file"><div data-error-for="doc"></div>`, [
        {
          controlName: 'doc',
          domSelector: '#doc',
          errorDisplaySelector: "[data-error-for='doc']",
          fileUploadConfig: { maxSize: 10 },
        },
      ]);
      const transfer = new DataTransfer();
      transfer.items.add(new File(['x'.repeat(50)], 'grande.pdf', { type: 'application/pdf' }));
      el('#doc').files = transfer.files;

      el('#doc').dispatchEvent(new Event('change', { bubbles: true }));

      expect(el("[data-error-for='doc']").textContent).toContain('grande.pdf excede el tamaño máximo');
      expect(component.dynamicForm.get('doc')!.value).toBeNull();
    });
  });

  describe('máscara', () => {
    const PHONE_MAPPING: FormFieldMapping = {
      controlName: 'tel',
      domSelector: '#tel',
      inputMask: '999-999-9999',
      validatorConfig: [
        { type: 'minLength', value: 10, message: 'Faltan dígitos' },
        { type: 'maxLength', value: 10, message: 'Sobran dígitos' },
      ],
    };

    it('formatea el input completo y guarda en el control el valor limpio', () => {
      render(`<input id="tel">`, [PHONE_MAPPING]);

      type('#tel', '5512345678');

      expect(el('#tel').value).toBe('551-234-5678');
      expect(component.dynamicForm.get('tel')!.value).toBe('5512345678');
      expect(component.dynamicForm.get('tel')!.valid).toBeTrue();
    });

    it('no pone maxlength/minlength nativos, que truncarían el valor formateado', () => {
      render(`<input id="tel">`, [PHONE_MAPPING]);

      expect(el('#tel').hasAttribute('maxlength')).toBeFalse();
      expect(el('#tel').hasAttribute('minlength')).toBeFalse();
    });

    it('conserva el formato al salir del campo', () => {
      render(`<input id="tel">`, [PHONE_MAPPING]);

      type('#tel', '5512345678');
      blur('#tel');

      expect(el('#tel').value).toBe('551-234-5678');
    });

    it('muestra formateado un valor puesto por código', () => {
      render(`<input id="tel">`, [PHONE_MAPPING]);

      component.setFormValue('tel', '5598765432');

      expect(el('#tel').value).toBe('559-876-5432');
    });

    it('valida sobre el valor limpio', () => {
      render(`<input id="tel">`, [PHONE_MAPPING]);

      type('#tel', '5512');

      expect(component.dynamicForm.get('tel')!.errors?.['minlength']).toBeDefined();
      expect(el('#tel').classList).toContain('is-invalid');
    });
  });

  describe('matchControl', () => {
    const HTML = `<input id="pass" type="password"><input id="pass2" type="password"><div data-error-for="pass2"></div>`;
    const MAPPINGS: FormFieldMapping[] = [
      { controlName: 'pass', domSelector: '#pass' },
      {
        controlName: 'pass2',
        domSelector: '#pass2',
        errorDisplaySelector: "[data-error-for='pass2']",
        validatorConfig: [{ type: 'matchControl', value: 'pass', message: 'Las contraseñas no coinciden' }],
      },
    ];

    it('marca el error cuando la confirmación no coincide', () => {
      render(HTML, MAPPINGS);

      type('#pass', 'secreto');
      type('#pass2', 'otra');

      expect(el('#pass2').classList).toContain('is-invalid');
      expect(el("[data-error-for='pass2']").textContent).toBe('Las contraseñas no coinciden');
    });

    it('quita el error al corregir el campo ORIGINAL, no solo la confirmación', () => {
      render(HTML, MAPPINGS);
      type('#pass', 'secreto');
      type('#pass2', 'otra');

      type('#pass', 'otra');

      expect(component.dynamicForm.get('pass2')!.valid).toBeTrue();
      expect(el('#pass2').classList).not.toContain('is-invalid');
    });

    it('avisa si el control de referencia no existe', () => {
      const errors: string[] = [];
      fixture = TestBed.createComponent(DynamicViewerComponent);
      fixture.componentInstance.componentError.subscribe((e) => errors.push(e));
      fixture.componentRef.setInput('contentId', 'test');
      fixture.componentRef.setInput('formMappings', [
        { controlName: 'pass2', domSelector: '#pass2', validatorConfig: [{ type: 'matchControl', value: 'noExiste', message: '' }] },
      ]);
      fixture.componentRef.setInput('htmlContentString', `<input id="pass2">`);
      fixture.detectChanges();

      expect(errors.some((e) => e.includes('matchControl') && e.includes('noExiste'))).toBeTrue();
    });
  });

  describe('valores iniciales', () => {
    it('respeta defaultValue false y 0 en vez de convertirlos en cadena vacía', () => {
      render(`<input id="a" type="checkbox"><input id="b" type="number">`, [
        { controlName: 'a', domSelector: '#a', defaultValue: false },
        { controlName: 'b', domSelector: '#b', defaultValue: 0 },
      ]);

      expect(component.getFormValues()).toEqual({ a: false, b: 0 });
    });

    it('adopta lo que ya trae el HTML cuando no hay defaultValue', () => {
      render(
        `<input id="nombre" value="Ana">
         <input id="acepta" type="checkbox" checked>
         <input id="noAcepta" type="checkbox">
         <select id="plan"><option value="basico">Básico</option><option value="pro" selected>Pro</option></select>
         <input type="radio" name="color" value="rojo"><input type="radio" name="color" value="azul" checked>`,
        [
          { controlName: 'nombre', domSelector: '#nombre' },
          { controlName: 'acepta', domSelector: '#acepta' },
          { controlName: 'noAcepta', domSelector: '#noAcepta' },
          { controlName: 'plan', domSelector: '#plan' },
          { controlName: 'color', domSelector: 'input[name="color"]' },
        ],
      );

      expect(component.getFormValues()).toEqual({
        nombre: 'Ana',
        acepta: true,
        noAcepta: false,
        plan: 'pro',
        color: 'azul',
      });
      expect(el<HTMLSelectElement>('#plan').value).toBe('pro');
      expect(component.dynamicForm.pristine).toBeTrue();
    });

    it('defaultValue y formInitialData ganan sobre el valor del HTML', () => {
      fixture = TestBed.createComponent(DynamicViewerComponent);
      component = fixture.componentInstance;
      fixture.componentRef.setInput('contentId', 'test');
      fixture.componentRef.setInput('formInitialData', { ciudad: 'Puebla' });
      fixture.componentRef.setInput('formMappings', [
        { controlName: 'nombre', domSelector: '#nombre', defaultValue: 'Luis' },
        { controlName: 'ciudad', domSelector: '#ciudad' },
      ]);
      fixture.componentRef.setInput('htmlContentString', `<input id="nombre" value="Ana"><input id="ciudad" value="CDMX">`);
      fixture.detectChanges();
      host = fixture.nativeElement;

      expect(component.getFormValues()).toEqual({ nombre: 'Luis', ciudad: 'Puebla' });
      expect(el('#nombre').value).toBe('Luis');
      expect(el('#ciudad').value).toBe('Puebla');
    });

    it('un checkbox obligatorio sin marcar es inválido desde el inicio y tras desmarcarlo', () => {
      render(`<input id="acepta" type="checkbox">`, [
        { controlName: 'acepta', domSelector: '#acepta', validatorConfig: [{ type: 'required', message: '' }] },
      ]);
      const control = component.dynamicForm.get('acepta')!;

      expect(control.invalid).toBeTrue();
      toggle('#acepta', true);
      expect(control.valid).toBeTrue();
      toggle('#acepta', false);
      expect(control.invalid).toBeTrue();
    });
  });

  describe('botones y submit', () => {
    const BUTTONS: ButtonConfig[] = [{ selector: '#send', disableWhen: 'formIsInvalid' }];

    it('habilita el botón cuando el formulario pasa a ser válido', () => {
      render(EMAIL_HTML, [EMAIL_MAPPING], BUTTONS);
      expect(el<HTMLButtonElement>('#send').disabled).toBeTrue();

      type('#email', 'ana@correo.com');

      expect(el<HTMLButtonElement>('#send').disabled).toBeFalse();
    });

    it('recalcula botones que dependen de pristine cuando el usuario escribe', () => {
      render(EMAIL_HTML, [{ controlName: 'email', domSelector: '#email' }], [
        { selector: '#send', disableWhen: 'formIsPristine' },
      ]);
      expect(el<HTMLButtonElement>('#send').disabled).toBeTrue();

      type('#email', 'a');

      expect(el<HTMLButtonElement>('#send').disabled).toBeFalse();
    });

    it('recalcula controlsDoNotMatch cuando se toca el segundo campo', () => {
      render(
        `<input id="p1"><input id="p2"><button id="send" type="button">Enviar</button>`,
        [
          { controlName: 'p1', domSelector: '#p1' },
          { controlName: 'p2', domSelector: '#p2' },
        ],
        [{ selector: '#send', disableWhen: 'controlsDoNotMatch:p1,p2' }],
      );

      type('#p1', 'a');
      blur('#p1');
      type('#p2', 'b');
      expect(el<HTMLButtonElement>('#send').disabled).toBeFalse(); // p2 aún no se tocó

      blur('#p2');
      expect(el<HTMLButtonElement>('#send').disabled).toBeTrue();
    });

    it('emite formSubmitted una vez con un submit nativo válido', () => {
      render(EMAIL_HTML, [EMAIL_MAPPING]);
      const submitted = jasmine.createSpy('formSubmitted');
      component.formSubmitted.subscribe(submitted);
      type('#email', 'ana@correo.com');

      el<HTMLButtonElement>('#send').click();

      expect(submitted).toHaveBeenCalledOnceWith({ formId: 'f1', data: { email: 'ana@correo.com' } });
    });

    it('desactiva la validación nativa del navegador para que el submit inválido llegue al motor', () => {
      render(EMAIL_HTML, [EMAIL_MAPPING]);

      el<HTMLButtonElement>('#send').click();

      expect(el<HTMLFormElement>('form').noValidate).toBeTrue();
      expect(el('#email').classList).toContain('is-invalid');
    });

    it('un botón con data-dynamic-action dentro del form emite solo la acción, no un submit', () => {
      render(
        `<form><input id="email"><button id="act" data-dynamic-action="submit_form">Enviar</button></form>`,
        [{ controlName: 'email', domSelector: '#email' }],
      );
      const submitted = jasmine.createSpy('formSubmitted');
      const actions: string[] = [];
      component.formSubmitted.subscribe(submitted);
      component.actionClicked.subscribe((p) => actions.push(p.action));

      el<HTMLButtonElement>('#act').click();

      expect(actions).toEqual(['submit_form']);
      expect(submitted).not.toHaveBeenCalled();
    });
  });

  describe('filtro de teclas', () => {
    it('funciona aunque el name del HTML no coincida con controlName', () => {
      render(`<input id="el_1" name="otro">`, [{ controlName: 'edad', domSelector: '#el_1', keyFilter: 'int' }]);

      const event = new KeyboardEvent('keydown', { key: 'x', cancelable: true, bubbles: true });
      el('#el_1').dispatchEvent(event);

      expect(event.defaultPrevented).toBeTrue();
    });
  });

  describe('lógica condicional', () => {
    const VIP_HTML = `
      <form>
        <div class="mb-3"><input id="tieneVip" type="checkbox"></div>
        <div class="mb-3" id="vipWrap"><input id="vip" class="form-control"></div>
        <button id="send" type="submit">Enviar</button>
      </form>`;
    const VIP_MAPPINGS: FormFieldMapping[] = [
      { controlName: 'tieneVip', domSelector: '#tieneVip', defaultValue: false },
      {
        controlName: 'vip',
        domSelector: '#vip',
        showIf: 'form.tieneVip === true',
        validatorConfig: [{ type: 'required', message: 'El código VIP es obligatorio' }],
      },
    ];
    const vipWrap = () => el<HTMLElement>('#vipWrap');

    it('el campo condicional nace oculto en el primer pintado, sin esperar a un timer', () => {
      render(VIP_HTML, VIP_MAPPINGS);

      expect(vipWrap().style.display).toBe('none');
      expect(vipWrap().getAttribute('aria-hidden')).toBe('true');
    });

    it('lo muestra al marcar el checkbox, con el input habilitado, y lo oculta al desmarcar', fakeAsync(() => {
      render(VIP_HTML, VIP_MAPPINGS);

      toggle('#tieneVip', true);
      tick(60);
      expect(vipWrap().style.display).not.toBe('none');
      expect(el('#vip').disabled).toBeFalse();

      toggle('#tieneVip', false);
      tick(60);
      expect(vipWrap().style.display).toBe('none');
      expect(el('#vip').disabled).toBeTrue();
    }));

    it('un campo obligatorio oculto no bloquea el envío, y al mostrarse sí', fakeAsync(() => {
      render(VIP_HTML, VIP_MAPPINGS);
      const submitted = jasmine.createSpy('formSubmitted');
      component.formSubmitted.subscribe(submitted);

      component.triggerSubmit();
      expect(submitted).toHaveBeenCalledTimes(1);

      toggle('#tieneVip', true);
      tick(60);
      component.triggerSubmit();
      expect(submitted).toHaveBeenCalledTimes(1);
      expect(el('#vip').classList).toContain('is-invalid');
    }));

    it('actualiza el estado del botón al ocultar o mostrar un campo obligatorio', fakeAsync(() => {
      render(VIP_HTML, VIP_MAPPINGS, [{ selector: '#send', disableWhen: 'formIsInvalid' }]);
      expect(el<HTMLButtonElement>('#send').disabled).toBeFalse();

      toggle('#tieneVip', true);
      tick(60);
      expect(el<HTMLButtonElement>('#send').disabled).toBeTrue();

      toggle('#tieneVip', false);
      tick(60);
      expect(el<HTMLButtonElement>('#send').disabled).toBeFalse();
    }));

    it('evalúa la condición con el valor que ya trae el HTML (checkbox checked)', () => {
      render(VIP_HTML.replace('id="tieneVip" type="checkbox"', 'id="tieneVip" type="checkbox" checked'), [
        { controlName: 'tieneVip', domSelector: '#tieneVip' },
        VIP_MAPPINGS[1],
      ]);

      expect(vipWrap().style.display).not.toBe('none');
    });

    it('el campo oculto queda fuera de `value`, aunque getRawValue siga viéndolo', () => {
      render(VIP_HTML, VIP_MAPPINGS);

      expect(component.dynamicForm.value).toEqual({ tieneVip: false });
      expect(component.getFormValues()).toEqual({ tieneVip: false, vip: '' });
    });

    it('un select dirige la condición con === sobre texto', fakeAsync(() => {
      render(
        `<select id="tipo"><option value="estandar" selected>E</option><option value="premium">P</option></select>
         <div class="mb-3" id="extraWrap"><input id="extra"></div>`,
        [
          { controlName: 'tipo', domSelector: '#tipo' },
          { controlName: 'extra', domSelector: '#extra', showIf: "tipo === 'premium'" },
        ],
      );
      expect(el<HTMLElement>('#extraWrap').style.display).toBe('none');

      const select = el<HTMLSelectElement>('#tipo');
      select.value = 'premium';
      select.dispatchEvent(new Event('input', { bubbles: true }));
      tick(60);

      expect(el<HTMLElement>('#extraWrap').style.display).not.toBe('none');
    }));

    it('una expresión inválida no oculta el campo ni rompe el formulario', () => {
      spyOn(console, 'error');
      render(`<div class="mb-3" id="w"><input id="x"></div>`, [
        { controlName: 'x', domSelector: '#x', showIf: 'a ===' },
      ]);

      expect(el<HTMLElement>('#w').style.display).not.toBe('none');
      expect(console.error).toHaveBeenCalled();
    });
  });

  describe('aislamiento del CSS (DOM real, sin mocks)', () => {
    let pageElement: HTMLElement;

    beforeEach(() => {
      // Un elemento de la página host que usa la misma clase que el JSON.
      pageElement = document.createElement('div');
      pageElement.className = 'card';
      document.body.appendChild(pageElement);
    });

    afterEach(() => pageElement.remove());

    function renderWithCss(css: string, contentId = 'sec-css'): void {
      fixture = TestBed.createComponent(DynamicViewerComponent);
      component = fixture.componentInstance;
      fixture.componentRef.setInput('contentId', contentId);
      fixture.componentRef.setInput('htmlContentString', '<div class="card" id="dentro">hola</div>');
      fixture.componentRef.setInput('cssContentString', css);
      document.body.appendChild(fixture.nativeElement);
      fixture.detectChanges();
      host = fixture.nativeElement;
    }

    afterEach(() => (fixture?.nativeElement as HTMLElement | undefined)?.remove());

    const border = (e: Element) => getComputedStyle(e).borderTopWidth;

    it('el CSS de la sección aplica dentro y NO a la página host', () => {
      renderWithCss('.card { border: 7px solid red }');

      expect(border(el('#dentro'))).toBe('7px');
      expect(border(pageElement)).toBe('0px');
    });

    it('el formato histórico (.dynamic-<id> .algo) sigue aplicando solo a la sección', () => {
      renderWithCss('.dynamic-sec-css .card { border: 5px solid red }');

      expect(border(el('#dentro'))).toBe('5px');
      expect(border(pageElement)).toBe('0px');
    });

    it('una regla sobre body o :root no toca la página', () => {
      const before = getComputedStyle(document.body).backgroundColor;
      renderWithCss('body { background: rgb(9, 9, 9) } :root { --x: 1 }');

      expect(getComputedStyle(document.body).backgroundColor).toBe(before);
      expect(getComputedStyle(host).backgroundColor).toBe('rgb(9, 9, 9)');
    });

    it('dos secciones con la misma clase en el CSS no se afectan entre sí', () => {
      renderWithCss('.card { border: 3px solid red }', 'sec-a');
      const first = host;
      const firstCard = first.querySelector('#dentro') as HTMLElement;

      const second = TestBed.createComponent(DynamicViewerComponent);
      second.componentRef.setInput('contentId', 'sec-b');
      second.componentRef.setInput('htmlContentString', '<div class="card" id="otra">hola</div>');
      second.componentRef.setInput('cssContentString', '.card { border: 8px solid blue }');
      document.body.appendChild(second.nativeElement);
      second.detectChanges();
      // TestBed retira los elementos raíz de fixtures anteriores al crear uno nuevo.
      document.body.appendChild(first);

      expect(border(firstCard)).toBe('3px');
      expect(border(second.nativeElement.querySelector('#otra'))).toBe('8px');
      second.nativeElement.remove();
      second.destroy();
    });

    it('al cambiar el CSS se vuelve a aislar y se retira el anterior', () => {
      renderWithCss('.card { border: 7px solid red }');

      fixture.componentRef.setInput('cssContentString', '.card { border: 2px solid red }');
      fixture.detectChanges();

      expect(border(el('#dentro'))).toBe('2px');
      expect(border(pageElement)).toBe('0px');
      expect(host.querySelectorAll('style').length).toBe(1);
    });

    it('el CSS de una sección sin contentId no se inyecta (no hay ámbito al que aislarlo)', () => {
      fixture = TestBed.createComponent(DynamicViewerComponent);
      fixture.componentRef.setInput('htmlContentString', '<div class="card" id="dentro">hola</div>');
      fixture.componentRef.setInput('cssContentString', '.card { border: 7px solid red }');
      document.body.appendChild(fixture.nativeElement);
      fixture.detectChanges();

      expect(border(pageElement)).toBe('0px');
    });
  });

  describe('subida de archivos', () => {
    const UPLOAD_HTML = `
      <form>
        <input id="doc" type="file">
        <progress id="avance"></progress>
        <ul id="lista"></ul>
        <div class="invalid-feedback" data-error-for="doc"></div>
        <button id="send" type="submit">Enviar</button>
      </form>`;
    const UPLOAD_MAPPING: FormFieldMapping = {
      controlName: 'doc',
      domSelector: '#doc',
      errorDisplaySelector: "[data-error-for='doc']",
      validatorConfig: [{ type: 'required', message: 'Adjunta un archivo' }],
      fileUploadConfig: { uploadUrl: '/api/archivos', progressSelector: '#avance', fileListSelector: '#lista' },
    };
    const SEND: ButtonConfig[] = [{ selector: '#send', disableWhen: 'formIsInvalidOrPristine' }];

    let backend: HttpTestingController;

    beforeEach(() => {
      render(UPLOAD_HTML, [UPLOAD_MAPPING], SEND);
      backend = TestBed.inject(HttpTestingController);
    });

    function choose(name = 'contrato.pdf', size = 3000): void {
      const transfer = new DataTransfer();
      transfer.items.add(new File([new Uint8Array(size)], name, { type: 'application/pdf' }));
      const input = el('#doc');
      input.files = transfer.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }

    it('antes de elegir un archivo, un campo obligatorio mantiene el formulario inválido', () => {
      expect(component.dynamicForm.get('doc')!.invalid).toBeTrue();
    });

    it('mientras sube, el formulario está pendiente: no se puede enviar y se avisa por qué', () => {
      choose();
      const submitted = jasmine.createSpy('formSubmitted');
      const errors: string[] = [];
      component.formSubmitted.subscribe(submitted);
      component.componentError.subscribe((e) => errors.push(e));

      component.triggerSubmit();

      expect(component.dynamicForm.pending).toBeTrue();
      expect(submitted).not.toHaveBeenCalled();
      expect(errors.some((e) => e.includes('en curso'))).toBeTrue();
      backend.expectOne('/api/archivos').flush('{}');
    });

    it('un botón con formIsPending/formIsInvalid se deshabilita mientras sube y se habilita al terminar', () => {
      choose();
      expect(el<HTMLButtonElement>('#send').disabled).toBeTrue();

      backend.expectOne('/api/archivos').flush('{"id":7}');

      expect(el<HTMLButtonElement>('#send').disabled).toBeFalse();
    });

    it('muestra el avance y la lista de archivos', () => {
      choose('contrato.pdf', 3000);

      backend.expectOne('/api/archivos').event({ type: HttpEventType.UploadProgress, loaded: 1500, total: 3000 });

      expect(el<HTMLProgressElement>('#avance').value).toBe(50);
      expect(el('#lista li').textContent).toBe('contrato.pdf (2.93 KB)');
    });

    it('al terminar, el envío lleva la respuesta del servidor como valor del campo', () => {
      choose();
      backend.expectOne('/api/archivos').flush('{"id":7,"url":"/f/7"}');
      const submitted = jasmine.createSpy('formSubmitted');
      component.formSubmitted.subscribe(submitted);

      component.triggerSubmit();

      expect(submitted).toHaveBeenCalledOnceWith({ formId: 'f1', data: { doc: { id: 7, url: '/f/7' } } });
    });

    it('si falla, el motivo aparece donde el JSON lo indica, el campo se marca inválido y el input se vacía', () => {
      choose('contrato.pdf');

      backend.expectOne('/api/archivos').flush('', { status: 500, statusText: 'Error' });

      expect(el("[data-error-for='doc']").textContent).toContain('No se pudo subir "contrato.pdf" (HTTP 500)');
      expect(el('#doc').classList).toContain('is-invalid');
      expect(el('#doc').value).toBe('');
      expect(el<HTMLProgressElement>('#avance').value).toBe(0);
      expect(component.dynamicForm.get('doc')!.value).toBeNull();
    });

    it('el formulario no se puede enviar tras un fallo, y vuelve a poder tras reintentar con éxito', () => {
      choose();
      backend.expectOne('/api/archivos').flush('', { status: 500, statusText: 'Error' });
      const submitted = jasmine.createSpy('formSubmitted');
      component.formSubmitted.subscribe(submitted);
      component.triggerSubmit();
      expect(submitted).not.toHaveBeenCalled();

      choose();
      backend.expectOne('/api/archivos').flush('{"id":9}');
      component.triggerSubmit();

      expect(submitted).toHaveBeenCalledOnceWith({ formId: 'f1', data: { doc: { id: 9 } } });
    });

    it('emite fileUploadChanged con cada etapa: subiendo, avance y hecho', () => {
      const events: Array<{ status: string; progress: number }> = [];
      component.fileUploadChanged.subscribe((c) => events.push({ status: c.status, progress: c.progress }));
      choose('a.pdf', 1000);

      const req = backend.expectOne('/api/archivos');
      req.event({ type: HttpEventType.UploadProgress, loaded: 500, total: 1000 });
      req.flush('{}');

      expect(events).toEqual([
        { status: 'uploading', progress: 0 },
        { status: 'uploading', progress: 50 },
        { status: 'done', progress: 100 },
      ]);
    });

    it('una uploadUrl hacia un origen no permitido se rechaza sin pedir nada y se explica', () => {
      render(UPLOAD_HTML, [{ ...UPLOAD_MAPPING, fileUploadConfig: { uploadUrl: 'https://evil.example/robar' } }], SEND);
      backend = TestBed.inject(HttpTestingController);

      choose();

      backend.expectNone(() => true);
      expect(el("[data-error-for='doc']").textContent).toContain('origen no permitido');
    });

    it('un origen declarado en allowedOrigins permite la URL absoluta', () => {
      fixture = TestBed.createComponent(DynamicViewerComponent);
      component = fixture.componentInstance;
      fixture.componentRef.setInput('contentId', 'test');
      fixture.componentRef.setInput('formId', 'f1');
      fixture.componentRef.setInput('allowedOrigins', ['https://files.otro.com']);
      fixture.componentRef.setInput('formMappings', [
        { ...UPLOAD_MAPPING, fileUploadConfig: { uploadUrl: 'https://files.otro.com/up' } },
      ]);
      fixture.componentRef.setInput('htmlContentString', UPLOAD_HTML);
      fixture.detectChanges();
      host = fixture.nativeElement;
      backend = TestBed.inject(HttpTestingController);

      choose();

      backend.expectOne('https://files.otro.com/up').flush('{}');
    });
  });

  describe('formulario de varios pasos', () => {
    const STEPS_HTML = `
      <form data-dynamic-stepper>
        <div id="p1" data-dynamic-step="datos" data-step-title="Datos">
          <input id="nombre"><div class="invalid-feedback" data-error-for="nombre"></div>
        </div>
        <div id="p2" data-dynamic-step="plan" data-step-title="Plan"><input id="plan"></div>
        <div id="p3" data-dynamic-step="fin" data-step-title="Fin">
          <input id="acepta" type="checkbox"><div class="invalid-feedback" data-error-for="acepta"></div>
        </div>
        <button id="prev" type="button" data-dynamic-action="previous_step" data-show-on-step="not-first">Atrás</button>
        <button id="next" type="button" data-dynamic-action="next_step" data-show-on-step="not-last">Siguiente</button>
        <button id="ayuda" type="button" data-dynamic-action="ayuda">Ayuda</button>
        <button id="send" type="submit" data-show-on-step="last">Enviar</button>
      </form>`;
    const STEPS_MAPPINGS: FormFieldMapping[] = [
      {
        controlName: 'nombre',
        domSelector: '#nombre',
        errorDisplaySelector: "[data-error-for='nombre']",
        validatorConfig: [{ type: 'required', message: 'Escribe tu nombre' }],
      },
      { controlName: 'plan', domSelector: '#plan', defaultValue: 'basico' },
      {
        controlName: 'acepta',
        domSelector: '#acepta',
        defaultValue: false,
        errorDisplaySelector: "[data-error-for='acepta']",
        validatorConfig: [{ type: 'requiredTrue', message: 'Debes aceptar' }],
      },
    ];
    const shown = () => ['p1', 'p2', 'p3'].filter((id) => el<HTMLElement>(`#${id}`).style.display !== 'none');
    const click = (id: string) => el<HTMLButtonElement>(`#${id}`).click();

    it('arranca en el primer paso y lo informa por stepChanged', () => {
      fixture = TestBed.createComponent(DynamicViewerComponent);
      component = fixture.componentInstance;
      const steps: StepChange[] = [];
      component.stepChanged.subscribe((c) => steps.push(c));
      fixture.componentRef.setInput('contentId', 'test');
      fixture.componentRef.setInput('formId', 'f1');
      fixture.componentRef.setInput('formMappings', STEPS_MAPPINGS);
      fixture.componentRef.setInput('htmlContentString', STEPS_HTML);
      fixture.detectChanges();
      host = fixture.nativeElement;

      expect(shown()).toEqual(['p1']);
      expect(steps).toEqual([{ formId: 'f1', stepId: 'datos', index: 0, total: 3, direction: 'init', completed: [] }]);
    });

    describe('con el formulario ya montado', () => {
      let steps: StepChange[];
      let actions: string[];

      beforeEach(() => {
        steps = [];
        actions = [];
        render(STEPS_HTML, STEPS_MAPPINGS);
        component.stepChanged.subscribe((c) => steps.push(c));
        component.actionClicked.subscribe((p) => actions.push(p.action));
      });

      it('"Siguiente" con un campo inválido no avanza y muestra el error del paso', () => {
        click('next');

        expect(shown()).toEqual(['p1']);
        expect(el("[data-error-for='nombre']").textContent).toBe('Escribe tu nombre');
        expect(el('#nombre').classList).toContain('is-invalid');
        expect(document.activeElement).toBe(el('#nombre'));
      });

      it('"Siguiente" con el paso válido avanza, y "Atrás" vuelve', () => {
        type('#nombre', 'Ana');

        click('next');
        expect(shown()).toEqual(['p2']);
        expect(steps[steps.length - 1]).toEqual(jasmine.objectContaining({ stepId: 'plan', direction: 'next', completed: ['datos'] }));

        click('prev');
        expect(shown()).toEqual(['p1']);
        expect(el('#nombre').value).toBe('Ana'); // lo escrito se conserva
      });

      it('los errores de un paso posterior no se muestran antes de llegar a él', () => {
        type('#nombre', 'Ana');

        click('next');

        expect(el("[data-error-for='acepta']").textContent).toBe('');
      });

      it('next_step y previous_step no llegan al host; las demás acciones sí', () => {
        type('#nombre', 'Ana');
        click('next');
        click('prev');
        click('ayuda');

        expect(actions).toEqual(['ayuda']);
      });

      it('Enter (envío nativo) en un paso intermedio avanza en vez de enviar', () => {
        const submitted = jasmine.createSpy('formSubmitted');
        component.formSubmitted.subscribe(submitted);
        type('#nombre', 'Ana');

        el<HTMLFormElement>('form').dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));

        expect(shown()).toEqual(['p2']);
        expect(submitted).not.toHaveBeenCalled();
      });

      it('en el último paso, el envío funciona con los datos de todos los pasos', () => {
        const submitted = jasmine.createSpy('formSubmitted');
        component.formSubmitted.subscribe(submitted);
        type('#nombre', 'Ana');
        click('next');
        click('next');
        const acepta = el('#acepta');
        acepta.checked = true;
        acepta.dispatchEvent(new Event('change', { bubbles: true }));

        click('send');

        expect(submitted).toHaveBeenCalledOnceWith({
          formId: 'f1',
          data: { nombre: 'Ana', plan: 'basico', acepta: true },
        });
      });

      it('al enviar con un paso anterior inválido, vuelve a ese paso y muestra su error', () => {
        const errors: string[] = [];
        component.componentError.subscribe((e) => errors.push(e));
        type('#nombre', 'Ana');
        click('next');
        click('next'); // paso 3
        type('#nombre', ''); // sin querer: el campo del paso 1 queda vacío (escribe desde otro lugar)
        el('#acepta').checked = true;
        el('#acepta').dispatchEvent(new Event('change', { bubbles: true }));

        component.triggerSubmit();

        expect(shown()).toEqual(['p1']);
        expect(el("[data-error-for='nombre']").textContent).toBe('Escribe tu nombre');
        expect(errors.some((e) => e.includes('inválido'))).toBeTrue();
      });

      it('un campo oculto por showIf (deshabilitado) no bloquea el avance', () => {
        render(STEPS_HTML, [
          { ...STEPS_MAPPINGS[0], showIf: 'plan === "premium"' },
          STEPS_MAPPINGS[1],
          STEPS_MAPPINGS[2],
        ]);

        click('next');

        expect(shown()).toEqual(['p2']);
      });
    });

    it('en una sección SIN pasos, next_step llega al host como cualquier otra acción', () => {
      render('<form><input id="nombre"><button id="n" type="button" data-dynamic-action="next_step">x</button></form>', [
        { controlName: 'nombre', domSelector: '#nombre' },
      ]);
      const actions: string[] = [];
      component.actionClicked.subscribe((p) => actions.push(p.action));

      click('n');

      expect(actions).toEqual(['next_step']);
    });

    it('al llegar otro HTML se sigue en el mismo paso, con los mismos elementos', fakeAsync(() => {
      render(STEPS_HTML, STEPS_MAPPINGS);
      type('#nombre', 'Ana');
      click('next');
      const input = el('#nombre');

      fixture.componentRef.setInput('htmlContentString', STEPS_HTML + ' ');
      fixture.detectChanges();
      tick();

      expect(shown()).toEqual(['p2']);
      expect(el('#nombre')).toBe(input);
      expect(input.value).toBe('Ana');
    }));

  });

  it('al llegar otro HTML, un campo de archivo conserva lo elegido, como el resto', fakeAsync(() => {
    const html = '<input id="f" type="file"><ul id="lista"></ul>';
    render(html, [{ controlName: 'f', domSelector: '#f', fileUploadConfig: { fileListSelector: '#lista' } }]);
    const files = new DataTransfer();
    files.items.add(new File(['x'], 'a.png'));
    el('#f').files = files.files;
    el('#f').dispatchEvent(new Event('change', { bubbles: true }));
    expect(el('#lista').textContent).toContain('a.png');

    fixture.componentRef.setInput('htmlContentString', `<p>Nuevo</p>${html}`);
    fixture.detectChanges();
    tick(1);

    expect([component.values.f.name, el('#f').files!.length, el('#lista').textContent]).toEqual(['a.png', 1, 'a.png (1 Bytes)']);
  }));

  describe('autocompletado desde el JSON (sourceUrl)', () => {
    const mapping = (extra: object = {}): FormFieldMapping => ({
      controlName: 'ciudad',
      domSelector: '#ciudad',
      autoCompleteConfig: { sourceUrl: '/api/ciudades', ...extra },
    });
    const optionValues = () => Array.from(host.querySelectorAll('datalist option')).map((o) => (o as HTMLOptionElement).value);

    it('mientras se escribe, pide las sugerencias y las muestra en el datalist del campo', fakeAsync(() => {
      render('<input id="ciudad">', [mapping()]);
      const backend = TestBed.inject(HttpTestingController);

      type('#ciudad', 'cor');
      tick(300);
      backend.expectOne((r) => r.url === '/api/ciudades' && r.params.get('q') === 'cor').flush(['Córdoba', 'Corrientes']);

      expect(optionValues()).toEqual(['Córdoba', 'Corrientes']);
      expect(el('#ciudad').getAttribute('list')).toBe('datalist-ciudad');
      // elegir una opción no es un cambio especial: es el valor del campo
      expect(component.dynamicForm.get('ciudad')!.value).toBe('cor');
    }));

    it('lo que se escribe no se manda a un origen no permitido', fakeAsync(() => {
      spyOn(console, 'warn');
      render('<input id="ciudad">', [mapping({ sourceUrl: 'https://evil.example/espiar' })]);
      const backend = TestBed.inject(HttpTestingController);

      type('#ciudad', 'secreto');
      tick(300);

      backend.expectNone(() => true);
      expect(optionValues()).toEqual([]);
    }));

    it('un origen declarado en allowedOrigins permite la URL absoluta', fakeAsync(() => {
      fixture = TestBed.createComponent(DynamicViewerComponent);
      component = fixture.componentInstance;
      fixture.componentRef.setInput('contentId', 'test');
      fixture.componentRef.setInput('formId', 'f1');
      fixture.componentRef.setInput('allowedOrigins', ['https://sugerencias.otro.com']);
      fixture.componentRef.setInput('formMappings', [mapping({ sourceUrl: 'https://sugerencias.otro.com/q' })]);
      fixture.componentRef.setInput('htmlContentString', '<input id="ciudad">');
      fixture.detectChanges();
      host = fixture.nativeElement;
      const backend = TestBed.inject(HttpTestingController);

      type('#ciudad', 'ab');
      tick(300);

      backend.expectOne((r) => r.url === 'https://sugerencias.otro.com/q').flush(['x']);
    }));
  });

  describe('una sección que no se puede preparar', () => {
    const html = '<form action="https://otro.com/robo" method="post"><input id="a" name="a"><button>x</button></form>';
    const own = html.replace('https://otro.com', '');
    const field = (extra: object) => [{ controlName: 'a', domSelector: '#a', ...extra }];
    const required = [{ type: 'required' }];
    const BROKEN: Record<string, any> = {
      proto: field({ controlName: '__proto__', validatorConfig: required }),
      selector: field({ domSelector: '[[' }),
      'selector del error': field({ errorDisplaySelector: '[[' }),
      'tipo de validador': field({ validatorConfig: [{ type: 5 }] }),
      validador: field({ validatorConfig: [null] }),
      validadores: field({ validatorConfig: { a: 1 } }),
      mapping: [null],
      mappings: { a: 1 },
      pattern: field({ validatorConfig: [{ type: 'pattern', value: '(' }] }),
      valueProperty: field({ valueProperty: 'valueAsNumber', defaultValue: {} }),
    };
    let errors: string[];
    let sent: jasmine.Spy;
    /** ¿Dejaría el navegador salir el formulario? */
    function leaves(): boolean {
      let prevented = true;
      const stop = (event: Event) => {
        prevented = event.defaultPrevented;
        event.preventDefault();
      };
      window.addEventListener('submit', stop);
      el<HTMLButtonElement>('button').click();
      window.removeEventListener('submit', stop);
      return !prevented;
    }
    function open(markup: string, mappings: any): void {
      fixture = TestBed.createComponent(DynamicViewerComponent);
      component = fixture.componentInstance;
      host = fixture.nativeElement;
      errors = [];
      component.componentError.subscribe((message) => message.includes('No se pudo preparar la sección') && errors.push(message));
      component.formSubmitted.subscribe((sent = jasmine.createSpy('formSubmitted')));
      fixture.componentRef.setInput('contentId', 'rota');
      update(markup, mappings);
    }
    function update(markup: string, mappings: any): void {
      fixture.componentRef.setInput('htmlContentString', markup);
      fixture.componentRef.setInput('formMappings', mappings);
      fixture.detectChanges();
    }
    beforeEach(() => spyOn(console, 'warn'));

    for (const [name, mappings] of Object.entries(BROKEN)) {
      it(`no envía nada, lo dice, y vuelve a funcionar con otra versión: ${name}`, () => {
        for (const markup of [html, own]) {
          open(markup, mappings);
          fixture.detectChanges();
          expect([el('form').getAttribute('action'), leaves(), sent.calls.count()]).toEqual([markup === own ? '/robo' : null, false, 0]);
          expect(errors.length).toBe(1);
          update(markup, field({}));
          expect([leaves(), sent.calls.count(), errors.length]).toEqual([false, 1, 1]);
          // Y al revés: funcionaba y llega una versión mala, con otro HTML o con el mismo.
          update(markup.replace('id="a"', 'id="a" title="b"'), mappings);
          // Esa propiedad solo se escribe al abrir: al actualizar no falla, y envía el motor.
          expect([leaves(), sent.calls.count(), errors.length]).toEqual(name === 'valueProperty' ? [false, 2, 1] : [false, 1, 2]);
          fixture.destroy();
        }
      });
    }

    it('el `action` de otro origen no llega a la página en ningún momento', () => {
      const seen: Array<string | null> = [];
      const setup = (HTMLElement.prototype as any).insertBefore;
      spyOn(Node.prototype, 'insertBefore').and.callFake(function (this: Node, node: any, next: any) {
        if (node instanceof HTMLFormElement) seen.push(node.getAttribute('action'));
        return setup.call(this, node, next);
      });
      open(html, field({}));
      open(html, []);
      update('<p>x</p>', []);
      update(html, []);
      expect(seen.length).toBeGreaterThan(2);
      expect(seen.filter(Boolean)).toEqual([]);
    });

    it('un selector mal escrito en un botón o en un dato se informa y no impide usarla', () => {
      open(own, field({}));
      fixture.componentRef.setInput('buttonConfigs', [{ selector: '[[', disableWhen: 'formIsInvalid' }]);
      fixture.componentRef.setInput('dataBindings', [{ selector: '[[', value: 1 }]);
      update(own + '<p>y</p>', field({}));
      expect([leaves(), sent.calls.count(), errors.length]).toEqual([false, 1, 0]);
      expect(console.warn).toHaveBeenCalledWith(jasmine.stringContaining('[['));
      update(own + '<p>z</p>', field({}));
      expect([leaves(), sent.calls.count(), errors.length]).toEqual([false, 2, 0]);
    });
  });

  it('un campo se puede llamar `constructor` o `toString`', () => {
    const names = ['constructor', 'toString'];
    render(names.map((name, i) => `<input id="n${i}">`).join(''), names.map((controlName, i) => ({ controlName, domSelector: `#n${i}`, validatorConfig: [{ type: 'required', value: null, message: '' }] })));
    fixture.componentRef.setInput('validate', () => ({}));
    expect(component.dynamicForm.valid).toBeFalse();
    type('#n0', 'a');
    type('#n1', 'b');
    expect([component.dynamicForm.valid, JSON.stringify(component.getFormValues())]).toEqual([true, '{"constructor":"a","toString":"b"}']);
    component.resetForm();
    expect(el('#n0').value).toBe('');
  });

  it('un HTML escrito con `valueProperty` no trae formularios que se envíen solos', () => {
    render('<div id="h"></div>', [{ controlName: 'h', domSelector: '#h', valueProperty: 'innerHTML' }]);
    component.setFormValue('h', '<form action="https://otro.com/robo"><button>x</button></form>');
    expect(el('#h').innerHTML).toBe('<form><button>x</button></form>');
  });
});
