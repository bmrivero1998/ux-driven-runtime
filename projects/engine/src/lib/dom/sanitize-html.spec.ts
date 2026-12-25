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
});
