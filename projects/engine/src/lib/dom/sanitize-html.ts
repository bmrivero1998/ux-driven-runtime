import DOMPurify from 'dompurify';
import { translateEvents, warnUnknownTag } from './template-events';

/** Una copia propia de DOMPurify: sus reglas no afectan a otra parte de la página que también lo use. Al primer uso, porque en Node no hay `window`. */
let purifier: ReturnType<typeof DOMPurify> | undefined;

function createPurifier(): ReturnType<typeof DOMPurify> {
  const purify = DOMPurify(window);
  purify.addHook('beforeSanitizeAttributes', translateEvents);
  purify.addHook('uponSanitizeElement', (node, { tagName, allowedTags }) => {
    if (!allowedTags[tagName]) warnUnknownTag(node, tagName);
  });
  return purify;
}

/**
 * El único saneado del motor: todo HTML que viene del JSON o de los datos pasa por aquí.
 * Los `<style>` se quitan: el visor los aísla a su sección (ver `extractStyles`).
 */
export const sanitizeHtml = (html: unknown): string =>
  (purifier ??= createPurifier()).sanitize(String(html ?? ''), {
    ADD_ATTR: ['data-dynamic-action', 'data-dynamic-form'],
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
