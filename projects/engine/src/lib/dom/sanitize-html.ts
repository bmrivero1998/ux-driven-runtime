import DOMPurify from 'dompurify';
import { confine } from './confine';
import { isSafeName, isTaken } from './safe-names';
import { translateEvents, warnUnknownTag } from './template-events';

/** Una copia propia de DOMPurify: sus reglas no afectan a otra parte de la página que también lo use. Al primer uso, porque en Node no hay `window`. */
let purifier: ReturnType<typeof DOMPurify> | undefined;

const isLink = (node: Node): boolean => /^(a|area)$/i.test(node.nodeName);

function createPurifier(): ReturnType<typeof DOMPurify> {
  const purify = DOMPurify(window);
  purify.addHook('beforeSanitizeAttributes', translateEvents);
  // Si ya se dijo qué escribir en su lugar, no hace falta otro aviso.
  if (globalThis.UX_DEV !== false) {
    purify.addHook('uponSanitizeElement', (node, { tagName, allowedTags }) => {
      if (!allowedTags[tagName] && warnUnknownTag(node, tagName)) reported.add(`<${tagName}>`);
    });
  }
  // `<input name="title">` o `<section id="links">` no tapan nada: ver safe-names.ts.
  purify.addHook('uponSanitizeAttribute', (element, data) => {
    if ((data.attrName !== 'id' && data.attrName !== 'name') || !isTaken(data.attrValue)) return;
    if (isSafeName(data.attrValue, element.nodeName)) data.forceKeepAttr = true;
    else data.keepAttr = false;
  });
  // De `target` solo vale abrir otra pestaña: con un nombre se cambiaría un marco o una ventana de la página.
  purify.addHook('uponSanitizeAttribute', (element, data) => {
    if (data.attrName !== 'target') return;
    data.keepAttr = isLink(element) && /^_blank$/i.test(data.attrValue.trim());
    data.attrValue = '_blank';
  });
  purify.addHook('uponSanitizeAttribute', (element, data) => {
    if (data.attrName === 'fetchpriority') data.forceKeepAttr = element.nodeName === 'IMG' && /^(high|low|auto)$/i.test(data.attrValue);
  });
  // Y la página que se abre no puede manejar esta.
  purify.addHook('afterSanitizeAttributes', (element) => {
    if (!isLink(element) || element.getAttribute('target') !== '_blank') return;
    const rel = (element.getAttribute('rel') ?? '').split(/\s+/).filter((word) => word && !/^(no)?opener$/i.test(word));
    element.setAttribute('rel', [...rel, 'noopener'].join(' '));
  });
  return purify;
}

const CONFIG = {
  ADD_ATTR: ['data-dynamic-action', 'data-dynamic-form', 'target'],
  FORBID_TAGS: ['style'],
};

/**
 * El HTML de un valor (`valueProperty: 'innerHTML'`, un editor): además de sanearlo,
 * no puede enviar un formulario por su cuenta ni actuar sobre el resto de la página.
 */
export function sanitizeHtml(html: unknown): string {
  const clean = document.createElement('template');
  clean.content.append(sanitizeToFragment(html));
  confine(clean.content);
  return clean.innerHTML;
}

/**
 * El único saneado del motor: todo HTML que viene del JSON o de los datos pasa por aquí. Devuelve nodos inertes.
 * Los `<style>` se quitan: el visor los aísla a su sección (ver `extractStyles`).
 */
export function sanitizeToFragment(html: unknown): DocumentFragment {
  purifier ??= createPurifier();
  const clean = purifier.sanitize(String(html ?? ''), { ...CONFIG, RETURN_DOM_FRAGMENT: true })!;
  if (globalThis.UX_DEV !== false) reportRemoved(purifier.removed);
  return clean;
}

/** De lo que ya se avisó: el mismo HTML se sanea en cada pintado. */
const reported = new Set<string>();

/** Lo que se quita no da ningún error: sin un aviso, quien escribe la pantalla no sabe por qué falta. */
function reportRemoved(removed: typeof DOMPurify.removed): void {
  const lost = new Set<string>();
  const hints = new Set<string>();
  for (const item of removed) {
    let what = '';
    let hint = '';
    if ('element' in item) {
      // Ni los comentarios ni los `<style>`, que sí se aplican.
      if (item.element.nodeType === Node.ELEMENT_NODE && !/^(style|body)$/i.test(item.element.nodeName)) what = `<${item.element.nodeName.toString().toLowerCase()}>`;
      if (what === '<iframe>') hint = 'Un <iframe> se pone desde una pieza, con UXDriven.piece: ver docs/piezas.md.';
    } else if (item.attribute) {
      const { name, value } = item.attribute;
      const isName = name === 'id' || name === 'name';
      what = `${name}${isName || name === 'target' ? `="${value}"` : ''} de <${item.from.nodeName.toString().toLowerCase()}>`;
      if (isName) hint = 'Ese nombre taparía una propiedad del formulario o de la página: usa otro.';
      if (name === 'contenteditable') hint = 'Para que se pueda editar, ponlo desde una pieza, con UXDriven.piece: ver docs/piezas.md.';
    }
    if (!what || reported.has(what)) continue;
    lost.add(what);
    if (hint) hints.add(hint);
  }
  if (lost.size === 0) return;
  lost.forEach((what) => reported.add(what));
  console.warn(`[UXDriven] Por seguridad se quitó del HTML: ${[...lost].join(', ')}. ${[...hints, 'Ver docs/security.md.'].join(' ')}`);
}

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
