import { sanitizeHtml } from './sanitize-html';
import { component, html } from '../authoring/authoring';
import { actionElementOf, actionNameOf, argumentsOf, parseCall } from './template-events';

describe('@click, @input y @change', () => {
  let warnings: string[];
  beforeEach(() => {
    warnings = [];
    spyOn(console, 'warn').and.callFake((message: string) => void warnings.push(message));
  });

  it('se convierten en sus atributos internos, en cualquier elemento', () => {
    expect(sanitizeHtml('<div @click="abrir" data-id="5"><svg @click=" borrar_año-2 "></svg><input @input="buscar" @change="guardar"></div>')).toBe(
      '<div data-id="5" data-dynamic-action="abrir"><svg data-dynamic-action="borrar_año-2"></svg><input data-dynamic-input="buscar" data-dynamic-change="guardar"></div>',
    );
    expect(sanitizeHtml('<button data-dynamic-action="a.b c">x</button><i @click="">y</i>')).toBe('<button data-dynamic-action="a.b c">x</button><i>y</i>');
    expect(warnings).toEqual([]);
  });

  it('solo admiten el nombre de una acción: lo demás se quita y dice qué escribir', () => {
    const rejected: Array<[string, string]> = [
      ['@click="t_borrar(t.id)"', '@click="t_borrar(${t.id})"'],
      ['@click="t_mover(a, b)"', '@click="t_mover(${producto.id})"'],
      ['@click="t_doble(1)(2)"', 'entre paréntesis solo van'],
      ['@click="t_uno(1);t_dos()"', 'entre paréntesis solo van'],
      ['@change="t.n++"', '@change="guardar"'],
      ['@submit="t_enviar"', '"submit"'],
      ['@click.prevent="t_x"', 'Solo hay @click'],
      ['onclick="t_sumar()"', '@click="t_sumar"'],
      ['onclick="return t_borrar(7);"', '@click="t_borrar(7)"'],
      ['oninput="t_buscar()"', '@input="t_buscar"'],
      ['onmouseover="t_ver()"', 'Solo hay @click'],
    ];
    for (const [attribute, expected] of rejected) {
      warnings.length = 0;
      for (let i = 0; i < 2; i++) expect(sanitizeHtml(`<button ${attribute}>x</button>`)).toBe('<button>x</button>');
      expect(warnings).withContext(attribute).toEqual([jasmine.stringContaining(expected)]);
      expect(warnings[0]).toContain(attribute.split('=')[0]);
    }
    // Una por fila sería el mismo aviso.
    warnings.length = 0;
    sanitizeHtml([1, 2, 3].map((id) => `<b @click="t_fila(x${id})">x</b>`).join(''));
    expect(warnings.length).toBe(1);
  });

  it('`@submit`, solo en un <form>: aunque esté mal escrito, ese formulario no lo envía el navegador', () => {
    expect(sanitizeHtml('<form @submit="guardar(2)"></form>')).toBe('<form data-dynamic-submit="guardar" data-dynamic-args="{&quot;submit&quot;:[2]}"></form>');
    expect(sanitizeHtml('<form @submit=""></form>')).toBe('<form data-dynamic-submit=""></form>');
    expect(warnings).toEqual([]);
    expect(sanitizeHtml('<form @submit="s_guardar(d.id)"></form>')).toBe('<form data-dynamic-submit=""></form>');
    expect(sanitizeHtml('<div @submit="s_div"></div><form onsubmit="s_on()"></form><form (ngSubmit)="s_ng()"></form>')).toBe('<div></div><form></form><form></form>');
    const expected = ['@submit="s_guardar(${d.id})"', 'solo vale en un <form>', '@submit="s_on"', 'Escribe @submit="guardar"'];
    expect(warnings).toEqual(expected.map((text) => jasmine.stringContaining(text)));
  });

  it('un atributo propio que empieza por "on" no es un evento', () => {
    sanitizeHtml('<p once="x" online="y">x</p>');
    // Solo el aviso general de lo que quita el saneado.
    expect(warnings).toEqual([jasmine.stringContaining('se quitó del HTML: online de <p>, once de <p>')]);
  });

  it('dice qué acción pide un campo, o quien lo contiene', () => {
    const root = document.createElement('div');
    root.innerHTML = sanitizeHtml('<div @change="todo(1)"><input @input="buscar(2)" @change=""></div>');
    const field = root.querySelector('input')!;
    const all = (['input', 'change', 'click'] as const).map((type) => {
      const element = actionElementOf(field, type);
      return element && [actionNameOf(element, type), argumentsOf(element, type)];
    });
    expect(all).toEqual([['buscar', [2]], ['todo', [1]], null]);
  });

  it('lee los argumentos sin ejecutar nada', () => {
    expect(parseCall(`f(1, -2.5, 1e3, true , false, null, 'x', "y")`)).toEqual({ name: 'f', args: [1, -2.5, 1000, true, false, null, 'x', 'y'] });
    expect(parseCall(String.raw`f('it\'s "a", (b)\n', '')`)).toEqual({ name: 'f', args: ['it\'s "a", (b)\n', ''] });
    for (const empty of ['f', 'f()', 'f( )']) expect(parseCall(empty)).toEqual({ name: 'f', args: [] });
    for (const bad of ['f(', 'f(1', 'f(1,)', 'f(,1)', 'f(1 2)', 'f(a)', 'f([1])', 'f({})', 'f(01)', 'f(1)g', 'f(alert(1))', "f('a)", 'a.b(1)', 'f(1);']) {
      expect(parseCall(bad)).withContext(bad).toBeNull();
    }
  });

  it('un atributo interno escrito a mano solo da valores', () => {
    const element = document.createElement('b');
    expect(argumentsOf(undefined, 'click')).toEqual([]);
    for (const [written, expected] of [['{"click":[1,{"a":1},[2],"x"]}', [1, 'x']], ['{"click":5}', []], ['null', []], ['no', []]] as const) {
      element.setAttribute('data-dynamic-args', written);
      expect(argumentsOf(element, 'click')).withContext(written).toEqual([...expected]);
    }
  });

  const press = (content: { html: string }) => {
    const root = document.createElement('div');
    root.innerHTML = sanitizeHtml(sanitizeHtml(content.html)); // sanearlo dos veces no cambia nada
    const found = root.querySelector('[data-dynamic-action]');
    return { root, call: found && [actionNameOf(found, 'click'), ...argumentsOf(found, 'click')] };
  };

  it('un ${valor} llega a la acción tal cual, y no puede cambiar la llamada ni salir del atributo', () => {
    const values = [
      `'`, `"`, `''`, `')`, `", 1, "`, `', 1, '`, `5), borrar(6`, `a, b`, `(`, `)`, `\\`, `\\'`, `\\"`, `</button><img src=x onerror=alert(1)>`, `">`, `'>`,
      `&quot;`, `&#39;, 1, &#39;`, `&amp;quot;`, `-->`, `]>`, `</style>`, `</title>`, `<!--ux-slot-->`, `{{ n }}`, `\${n}`, `ñ 日本 🎉 \u2028\u2029\u0000`, `a\nb\r\tc`, '', ' ', 'null', '5', 'constructor',
    ];
    for (const value of values) {
      const forms = [
        [html`<button @click="borrar(${value})">x</button>`, value],
        [html`<button @click='borrar(${value})'>x</button>`, value],
        [html`<button @click=borrar(${value})>x</button>`, value],
        [html`<button @click="${'borrar'}(${value})">x</button>`, value],
        [html`<button @click="borrar('${value}')">x</button>`, value],
        [html`<button @click='borrar("${value}")'>x</button>`, value],
        [html`<button @click="borrar(&quot;${value}&quot;)">x</button>`, value],
        [html`<button @click="borrar('a${value}b')">x</button>`, `a${value}b`],
      ] as const;
      forms.forEach(([content, expected], i) => {
        const { root, call } = press(content);
        expect(call).withContext(`${i}: ${value}`).toEqual(['borrar', expected]);
        expect([root.querySelectorAll('*').length, root.textContent]).withContext(value).toEqual([1, 'x']);
      });
    }
    expect(warnings).toEqual([]);
  });

  it('conserva los tipos, y cada evento tiene los suyos', () => {
    expect(press(html`<b @click="f(${1}, ${-0.5}, ${true}, ${false}, ${null}, ${undefined}, ${'1'}, 2)">x</b>`).call).toEqual(['f', 1, -0.5, true, false, null, null, '1', 2]);
    const field = press(html`<input @click="a(${1})" @input="b(${'x'})" @change="c">`).root.firstElementChild!;
    expect((['click', 'input', 'change'] as const).map((type) => [actionNameOf(field, type), ...argumentsOf(field, type)])).toEqual([['a', 1], ['b', 'x'], ['c']]);
  });

  it('un nombre que viene de un dato no trae sus argumentos; una condición entera, sí', () => {
    const name = 'ver(1)';
    expect(press(html`<b @click="${name}(${2})">x</b>`).call).toBeNull();
    expect(press(html`<b @click="ir-${name}">x</b>`).call).toBeNull();
    expect(warnings.length).toBe(2);
    expect(press(html`<b @click="${true && 'ver(1)'}">x</b>`).call).toEqual(['ver', 1]);
    expect(press(html`<b @click="${false}">x</b>`).call).toBeNull();
    expect(press(html`<b @click="${false}(${1})">x</b>`).call).toBeNull();
    expect(warnings.length).toBe(2);
  });

  it('un objeto o una función como argumento es un error que dice qué escribir', () => {
    for (const value of [{ id: 1 }, [1], new Date()] as any[]) expect(() => html`<b @click="borrar(${value})">x</b>`).toThrowError(/@click: .*manda su id.*borrar\(\$\{producto\.id\}\)/);
    expect(() => html`<b @input="borrar(${(() => 1) as any})">x</b>`).toThrowError(/@input: .*una función/);
  });

  it('lo que se escribe así en otras librerías', () => {
    const cases: Array<[string, string]> = [
      ['(click)="z_ver()"', '@click="guardar"'], ['(input)="z_ver()"', '@input="guardar"'], ['v-on:click="z_ver"', '@click="guardar"'], ['on:change="z_ver"', '@change="guardar"'],
      ['*ngIf="z_si"', '${z_si && html`…`}'], ['v-if="z_si"', '${z_si && html`…`}'], ['*ngFor="let a of z"', 'lista.map'], ['v-for="a in z"', 'lista.map'],
      ['[(ngModel)]="z"', '"fields"'], ['v-model="z"', '"fields"'], ['[title]="z_t"', 'title="${z_t}"'], [':title="z_t"', 'title="${z_t}"'], ['v-bind:title="z_t"', 'title="${z_t}"'],
    ];
    for (const [attribute, expected] of cases) {
      warnings.length = 0;
      for (let i = 0; i < 2; i++) expect(sanitizeHtml(`<b ${attribute}>x</b>`)).withContext(attribute).toBe('<b>x</b>');
      expect(warnings).withContext(attribute).toEqual([jasmine.stringContaining(expected)]);
    }
  });

  it('un componente puesto como etiqueta', () => {
    component('t-etiqueta', { template: () => 'x' });
    for (let i = 0; i < 2; i++) expect(sanitizeHtml('<t-etiqueta>a</t-etiqueta><Tarjetaa>b</Tarjetaa><p>c</p><svg><g></g></svg>')).toBe('abc'.replace('c', '<p>c</p><svg><g></g></svg>'));
    expect(warnings).toEqual([jasmine.stringContaining("component('t-etiqueta', …)"), jasmine.stringContaining('<tarjetaa> no es una etiqueta de HTML')]);
    warnings.length = 0;
    sanitizeHtml('<script>1</script><iframe></iframe><style>a{}</style>');
    expect(warnings.filter((message) => message.startsWith('[html]'))).toEqual([]);
  });
});
