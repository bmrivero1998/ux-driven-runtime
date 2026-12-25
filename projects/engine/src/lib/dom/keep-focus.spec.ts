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

describe('keepFocus: el control sigue en la pantalla', () => {
  let host: HTMLElement;

  beforeEach(() => document.body.appendChild((host = document.createElement('div'))));
  afterEach(() => host.remove());

  it('si se movió y perdió el foco, lo recupera con su selección', () => {
    host.innerHTML = '<p><input id="a" value="hola mundo"></p><p></p>';
    const input = host.querySelector('input')!;
    input.focus();
    input.setSelectionRange(2, 5);
    keepFocus(host, () => host.append(input.parentElement!));
    expect(document.activeElement).toBe(input);
    expect([input.selectionStart, input.selectionEnd]).toEqual([2, 5]);
  });

  it('un campo sin selección (correo, casilla) solo recupera el foco', () => {
    host.innerHTML = '<input id="a" type="email" value="a@b.c">';
    host.querySelector('input')!.focus();
    keepFocus(host, () => (host.innerHTML = host.innerHTML));
    expect(document.activeElement).toBe(host.querySelector('input'));
  });
});
