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

  it('rememberControl encuentra el control después de repintar', () => {
    const find = rememberControl(buttonAt(2));
    expect(find()).toBe(buttonAt(2));
    paint(1, 2, 3);
    expect(find()).toBe(buttonAt(2));
    paint();
    expect(find()).toBe(host);
  });
});
