import { component, html, input } from './authoring';
import { screen } from './screen';
import { expandComponents } from '../components/expand-components';
import { sanitizeHtml } from '../dom/sanitize-html';

/** Lo que llega a la página. `clean`: el saneado, que aquí se puede quitar para ver que no hace falta. */
function paint(content: unknown, clean: (html: unknown) => unknown = sanitizeHtml): HTMLElement {
  const section = expandComponents({ id_DocumentHTMLCSS: 's', htmlComponent: '', components: [content as any] });
  const root = document.createElement('div');
  root.innerHTML = String(clean(section.htmlComponent));
  return root.firstElementChild as HTMLElement;
}
/** Los atributos del primer elemento de la plantilla. */
const attributesOf = (content: unknown, root = paint(content)): Record<string, string> =>
  Object.fromEntries(Array.from(root.firstElementChild!.attributes, ({ name, value }) => [name, value]));

const HOSTILE = [
  'dos palabras',
  'x onfocus=alert(1) autofocus',
  '"><img src=x onerror=alert(1)>',
  "'><script>alert(1)</script>",
  '` onclick=alert(1) x=`',
  '/><b>x</b>',
  '>',
  '=',
  '&quot;&#34; &amp;',
  'a\nb\tc',
  ' con espacios ',
  '{{ n }} <!-- -->',
  '',
];

describe('html: valores en los atributos', () => {
  it('sin comillas, con ellas y con más texto alrededor, el valor llega entero y no crea nada más', () => {
    for (const value of HOSTILE) {
      const forms: Array<[unknown, string]> = [
        [html`<p title=${value}>x</p>`, value],
        [html`<p title=${value} >x</p>`, value],
        [html`<p title = ${value}>x</p>`, value],
        [html`<p title="${value}">x</p>`, value],
        [html`<p title='${value}'>x</p>`, value],
        [html`<p title=a${value}>x</p>`, `a${value}`],
        [html`<p title=${value}b>x</p>`, `${value}b`],
        [html`<p title=${value}${value}>x</p>`, value + value],
        [html`<p title=/p/${value}/${value}/v>x</p>`, `/p/${value}/${value}/v`],
        [html`<p title="a ${value} 'b'">x</p>`, `a ${value} 'b'`],
        [html`<p title=a"${value}>x</p>`, `a"${value}`],
      ];
      for (const [content, expected] of forms) {
        const root = paint(content, (html) => html);
        expect(root.querySelectorAll('*').length).withContext(value).toBe(1);
        expect(attributesOf(content, root)).withContext(value).toEqual({ title: expected });
        expect(root.textContent).withContext(value).toBe('x');
      }
    }
  });

  it('distingue un atributo del texto, los comentarios y los demás atributos', () => {
    const root = paint(html`<!-- a=${'1 2'} > --><p class="a > b" title=${'uno dos'} data-x=${3}>x=${'1 2'} a < b y=${'<i>'}</p><input value=${'a b'}/><a href=/p/${7}/>z</a>`);
    const [p, field, link] = Array.from(root.children) as [HTMLElement, HTMLInputElement, HTMLElement];
    expect(root.children.length).toBe(3);
    expect(attributesOf(null, root)).toEqual({ class: 'a > b', title: 'uno dos', 'data-x': '3' });
    expect(p.innerHTML).toBe('x=1 2 a &lt; b y=&lt;i&gt;');
    expect([field.value, link.getAttribute('href'), link.textContent]).toEqual(['a b', '/p/7', 'z']);
  });

  it('sigue admitiendo un hueco en medio de la etiqueta, y componentes y plantillas en su sitio', () => {
    const tag = 'h2';
    const root = paint(html`<${tag} class=${'a b'} ${'hidden'}>${html`<b>${input('uno')}</b>`}</${tag}>`);
    const title = root.querySelector('h2')!;
    expect([title.className, title.hidden, !!title.querySelector('b input')]).toEqual(['a b', true, true]);
  });

  it('un booleano pone o quita los atributos de HTML que son sí o no', () => {
    for (const off of [false, null, undefined, 0, '']) {
      expect(attributesOf(html`<input disabled="${off}" checked=${off} required='${off}' hidden=${off}>`)).toEqual({});
    }
    expect(attributesOf(html`<input disabled="${true}" checked=${true} ?required=${1}>`)).toEqual({ disabled: '', checked: '', required: '1' });
    expect(attributesOf(html`<p hidden="${'until-found'}" ?hidden="${false}">x</p>`)).toEqual({ hidden: 'until-found' });
    expect(paint(html`<select><option>a</option><option selected=${true}>b</option></select>`).querySelector('select')!.value).toBe('b');
  });

  it('en aria-* y data-* se escribe true o false; en lo demás, un booleano se omite', () => {
    expect(attributesOf(html`<p aria-busy="${true}" aria-expanded=${false} data-abierto=${false} draggable=${true}>x</p>`)).toEqual({
      'aria-busy': 'true', 'aria-expanded': 'false', 'data-abierto': 'false', draggable: 'true',
    });
    expect(attributesOf(html`<p title="${false}" aria-label="${false}" class="a ${false} b">x</p>`)).toEqual({ title: '', 'aria-label': '', class: 'a  b' });
  });

  it('undefined o null, si son todo el valor, quitan cualquier atributo; con más texto, se quedan vacíos', () => {
    for (const nothing of [undefined, null]) {
      expect(attributesOf(html`<a pattern="${nothing}" href=${nothing} aria-label='${nothing}' data-x="${nothing}" @click="${nothing}" class="a ${nothing}" title="${''}">x</a>`)).toEqual({ class: 'a', title: '' });
    }
  });

  it('el espacio de los extremos se quita solo si tiene un salto de línea', () => {
    const of = (content: unknown) => (content as { html: string }).html;
    expect(of(html`<b>a${html` <em>x</em>`}</b>`)).toBe('<b>a <em>x</em></b>');
    expect(of(html`
      <b>x</b>
    `)).toBe('<b>x</b>');
    expect([of(html`<i>x</i> `), of(html` `), of(html``)]).toEqual(['<i>x</i> ', ' ', '']);
  });

  it('las clases pueden ser una lista', () => {
    expect(attributesOf(html`<p class="${['a', false, 'b']}">x</p>`)['class'].split(/\s+/)).toEqual(['a', 'b']);
  });

  it('una plantilla de texto sigue las mismas reglas', () => {
    const { components } = screen({ data: { no: false, dos: 'a b' }, template: '<button disabled="{{ no }}" title={{ dos }}>x</button>' });
    expect(attributesOf(components![0])).toEqual({ title: 'a b' });
  });
});

