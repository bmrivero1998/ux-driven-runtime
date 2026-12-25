import { keepFocus } from './keep-focus';

describe('keepFocus', () => {
  let host: HTMLElement;

  beforeEach(() => document.body.appendChild((host = document.createElement('div'))));
  afterEach(() => host.remove());

  /** Vuelve a pintar el mismo HTML, con elementos nuevos. */
  const repaint = () => keepFocus(host, () => (host.innerHTML = host.innerHTML));

  it('devuelve el foco y la selección en el acto: lo siguiente que se teclea cae en su sitio', () => {
    host.innerHTML = '<input id="a" value="hola mundo">';
    const old = host.querySelector('input')!;
    old.focus();
    old.setSelectionRange(2, 5);

    repaint();

    const input = host.querySelector('input')!;
    expect(input).not.toBe(old);
    expect(document.activeElement).toBe(input);
    expect([input.selectionStart, input.selectionEnd]).toEqual([2, 5]);
  });

  it('un campo sin selección (correo, casilla) solo recupera el foco', () => {
    host.innerHTML = '<input id="a" type="email" value="a@b.c">';
    host.querySelector('input')!.focus();
    repaint();
    expect(document.activeElement).toBe(host.querySelector('input'));
  });

  it('lo que estaba desplazado sigue donde estaba, aunque el foco esté en otro sitio', () => {
    host.innerHTML = '<div id="t" style="width: 50px; overflow: auto"><div style="width: 500px; height: 10px"></div></div>';
    host.querySelector('#t')!.scrollLeft = 120;
    repaint();
    expect(host.querySelector('#t')!.scrollLeft).toBe(120);
  });
});
