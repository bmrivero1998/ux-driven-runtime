import { confine } from './confine';
import { sanitizeHtml } from './sanitize-html';

describe('confine', () => {
  let outside: HTMLElement;
  beforeEach(() => {
    spyOn(console, 'warn');
    outside = document.body.appendChild(document.createElement('dialog'));
    outside.id = 'c-fuera';
  });
  afterEach(() => outside.remove());

  function run(html: string, isTrusted?: (url: string) => boolean): string {
    const template = document.createElement('template');
    template.innerHTML = html;
    confine(template.content, document, isTrusted);
    return template.innerHTML;
  }

  it('quita los atributos que apuntan a un elemento de fuera, o a ninguno', () => {
    for (const id of ['c-fuera', 'c-nada', '']) {
      expect(run(`<button commandfor="${id}" command="show-modal">x</button>`)).toBe('<button>x</button>');
      expect(run(`<button popovertarget="${id}" popovertargetaction="show">x</button>`)).toBe('<button>x</button>');
      expect(run(`<label for="${id}">x</label>`)).toBe('<label>x</label>');
      expect(run(`<template><label for="${id}">x</label></template>`)).toBe('<template><label>x</label></template>');
    }
  });

  it('deja los que apuntan a su propio HTML', () => {
    const html =
      '<button commandfor="c-a" command="show-modal">x</button><button popovertarget="c-a" popovertargetaction="show">x</button>' +
      '<label for="c-b">x</label><dialog id="c-a"></dialog><input id="c-b"><output for="c-nada"></output>';
    expect(run(html)).toBe(html);
  });

  it('repetir el id de un elemento de la página no sirve para alcanzarlo', () => {
    expect(run('<label for="c-fuera">x</label><input id="c-fuera">')).toBe('<label>x</label><input id="c-fuera">');
  });

  it('quita el `action` y el `formaction` que no se admiten', () => {
    const html = '<form action="/a"><button formaction="/b">x</button></form><template><form action="/b"></form></template>';
    expect(run(html, (url) => url === '/a')).toBe('<form action="/a"><button>x</button></form><template><form></form></template>');
    expect(sanitizeHtml('<form action="/a"><label for="c-fuera">x</label></form>')).toBe('<form><label>x</label></form>');
  });
});
