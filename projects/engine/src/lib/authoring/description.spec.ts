import { UIComponent } from '../models/component.model';
import { isPlain } from '../util/is-plain';
import { screen, screenTitle } from './screen';
import { describedScreen } from './description';
import { button, html, input, table, text } from './authoring';
import { expandComponents } from '../components/expand-components';
import { validateSchema } from '../schema/validate-schema';
import { reactive } from '../reactive/reactive';

function paint(module: any, data?: any) {
  const errors: string[] = [];
  const section = screen(module, data, (message) => errors.push(message));
  const root = document.createElement('div');
  root.innerHTML = expandComponents(section).htmlComponent!;
  return { section, root, errors, issues: validateSchema([section]).map(({ path, message }) => `${path} ${message}`) };
}

describe('components en un archivo de pantalla', () => {
  it('una lista fija, con sus datos escapados en los textos', () => {
    const { root, errors, issues } = paint({
      data: { nombre: '<b>Ana</b>', cliente: { ciudad: 'Oaxaca' }, activo: true, otro: '{{ nombre }}', nada: null },
      components: [
        { type: 'text', as: 'h1', text: 'Hola, {{ nombre }} de {{cliente.ciudad}}' },
        { type: 'text', text: '{{ otro }}' },
        { type: 'text', text: '{{ nada }}' },
        { type: 'container', children: [{ type: 'input', name: 'ciudad', label: 'Ciudad de {{ nombre }}', value: '{{ cliente.ciudad }}' }] },
        { type: 'checkbox', name: 'activo', value: '{{ activo }}' },
        { type: 'button', text: 'Ver', action: 'ver', params: { ciudad: '{{ cliente.ciudad }}' } },
      ],
    });
    expect(errors).toEqual([]);
    expect(issues).toEqual([]);
    expect(root.querySelector('b')).toBeNull();
    expect([...root.querySelectorAll('.ux-text')].map((element) => element.textContent)).toEqual(['Hola, <b>Ana</b> de Oaxaca', '{{ nombre }}', '']);
    expect(root.querySelector('label')!.textContent).toBe('Ciudad de <b>Ana</b>');
    expect(root.querySelector('button')!.dataset['ciudad']).toBe('Oaxaca');
  });

  it('los datos llegan enteros a las listas y a las casillas', () => {
    const module = {
      components: [
        { type: 'table', columns: [{ key: 'nombre', label: 'Nombre' }], rows: '{{ filas }}' },
        { type: 'select', name: 'pais', options: '{{ paises }}' },
        { type: 'checkbox', name: 'si', value: '{{ si }}' },
      ],
    };
    const full = paint(module, { filas: [{ id: 1, nombre: 'Uno {{ si }}' }], paises: ['México'], si: true });
    expect(full.root.querySelector('tbody')!.textContent).toBe('Uno {{ si }}');
    expect(full.root.querySelectorAll('option').length).toBe(2);
    expect((full.section.components![2] as any).value).toBe(true);
    const empty = paint(module, { filas: null, paises: null, si: false });
    expect([full.issues, empty.issues, empty.errors]).toEqual([[], [], []]);
    expect(empty.root.querySelector('tbody')!.textContent).toBe('No hay datos.');
  });

  it('en un componente html los datos se escapan, y cada hijo sigue en su hueco', () => {
    const { root } = paint({
      data: { a: '<i>x</i>"' },
      fields: { correo: { label: 'Correo' } },
      components: [{ type: 'html', html: '<p title="{{ a }}">{{ a }}</p>{{ fields.correo }}<div id="uno"><!--ux-slot--></div><s>{{ a }}</s><div id="dos"><!--ux-slot--></div>', children: [{ type: 'text', text: 'Uno' }, { type: 'text', text: 'Dos' }] }],
    });
    expect(root.querySelector('i')).toBeNull();
    expect(root.querySelector('p')!.title).toBe('<i>x</i>"');
    expect(root.querySelector('input')).not.toBeNull();
    expect([root.querySelector('#uno')!.textContent, root.querySelector('#dos')!.textContent]).toEqual(['Uno', 'Dos']);
  });

  it('una función: listas, condiciones y campos, a cualquier profundidad', () => {
    const module = {
      fields: { correo: { label: 'Correo', type: 'email' } },
      components: ({ tareas, fields }: any) => [
        tareas.length === 0 && { type: 'text', text: 'Nada' },
        { type: 'container', children: [tareas.map((t: any) => ({ type: 'text', text: t.texto })), null, 'suelto'] },
        { type: 'table', columns: [{ label: 'Texto', cell: (t: any) => [{ type: 'button', text: t.texto, action: 'ver' }] }], rows: tareas },
        fields.correo,
        [text('De función'), html`<hr>`, button('Enviar'), table({ columns: [{ label: 'A', cell: () => html`<em>a</em>` }], rows: [{}] })],
      ],
    };
    const { root, issues } = paint(module, { tareas: [{ texto: 'Pan' }, { texto: '<b>Sal</b>' }] });
    expect(issues).toEqual([]);
    expect(root.querySelectorAll('.ux-container .ux-text').length).toBe(4);
    expect(root.querySelector('b')).toBeNull();
    expect(root.querySelectorAll('button').length).toBe(3);
    expect(root.querySelector('input[type=email]')).not.toBeNull();
    expect(root.querySelector('hr')).not.toBeNull();
    expect(root.querySelector('em')).not.toBeNull();
    expect(paint(module, { tareas: [] }).root.textContent).toContain('Nada');
  });

  it('un dato suelto con forma de componente se muestra como texto; dentro de un contenedor, se pinta', () => {
    const warn = spyOn(console, 'warn');
    const data = reactive({ nombre: { type: 'html', html: '<mark>x</mark>' }, bloques: [{ type: 'text', text: 'Bloque' }] });
    const { root } = paint({ components: ({ nombre, bloques }: any) => [nombre, { type: 'container', children: bloques }] }, { nombre: data.nombre, bloques: data.bloques });
    expect(root.querySelector('mark')).toBeNull();
    expect(root.textContent).toContain('Bloque');
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('lo mal escrito dice qué es', () => {
    expect(() => screen({ components: [], template: 'x' } as never)).toThrowError(/"components" y "template": deja solo uno/);
    expect(() => screen({ components: 'x' as never })).toThrowError(/"components" debe ser una lista/);
    expect(() => screen({} as never)).toThrowError(/exporta "components" .* o "template"/);
    const { issues } = paint({ components: [{ type: 'imput', name: 'a' }, { text: 'sin tipo' }, { type: 'text', texto: 'x', text: '' }] });
    expect(issues[0]).toMatch(/^\[0\]\.components\[0\]\.type Componente desconocido "imput".*text, input, select/);
    expect(issues[1]).toMatch(/^\[0\]\.components\[1\]\.type Falta el campo obligatorio "type"/);
    expect(issues[2]).toMatch(/^\[0\]\.components\[2\]\.texto Campo desconocido/);
    expect(paint({ components: [{ type: 'text', text: '{{ nada.aqui }}' }] }).errors[0]).toContain('"{{ nada.aqui }}" no existe');
    const warn = spyOn(console, 'warn');
    paint({ components: ({ zumo }: any) => [{ type: 'text', text: '{{ zumo }}' }, zumo] }, { zumo: '' });
    expect(warn.calls.allArgs().join()).toContain('"{{ zumo }}" solo vale si "components" es una lista');
  });

  it('una plantilla sigue siendo la misma: input() suelto y texto', () => {
    expect(paint({ template: () => [input('a'), 'b'] }).root.querySelector('input')).not.toBeNull();
  });
});

describe('una descripción', () => {
  it('solo se toma lo que un servidor puede mandar', () => {
    const warn = spyOn(console, 'warn');
    const described = describedScreen({ title: 'Hola', data: { a: 1 }, components: [], actions: { x: 1 }, auth: false, css: 'x', sections: null });
    expect(Object.keys(described)).toEqual(['title', 'data', 'components', 'template']);
    expect(warn.calls.mostRecent().args[0]).toContain('trae "actions", "auth", "css", que no se usa');
    expect(describedScreen([{ a: 1 }])).toEqual(jasmine.objectContaining({ components: undefined }));
  });

  it('dice qué está mal', () => {
    const wrong: Array<[unknown, RegExp]> = [
      [null, /es un objeto/], ['hola', /es un objeto/], [{ title: 'x' }, /no dice qué pintar: falta "components"/],
      [{ components: [], sections: [] }, /trae "components" y "sections": deja solo uno/], [{ template: 3 }, /"template" debe ser un texto/],
      [{ components: {} }, /"components" debe ser una lista/], [{ components: [], data: [1] }, /"data" debe ser un objeto/],
      [{ components: [], styles: 3 }, /"styles" debe ser un texto con CSS, o una lista de textos/], [{ components: [], styles: ['a{}', { b: 1 }] }, /"styles" debe ser/],
    ];
    for (const [answer, message] of wrong) expect(() => describedScreen(answer)).withContext(JSON.stringify(answer)).toThrowError(message);
  });

  it('validateSchema la revisa', () => {
    const list = (json: unknown) => validateSchema(json).map(({ path, severity }) => `${severity} ${path}`);
    const filas = { data: { filas: [{ a: 1 }] }, components: [{ type: 'table', columns: [{ key: 'a', label: 'A' }], rows: '{{ filas }}' }, { type: 'text', text: '{{ route.params.id }}' }] };
    expect(list({ title: 'x', sections: null, ...filas })).toEqual([]);
    expect(list({ template: '<p>{{ a }}</p>', data: { a: 1 } })).toEqual([]);
    expect(list({ components: [{ type: 'nada' }], auth: true })).toEqual(['warning auth', 'error components[0].type']);
    expect(list({ components: [{ type: 'text', text: '{{ x }}' }] })).toEqual(['error ']);
    expect(list({ sections: [{ id_DocumentHTMLCSS: 'a', renderType: 'nada', htmlComponent: '' }] })).toEqual(['error sections[0].renderType']);
    expect(list({ components: 3 })).toEqual(['error components']);
    expect([list({ components: [], styles: 'a{}' }), list({ components: [], styles: ['a{}', 'b{}'] }), list({ components: [], styles: null })]).toEqual([[], [], []]);
    expect([list({ components: [], styles: 3 }), list({ components: [], styles: ['a{}', 3] })]).toEqual([['error styles'], ['error styles']]);
    expect(list({ components: [], template: '' })).toEqual(['error ']);
    expect(list({ foo: 1 })).toEqual(['error ']);
  });
});

describe('styles en una descripción', () => {
  it('un texto o una lista van al CSS de la sección, como los de un archivo', () => {
    const cssOf = (styles: unknown) => screen(describedScreen({ components: [], styles })).cssComponent;
    expect(cssOf('.a{}')).toBe(screen({ components: [], styles: '.a{}' }).cssComponent!);
    expect([cssOf(['.a{}', '.b{}']), cssOf(null), cssOf([])]).toEqual(['.a{}\n.b{}', undefined, undefined]);
  });

  it('con sections avisa de que no se usan', () => {
    const warn = spyOn(console, 'warn');
    expect('styles' in describedScreen({ sections: [], styles: '.a{}' })).toBeTrue();
    expect(warn.calls.mostRecent().args[0]).toContain('"styles" con "sections"');
  });
});

describe('\\{{ en una descripción', () => {
  const textOf = (components: unknown[], data = {}) => paint({ components }, data);

  it('es un {{ tal cual, en cualquier texto', () => {
    const warn = spyOn(console, 'warn');
    const { root, errors, issues } = textOf([
      { type: 'text', text: '\\{{ nombre }}' },
      { type: 'text', text: '\\{{ nombre }} es {{ nombre }}, y \\{{{ nombre }}}' },
      { type: 'text', text: 'a\\b \\ { \\{ x \\\\{{ y' },
      { type: 'html', html: '<i title="\\{{ nombre }}">\\{{ nombre }} {{ nombre }}</i>' },
      { type: 'input', name: 'x', label: '\\{{ nombre }}', placeholder: '\\{{ nombre }}' },
    ], { nombre: 'Ana' });
    expect([errors, issues]).toEqual([[], []]);
    expect([...root.querySelectorAll('.ux-text')].map((element) => element.textContent)).toEqual(['{{ nombre }}', '{{ nombre }} es Ana, y {{{ nombre }}}', 'a\\b \\ { \\{ x \\{{ y']);
    expect([root.querySelector('i')!.title, root.querySelector('i')!.textContent]).toEqual(['{{ nombre }}', '{{ nombre }} Ana']);
    expect([root.querySelector('label')!.textContent, root.querySelector('input')!.placeholder]).toEqual(['{{ nombre }}', '{{ nombre }}']);
    expect(warn).not.toHaveBeenCalled();
  });

  it('también en el título y en template', () => {
    expect(screenTitle({ title: '\\{{ a }} {{ a }}', template: '' }, { a: 1 })).toBe('{{ a }} 1');
    expect(paint({ template: '<p>\\{{ a }} {{ a }}</p>' }, { a: 1 }).root.querySelector('p')!.textContent).toBe('{{ a }} 1');
  });

  it('un dato con {{ o \\{{ no se evalúa ni cambia', () => {
    const data = { malo: '{{ secreto }} \\{{ x }}', secreto: 'TOKEN' };
    const { root, errors } = textOf([
      { type: 'text', text: '{{ malo }}' }, { type: 'text', text: '\\{{ {{ malo }} }}' }, { type: 'html', html: '<i title="{{ malo }}">{{ malo }}</i>' },
      { type: 'container', children: '{{ hijos }}' },
    ], { ...data, hijos: [{ type: 'text', text: '{{ secreto }}' }] });
    expect(errors).toEqual([]);
    expect(root.innerHTML).not.toContain('TOKEN');
    expect([...root.querySelectorAll('.ux-text')].map((element) => element.textContent)).toEqual([data.malo, `{{ ${data.malo} }}`, '{{ secreto }}']);
    expect([root.querySelector('i')!.title, root.querySelector('i')!.textContent]).toEqual([data.malo, data.malo]);
    expect(screenTitle({ title: '{{ malo }}', template: '' }, data)).toBe(data.malo);
  });
});

describe('objetos de otra ventana', () => {
  let frame: HTMLIFrameElement;
  let other: any;
  beforeEach(() => {
    frame = document.body.appendChild(document.createElement('iframe'));
    other = frame.contentWindow;
  });
  afterEach(() => frame.remove());

  it('una descripción creada en un iframe se rellena igual', () => {
    const answer = other.JSON.parse('{"data":{"n":"Ana"},"styles":[".a{}"],"components":[{"type":"container","children":[{"type":"text","text":"Hola, {{ n }}"}]},{"type":"piece","name":"mapa","options":{"zona":"{{ n }}"}}]}');
    expect(answer instanceof Object).toBeFalse();
    const { root, errors, issues } = paint(describedScreen(answer));
    expect([errors, issues, validateSchema(answer)]).toEqual([[], [], []]);
    expect(root.querySelector('p')!.textContent).toBe('Hola, Ana');
    expect(root.querySelector<HTMLElement>('[data-piece]')!.dataset['zona']).toBe('Ana');
  });

  it('isPlain: solo objetos sin clase, de aquí o de allí', () => {
    class Own { a = 1; }
    class Bare { static { Object.setPrototypeOf(this.prototype, null); } }
    for (const w of [window, other]) {
      for (const plain of ['{}', '({ a: 1 })', 'Object.create(null)', `JSON.parse('{"__proto__":{"a":1},"constructor":1}')`]) expect(isPlain(w.eval(`(${plain})`))).withContext(plain).toBeTrue();
      for (const code of ['new Map()', 'new Set()', 'new Date()', '/a/', '[]', 'new (class A {})()', '(() => 1)', 'document.createElement("p")', 'document', 'new Error()', 'Promise.resolve()', 'Object.create({})', 'null', '1', '"a"']) {
        expect(isPlain(w.eval(`(${code})`))).withContext(code).toBeFalse();
      }
    }
    expect([isPlain(new Own()), isPlain(new Bare())]).toEqual([false, false]);
  });

  it('ni __proto__ ni constructor dan acceso a nada', () => {
    const answer = other.JSON.parse('{"data":{"a":1},"components":[{"type":"text","text":"[{{ constructor }}{{ a.constructor }}{{ __proto__.x }}{{ toString }}]","__proto__":{"role":"alert"}}]}');
    const { root, errors } = paint(describedScreen(answer));
    expect(root.querySelector('p')!.textContent).toBe('[]');
    expect(errors.length).toBe(4);
    expect(root.querySelector('[role]')).toBeNull();
    expect(({} as any).role).toBeUndefined();
  });
});

describe('enlaces, imágenes, piezas y etiquetas', () => {
  it('link: con texto o con hijos, y con aspecto de botón', () => {
    const { root, issues } = paint({
      data: { id: 7, malo: '"><b>x</b>' },
      components: [
        { type: 'link', text: 'Ver {{ malo }}', href: '/producto/{{ id }}?a={{ malo }}' },
        { type: 'link', text: 'Boletos', href: 'https://x.test/', newTab: true, variant: 'primary', class: 'mio' },
        { type: 'link', href: '/', children: [{ type: 'image', src: '/logo.png', alt: 'Inicio' }] },
        { type: 'link', text: 'Aún sin dato', href: '{{ nada }}' },
      ],
    }, { id: 7, malo: '"><b>x</b>', nada: null });
    expect(issues).toEqual([]);
    const [see, tickets, home, empty] = [...root.querySelectorAll('a')];
    expect(root.querySelector('b')).toBeNull();
    expect([see.textContent, see.getAttribute('href'), see.className, see.target]).toEqual(['Ver "><b>x</b>', '/producto/7?a="><b>x</b>', 'ux-link', '']);
    expect([tickets.target, tickets.rel]).toEqual(['_blank', 'noopener']);
    expect([...tickets.classList]).toEqual(['ux-link', 'ux-button', 'ux-button-primary', 'btn', 'btn-primary', 'mio']);
    expect(home.querySelector('img')!.alt).toBe('Inicio');
    expect(empty.hasAttribute('href')).toBeFalse();
  });

  it('image: alt vacío si es de adorno, tamaño y carga diferida', () => {
    const { root, issues } = paint({ components: [{ type: 'image', src: '{{ foto }}', alt: '', width: '{{ ancho }}', height: 20, lazy: true }, { type: 'image', src: '{{ nada }}', alt: 'x', width: '{{ nada }}' }] }, { foto: '/a.png', ancho: 30, nada: null });
    expect(issues).toEqual([]);
    expect(root.querySelector('img')!.outerHTML).toBe('<img class="ux-image" src="/a.png" alt="" width="30" height="20" loading="lazy">');
    expect(root.querySelectorAll('img')[1].outerHTML).toBe('<img class="ux-image" alt="x">');
  });

  it('button: disabled, solo o con disableWhen', () => {
    const module = { components: [{ type: 'button', text: 'A', disabled: '{{ no }}' }, { type: 'button', text: 'B', id: 'b', disabled: '{{ no }}', disableWhen: 'formIsInvalid' }] };
    const [on, off] = [paint(module, { no: true }), paint(module, { no: false })];
    expect([on.issues, off.issues]).toEqual([[], []]);
    expect([on, off].map(({ root }) => root.querySelector('button')!.disabled)).toEqual([true, false]);
    expect([on, off].map(({ section }) => expandComponents(section).buttonConfigs![0].disableWhen)).toEqual(['alwaysDisable', 'formIsInvalid']);
  });

  it('container y text: la etiqueta y el role', () => {
    const { root, issues } = paint({ components: [
      { type: 'container', as: 'ul', children: [{ type: 'container', as: 'li', children: [{ type: 'text', text: 'Uno', role: 'alert' }] }] },
      { type: 'container', as: 'article', direction: 'row', children: [] },
    ] });
    expect(issues).toEqual([]);
    expect(root.querySelector('ul.ux-container > li.ux-container > p')!.getAttribute('role')).toBe('alert');
    expect(root.querySelector('article')!.className).toBe('ux-container ux-row');
    expect(paint({ components: [{ type: 'container', as: 'script', children: [] }] }).root.querySelector('script')).toBeNull();
  });

  it('container sin children está vacío', () => {
    const [without, empty] = [{ type: 'container', id: 'a' }, { type: 'container', id: 'a', children: [] }].map((component) => paint({ components: [component] }));
    expect(without.issues).toEqual([]);
    expect(without.root.innerHTML).toBe(empty.root.innerHTML);
    expect(without.root.querySelector('#a')!.childNodes.length).toBe(0);
    const typed: UIComponent = { type: 'container' };
    expect(validateSchema([{ id_DocumentHTMLCSS: 'a', renderType: 'dynamic', components: [typed] }])).toEqual([]);
    expect(validateSchema({ components: [{ type: 'container', children: 3 }] }).map(({ code }) => code)).toEqual(['invalid-type']);
  });

  it('piece: sus opciones, sus props y su acción', () => {
    const { root, issues } = paint({
      components: [{ type: 'piece', name: 'mapa', options: { zoom: 12, conCalles: true, sitio: '{{ sitio }}', piece: 'otra' }, props: { lugares: '{{ lugares }}', html: '{{ sitio }}' }, action: 'elegir', class: 'alto' }],
    }, { sitio: '<b>', lugares: [{ id: 1 }] });
    expect(issues).toEqual([]);
    const { dataset, className } = root.querySelector<HTMLElement>('div[data-piece]')!;
    expect({ ...dataset }).toEqual({ piece: 'mapa', zoom: '12', conCalles: 'true', sitio: '<b>', props: '{"lugares":[{"id":1}],"html":"\\u003cb\\u003e"}', dynamicChange: 'elegir' });
    expect(className).toBe('alto');
    expect(paint({ components: [{ type: 'piece', name: 'mapa', props: '{{ nada }}' }] }, { nada: null }).root.querySelector('[data-props]')).toBeNull();
  });

  it('lo mal escrito dice qué es', () => {
    const { issues } = paint({ components: [
      { type: 'link', href: '/' }, { type: 'image', src: '/a.png' }, { type: 'piece' }, { type: 'text', text: '', role: 'button' },
      { type: 'container', as: 'span', children: [] }, { type: 'button', text: '', disabled: 'si' }, { type: 'link', text: 'a', href: '/', children: [] },
      { type: 'link', text: 'a' },
    ] });
    expect(issues.map((issue) => issue.replace('[0].components', ''))).toEqual([
      '[0].text Falta "text", o "children".',
      '[1].alt Falta el campo obligatorio "alt".',
      '[2].name Falta el campo obligatorio "name".',
      '[3].role Valor no permitido "button". Opciones: alert, status.',
      '[4].as Valor no permitido "span". Opciones: div, section, article, header, footer, nav, main, aside, ul, ol, li.',
      '[5].disabled Debe ser verdadero o falso.',
      '[6].text Lleva "text" o "children": deja solo uno.',
      '[7].href Falta el campo obligatorio "href".',
    ]);
  });
});
