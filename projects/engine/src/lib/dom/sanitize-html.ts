import DOMPurify from 'dompurify';

/** Una copia propia de DOMPurify: sus reglas no afectan a otra parte de la página que también lo use. Al primer uso, porque en Node no hay `window`. */
let purifier: ReturnType<typeof DOMPurify> | undefined;

const isLink = (node: Node): boolean => /^(a|area)$/i.test(node.nodeName);

function createPurifier(): ReturnType<typeof DOMPurify> {
  const purify = DOMPurify(window);
  // De `target` solo vale abrir otra pestaña: con un nombre se cambiaría un marco o una ventana de la página.
  purify.addHook('uponSanitizeAttribute', (element, data) => {
    if (data.attrName !== 'target') return;
    data.keepAttr = isLink(element) && /^_blank$/i.test(data.attrValue.trim());
    data.attrValue = '_blank';
  });
  // Y la página que se abre no puede manejar esta.
  purify.addHook('afterSanitizeAttributes', (element) => {
    if (!isLink(element) || element.getAttribute('target') !== '_blank') return;
    const rel = (element.getAttribute('rel') ?? '').split(/\s+/).filter((word) => word && !/^(no)?opener$/i.test(word));
    element.setAttribute('rel', [...rel, 'noopener'].join(' '));
  });
  return purify;
}

/**
 * El único saneado del motor: todo HTML que viene del JSON o de los datos pasa por aquí.
 * Los `<style>` se quitan: el visor los aísla a su sección (ver `extractStyles`).
 */
export const sanitizeHtml = (html: unknown): string =>
  (purifier ??= createPurifier()).sanitize(String(html ?? ''), {
    ADD_ATTR: ['data-dynamic-action', 'data-dynamic-form', 'target'],
    FORBID_TAGS: ['style'],
  });

/** El CSS de los `<style>` de un HTML sin sanear. */
export function extractStyles(html: string): string {
  if (!/<style/i.test(html)) return '';
  const template = document.createElement('template');
  template.innerHTML = html;
  return Array.from(template.content.querySelectorAll('style'), (style) => style.textContent).join('\n');
}

const VALUE_PROPERTIES = /^(value(AsNumber|AsDate)?|checked|selected(Index)?|textContent|innerText|innerHTML|open)$/;

/**
 * ¿Puede el JSON escribir esa propiedad con `valueProperty`? Las del navegador, solo si son un valor:
 * con otras (`outerHTML`, `srcdoc`, `onclick`...) se cargaría o ejecutaría algo. Las propias de un custom element, todas.
 */
export const isValueProperty = (element: Element, property: string): boolean =>
  VALUE_PROPERTIES.test(property) ||
  !(property in (element.localName.includes('-') ? HTMLElement.prototype : Object.getPrototypeOf(element)));
