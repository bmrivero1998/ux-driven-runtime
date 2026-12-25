import { keepFocus, rememberControl } from './keep-focus';

describe('keepFocus', () => {
  let host: HTMLElement;
  const paint = (...ids: number[]) => {
    host.innerHTML = ids.map((id) => `<button data-dynamic-action="quitar">${id}</button>`).join('');
  };
  const buttonAt = (index: number) => host.querySelectorAll('button')[index];

  beforeEach(() => {
    host = document.body.appendChild(document.createElement('ux-driven-viewer'));
    host.tabIndex = -1;
    paint(1, 2, 3);
  });
  afterEach(() => host.remove());

  it('devuelve el foco al mismo control, o al que quedó en su lugar', () => {
    buttonAt(1).focus();
    keepFocus(host, () => paint(1, 2, 3));
    expect(document.activeElement).toBe(buttonAt(1));
    keepFocus(host, () => paint(1));
    expect(document.activeElement).toBe(buttonAt(0));
    keepFocus(host, () => paint());
    expect(document.activeElement).toBe(host);
  });

  it('si se quita la última fila de una tabla, cuyos botones llevan id, pasa a la anterior', () => {
    const paintRows = (...rows: string[]) => {
      host.innerHTML = rows.map((row, i) => `<button id="tabla-${i}" data-dynamic-action="quitar">${row}</button>`).join('');
    };
    paintRows('Café', 'Taza');
    buttonAt(1).focus();
    keepFocus(host, () => paintRows('Café'));
    expect(document.activeElement).toBe(buttonAt(0));
  });

  it('rememberControl encuentra el control después de repintar', () => {
    const find = rememberControl(buttonAt(2));
    expect(find()).toBe(buttonAt(2));
    paint(1, 2, 3);
    expect(find()).toBe(buttonAt(2));
    paint();
    expect(find()).toBe(host);
  });
});

describe('keepFocus: selección y desplazamiento', () => {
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