describe('html: avisos', () => {
  let warnings: string[];
  beforeEach(() => {
    warnings = [];
    spyOn(console, 'warn').and.callFake((message: string) => void warnings.push(message));
  });

  it('un objeto o una función en un atributo: no se pone, y dice qué escribir, una sola vez', () => {
    const fn: any = () => 1;
    for (let i = 0; i < 2; i++) expect(attributesOf(html`<p class=${{ activo: true } as any} style="${{ color: 'red' } as any}" lang=${fn} @click=${fn} onchange="${fn}">x</p>`)).toEqual({});
    expect(warnings.length).toBe(5);
    expect(warnings[0]).toContain(`class="\${activo ? 'activo' : ''}"`);
    expect(warnings[1]).toContain('style="color: ${color}"');
    expect(warnings[2]).toContain('una función');
    expect(warnings[3]).toMatch(/@click=.*@click="guardar".*"actions"/);
    expect(warnings[4]).toContain('@change="guardar"');
  });

  it('un {{ dato }} dentro de html', () => {
    for (let i = 0; i < 2; i++) html`<p>{{ total }}</p>`;
    expect(warnings).toEqual([jasmine.stringContaining('escribe ${total}')]);
  });

  it('a una plantilla le falta html: se avisa y no se inserta como HTML', () => {
    const evil = '<img src=x onerror=alert(1)>';
    const paintScreen = (template: any) => paint(screen({ template }).components![0]);
    expect(paintScreen(() => `<h5>${evil}</h5>`).querySelector('h5, img')).toBeNull();
    expect(warnings).toEqual([jasmine.stringContaining('html`<h5>')]);
    expect(paint(html`<ul>${[1, 2].map((n) => `<li class="a">${n}${evil}</li>`)}</ul>`).querySelector('li, img')).toBeNull();
    expect(warnings[1]).toContain('html`<li>');
    component('t-sin-html', { template: () => '<h6>x</h6>' });
    paint({ type: 't-sin-html' });
    expect(warnings[2]).toContain('html`<h6>');
    expect(warnings.length).toBe(3);
  });

  it('un dato con etiquetas, un texto normal o lo bien escrito no avisa', () => {
    const { components } = screen({ data: { nota: '<h1>hola</h1>' }, template: ({ nota }) => [html`<p>${nota}</p>`, 'a < b y c > d', html`<ul>${['a <3', 'b']}</ul>`] });
    components!.forEach((content) => paint(content));
    paint(html`<p data-dato="${new Date(0) as any}">x</p>`);
    expect(warnings).toEqual([]);
  });

  it('suelto en una etiqueta, un dato solo puede ser el nombre de un atributo', () => {
    const tags = (value: any) => [html`<b ${value}>x</b>`, html`<b title="a" ${value}>x</b>`, html`<b${value}>x</b>`, html`<b ${''}${value}>x</b>`];
    const bad = ['title=1 data-dynamic-action=borrar', '@click="borrar(9)"', 'onclick', ' ONclick', 'a/b=1', '><i>', '9', { type: 'html', html: 'title="1"' }];
    for (const value of bad) for (const content of tags(value)) {
      const root = paint(content, (clean) => clean);
expect(root.innerHTML.replace(/ (title="a"|(?=>))/g, '')).withContext(String(value)).toMatch(/^<(b\w*)>x<\/\1>$/);
    }
    expect(warnings).toContain(jasmine.stringContaining('disabled="${activo}"'));
  });

  it('siguen valiendo un nombre, una plantilla y una etiqueta con su número', () => {
    for (const value of ['disabled', ' disabled', html`disabled=""`, ['disabled', false]] as any[]) expect(attributesOf(html`<input ${value}>`)).toEqual({ disabled: '' });
    for (const value of [false, true, null, undefined, '']) expect(attributesOf(html`<input ${value}>`)).toEqual({});
    expect(attributesOf(html`<input${' hidden'}>`)).toEqual({ hidden: '' });
    expect(attributesOf(html`<p data-${'a-1'}="${2}">x</p>`)).toEqual({ 'data-a-1': '2' });
    expect(paint(html`<h${2}>x</h${2}>`).querySelector('h2')).not.toBeNull();
    expect(warnings).toEqual([]);
  });

  it('data-props con un objeto o una lista se escribe como JSON, y llega igual con cualquier texto', () => {
    const value = { textos: [...HOSTILE, '--></title></style>', 'ñ 🙂 \\ \u2028'], type: 'html', html: '<b>', nada: null, fecha: new Date(0), sin: undefined };
    const expected = JSON.parse(JSON.stringify(value));
    for (const content of [html`<i data-props="${value as any}">x</i>`, html`<i data-props=${value as any}>x</i>`, html`<i data-props='${value as any}'>x</i>`]) {
      const root = paint(content);
      expect(root.querySelectorAll('*').length).toBe(1);
      expect(JSON.parse(attributesOf(content, root)['data-props'])).toEqual(expected);
    }
    expect(attributesOf(html`<i data-props="${[1, { a: 'b' }] as any}"></i>`)).toEqual({ 'data-props': '[1,{"a":"b"}]' });
    expect(attributesOf(html`<i data-props="${[]}"></i>`)).toEqual({ 'data-props': '[]' });
    expect(attributesOf(html`<i data-props="${null}" data-x="${undefined}"></i>`)).toEqual({});
    expect(attributesOf(html`<i data-props="${'{"a":1}'}"></i>`)).toEqual({ 'data-props': '{"a":1}' });
    const { components } = screen({ data: { rows: [{ n: 1 }] }, template: '<i data-props="{{ rows }}"></i>' });
    expect(attributesOf(components![0])).toEqual({ 'data-props': '[{"n":1}]' });
    expect(warnings).toEqual([]);
  });

  it('solo data-props, y solo si es todo su valor; una función dentro se avisa', () => {
    expect(attributesOf(html`<i data-rows="${{ a: 1 } as any}" data-props="a${{ b: 1 } as any}"></i>`)).toEqual({ 'data-props': 'a' });
    expect(warnings.length).toBe(2);
    expect(attributesOf(html`<i data-props="${{ n: 1, filas: [{ alPulsar: () => 1 }] } as any}"></i>`)).toEqual({ 'data-props': '{"n":1,"filas":[{}]}' });
    expect(warnings.length).toBe(3);
    expect(warnings[2]).toMatch(/data-props.*"alPulsar".*función.*send/);
  });
});
