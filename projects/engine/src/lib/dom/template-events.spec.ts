import { sanitizeHtml } from './sanitize-html';
import { fieldActionOf } from './template-events';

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
      ['@click="t_borrar(5)"', '@click="t_borrar" data-id="5"'],
      ['@click="t_quitar(\'a1\')"', '@click="t_quitar" data-id="a1"'],
      ['@click="t_mover(a, b)"', 'data-id="…"'],
      ['@click="t_sumar()"', '@click="t_sumar" y pon'],
      ['@change="t.n++"', '@change="guardar"'],
      ['@submit="t_enviar"', '"submit"'],
      ['@click.prevent="t_x"', 'Solo hay @click'],
      ['onclick="t_sumar()"', '@click="t_sumar"'],
      ['onclick="return t_borrar(7);"', '@click="t_borrar" data-id="7"'],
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
    sanitizeHtml([1, 2, 3].map((id) => `<b @click="t_fila(${id})">x</b>`).join(''));
    expect(warnings.length).toBe(1);
  });

  it('un atributo propio que empieza por "on" no es un evento', () => {
    sanitizeHtml('<p once="x" online="y">x</p>');
    expect(warnings).toEqual([]);
  });

  it('fieldActionOf dice qué acción pide un campo, o quien lo contiene', () => {
    const root = document.createElement('div');
    root.innerHTML = sanitizeHtml('<div @change="todo"><input @input="buscar"></div>');
    const input = root.querySelector('input')!;
    expect([fieldActionOf(input, 'input'), fieldActionOf(input, 'change'), fieldActionOf(root, 'input')]).toEqual(['buscar', 'todo', null]);
  });
});
