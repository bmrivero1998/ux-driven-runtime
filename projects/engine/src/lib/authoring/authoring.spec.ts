import { FormControl } from '@uxdriven/core';
import { button, column, component, css, file, html, input, radio, row, section, step, steps, table, text } from './authoring';
import { screen } from './screen';
import { registerAction, registerValidator, use } from '../extensions/registry';
import { expandComponents } from '../components/expand-components';
import { resolveValidator } from '../forms/validation/validators.helper';
import { validateSchema } from '../schema/validate-schema';
import { reactive } from '../reactive/reactive';
import { UIComponent } from '../models/component.model';

const errors: string[] = [];
function paint(...components: UIComponent[]) {
  errors.length = 0;
  const result = expandComponents({ id_DocumentHTMLCSS: 's', cssComponent: '.s{}', components }, (e) => errors.push(e)) as any;
  const root = document.createElement('div');
  root.innerHTML = result.htmlComponent;
  return { result, root, find: (selector: string) => root.querySelector(selector) as HTMLElement };
}
const issuesOf = (...components: unknown[]) =>
  validateSchema([{ id_DocumentHTMLCSS: 's', renderType: 'static', components }]).map((i) => `${i.path} ${i.code}`);

/** Lo mismo que se enviaría desde un servidor. */
const json = <T>(value: T): T => JSON.parse(JSON.stringify(value));

describe('pantallas en JavaScript', () => {
  it('un verdadero o falso se escribe en los atributos `aria` que lo admiten; en lo demás se omite', () => {
    expect(html`<button aria-expanded="${false}" aria-pressed="${true}" aria-label="${false}" class="${false}">${true}</button>`.html).toBe(
      '<button aria-expanded="false" aria-pressed="true" aria-label="" class=""></button>',
    );
  });

  it('section produce JSON plano, con las opciones primero y opcionales', () => {
    const made = section('s', { css: css`a { color: ${'red'}; }`, values: { a: 1 } }, input('a', { required: true }), row('hola', false, null, [button('Ok')]));
    expect(json(made) as unknown).toEqual({
      id_DocumentHTMLCSS: 's',
      renderType: 'dynamic',
      cssComponent: 'a { color: red; }',
      formInitialData: { a: 1 },
      components: [
        { type: 'input', name: 'a', required: true },
        { type: 'container', direction: 'row', children: [{ type: 'text', as: 'span', text: 'hola' }, { type: 'button', text: 'Ok' }] },
      ],
    });
    expect(section('s', text('x')).components!.length).toBe(1);
    expect(column({ class: 'c' }, 'a').class).toBe('c');
  });

  it('html escapa los valores, también en atributos, e inserta plantillas y componentes en su sitio', () => {
    const evil = `'"><img src=x onerror=alert(1)>`;
    const { root, find } = paint(
      html`<div title='${evil}'>${evil}<ul>${[1, 2].map((n) => html`<li>${n}</li>`)}</ul><div id="p">${html`<b>${input('a')}</b>`}</div>${false}${null}</div>`,
    );
    expect(root.querySelector('img')).toBeNull();
    expect(find('div').title).toBe(evil);
    expect(root.querySelectorAll('li').length).toBe(2);
    expect(find('#p b input').getAttribute('name')).toBe('a');
  });

  it('un dato con forma de componente se muestra como texto, salvo que se pida con column', () => {
    const warn = spyOn(console, 'warn');
    const fromApi = JSON.parse('{"type":"html","html":"<form><b>crudo</b></form>"}');
    const { root } = paint(
      html`<p>${fromApi}${[JSON.parse('{"type":"button","text":"Ver","action":"borrar"}')]}</p>`,
      table({ columns: [{ label: 'Nota', cell: (fila) => fila.nota }], rows: [{ nota: fromApi }] }),
    );
    expect(root.querySelectorAll('form, b, button').length).toBe(0);
    expect(warn).toHaveBeenCalledTimes(3);
    expect(warn.calls.first().args[0]).toContain('column(dato)');

    expect(paint(html`<p>${column(fromApi)}</p>`).find('b').textContent).toBe('crudo');
  });

  it('una copia de un componente, o uno guardado en los datos de la pantalla, sigue siendo un componente', () => {
    const campo = input('a');
    const data = reactive({ aviso: html`<b>ok</b>` });
    const { find, root } = paint(html`<p>${{ ...campo, value: 'x' }}${data.aviso}</p>`);
    expect(root.querySelector('input')).not.toBeNull();
    expect(find('b').textContent).toBe('ok');
  });

  it('un componente propio puede colocar uno a uno los hijos que vienen en un JSON', () => {
    component('t-lista', { template: ({ children }) => html`<ul>${children.map((child) => html`<li>${child}</li>`)}</ul>` });
    const { find } = paint({ type: 't-lista', children: [{ type: 'button', text: 'Ok' }] });
    expect(find('li button').textContent).toBe('Ok');
  });

  it('un valor no puede hacerse pasar por el hueco de un componente', () => {
    const { root, find } = paint(html`<p title="${'<!--ux-slot-->'}">${'<!--ux-slot-->'}</p><i>${input('a')}</i>`);
    expect(find('i input')).not.toBeNull();
    expect(root.querySelectorAll('input').length).toBe(1);
  });

  it('steps y step aceptan opciones y contenido, como los demás contenedores', () => {
    const made = steps({ submitText: 'Pagar' }, step('Datos', radio('talla', { options: ['S'] })), step('Foto', { id: 'foto' }, file('foto'), 'Hola'));
    expect(json(made)).toEqual({
      type: 'steps',
      submitText: 'Pagar',
      children: [
        { type: 'step', title: 'Datos', children: [{ type: 'radio', name: 'talla', options: ['S'] }] },
        { type: 'step', title: 'Foto', id: 'foto', children: [{ type: 'file', name: 'foto' }, { type: 'text', as: 'span', text: 'Hola' }] },
      ],
    });
  });

  it('table resuelve las celdas escritas con una función: el resultado es JSON', () => {
    const made = table({
      columns: [
        { key: 'nombre', label: 'Nombre' },
        { label: 'Total', align: 'right', cell: ({ precio, cantidad }) => html`<b>${precio * cantidad}</b>` },
      ],
      rows: [{ nombre: 'Café', precio: 5, cantidad: 2 }, { nombre: '<i>Té</i>', precio: 1, cantidad: 1 }],
    });
    const { root } = paint(json(made));
    expect(Array.from(root.querySelectorAll('tbody tr'), (tr) => Array.from(tr.children, (cell) => cell.innerHTML))).toEqual([
      ['Café', '<b>10</b>'],
      ['&lt;i&gt;Té&lt;/i&gt;', '<b>1</b>'],
    ]);
    expect(issuesOf(made)).toEqual([]);
    expect(table({ columns: [{ label: 'x', cell: () => 'x' }], rows: undefined as any }).columns[0].cells).toEqual([]);
  });
});

