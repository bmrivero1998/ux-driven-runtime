import DOMPurify from 'dompurify';
import { sanitizeHtml } from './sanitize-html';

describe('sanitizeHtml', () => {
  const link = (html: string) => {
    const template = document.createElement('template');
    template.innerHTML = sanitizeHtml(html);
    const { attributes } = template.content.firstElementChild!;
    return Object.fromEntries([...attributes].map(({ name, value }) => [name, value]));
  };

  it('conserva target="_blank", siempre con noopener', () => {
    expect(link('<a href="https://a.co" target="_blank">x</a>')).toEqual({ href: 'https://a.co', target: '_blank', rel: 'noopener' });
    expect(link('<a href="/x" target=" _BLANK " rel="opener nofollow noreferrer">x</a>')).toEqual({ href: '/x', target: '_blank', rel: 'nofollow noreferrer noopener' });
    expect(link('<a href="/x" rel="author">x</a>')).toEqual({ href: '/x', rel: 'author' });
  });

  it('quita los demás target: apuntarían a un marco o a una ventana de la página', () => {
    for (const target of ['_top', '_parent', 'pagos', '_blank x', '']) expect(link(`<a href="/x" target="${target}">x</a>`)).toEqual({ href: '/x' });
    expect(link('<form target="_blank"></form>')).toEqual({});
  });

  it('no abre la puerta a nada más, ni con un formulario que tape sus propiedades', () => {
    expect(sanitizeHtml('<a target="_blank" href="javascript:alert(1)" onclick="x()">x</a>')).toBe('<a target="_blank" rel="noopener">x</a>');
    expect(sanitizeHtml('<base target="_blank"><script>x()</script>y')).toBe('y');
    expect(() => sanitizeHtml('<form target="_blank"><input name="getAttribute"><input name="nodeName"></form>')).not.toThrow();
  });

  it('sus reglas no cambian el DOMPurify de la página', () => {
    sanitizeHtml('<a></a>');
    expect(DOMPurify.sanitize('<a target="_blank">x</a>', { ADD_ATTR: ['target'] })).toBe('<a target="_blank">x</a>');
  });

  describe('id y name', () => {
    const attributesOf = (html: string) => {
      const template = document.createElement('template');
      template.innerHTML = sanitizeHtml(html);
      return [...template.content.querySelectorAll('[id], [name]')].map((element) => `${element.localName}#${element.id}.${element.getAttribute('name')}`);
    };

    it('conserva los de un campo normal, y los de lo que no es un campo', () => {
      expect(attributesOf('<form><input id="name" name="name"><textarea name="title"></textarea><select name="role"></select><input type="hidden" name="id"><input name="location"></form>')).toEqual([
        'input#name.name', 'textarea#.title', 'select#.role', 'input#.id', 'input#.location',
      ]);
      expect(attributesOf('<section id="links"></section><h2 id="title"></h2><p id="children"></p>')).toEqual(['section#links.null', 'h2#title.null', 'p#children.null']);
    });

    it('ningún nombre tapa nada de la página, ni del formulario salvo lo que nadie usa para recorrerlo', () => {
      spyOn(console, 'warn');
      // Sin cabecera `Last-Modified` es la hora de ahora: podía cambiar de segundo entre las dos lecturas. Taparla se sigue notando.
      spyOnProperty(Document.prototype, 'lastModified').and.returnValue('siempre igual');
      const names = (object: object) => {
        const found = new Set<string>();
        for (let proto = object; proto; proto = Object.getPrototypeOf(proto)) Object.getOwnPropertyNames(proto).forEach((name) => found.add(name));
        return found;
      };
      /** Lo que daría la propiedad si nada la tapara. */
      const real = (object: object, name: string) => {
        for (let proto = object; proto; proto = Object.getPrototypeOf(proto)) {
          const property = Object.getOwnPropertyDescriptor(proto, name);
          if (property && proto !== object) return property.get ? property.get.call(object) : property.value;
        }
        return undefined;
      };
      const box = document.body.appendChild(document.createElement('div'));
      const inForm: string[] = [];
      const inDocument: string[] = [];
      const all = new Set([...names(document), ...names(document.createElement('form'))].filter((name) => /^\w+$/.test(name)));
      expect(all.size).toBeGreaterThan(300);
      for (const name of all) {
        const mark = `id="${name}" name="${name}"`;
        const own = Object.hasOwn(document, name);
        const items = ['input', 'button', 'select', 'textarea', 'fieldset', 'output', 'img', 'a', 'section', 'label', 'object', 'embed', 'iframe'].map((tag) => `<${tag} ${mark}></${tag}>`).join('');
        box.innerHTML = sanitizeHtml(`<form data-one>${items}</form><form ${mark}></form>${items}`);
        const form = box.querySelector('form[data-one]') as unknown as Record<string, unknown> | null;
        if (form && name in document.createElement('form') && form[name] !== real(form, name)) inForm.push(name);
        if (!own && (document as unknown as Record<string, unknown>)[name] !== real(document, name)) inDocument.push(name);
      }
      box.remove();
      expect(all.has('lastModified')).toBeTrue();
      expect(inDocument).toEqual([]);
      expect(inForm.sort()).toEqual(['action', 'dir', 'id', 'lang', 'length', 'method', 'name', 'part', 'prefix', 'role', 'slot', 'target', 'title']);
    });
  });

  it('avisa una vez de lo que quita, y no de lo que no se echa de menos', () => {
    const warn = spyOn(console, 'warn');
    sanitizeHtml('<!-- nota --><style>p { color: red }</style><p class="x">Hola</p><a href="https://a.co" target="_blank">x</a>');
    expect(warn).not.toHaveBeenCalled();
    // Cada cosa se avisa una vez en toda la página: aquí, las que no salen en otras pruebas.
    (document as unknown as Record<string, unknown>)['algoDeLaPagina'] = 1;
    const html = '<mi-mapa></mi-mapa><mark onclick="soloEnEstaPrueba()">Uno</mark><form name="algoDeLaPagina"></form><a href="/x" target="ventana">x</a>';
    sanitizeHtml(html);
    sanitizeHtml(html);
    // Tres avisos: los de la etiqueta y el `onclick` dicen además qué escribir. Cada cosa, en uno solo.
    const messages = warn.calls.allArgs().map(([message]) => String(message));
    expect(messages.length).toBe(3);
    for (const part of ['mi-mapa', 'onclick']) expect(messages.filter((text) => text.includes(part)).length).withContext(part).toBe(1);
    const message = messages.find((text) => text.includes('Por seguridad'));
    delete (document as unknown as Record<string, unknown>)['algoDeLaPagina'];
    for (const part of ['name="algoDeLaPagina" de <form>', 'usa otro', 'target="ventana" de <a>', 'docs/security.md']) expect(message).toContain(part);
  });
});
