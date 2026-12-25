import { LiveHtml } from './live-html';

describe('LiveHtml', () => {
  let host: HTMLElement;
  let content: LiveHtml;
  const all = (selector: string) => Array.from(host.querySelectorAll<HTMLElement>(selector));
  const texts = (selector: string) => all(selector).map((element) => element.textContent);

  beforeEach(() => {
    host = document.body.appendChild(document.createElement('div'));
    content = new LiveHtml(host);
  });
  afterEach(() => host.remove());

  it('solo toca lo que cambió, e informa de ello', () => {
    content.update('<p>uno</p><b class="x">dos</b>');
    const [p, b] = [...host.children];
    const observer = new MutationObserver(() => undefined);
    observer.observe(host, { subtree: true, childList: true, attributes: true, characterData: true });
    expect(content.update('<p>uno</p><b class="x">dos</b>')).toBeNull();
    const changes = content.update('<p>uno</p><b class="x">tres</b>')!;
    expect([changes.added, changes.removed, changes.updated.size]).toEqual([[], [], 0]);
    expect(observer.takeRecords().map(({ type }) => type)).toEqual(['characterData']);
    expect([...host.children]).toEqual([p, b]);
    observer.disconnect();
  });

  it('sanea lo que llega, también al actualizar', () => {
    content.update('<a href="/x">a</a>');
    content.update('<a href="javascript:alert(1)" onclick="alert(1)">a</a><img src="x" onerror="alert(1)"><script>alert(1)</script>');
    expect(host.innerHTML).toBe('<a>a</a><img src="x">');
  });

  it('respeta lo que cambió otro script: clases, estilos, atributos, hijos', () => {
    content.update('<div class="a b" style="color: red" title="1"><i>1</i></div>');
    const [div] = all('div');
    div.classList.replace('a', 'z');
    div.style.display = 'none';
    div.append('ajeno');
    content.update('<div class="a c" style="color: blue" title="2"><i>2</i></div>');
    expect(div.outerHTML).toBe('<div class="z c" style="color: blue; display: none;" title="2"><i>2</i>ajeno</div>');
    content.update('<div><i>2</i></div>');
    expect(div.outerHTML).toBe('<div class="z" style="display: none;"><i>2</i>ajeno</div>');
  });

  it('con `data-key`, cada fila es la misma al insertar, quitar y cambiar de orden', () => {
    const list = (...keys: string[]) => content.update(`<ul>${keys.map((key) => `<li data-key="${key}">${key}</li>`).join('')}</ul>`);
    list('a', 'b', 'c', 'd');
    const [a, b, c, d] = all('li');
    expect(list('d', 'x', 'b', 'a')!.removed).toEqual([c]);
    expect(texts('li')).toEqual(['d', 'x', 'b', 'a']);
    expect([0, 2, 3].map((i) => all('li')[i])).toEqual([d, b, a]);
  });

  it('un elemento con otra clave, o un campo con otro nombre, no hereda lo del anterior', () => {
    content.update('<p data-key="1">x</p><input name="a">');
    const before = [...host.children];
    content.update('<p data-key="2">x</p><input name="b">');
    expect([...host.children].map((element, i) => element === before[i])).toEqual([false, false]);
  });

  it('sin clave, el contenedor de un campo se reconoce por el campo', () => {
    content.update('<div><div><input id="a"></div><p>x</p></div>');
    const [input] = all('input');
    content.update('<div><div>aviso</div><div class="otra"><input id="a"></div></div>');
    expect(all('input')[0]).toBe(input);
  });

  it('un <select> conserva lo que eligió el usuario; sin elegir, lo que diga el HTML', () => {
    const select = (options: string) => content.update(`<select>${options}</select>`);
    const value = () => (all('select')[0] as HTMLSelectElement).value;
    select('<option>a</option><option>b</option>');
    select('<option>a</option><option selected>b</option>');
    expect(value()).toBe('b');
    (all('select')[0] as HTMLSelectElement).value = 'a';
    select('<option>c</option><option selected>b</option><option>a</option>');
    expect(value()).toBe('a');
  });

  it('la selección de un campo y lo que estaba desplazado siguen igual', () => {
    const view = (title: string) =>
      `<h1>${title}</h1><input id="a" value="hola mundo"><div class="${title}" style="width: 50px; overflow: auto"><p style="width: 500px">x</p></div>`;
    content.update(view('uno'));
    const input = all('input')[0] as HTMLInputElement;
    input.focus();
    input.setSelectionRange(2, 5);
    all('div')[0].scrollLeft = 120;
    content.update(`<b>nuevo</b>${view('dos')}`);
    expect([document.activeElement === input, input.selectionStart, input.selectionEnd, all('div')[0].scrollLeft]).toEqual([true, 2, 5, 120]);
  });

  it('`<template>`, SVG y HTML sin cerrar', () => {
    content.update('<i></i><template><p>1</p></template><svg><circle r="1"></circle></svg><p>a<b>b');
    const [circle] = all('circle');
    content.update('<i></i><template><p>2</p></template><svg><circle r="2"></circle><path d="M0 0"></path></svg><p>a<b>c');
    expect(host.querySelector('template')!.content.textContent).toBe('2');
    expect(all('circle')[0]).toBe(circle);
    expect([circle.getAttribute('r'), host.querySelector('path')!.namespaceURI]).toEqual(['2', 'http://www.w3.org/2000/svg']);
    expect(texts('p')).toEqual(['ac']);
  });

  it('lo que llega se puede cambiar antes de que toque la página', () => {
    const seen: boolean[] = [];
    content = new LiveHtml(host, (html) => {
      seen.push(host.innerHTML.includes('title'));
      html.querySelectorAll('[title]').forEach((element) => element.removeAttribute('title'));
    });
    content.update('<p title="a">1</p>');
    content.update('<p title="b">2</p>');
    expect([host.innerHTML, ...seen]).toEqual(['<p>2</p>', false, false]);
  });
});
