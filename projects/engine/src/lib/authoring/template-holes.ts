import { Content, escapeHtml, isMade } from '../extensions/registry';
import { placeInCall, writeInCall } from '../dom/template-events';
import { warnOnce } from '../util/warn-once';

/** Un `${valor}` de `html` que está dentro de una etiqueta. */
export interface Hole {
  name: string;
  /** Es todo su valor: el atributo entero lo escribe `attribute`, que también puede quitarlo. */
  whole: boolean;
  /** No está en el valor de un atributo, sino suelto (`<b ${x}>`) o pegado a un nombre (`<h${x}>`). */
  inTag?: 'loose' | 'glued';
  /** En `@click="…"`, qué parte de la llamada es. */
  call?: ReturnType<typeof placeInCall>;
}

export interface Template {
  /** Lo escrito entre los huecos, con comillas en los atributos que no las traían. */
  texts: string[];
  /** Uno por hueco; `undefined` si está en el texto. */
  holes: Array<Hole | undefined>;
}

/** Los textos de una plantilla son siempre el mismo arreglo: se analiza una sola vez. */
const templates = new WeakMap<readonly string[], Template>();

export function templateOf(strings: readonly string[]): Template {
  let template = templates.get(strings);
  if (!template) templates.set(strings, (template = analyze(strings)));
  return template;
}

