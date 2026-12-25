import { ComponentFixture, TestBed, provideHttpClientTesting } from '@uxdriven/core/testing';
import { DynamicViewerComponent } from './dynamic-viewer.component';
import { expandComponents } from '../components/expand-components';
import { UIComponent } from '../models/component.model';
import { ApiDrivenContent } from '../models/dynamic-content.model';
import { messageOf } from '../forms/validation/field-errors';

describe('messageOf', () => {
  it('un texto, o varios juntos; lo demás no es un mensaje', () => {
    expect(messageOf('Ya existe.')).toBe('Ya existe.');
    expect(messageOf(['Es corta.', '', 'Falta un número.', { a: 1 }])).toBe('Es corta. Falta un número.');
    for (const value of [undefined, null, '', ' ', {}, { message: 'x' }, [], [{}], 3, true]) expect(messageOf(value)).toBe('');
  });
});

describe('DynamicViewerComponent: errores del servidor, volver a empezar y validación del formulario', () => {
  let fixture: ComponentFixture<DynamicViewerComponent>;
  let viewer: DynamicViewerComponent;
  let host: HTMLElement;

  beforeEach(() => TestBed.configureTestingModule({ providers: [provideHttpClientTesting()] }));
  afterEach(() => fixture?.destroy());

  function render(components: UIComponent[], options: { initial?: object; validate?: DynamicViewerComponent['validate'] } = {}): void {
    const section = expandComponents<ApiDrivenContent>({ id_DocumentHTMLCSS: 's', renderType: 'dynamic', components });
    fixture = TestBed.createComponent(DynamicViewerComponent);
    viewer = fixture.componentInstance;
    fixture.componentRef.setInput('contentId', 's');
    fixture.componentRef.setInput('formId', 's');
    fixture.componentRef.setInput('formMappings', section.formMappings);
    fixture.componentRef.setInput('formInitialData', options.initial);
    fixture.componentRef.setInput('validate', options.validate);
    fixture.componentRef.setInput('htmlContentString', section.htmlComponent);
    fixture.detectChanges();
    host = fixture.nativeElement;
  }

  /** La pantalla vuelve a pintarse, con otros componentes o los mismos. */
  function repaint(components: UIComponent[]): void {
    const section = expandComponents<ApiDrivenContent>({ id_DocumentHTMLCSS: 's', renderType: 'dynamic', components });
    fixture.componentRef.setInput('formMappings', section.formMappings);
    fixture.componentRef.setInput('htmlContentString', section.htmlComponent);
    fixture.detectChanges();
  }

  const field = (name: string) => host.querySelector<HTMLInputElement>(`[id="s-${name}"]`)!;
  const errorOf = (name: string) => host.querySelector<HTMLElement>(`[id="${field(name).getAttribute('aria-describedby')!.split(' ').pop()}"]`)!.textContent;
  const type = (name: string, value: string) => {
    field(name).value = value;
    field(name).dispatchEvent(new Event('input', { bubbles: true }));
  };
  const fields: UIComponent[] = [
    { type: 'input', name: 'correo', label: 'Correo', required: true, value: 'a@b.co' },
    { type: 'input', name: 'monto', label: 'Monto' },
  ];

  describe('errores del servidor', () => {
    it('se ven en su campo, como texto, con el foco en el primero; no invalidan el formulario', () => {
      render(fields);
      expect(viewer.setServerErrors({ monto: '<b>Mucho</b>', correo: undefined })).toEqual([]);
      expect(errorOf('monto')).toBe('<b>Mucho</b>');
      expect(errorOf('correo')).toBe('Valor no válido.');
      expect(field('monto').getAttribute('aria-invalid')).toBe('true');
      expect(field('monto').classList).toContain('is-invalid');
      expect(document.activeElement).toBe(field('correo'));
      expect(viewer.dynamicForm.valid).toBeTrue();
    });

    it('cada uno se va al cambiar su campo, y no vuelve al dejarlo como estaba', () => {
      render(fields);
      viewer.setServerErrors({ correo: 'Ya está.', monto: 'Mucho.' });
      type('monto', '1');
      type('monto', '');
      expect([errorOf('correo'), errorOf('monto')]).toEqual(['Ya está.', '']);
      expect(field('monto').hasAttribute('aria-invalid')).toBeFalse();
    });

    it('sustituyen a los anteriores y no tocan los de los validadores', () => {
      render(fields);
      viewer.setServerErrors({ monto: 'Mucho.' });
      type('correo', '');
      viewer.setServerErrors({});
      expect([errorOf('correo'), errorOf('monto')]).toEqual(['Este campo es obligatorio.', '']);
      viewer.setServerErrors({ correo: 'Del servidor.' });
      expect(errorOf('correo')).toBe('Este campo es obligatorio.');
    });

    it('devuelve los que no tienen dónde verse: ni existen, ni se ven', () => {
      render([...fields, { type: 'input', name: 'rfc', label: 'RFC', showIf: "monto === 'x'" }]);
      expect(viewer.setServerErrors({ rfc: 'a', otro: 'b', correo: 'c' })).toEqual(['rfc', 'otro']);
      expect(errorOf('correo')).toBe('c');
    });

    it('en un grupo de radios, y en un paso al que aún no se llegó', () => {
      render([
        {
          type: 'steps',
          children: [
            { type: 'step', title: 'Uno', children: [{ type: 'input', name: 'correo', label: 'Correo' }] },
            { type: 'step', title: 'Dos', children: [{ type: 'radio', name: 'pago', label: 'Pago', options: ['A', 'B'] }] },
          ],
        },
      ]);
      viewer.setServerErrors({ pago: 'Elige otro.' });
      const group = host.querySelector('[role="radiogroup"]')!;
      expect(group.getAttribute('aria-invalid')).toBe('true');
      expect(host.textContent).toContain('Elige otro.');
      expect((document.activeElement as HTMLInputElement).value).toBe('A');
      host.querySelectorAll<HTMLInputElement>('input[type="radio"]')[1].click();
      expect(host.textContent).not.toContain('Elige otro.');
    });

    it('siguen ahí al volver a pintar', () => {
      render(fields);
      type('monto', '9');
      viewer.setServerErrors({ monto: 'Mucho.' });
      repaint([{ type: 'text', text: 'Nuevo' }, ...fields]);
      expect(errorOf('monto')).toBe('Mucho.');
      type('monto', '1');
      expect(errorOf('monto')).toBe('');
    });
  });

  describe('restart', () => {
    it('vuelve a los valores con los que se abrió, limpio; `values` cambia algunos', () => {
      render(fields, { initial: { monto: '5' } });
      type('correo', '');
      type('monto', '7');
      viewer.setServerErrors({ monto: 'x' });
      viewer.restart();
      expect(viewer.getFormValues()).toEqual({ correo: 'a@b.co', monto: '5' });
      expect([viewer.dynamicForm.pristine, viewer.dynamicForm.touched]).toEqual([true, false]);
      expect([errorOf('correo'), errorOf('monto')]).toEqual(['', '']);
      expect(field('monto').className).not.toContain('valid');
      viewer.restart({ monto: '1' });
      expect(viewer.getFormValues()).toEqual({ correo: 'a@b.co', monto: '1' });
    });

    it('tras volver a pintar, los de entonces; salvo que la pantalla ya declare otro', () => {
      render(fields);
      type('correo', 'otro@b.co');
      type('monto', '7');
      repaint([{ ...fields[0], value: 'nuevo@b.co' } as UIComponent, fields[1], { type: 'checkbox', name: 'acepto', label: 'Acepto', value: true }]);
      expect(field('correo').value).toBe('otro@b.co');
      viewer.restart();
      expect(viewer.getFormValues()).toEqual({ correo: 'nuevo@b.co', monto: '', acepto: true });
    });

    it('vuelve al primer paso y quita los archivos', () => {
      render([
        {
          type: 'steps',
          children: [
            { type: 'step', title: 'Uno', children: [{ type: 'file', name: 'foto', label: 'Foto' }] },
            { type: 'step', title: 'Dos', children: [{ type: 'input', name: 'correo', label: 'Correo' }] },
          ],
        },
      ]);
      const transfer = new DataTransfer();
      transfer.items.add(new File(['a'], 'a.png'));
      const input = host.querySelector<HTMLInputElement>('input[type="file"]')!;
      input.files = transfer.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
      expect(host.textContent).toContain('a.png');
      host.querySelector<HTMLElement>('[data-dynamic-action="next_step"]')!.click();
      const steps = () => [...host.querySelectorAll('[data-dynamic-step]')].map((step) => step.getAttribute('data-step-state'));
      expect(steps()).toEqual(['completed', 'active']);

      viewer.restart();
      expect(steps()).toEqual(['active', 'pending']);
      expect(host.textContent).not.toContain('a.png');
      expect(input.files!.length).toBe(0);
      expect(viewer.getFormValues()).toEqual({ foto: '', correo: '' });
    });
  });

  describe('validate', () => {
    const rule = (values: Record<string, unknown>) => (Number(values['monto']) > 10 ? { monto: 'Supera tu presupuesto' } : {});

    it('invalida el campo, y su error se ve cuando se ha tocado', () => {
      render(fields, { initial: { monto: '50' }, validate: rule });
      expect(viewer.dynamicForm.valid).toBeFalse();
      expect(errorOf('monto')).toBe('');
      field('monto').dispatchEvent(new Event('blur'));
      expect(errorOf('monto')).toBe('Supera tu presupuesto');
      type('monto', '3');
      expect([errorOf('monto'), viewer.dynamicForm.valid]).toEqual(['', true]);
    });

    it('un cambio en un campo revalida los demás; el error propio de un campo va primero', () => {
      const validate = (values: Record<string, unknown>) => ({
        correo: values['monto'] === '1' && 'Con ese monto, no.',
        monto: values['monto'] === '2' ? { raro: true } : undefined,
      });
      render(fields, { validate });
      type('correo', 'x');
      type('monto', '1');
      expect(errorOf('correo')).toBe('Con ese monto, no.');
      type('correo', '');
      expect(errorOf('correo')).toBe('Este campo es obligatorio.');
      type('monto', '2');
      expect(errorOf('monto')).toBe('Valor no válido.');
    });

    it('el error de algo que no es un campo también impide enviar', () => {
      render(fields, { validate: (values) => ({ total: values['monto'] === '1' && 'Elige algo.' }) });
      expect(viewer.dynamicForm.valid).toBeTrue();
      type('monto', '1');
      expect([viewer.dynamicForm.valid, viewer.generalErrors]).toEqual([false, { total: 'Elige algo.' }]);
      type('monto', '2');
      expect([viewer.dynamicForm.valid, viewer.generalErrors]).toEqual([true, {}]);
    });

    it('un campo oculto no se valida', async () => {
      const validate = (values: Record<string, unknown>) => ({ rfc: !values['rfc'] && 'Falta.' });
      render([fields[1], { type: 'input', name: 'rfc', label: 'RFC', showIf: "monto === 'x'" }], { validate });
      expect(viewer.dynamicForm.valid).toBeTrue();
      type('monto', 'x');
      await new Promise((resolve) => setTimeout(resolve, 80));
      expect(viewer.dynamicForm.valid).toBeFalse();
    });
  });

  it('el navegador nunca envía el formulario por su cuenta, sea el botón de enviar o el de otra acción', () => {
    render([...fields, { type: 'button', text: 'Enviar', action: 'submit_form' }, { type: 'html', html: '<button data-dynamic-action="borrador">Borrador</button>' }]);
    const actions: string[] = [];
    viewer.actionClicked.subscribe(({ action }) => actions.push(action));
    const submits: boolean[] = [];
    const watch = (event: Event) => submits.push(event.defaultPrevented);
    host.addEventListener('submit', watch);
    const [send, draft] = host.querySelectorAll('button');
    send.click();
    expect([actions, submits]).toEqual([['submit_form'], [true]]);
    // La acción pudo quitar el formulario de la página: se cancela ya en el clic.
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    draft.dispatchEvent(click);
    expect([click.defaultPrevented, actions, submits]).toEqual([true, ['submit_form', 'borrador'], [true]]);
  });
});
