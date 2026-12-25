/** Lo que `prerender.js` hace con el HTML de una pantalla sin tener un DOM: comprobarlo y cambiar sus etiquetas. */
const { ATTRIBUTES, TOKEN, rewriteTags } = require('./html');

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
/** Las que el navegador cierra solo. */
const OPTIONAL = new Set(['li', 'p', 'dt', 'dd', 'option', 'optgroup', 'tr', 'td', 'th', 'thead', 'tbody', 'tfoot', 'colgroup', 'caption', 'rt', 'rp']);
/** Las que quita el saneado del visor: escritas en el HTML se verían, y desaparecerían al arrancar. */
const REMOVED = /^(script|iframe|object|embed|applet|base|meta|link|frame|frameset|use|foreignobject|animate|set|.*-.*)$/;

const ENTITIES = { colon: ':', tab: '\t', newline: '\n' };
const decode = (value) =>
  value.replace(/&(?:#x([\da-f]+)|#(\d+)|(colon|tab|newline));?/gi, (found, hex, decimal, name) => {
    const code = hex ? parseInt(hex, 16) : Number(decimal);
    return name ? ENTITIES[name.toLowerCase()] : code <= 0x10ffff ? String.fromCodePoint(code) : found;
  });

/** Saca los `<style>`, que el visor pone aparte. Deja un comentario en su sitio: el texto de los lados no se junta. */
function takeStyles(source) {
  const styles = [];
  const html = source.replace(/<!--[\s\S]*?-->/g, '<!---->').replace(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi, (_, css) => (styles.push(css), '<!---->'));
  return { html, styles: styles.join('\n') };
}

/** Por qué ese HTML no se puede escribir tal cual en la página, o `undefined`. */
function problemIn(html) {
  let problem;
  rewriteTags(html, ({ name, attributes }) => {
    if (REMOVED.test(name)) problem ??= `su HTML tiene <${name}>, que el visor quita por seguridad`;
    if ('data-dynamic-stepper' in attributes) problem ??= 'tiene un formulario por pasos, que se prepara en el navegador';
    for (const [attribute, value] of Object.entries(attributes)) {
      if (/^on/.test(attribute)) problem ??= `su HTML tiene ${attribute}="…", que el visor quita por seguridad`;
      else if (/^[\s\x00-\x1f]*(javascript|vbscript):/i.test(decode(value).replace(/[\t\n\r]/g, ''))) problem ??= `su HTML tiene un ${attribute}="javascript:…", que el visor quita por seguridad`;
    }
  });
  return problem ?? unbalanced(html);
}

/** Dentro de otro HTML, una etiqueta sin cerrar o cerrada de más descolocaría lo que viene detrás. */
function unbalanced(html) {
  const bare = html.replace(TOKEN, (tag, raw) => (raw || tag.startsWith('<!--') ? '' : tag));
  const open = [];
  const rest = bare.replace(new RegExp(`<(/?)([a-z][^\\s/>]*)(${ATTRIBUTES})>`, 'gi'), (_, close, tag, attributes) => {
    const name = tag.toLowerCase();
    const isDrawing = open.includes('svg') || open.includes('math');
    if (!close) {
      if (!VOID.has(name) && !(attributes.endsWith('/') && (isDrawing || name === 'svg'))) open.push(name);
      return '';
    }
    while (open.length > 0 && open.at(-1) !== name && OPTIONAL.has(open.at(-1))) open.pop();
    if (open.at(-1) === name) open.pop();
    else open.unshift('/'); // no abre nada: ya no se cierra
    return '';
  });
  const isWrong = /<[a-z/!]/i.test(rest) || open.some((name) => !OPTIONAL.has(name));
  return isWrong ? 'su HTML tiene una etiqueta sin cerrar o cerrada de más' : undefined;
}

