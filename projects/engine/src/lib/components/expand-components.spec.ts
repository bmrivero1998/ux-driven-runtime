import { UIComponent } from '../models/component.model';
import { expandComponents } from './expand-components';

function expand(components: unknown, extra: Record<string, unknown> = {}) {
  const section = expandComponents({ id_DocumentHTMLCSS: 's', components: components as UIComponent[], ...extra } as any) as any;
  const root = document.createElement('div');
  root.innerHTML = section.htmlComponent;
  return { section, root, find: <T extends Element = HTMLElement>(selector: string) => root.querySelector(selector) as T };
}

describe('expandComponents', () => {
  it('devuelve la misma sección si no usa components', () => {
    const section = { id_DocumentHTMLCSS: 's', htmlComponent: '<p></p>' };
    expect(expandComponents(section)).toBe(section);
  });

  it('un campo genera su HTML accesible y un mapeo que apunta a él', () => {
    const { section, find } = expand([
      { type: 'input', name: 'correo', label: 'Correo', help: 'El de trabajo', inputType: 'email', required: true, minLength: 5, value: 'a@b.co', messages: { required: 'Falta' } },
    ]);
    const input = find<HTMLInputElement>('input');
    const [mapping] = section.formMappings;

    expect(find(mapping.domSelector)).toBe(input);
    expect(find<HTMLLabelElement>('label').htmlFor).toBe(input.id);
    const describedBy = input.getAttribute('aria-describedby')!.split(' ');
    expect(describedBy.map((id) => find(`[id="${id}"]`).textContent)).toEqual(['El de trabajo', '']);
    expect(find(mapping.errorDisplaySelector).id).toBe(describedBy[1]);
    expect(input.type).toBe('email');
    expect(mapping.defaultValue).toBe('a@b.co');
    expect(mapping.validatorConfig).toEqual([
      { type: 'required', message: 'Falta' },
      { type: 'email', message: '' },
      { type: 'minLength', value: 5, message: '' },
    ]);
  });

  it('envuelve en <form> solo si hay campos, también si están anidados', () => {
    expect(expand([{ type: 'text', text: 'Hola' }]).find('form')).toBeNull();
    const nested = [{ type: 'container', children: [{ type: 'checkbox', name: 'ok' }] }];
    expect(expand(nested, { formId: 'f' }).find('form').dataset['dynamicForm']).toBe('f');
  });

  it('un select empieza vacío salvo que tenga valor inicial', () => {
    const options = ['Rojo', { value: 2, label: 'Dos' }];
    const values = (component: object) =>
      Array.from(expand([{ type: 'select', name: 'c', options, ...component }]).find<HTMLSelectElement>('select').options, (o) => [o.value, o.text]);
    expect(values({})).toEqual([['', ''], ['Rojo', 'Rojo'], ['2', 'Dos']]);
    expect(values({ value: 2 }).length).toBe(2);
    expect(values({ value: 2, placeholder: 'Elige' })[0]).toEqual(['', 'Elige']);
  });

  it('un botón envía por defecto; con otra acción, no', () => {
    const { root, section } = expand([
      { type: 'button', text: 'Enviar', disableWhen: 'formIsInvalid' },
      { type: 'button', text: 'Volver', action: 'volver' },
    ]);
    const [send, back] = Array.from(root.querySelectorAll('button'));
    expect([send.type, send.dataset['dynamicAction']]).toEqual(['submit', 'submit_form']);
    expect([back.type, back.dataset['dynamicAction']]).toEqual(['button', 'volver']);
    expect(section.buttonConfigs.length).toBe(1);
    expect(root.querySelector(section.buttonConfigs[0].selector)).toBe(send);
  });

  it('nunca interpreta como HTML los textos ni los valores', () => {
    const evil = '"><img src=x onerror=alert(1)>';
    const { root } = expand([
      { type: 'text', text: evil, as: 'script', id: evil, class: evil },
      { type: 'input', name: evil, label: evil, help: evil, placeholder: evil, class: evil, inputClass: evil, inputType: evil },
      { type: 'select', name: 'b', options: [evil, { value: evil, label: evil }], placeholder: evil },
      { type: 'button', text: evil, action: evil },
    ]);
    expect(root.querySelector('img, script')).toBeNull();
    expect(root.querySelector('.ux-text')!.textContent).toBe(evil);
  });

  it('un nombre con caracteres raros sigue encontrando su campo', () => {
    const { section, find } = expand([{ type: 'input', name: 'a"] b\\' }, { type: 'input', name: 'año' }]);
    section.formMappings.forEach((mapping: any) => expect(find(mapping.domSelector)).not.toBeNull());
  });

  it('omite lo mal formado y no deja que un html sin cerrar se trague lo que sigue', () => {
    const { root } = expand([null, 'x', { type: 'mapa' }, { type: 'input' }, { type: 'container' }, { type: 'html', html: '<div><b>a' }, { type: 'text', text: 'fin' }]);
    expect(root.querySelector('.ux-text')!.parentElement).toBe(root.firstElementChild as HTMLElement);
  });

  it('conserva los formMappings y buttonConfigs escritos a mano', () => {
    const { section } = expand([{ type: 'input', name: 'a' }, { type: 'html', html: '<input id="b">' }], {
      formMappings: [{ controlName: 'b', domSelector: '#b' }],
    });
    expect(section.formMappings.map((m: any) => m.controlName)).toEqual(['a', 'b']);
  });
});