/** Recorre el HTML como el navegador, para saber en qué sitio cae cada hueco. */
function analyze(strings: readonly string[]): Template {
  // En una plantilla que es un texto (`isFilled`), los que quedan son `\{{`.
  const braces = globalThis.UX_DEV !== false && !('isFilled' in strings) && /\{\{\s*([^{}]*?)\s*\}\}/.exec(strings.join('…'));
  if (braces) warnOnce(`[html] "{{ ${braces[1]} }}" solo vale en un "template" que es un texto. En html escribe \${${braces[1]}}.`);

  const texts: string[] = [];
  const holes: Template['holes'] = [];
  // En qué parte se está; dentro de unas comillas, es la propia comilla.
  let state: 'text' | 'comment' | 'tag' | '=' | 'bare' | '"' | "'" = 'text';
  let name = '';
  let nameEnded = false;
  /** Ya se le pusieron comillas: hay que cerrarlas. */
  let quoted = false;
  /** Lo que lleva escrito el valor de este atributo. */
  let written = '';
  const inValue = () => state === 'bare' || state === '"' || state === "'";

  strings.forEach((text, index) => {
    // Las comillas de un atributo que escribe entero su hueco.
    const start = holes[index - 1]?.whole && state !== 'bare' ? 1 : 0;
    if (holes[index - 1]?.whole) {
      state = 'tag';
      nameEnded = true;
    }
    let out = '';
    /** Dónde empiezan, en `out`, el atributo y su valor. */
    let nameAt = -1;
    let valueAt = -1;
    for (let i = start; i < text.length; i++) {
      const char = text[i];
      const isSpace = /\s/.test(char);
      if (state === '=' && !isSpace) {
        const isQuote = char === '"' || char === "'";
        state = isQuote ? char : 'bare';
        valueAt = out.length + (isQuote ? 1 : 0);
        written = isQuote ? '' : char;
      } else if (state === char) {
        state = 'tag';
        nameEnded = true;
      } else if (inValue()) {
        written += char;
      } else if (state === 'text') {
        if (text.startsWith('<!--', i)) state = 'comment';
        else if (char === '<' && /[a-z/]/i.test(text[i + 1] ?? 'a')) {
          state = 'tag';
          name = '';
        }
      } else if (state === 'comment') {
        if (text.startsWith('-->', i)) state = 'text';
      } else if (state === 'tag') {
        if (char === '>') state = 'text';
        else if (char === '=' && name) state = '=';
        else if (isSpace || char === '/') nameEnded = true;
        else {
          if (nameEnded || !name) {
            name = '';
            nameAt = out.length;
          }
          nameEnded = false;
          name += char.toLowerCase();
        }
      }
      if (state === 'bare') {
        // `value=${x}/>`: la barra cierra la etiqueta, no es parte del valor.
        if (isSpace || char === '>' || (i === 0 && text.startsWith('/>'))) {
          if (quoted) out += '"';
          quoted = false;
          state = char === '>' ? 'text' : 'tag';
          nameEnded = true;
        } else if (char === '"') {
          out += '&quot;';
          continue;
        }
      }
      out += char;
    }

    if (index < strings.length - 1) {
      let hole: Hole | undefined;
      if (state === '=') {
        state = 'bare';
        valueAt = out.length;
        written = '';
      }
      if (inValue()) {
        const next = strings[index + 1];
        const ends = state === 'bare' ? /^(\s|\/?>)/.test(next) : next[0] === state;
        hole = { name, whole: ends && nameAt >= 0 && valueAt === out.length };
        if (name[0] === '@') hole.call = placeInCall(written);
        written += '…';
        if (hole.whole) out = out.slice(0, nameAt);
        else if (state === 'bare' && !quoted) {
          out = `${out.slice(0, valueAt)}"${out.slice(valueAt)}`;
          quoted = true;
        }
      } else if (state === 'tag') {
        hole = { name, whole: false, inTag: text ? (/[\s"']$/.test(text) ? 'loose' : 'glued') : (holes[index - 1]?.inTag ?? 'loose') };
      }
      holes.push(hole);
    }
    texts.push(out);
  });
  return { texts, holes };
}

/** Los que valen por estar puestos: con `disabled="false"`, el navegador desactiva el botón. `?nombre` lo pide para cualquier otro. */
const BOOLEAN =
  /^(\?.+|autofocus|autoplay|checked|controls|disabled|formnovalidate|hidden|inert|loop|multiple|muted|novalidate|open|playsinline|readonly|required|reversed|selected)$/;
/** En estos, `false` es un valor. Los `aria-` que son un texto (`aria-label`) se quedan vacíos, como los demás atributos. */
const TRUE_OR_FALSE = /^(aria-(?!label|desc)|data-|contenteditable$|draggable$|spellcheck$)/;

/** Lo que se escribe en el sitio del hueco: el valor o, si es `whole`, el atributo entero. Sin valor (`undefined` o `null`), no hay atributo. */
export function attribute({ name, whole, call }: Hole, value: Content): string {
  if (call && call !== 'name') return writeInCall(name, call, value);
  // Un nombre a medias no puede traer sus propios argumentos.
  if (call && !whole && !isWrong(value)) return textOf(name, value).replace(/[()]/g, '…');
  if (whole && name === 'data-props' && typeof value === 'object' && value) return `${name}="${escapeHtml(jsonOf(value))}"`;
  if (!whole || isWrong(value)) return textOf(name, value);
  if (value === undefined || value === null) return '';
  if (BOOLEAN.test(name)) return value ? `${name.replace('?', '')}="${textOf(name, value)}"` : '';
  return `${name}="${typeof value === 'boolean' && TRUE_OR_FALSE.test(name) ? value : textOf(name, value)}"`;
}

/** Los datos de una pieza (`data-props`). El saneado quita un atributo con `-->` o `</style`: `<` y `>` van con su código. */
export function jsonOf(value: object): string {
  if (globalThis.UX_DEV !== false) {
    JSON.stringify(value, (key, item) => {
      if (typeof item === 'function') warnOnce(`[html] data-props: "${key}" es una función, y no llega a la pieza. Para avisar a la pantalla, la pieza usa "send", que ejecuta su @change.`);
      return item;
    });
  }
  return JSON.stringify(value).replace(/[<>]/g, (char) => (char === '<' ? '\\u003c' : '\\u003e'));
}

/**
 * Lo que se escribe en `<b ${x}>`: el nombre de un atributo, sin valor, u otra plantilla.
 * Con cualquier texto, un dato podría añadir atributos con su valor, como un `@click`.
 */
export function inTag(hole: Hole, value: Content): string {
  if (Array.isArray(value)) return value.map((item) => inTag(hole, item)).join(' ');
  if (isMadeHtml(value)) return value.html;
  if (value === null || value === undefined || typeof value === 'boolean') return '';
  const text = String(value);
  if (!text.trim() || /^\s*(?!on)[a-z][\w-]*\s*$/i.test(text) || (hole.inTag === 'glued' && /^[\w-]+$/.test(text))) return text;
  if (globalThis.UX_DEV !== false) {
    warnOnce('[html] Un ${…} suelto dentro de una etiqueta solo admite el nombre de un atributo: ${activo ? \'disabled\' : \'\'}. Escribe el atributo con su valor: disabled="${activo}", title="${titulo}".');
  }
  return '';
}

const isWrong = (value: unknown): boolean => typeof value === 'function' || (typeof value === 'object' && !Array.isArray(value) && String(value) === '[object Object]' && !isMadeHtml(value));

const isMadeHtml = (value: unknown): value is { html: string } => (value as { type?: string } | null)?.type === 'html' && isMade(value);

function textOf(name: string, value: Content): string {
  if (Array.isArray(value)) return value.map((item) => textOf(name, item)).join(name === 'class' ? ' ' : '');
  if (value === null || value === undefined || typeof value === 'boolean') return '';
  if (isMadeHtml(value)) return value.html.replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  if (!isWrong(value)) return escapeHtml(value);
  if (globalThis.UX_DEV !== false) {
    const isFunction = typeof value === 'function';
    const [, event] = /^(?:@|on)(.*)/.exec(name) ?? [];
    let example = isFunction ? '${calcular()}' : '${producto.id}';
    if (name === 'class') example = "${activo ? 'activo' : ''}";
    if (name === 'style') example = 'color: ${color}';
    warnOnce(
      `[html] ${name}=\${…} es ${isFunction ? 'una función' : 'un objeto'}. ` +
        (event
          ? `Escribe el nombre de una acción, @${/^(input|change|submit)$/.test(event) ? event : 'click'}="guardar", y pon la función "guardar" en "actions". Los datos van entre paréntesis: "guardar(\${id})".`
          : `Un atributo solo admite un texto, por ejemplo ${name}="${example}".`),
    );
  }
  return '';
}

/** Una plantilla sin `html` es un texto normal: se vería con sus etiquetas. No se inserta como HTML, porque sus valores no están escapados. */
export function warnMissingHtml(content: unknown): void {
  if (Array.isArray(content)) return content.forEach(warnMissingHtml);
  const [, tag] = (typeof content === 'string' && /<([a-z][\w-]*)(\s[^<]*)?\/?>/i.exec(content)) || [];
  if (tag) warnOnce(`[html] Las etiquetas de \`<${tag}>…\` se ven como texto: te faltó html delante. Escribe html\`<${tag}>…\`.`);
}