/** Dónde empieza y acaba lo que hay dentro del elemento de `selector`: `#app`, `.app` o `main`. `null` si no se encuentra. */
function insideOf(html, selector) {
  const [, kind, wanted] = /^([#.]?)([\w-]+)$/.exec(selector.trim()) ?? [];
  if (!wanted) return null;
  for (const match of html.matchAll(TOKEN)) {
    const tag = match[4]?.toLowerCase();
    if (!tag) continue;
    let found = !kind && tag === wanted.toLowerCase();
    if (kind) rewriteTags(match[0], ({ attributes }) => void (found = kind === '#' ? attributes.id === wanted : (attributes.class ?? '').split(/\s+/).includes(wanted)));
    if (!found) continue;
    if (VOID.has(tag) || /^(p|table|tr|ul|ol|select|svg)$/.test(tag)) return null;
    const start = match.index + match[0].length;
    let depth = 1;
    for (const next of html.slice(start).matchAll(new RegExp(`<!--[\\s\\S]*?-->|<(script|style|textarea|title)\\b${ATTRIBUTES}>[\\s\\S]*?</\\1\\s*>|<(/?)${tag}\\b${ATTRIBUTES}>`, 'gi'))) {
      if (next[2] === undefined) continue;
      depth += next[2] ? -1 : 1;
      if (depth === 0) return { start, end: start + next.index };
    }
    return null;
  }
  return null;
}

/** Lo mismo que `connectControls` de projects/engine/src/lib/components/expand-components.ts, sobre el texto. */
function connectControls(html, shared) {
  const isControl = ({ name, attributes }) => /^(input|select|textarea)$/.test(name) && !(name === 'input' && attributes.type?.toLowerCase() === 'hidden');
  let count = 0;
  rewriteTags(html, (tag) => void (count += isControl(tag)));
  const connected = rewriteTags(html, (tag) => {
    if (!isControl(tag)) return null;
    const values = count > 1 ? { ...shared, id: undefined } : shared;
    return { attributes: { ...Object.fromEntries(Object.entries(values).filter(([, value]) => value)), 'data-ux-field': shared.id } };
  });
  return [connected, count > 1];
}

/** Los campos con el valor que el visor les pone al conectar el formulario, los `<details>` marcados y sin lo que solo entiende el visor. */
function finishTags(html, fields, hrefOf) {
  const valueOf = (attributes) =>
    fields.find(({ domSelector, value }) => {
      const [, name, text] = /^\[([\w-]+)="(.*)"\]$/s.exec(domSelector) ?? [];
      return value !== undefined && value !== null && name && attributes[name] === text.replace(/\\(.)/g, '$1');
    })?.value;
  let chosen; // el valor del <select> que se está leyendo
  return rewriteTags(html, ({ name, attributes, content }) => {
    const changes = {};
    for (const key of Object.keys(attributes)) if (key[0] === '@' || key === 'autofocus') changes[key] = null;
    if (name === 'details' && 'open' in attributes) changes['data-ux-open'] = '';
    if (name === 'a' && attributes.href) changes.href = hrefOf(attributes.href);
    const value = valueOf(attributes);
    if (name === 'select') chosen = value;
    if (name === 'option' && chosen !== undefined && [chosen].flat().map(String).includes(attributes.value)) changes.selected = '';
    if (name === 'textarea' && value !== undefined) return { attributes: changes, content: `\n${String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;')}` };
    if (name === 'input' && value !== undefined && attributes.type !== 'file') {
      const isChecked = attributes.type === 'radio' ? attributes.value === String(value) : value === true;
      if (/^(radio|checkbox)$/.test(attributes.type)) Object.assign(changes, isChecked ? { checked: '' } : {});
      else changes.value = String(value);
    }
    for (const [key, next] of Object.entries(changes)) if (next === attributes[key]) delete changes[key];
    return { attributes: changes, content };
  });
}

module.exports = { connectControls, finishTags, insideOf, problemIn, takeStyles };
