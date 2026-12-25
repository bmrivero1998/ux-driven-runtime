/** Leer y cambiar etiquetas de un HTML sin tocar nada más: ni comentarios, ni espacios, ni lo que hay dentro de un <script>. */
const ATTRIBUTES = `(?:[^>"']|"[^"]*"|'[^']*')*`;
const TOKEN = new RegExp(
  `<!--[\\s\\S]*?-->|<(script|style|textarea|title)\\b(${ATTRIBUTES})>([\\s\\S]*?)</\\1\\s*>|<([a-z][\\w-]*)\\b(${ATTRIBUTES})>`,
  'gi',
);
const ATTRIBUTE = /([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;

const escape = (value) => value.replaceAll('&', '&amp;').replaceAll('"', '&quot;');

function parseAttributes(source) {
  const attributes = {};
  for (const [, name, double, single, bare] of source.matchAll(ATTRIBUTE)) {
    attributes[name.toLowerCase()] ??= (double ?? single ?? bare ?? '').replaceAll('&amp;', '&');
  }
  return attributes;
}

/**
 * Llama a `visit({ name, attributes, content })` por cada etiqueta. Puede devolver:
 *   - `attributes`: los que cambian (`null` quita el atributo)
 *   - `content`: el nuevo contenido, en <script> y <style>
 *   - `before`: HTML que se pone delante
 */
function rewriteTags(html, visit) {
  return html.replace(TOKEN, (tag, rawName, rawAttributes, content, simpleName, simpleAttributes) => {
    const name = rawName ?? simpleName;
    if (!name) return tag; // un comentario
    const source = rawAttributes ?? simpleAttributes;
    const change = visit({ name: name.toLowerCase(), attributes: parseAttributes(source), content });
    if (!change) return tag;
    const pending = { ...change.attributes };
    let attributes = source.replace(ATTRIBUTE, (attribute, key) => {
      const value = pending[key.toLowerCase()];
      if (value === undefined) return attribute;
      delete pending[key.toLowerCase()];
      return value === null ? '' : `${key}="${escape(value)}"`;
    });
    for (const [key, value] of Object.entries(pending)) if (value !== null) attributes += ` ${key}="${escape(value)}"`;
    const end = rawName ? `${change.content ?? content}</${name}>` : '';
    return `${change.before ?? ''}<${name}${attributes}>${end}`;
  });
}

/** Pone `text` al principio del <head>, o lo más arriba posible si no lo hay. */
function injectHead(html, text) {
  for (const wanted of ['head', 'html']) {
    for (const match of html.matchAll(TOKEN)) {
      if (match[4]?.toLowerCase() !== wanted) continue;
      const end = match.index + match[0].length;
      return html.slice(0, end) + text + html.slice(end);
    }
  }
  const doctype = /^\s*<!doctype[^>]*>/i.exec(html)?.[0] ?? '';
  return doctype + text + html.slice(doctype.length);
}

module.exports = { ATTRIBUTES, TOKEN, escape, injectHead, parseAttributes, rewriteTags };