describe('extensiones', () => {
  it('exige un guion en el nombre, para no chocar con los del motor', () => {
    const template = () => null;
    for (const name of ['tarjeta', 'Mi-Tarjeta', '-x', '']) expect(() => component(name as any, { template })).toThrowError(/guion/);
    expect(() => registerValidator('rfc', () => true)).toThrowError(/guion/);
    expect(() => component('x-y', {} as any)).toThrowError(/template/);
    expect(() => registerAction('submit_form', () => null)).toThrowError(/formSubmit/);
  });

  it('un componente recibe props con sus valores por defecto e hijos, y aporta su CSS una sola vez', () => {
    const card = component('t-card', {
      props: { titulo: 'string', nivel: { type: 'number', default: 3 } },
      css: '.t{}',
      template: ({ titulo, nivel, children }) => html`<section data-nivel="${nivel}"><h3>${titulo}</h3>${children}</section>`,
    });
    const { result, root } = paint(card({ titulo: '<b>' }, input('a')), { type: 't-card', titulo: 'x', nivel: 5 });
    const [first, second] = Array.from(root.querySelectorAll('section'));
    expect(first.querySelector('h3')!.textContent).toBe('<b>');
    expect(first.querySelector('input')).not.toBeNull();
    expect([first.dataset['nivel'], second.dataset['nivel']]).toEqual(['3', '5']);
    expect(result.cssComponent).toBe('.t{}\n.s{}');
    expect(result.formMappings.length).toBe(1);
  });

  it('con field, el motor conecta el control y pone etiqueta, error y reglas', () => {
    component('t-range', { field: true, template: () => html`<input type="range" max="9">` });
    const { result, find } = paint({ type: 't-range', name: 'nivel', label: 'Nivel', required: true, value: 4, showIf: 'true' });
    const [mapping] = result.formMappings;
    const control = find(mapping.domSelector) as HTMLInputElement;
    expect([control.type, control.name, control.id]).toEqual(['range', 'nivel', 's-nivel']);
    expect((find('label') as HTMLLabelElement).htmlFor).toBe(control.id);
    expect(find(mapping.errorDisplaySelector)).not.toBeNull();
    expect([mapping.defaultValue, mapping.showIf, mapping.validatorConfig[0].type]).toEqual([4, 'true', 'required']);
  });

  it('un fallo en una plantilla o un componente que se incluye a sí mismo no rompe lo demás', () => {
    component('t-falla', { template: () => { throw new Error('ups'); } });
    component('t-bucle', { template: () => ({ type: 't-bucle' }) });
    const { find } = paint({ type: 't-falla' }, { type: 't-bucle' }, text('sigo'));
    expect(find('.ux-text').textContent).toBe('sigo');
    expect(errors.length).toBe(2);
    expect(errors[0]).toContain('ups');
    expect(issuesOf({ type: 't-falla' })).toEqual(['[0].components template-error']);
  });

  it('un botón lleva sus datos en data-*, sin poder pisar otros atributos', () => {
    const { find } = paint(button('x', { action: 'comprar', params: { idProducto: 5, 'x onclick': 'a', dynamicAction: 'otra' } }));
    const el = find('button');
    expect(el.dataset['idProducto']).toBe('5');
    expect(el.dataset['dynamicAction']).toBe('comprar');
    expect(el.hasAttribute('onclick')).toBeFalse();
  });

  it('un validador propio puede dar el motivo; vacío no se evalúa y si falla no deja pasar', () => {
    registerValidator('t-par', (value, option) => value % 2 === 0 || (option ? `Falta ${option}` : false));
    registerValidator('t-roto', () => { throw new Error('ups'); });
    const run = (type: string, option: unknown, value: unknown) => resolveValidator(type, option)!(new FormControl(value));
    expect(run('t-par', 1, 2)).toBeNull();
    expect(run('t-par', 'uno', 3)).toEqual({ 't-par': 'Falta uno' });
    expect(run('t-par', undefined, 3)).toEqual({ 't-par': true });
    expect(run('t-par', 1, '')).toBeNull();
    spyOn(console, 'error');
    expect(run('t-roto', 1, 'a')).toEqual({ 't-roto': true });
  });

  it('validateSchema comprueba props, validadores e hijos de lo registrado', () => {
    component('t-props', { props: { n: { type: 'number', required: true } }, template: () => null });
    registerValidator('t-valido', () => true);
    expect(issuesOf({ type: 't-props', n: 1, children: [{ type: 'input', name: 'a', validators: ['t-valido', { type: 'min', value: 2 }] }] })).toEqual([]);
    expect(
      issuesOf({ type: 't-nada' }, { type: 't-props', otra: 1, children: [{ type: 'mapa' }] }, { type: 'input', name: 'b', validators: ['t-nada', { type: 'min' }] }),
    ).toEqual([
      '[0].components[0].type invalid-value',
      '[0].components[1].n missing-field',
      '[0].components[1].otra unknown-field',
      '[0].components[1].children[0].type invalid-value',
      '[0].components[2].validators[0].type invalid-value',
      '[0].components[2].validators[1].value missing-field',
    ]);
  });

  describe('un dato con forma de componente se ve como texto', () => {
    const data: any = JSON.parse('{"type":"html","html":"<button>x</button>"}');
    const card = component('t-dato', { template: ({ children }) => html`<i>${children}</i>` });
    const paint = (template: any) => {
      const root = document.createElement('div');
      // Como en la app: la sección pasa por JSON.
      root.innerHTML = expandComponents(JSON.parse(JSON.stringify(screen({ template }))) as any).htmlComponent!;
      return root;
    };
    beforeEach(() => spyOn(console, 'warn'));

    it('devuelto por la plantilla, en una lista o como contenido de un componente', () => {
      const templates = [() => data, () => [html`<h1>a</h1>`, data], () => card({ children: [data] }), () => card({ children: data }), () => card({}, data), () => card({}, [[data]])];
      for (const template of templates) {
        const root = paint(template);
        expect([root.querySelector('button'), root.textContent!.includes('[object Object]')]).withContext(String(template)).toEqual([null, true]);
      }
    });

    it('devuelto tal cual por la plantilla de un componente que lo recibe como propiedad', () => {
      const raw = component('t-dato-tal-cual', { template: ({ dato }: any) => dato });
      const deep = component('t-dato-dentro', { template: ({ fila }: any) => [html`<h1>a</h1>`, fila.celdas] });
      const own = component('t-propio', { template: ({ texto }: any) => ({ type: 'button', label: texto, action: 'ver' }) as any });
      expect(paint(() => raw({ dato: data })).querySelector('button')).toBeNull();
      expect(paint(() => deep({ fila: { celdas: [data] } })).querySelector('button')).toBeNull();
      expect(paint(() => own({ texto: 'x' })).querySelector('button')).not.toBeNull();
    });

    it('lo creado con las funciones, `column(dato)` y un JSON con `children` se insertan', () => {
      const own = html`<button>x</button>`;
      const templates = [() => own, () => [own], () => card({ children: [own] }), () => card({}, own), () => column(data), () => card({}, column(data))];
      for (const template of templates) expect(paint(template).querySelector('button')).withContext(String(template)).not.toBeNull();
      const { htmlComponent } = expandComponents({ id_DocumentHTMLCSS: 's', components: [{ type: 't-dato', children: [data] }] } as any);
      expect(htmlComponent).toContain('<i><button>');
    });
  });

  describe('componentes de una librería', () => {
    const block = (name: string, extra: object = {}) =>
      component(name as 't-x', {
        json: false,
        props: { size: { type: 'string', values: ['small', 'large'], default: 'small' }, icon: 'icon', footer: 'content', on: 'boolean' },
        css: ['.comun { color: red; }', `.${name} { color: blue; }`],
        template: ({ size, icon, footer = [], on, children }: any) => html`<b class="${size}" data-on="${on}">${icon && icon.body}</b><i>${children}</i><u>${footer}</u>`,
        ...extra,
      });
    const problems = (components: unknown[]): string[] => validateSchema([{ id_DocumentHTMLCSS: 's', renderType: 'dynamic', components }]).map(({ path, message }) => `${path}: ${message}`);

    it('desde código se usa sin más; un JSON lo puede nombrar después de `use`', () => {
      const own = block('t-libreria');
      expect(paint(own({ size: 'large' })).find('b').className).toBe('large');
      const json: any = { type: 't-libreria' };
      expect(paint(json).root.querySelector('b')).toBeNull();
      expect(problems([json])[0]).toContain('no está registrado');
      expect(problems([own()])).toEqual([]);
      use(own);
      expect(paint(json).find('b').className).toBe('small');
      expect(problems([json])).toEqual([]);
      // Lo que lo permite en código es una función: en un JSON no puede venir.
      expect(paint(JSON.parse('{"type":"t-otra-libreria","~definition":"x"}')).root.querySelector('b')).toBeNull();
    });

    it('explica cómo permitir uno de @uxdriven/ui, y un icono', () => {
      expect(problems([{ type: 'ui-date-picker' }])[0]).toContain("UXDriven.use(DatePicker), con import { DatePicker } from '@uxdriven/ui'");
      const own = block('t-con-icono');
      expect(problems([own({ icon: 'mi-dibujo' })])[0]).toContain("UXDriven.use(MiDibujoIcon), con import { MiDibujoIcon } from '@uxdriven/ui/icons'");
      expect(paint(own({ icon: 'mi-dibujo' })).find('b').textContent).toBe('');
      use({ name: 'mi-dibujo', body: 'dibujo' });
      expect(problems([own({ icon: 'mi-dibujo' }), own({ icon: { name: 'x', body: 'y' } }), own({ icon: false })])).toEqual([]);
      expect(paint(own({ icon: 'mi-dibujo' })).find('b').textContent).toBe('dibujo');
      expect(() => use('ui-button' as any)).toThrowError(/UXDriven.use/);
    });

    it('un valor que no está en `values` se avisa con los que valen, y se usa el de siempre', () => {
      const own = block('t-valores');
      expect(problems([own({ size: 'grande' })])).toEqual(['[0].components[0].size: Valor no permitido "grande". Opciones: small, large.']);
      expect(paint(own({ size: 'grande' })).find('b').className).toBe('small');
    });

    it('el CSS que comparten dos va una vez', () => {
      const section = expandComponents({ id_DocumentHTMLCSS: 's', components: [block('t-uno')(), block('t-dos')()] } as any);
      expect(section.cssComponent!.match(/comun|t-uno|t-dos/g)).toEqual(['comun', 't-uno', 't-dos']);
    });

    it('al describir una pantalla, en `children` y en una lista propia van componentes escritos tal cual', async () => {
      const warn = spyOn(console, 'warn');
      const own = block('t-lleno');
      const text = { type: 'text', text: '{{ dato }}' };
      const list = () => [own({ children: [text, 'suelto'], footer: [text], on: '{{ si }}' })];
      const painted = (components: unknown) => paint(...json(screen({ data: { dato: 'Hola', si: true }, components } as any)).components!).root;
      use(own);
      for (const components of [list(), JSON.parse(JSON.stringify([{ type: 't-lleno', children: [text], footer: [text], on: '{{ si }}' }]))]) {
        const root = painted(components);
        expect([root.querySelector('i p')!.textContent, root.querySelector('u p')!.textContent, root.querySelector('b')!.dataset['on']]).toEqual(['Hola', 'Hola', 'true']);
      }
      expect(painted(() => [own({ children: [{ type: 'button', text: 'Ok' }] })]).querySelector('i button')!.textContent).toBe('Ok');
      await Promise.resolve();
      expect(warn).not.toHaveBeenCalled();
    });

    it('`items`: objetos con su icono y sus componentes, desde código y desde un JSON', async () => {
      const warn = spyOn(console, 'warn');
      const own = component('t-partes', {
        json: false,
        props: { items: 'items' },
        template: ({ items = [] }: any) => html`${items.map(({ title, icon, on, children }: any) => html`<section title="${title}" data-on="${on}"><b>${icon?.body}</b>${children}</section>`)}`,
      });
      const text = { type: 'text', text: '{{ dato }}' };
      const items = [{ title: '{{ dato }}', on: '{{ si }}', icon: 'mi-punto', children: [text] }, false, [{ title: 'dos', children: 'suelto' }]];
      const seen = (components: unknown) => {
        const { root } = paint(...json(screen({ data: { dato: 'Hola', si: true }, components } as any)).components!);
        return Array.from(root.querySelectorAll('section'), (part) => [part.title, part.dataset['on'], part.textContent]);
      };
      use(own, { name: 'mi-punto', body: '.' });
      const all = [['Hola', 'true', '.Hola'], ['dos', undefined, 'suelto']];
      expect(seen([own({ items })])).toEqual(all as any);
      expect(seen(JSON.parse(JSON.stringify([{ type: 't-partes', items: [items[0]] }])))).toEqual([all[0]] as any);
      await Promise.resolve();
      expect(warn).not.toHaveBeenCalled();
      expect(problems([{ type: 't-partes', items: [{ icon: 'otro-punto', children: [{ type: 'nada' }] }, 'x'] }]).map((problem) => problem.split(':')[0])).toEqual([
        '[0].components[0].items[0].icon', '[0].components[0].items[0].children[0].type', '[0].components[0].items[1]',
      ]);
      // En una plantilla, un dato con forma de componente sigue siendo un texto.
      const { root } = paint(html`${own({ items: [{ title: 'x', children: [JSON.parse('{"type":"html","html":"<button>x</button>"}')] }] })}`);
      expect([root.querySelector('button'), root.textContent!.includes('[object Object]')]).toEqual([null, true]);
    });

    it('en una plantilla, un dato en `children` o en una lista propia se ve como texto, y se avisa', async () => {
      const warn = spyOn(console, 'warn');
      const own = block('t-datos');
      const data: any = JSON.parse('{"type":"html","html":"<button>x</button>"}');
      const { root } = paint(html`${own({ children: [data], footer: data })}`);
      expect(root.querySelector('button')).toBeNull();
      expect(root.textContent).toContain('[object Object]');
      await Promise.resolve();
      expect(warn).toHaveBeenCalled();
    });

    it('`disabled` en un campo propio lo desactiva', () => {
      const own = component('t-apagado', { field: true, template: () => html`<input type="checkbox">` });
      expect(expandComponents({ id_DocumentHTMLCSS: 's', components: [own({ name: 'a', disabled: true })] } as any).formMappings![0].alwaysDisabled).toBeTrue();
    });
  });
});
