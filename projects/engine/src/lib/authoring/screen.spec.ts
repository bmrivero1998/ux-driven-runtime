import { screen } from './screen';
import { expandComponents } from '../components/expand-components';
import { validateSchema } from '../schema/validate-schema';
import { html } from './authoring';

function paint(module: any, data?: any) {
  const errors: string[] = [];
  const section = screen(module, data, (message) => errors.push(message));
  const root = document.createElement('div');
  root.innerHTML = expandComponents(section).htmlComponent!;
  return { section, root, errors };
}

describe('screen (archivo de pantalla)', () => {
  it('sustituye datos y rutas, escapados también en atributos', () => {
    const { root, errors } = paint({
      data: { a: '<b>"x"</b>', user: { name: 'Ana' }, cero: 0 },
      template: `<p title="{{ a }}">{{a}}</p><i>{{ user.name }} {{ cero }}</i>`,
    });
    expect(root.querySelector('b')).toBeNull();
    expect(root.querySelector('p')!.title).toBe('<b>"x"</b>');
    expect(root.querySelector('p')!.textContent).toBe('<b>"x"</b>');
    expect(root.querySelector('i')!.textContent).toBe('Ana 0');
    expect(errors).toEqual([]);
  });

  it('un dato que aún es null se deja vacío, sin avisar; un nombre mal escrito sí avisa', () => {
    const { root, errors } = paint({ data: { user: null }, template: '<p>{{ user.nombre }}{{ usuario.nombre }}</p>' });
    expect(root.textContent).toBe('');
    expect(errors.length).toBe(1);
    expect(errors[0]).toContain('usuario.nombre');
  });

  it('un dato con llaves no se vuelve a interpretar', () => {
    expect(paint({ data: { a: '{{ b }}', b: 'no' }, template: '<p>{{ a }}</p>' }).root.textContent).toBe('{{ b }}');
  });

  it('coloca los fields por su nombre y el resultado es JSON válido', () => {
    const { section, root } = paint({
      id: 'alta',
      styles: '.a{}',
      fields: { correo: { inputType: 'email', required: true }, pais: { type: 'select', options: ['MX'] } },
      template: '<div>{{ fields.correo }}<hr>{{ fields.pais }}</div>',
    });
    expect(section.id_DocumentHTMLCSS).toBe('alta');
    expect(section.cssComponent).toBe('.a{}');
    expect(root.querySelector('div input[type=email]')).not.toBeNull();
    expect((root.querySelector('hr')!.nextElementSibling as HTMLElement).querySelector('select')!.name).toBe('pais');
    expect(validateSchema(JSON.parse(JSON.stringify([section])))).toEqual([]);
  });

  it('informa de lo que no existe o no es un nombre, sin alcanzar propiedades heredadas', () => {
    const { root, errors } = paint({ data: { a: {} }, template: '<p>{{ nada }}{{ a.constructor.name }}{{ 1 + 1 }}{{ }}</p>' });
    expect(root.textContent).toBe('');
    expect(errors.length).toBe(4);
  });

  it('template puede ser una función, y data se puede sustituir', () => {
    const module = { data: { xs: [1] }, template: ({ xs }: any) => html`<ul>${xs.map((x: number) => html`<li>${x}</li>`)}</ul>` };
    expect(paint(module).root.querySelectorAll('li').length).toBe(1);
    expect(paint(module, { xs: [1, 2] }).root.querySelectorAll('li').length).toBe(2);
    expect(() => screen({} as any)).toThrowError(/template/);
  });

  describe('fields: los tipos de un <input> y pattern como RegExp', () => {
    const sectionOf = (fields: any) => expandComponents({ ...screen({ fields, template: ({ fields }) => Object.values(fields) as any }) });

    it('equivalen a inputType, multiline y un pattern de texto', () => {
      const long = { correo: { label: 'Correo', inputType: 'email' }, edad: { inputType: 'number', min: 3 }, nota: { multiline: true, rows: 2 }, cp: { inputType: 'text', pattern: '^\\d{5}$' }, libre: {} };
      const short = { correo: { label: 'Correo', type: 'email' }, edad: { type: 'number', min: 3 }, nota: { type: 'textarea', rows: 2 }, cp: { type: 'text', pattern: /^\d{5}$/ }, libre: { type: 'input' } };
      expect(sectionOf(short)).toEqual(sectionOf(long));
      for (const type of ['email', 'number', 'password', 'tel', 'url', 'date', 'time', 'search', 'datetime-local']) {
        expect(sectionOf({ a: { type } }).htmlComponent).withContext(type).toContain(`type="${type}"`);
      }
    });

    it('avisa de un tipo que no existe y de las letras de una expresión regular', () => {
      const warn = spyOn(console, 'warn');
      for (let i = 0; i < 2; i++) sectionOf({ t_mal: { type: 'emial' }, t_exp: { pattern: /a/i }, t_ok: { pattern: /a/g }, t_sel: { type: 'select', options: [] } });
      expect(warn.calls.allArgs().map(([message]) => message)).toEqual([jasmine.stringMatching(/"t_mal".*"emial".*email/), jasmine.stringMatching(/"t_exp" usa \/a\/i/)]);
    });
  });
});
