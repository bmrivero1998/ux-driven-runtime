import { UIComponent } from '../models/component.model';
import { bytesOf, expandComponents } from './expand-components';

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

  it('el id de un campo, de un botón y del formulario se puede elegir, y todo lo que lo nombra lo sigue', () => {
    const { section, root, find } = expand(
      [
        { type: 'input', name: 'name', id: 'form_tracking_name', label: 'Nombre', help: 'Completo' },
        { type: 'radio', name: 'pago', id: 'pago:"1"', label: 'Pago', options: ['a', 'b'] },
        { type: 'file', name: 'foto', id: 'foto', label: 'Foto' },
        { type: 'button', text: 'Enviar', id: 'btn_enviar', disableWhen: 'formIsInvalid' },
      ],
      { formId: 'form_tracking' },
    );
    expect([find('form').id, find('form').dataset['dynamicForm'], find('[type=submit]').id]).toEqual(['form_tracking', 'form_tracking', 'btn_enviar']);
    expect(find(section.buttonConfigs[0].selector).id).toBe('btn_enviar');
    const [name, pago, foto] = section.formMappings;
    expect(find(name.domSelector).id).toBe('form_tracking_name');
    expect(find<HTMLLabelElement>('label').htmlFor).toBe('form_tracking_name');
    expect(find('#form_tracking_name').getAttribute('aria-describedby')).toBe('form_tracking_name-help form_tracking_name-error');
    expect(find(name.errorDisplaySelector).id).toBe('form_tracking_name-error');
    // En un grupo es el del grupo; las opciones siguen unidas por su `name`.
    expect(find('[role=radiogroup]').id).toBe('pago:"1"');
    expect(find(`[id="${find('[role=radiogroup]').getAttribute('aria-labelledby')!.replace(/"/g, '\\"')}"]`).textContent).toBe('Pago');
    expect([...root.querySelectorAll<HTMLInputElement>(pago.domSelector)].map((option) => option.name)).toEqual(['s-pago', 's-pago']);
    expect(find(pago.errorDisplaySelector)).not.toBeNull();
    expect(find(foto.fileUploadConfig.clearSelector).id).toBe('foto-clear');
  });

  it('un id que el saneado quitaría no deja el campo sin conectar: se usa el de siempre', () => {
    const { section, find } = expand([{ type: 'input', name: 'a', id: 'nodeName' }, { type: 'input', name: 'b', id: 'dos palabras' }, { type: 'button', text: 'x', id: 'submit' }], { formId: 'cookie' });
    expect(section.formMappings.map((mapping: any) => find(mapping.domSelector).id)).toEqual(['s-a', 's-b']);
    expect([find('button').id, find('form').hasAttribute('id'), find('form').dataset['dynamicForm']]).toEqual(['s-button-1', false, 'cookie']);
  });

  it('el id del formulario no repite uno que ya usa la plantilla, y sin formId no hay ninguno', () => {
    const contacto = [{ type: 'html', html: '<section id="contacto"><!--ux-slot--></section>', children: [{ type: 'input', name: 'a' }] }];
    expect(expand(contacto, { formId: 'contacto' }).find('form').hasAttribute('id')).toBeFalse();
    expect(expand(contacto).find('form').hasAttribute('id')).toBeFalse();
  });

  it('una plantilla decide su propio reparto; una lista de componentes se separa', () => {
    const html = { type: 'html', html: '<section>Uno</section><section>Dos</section>' };
    expect(expand([html]).root.firstElementChild!.className).toBe('ux-content');
    expect(expand([html, { type: 'text', text: 'Hola' }]).root.firstElementChild!.className).toBe('ux-container');
    expect(expand([{ type: 'input', name: 'a' }]).find('form').className).toBe('ux-container');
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

  describe('radio', () => {
    const RADIO = { type: 'radio', name: 'talla', label: 'Talla', help: 'La de siempre', required: true, options: ['S', { value: 2, label: 'Mediana' }] };

    it('es un grupo con nombre, ayuda y error, y su mapeo encuentra todas las opciones', () => {
      const { section, root, find } = expand([RADIO]);
      const group = find('[role="radiogroup"]');
      const [mapping] = section.formMappings;

      expect(root.querySelectorAll(mapping.domSelector).length).toBe(2);
      expect(find(`[id="${group.getAttribute('aria-labelledby')}"]`).textContent).toContain('Talla');
      expect(group.getAttribute('aria-required')).toBe('true');
      expect(group.getAttribute('aria-describedby')!.split(' ').map((id) => find(`[id="${id}"]`).textContent)).toEqual(['La de siempre', '']);
      expect(group.classList).toContain('field-container');
      expect(Array.from(root.querySelectorAll('label'), (label) => [label.textContent, label.querySelector('input')!.value])).toEqual([['S', 'S'], ['Mediana', '2']]);
    });

    it('el nombre nativo cambia con la sección: dos secciones no comparten grupo', () => {
      const name = (id: string) => expand([RADIO], { id_DocumentHTMLCSS: id }).find<HTMLInputElement>('input').name;
      expect(name('a')).not.toBe(name('b'));
    });

    it('direction: row pone las opciones en línea', () => {
      expect(expand([RADIO]).find('.ux-options').classList).not.toContain('ux-row');
      expect(expand([{ ...RADIO, direction: 'row' }]).find('.ux-options').classList).toContain('ux-row');
    });
  });

  describe('file', () => {
    it('pasa las opciones a fileUploadConfig, con selectores que existen y el tamaño en bytes', () => {
      const headers = { 'X-Tienda': '1' };
      const { section, find } = expand([
        { type: 'file', name: 'foto', label: 'Foto', accept: 'image/*', multiple: true, maxSize: '1.5MB', uploadUrl: '/up', method: 'PUT', headers, resultPath: 'data.url' },
      ]);
      const { progressSelector, fileListSelector, clearSelector, ...config } = section.formMappings[0].fileUploadConfig;

      expect(config).toEqual({ accept: 'image/*', multiple: true, maxSize: 1.5 * 1024 * 1024, uploadUrl: '/up', method: 'PUT', headers, resultPath: 'data.url' });
      expect(find(progressSelector).getAttribute('aria-label')).toBe('Subiendo Foto');
      expect(find(fileListSelector).tagName).toBe('UL');
      expect(find<HTMLButtonElement>(clearSelector).hidden).toBeTrue();
    });

    it('sin subida no hay barra de avance', () => {
      const { section, find } = expand([{ type: 'file', name: 'foto' }]);
      expect(find('progress')).toBeNull();
      expect(section.formMappings[0].fileUploadConfig.progressSelector).toBeUndefined();
    });

    it('bytesOf entiende números y textos', () => {
      expect([10, '10', '10b', '2KB', '1 mb', '1GB', 'mucho', undefined].map(bytesOf)).toEqual([10, undefined, 10, 2048, 1024 ** 2, 1024 ** 3, undefined, undefined]);
    });
  });

  it('steps genera el HTML del stepper, con sus botones y textos', () => {
    const { root, find } = expand([
      {
        type: 'steps',
        nextText: 'Seguir',
        children: [
          { type: 'step', title: 'Uno', id: 'uno', children: [{ type: 'input', name: 'a' }] },
          { type: 'step', title: 'Dos', children: [{ type: 'text', text: 'Fin' }] },
        ],
      },
    ]);
    const steps = Array.from(root.querySelectorAll<HTMLElement>('[data-dynamic-stepper] > [data-dynamic-step]'));

    expect(steps.map((step) => [step.dataset['dynamicStep'], step.dataset['stepTitle'], step.getAttribute('aria-label')])).toEqual([['uno', 'Uno', 'Uno'], ['', 'Dos', 'Dos']]);
    expect(find('[data-dynamic-stepper-nav]').getAttribute('aria-label')).toBe('Pasos');
    expect(Array.from(root.querySelectorAll('button'), (button) => [button.textContent, button.type, button.dataset['dynamicAction'], button.dataset['showOnStep']])).toEqual([
      ['Atrás', 'button', 'previous_step', 'not-first'],
      ['Seguir', 'button', 'next_step', 'not-last'],
      ['Enviar', 'submit', 'submit_form', 'last'],
    ]);
  });

  it('steps sin ningún paso todavía no pinta botones', () => {
    expect(expand([{ type: 'steps', children: [] }]).find('button, ol')).toBeNull();
  });

  describe('table', () => {
    const rows = [
      { id: 7, nombre: 'Café', precio: 1234.5, dueno: { nombre: 'Ana' } },
      { id: 8, nombre: '<img src=x>', precio: null, dueno: null },
    ];
    const TABLE = {
      type: 'table',
      caption: 'Productos',
      locale: 'es-MX',
      columns: [
        { key: 'nombre', label: 'Nombre' },
        { key: 'precio', label: 'Precio', format: 'money', currency: 'MXN' },
        { key: 'dueno.nombre', label: 'Dueño', align: 'center' },
      ],
      rows,
    };
    const texts = (root: HTMLElement) => Array.from(root.querySelectorAll('tbody tr'), (row) => Array.from(row.children, (cell) => cell.textContent));

    it('escribe los datos con formato y sin interpretarlos como HTML', () => {
      const { root, find } = expand([TABLE]);
      expect(texts(root)).toEqual([['Café', '$1,234.50', 'Ana'], ['<img src=x>', '', '']]);
      expect(root.querySelector('img')).toBeNull();
      expect(Array.from(root.querySelectorAll('thead th'), (th) => th.className.split(' ')[0])).toEqual(['ux-left', 'ux-right', 'ux-center']);
      expect(root.querySelectorAll('tbody th[scope="row"]').length).toBe(2);

      const scroll = find('.ux-table-scroll');
      expect(scroll.tabIndex).toBe(0);
      expect(find(`[id="${scroll.getAttribute('aria-labelledby')}"]`).textContent).toBe('Productos');
    });

    it('sin filas lo dice, ocupando todas las columnas', () => {
      const { root, find } = expand([{ ...TABLE, rows: [], empty: 'Nada por aquí', actions: [{ text: 'Ver', action: 'ver' }] }]);
      expect(texts(root)).toEqual([['Nada por aquí']]);
      expect(find('td').getAttribute('colspan')).toBe('4');
      expect(texts(expand([{ ...TABLE, rows: undefined }]).root)).toEqual([['No hay datos.']]);
    });

    it('cada fila tiene sus acciones, con sus datos y un nombre que las distingue', () => {
      const { root } = expand([
        { ...TABLE, actions: [{ text: 'Quitar', action: 'quitar' }, { text: 'Ver', action: 'ver', params: { codigo: 'id', dueno: 'dueno.nombre' } }] },
      ]);
      const [remove, view] = Array.from(root.querySelectorAll('button'));
      expect([remove.dataset['dynamicAction'], remove.dataset['id'], remove.getAttribute('aria-label')]).toEqual(['quitar', '7', 'Quitar Café']);
      expect([view.dataset['dynamicAction'], view.dataset['codigo'], view.dataset['dueno'], view.dataset['id']]).toEqual(['ver', '7', 'Ana', undefined]);
    });

    it('una columna puede traer sus celdas hechas de componentes', () => {
      const { root, find } = expand([
        { ...TABLE, columns: [{ key: 'nombre', label: 'Nombre' }, { label: 'Cantidad', cells: [[{ type: 'input', name: 'cantidad' }], []] }] },
      ]);
      expect(find('td input').getAttribute('name')).toBe('cantidad');
      expect(root.querySelectorAll('td').length).toBe(2);
    });
  });
});
