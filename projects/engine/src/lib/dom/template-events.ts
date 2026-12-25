import { customComponent, escapeHtml } from '../extensions/registry';
import { warnOnce } from '../util/warn-once';

/** `@click="guardar"` es la forma corta de `data-dynamic-action="guardar"`, que es lo que mira todo lo demás. */
const EVENTS = {
  click: 'data-dynamic-action',
  input: 'data-dynamic-input',
  change: 'data-dynamic-change',
  submit: 'data-dynamic-submit',
} as const;
/** Los `<form @submit>`: cada uno tiene sus campos y su envío. */
export const OWN_FORMS = `form[${EVENTS.submit}]`;
/** Los argumentos de todas, en JSON: `{"click":[5]}`. */
const ARGUMENTS = 'data-dynamic-args';

export type TemplateEvent = keyof typeof EVENTS;
export type Argument = string | number | boolean | null;

const isTemplateEvent = (name: string): name is TemplateEvent => Object.hasOwn(EVENTS, name);

/** Quién pide una acción para ese evento: el propio elemento o el más cercano que lo contiene. */
export const actionElementOf = (target: Element, type: TemplateEvent): HTMLElement | null => target.closest<HTMLElement>(`[${EVENTS[type]}]`);

export const actionNameOf = (element: Element, type: TemplateEvent): string => element.getAttribute(EVENTS[type]) ?? '';

/** Los argumentos de `@click="borrar(5)"`. Solo valores sueltos, aunque el atributo se haya escrito a mano. */
export function argumentsOf(element: Element | undefined, type: string): Argument[] {
  try {
    const list = JSON.parse(element?.getAttribute(ARGUMENTS) ?? '{}')[type];
    return Array.isArray(list) ? list.filter((value) => value === null || typeof value !== 'object') : [];
  } catch {
    return [];
  }
}

/**
 * Cambia los `@evento` de un elemento por sus atributos internos. Se hace justo
 * antes de sanear, cuando aún no está en la página. Solo admite el nombre de una
 * acción y valores: ni este HTML ni sus datos traen código. Los `onclick` se quitan.
 */
export function translateEvents(element: Element): void {
  const args: Partial<Record<TemplateEvent, Argument[]>> = {};
  for (const { name, value } of Array.from(element.attributes ?? [])) {
    const isEvent = name[0] === '@';
    if (!isEvent && !(name.startsWith('on') && name in element)) {
      // Sin el aviso, lo quita el saneado: no es un atributo de HTML.
      if (globalThis.UX_DEV !== false && warnForeign(name, value)) element.removeAttribute(name);
      continue;
    }
    element.removeAttribute(name);
    const written = value.trim();
    const event = name.slice(1);
    const isOwnForm = isEvent && event === 'submit' && element.localName === 'form';
    // Aunque no haya acción, o esté mal escrita: ese formulario no lo envía el navegador.
    if (isOwnForm) element.setAttribute(EVENTS.submit, '');
    const call = isEvent && isTemplateEvent(event) && (event !== 'submit' || isOwnForm) && parseCall(written);
    if (call) {
      // Sin nombre es que ahora no hay acción: `@click="${puede && 'borrar'}"`.
      if (!call.name) continue;
      element.setAttribute(EVENTS[event as TemplateEvent], call.name);
      if (call.args.length > 0) args[event as TemplateEvent] = call.args;
    } else if (globalThis.UX_DEV !== false) {
      warnOnce(`[html] ${name}="${written.slice(0, 80)}" ${problemOf(name, written, element.localName === 'form')}`, `${name} ${written.replace(/\(.*/s, '')}`);
    }
  }
  // Sin `<` ni `>`: el saneado quita un atributo que contenga, por ejemplo, `-->`.
  if (Object.keys(args).length > 0) element.setAttribute(ARGUMENTS, jsonOf(args));
}

const jsonOf = (value: unknown): string => JSON.stringify(value).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');

const LITERAL = /\s*(?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|-?\d+(?:\.\d+)?(?:e[+-]?\d+)?|true|false|null)\s*/isy;

/** Lee `nombre` o `nombre(1, 'dos', true)`. No ejecuta nada: lo que no sea un valor escrito tal cual no es válido. */
export function parseCall(text: string): { name: string; args: Argument[] } | null {
  const [, name, list] = /^([\p{L}\p{N}_-]*)\s*(?:\((.*)\))?$/su.exec(text) ?? [];
  if (name === undefined) return null;
  const args: Argument[] = [];
  if (!list?.trim()) return { name, args };
  for (let at = 0; ; at++) {
    LITERAL.lastIndex = at;
    const [found] = LITERAL.exec(list) ?? [];
    if (!found) return null;
    try {
      args.push(JSON.parse(found.trim().replace(/^'(.*)'$/s, (_, inner) => doubleQuoted(inner))));
    } catch {
      return null;
    }
    at += found.length;
    if (at === list.length) return { name, args };
    if (list[at] !== ',') return null;
  }
}

/** Un texto entre comillas simples, escrito como en JSON. */
const doubleQuoted = (inner: string): string =>
  `"${inner.replace(/\\(.)|"|[\n\r\t]/gs, (found, escaped) => (escaped ? (escaped === "'" ? "'" : found) : JSON.stringify(found).slice(1, -1)))}"`;

/** Dónde cae un `${valor}` en `@click="…"`, por lo que tiene escrito delante: en el nombre, como argumento, o dentro de un texto con comillas. */
export function placeInCall(before: string): 'name' | 'argument' | 'text' {
  const text = before.replace(/&(quot|apos|#0*3[49]|#x0*2[27]);?/gi, (_, code) => (/quot|34|22/.test(code) ? '"' : "'"));
  const open = text.indexOf('(');
  if (open < 0) return 'name';
  return /["']/.test(text.slice(open).replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/gs, '')) ? 'text' : 'argument';
}

/** Escribe un `${valor}` en su sitio de `@click="…"`. Pase lo que pase, no cambia a qué acción se llama ni cuántos argumentos lleva. */
export function writeInCall(attribute: string, place: 'argument' | 'text', value: unknown): string {
  if (value !== null && ['object', 'function', 'symbol'].includes(typeof value)) {
    throw new Error(`${attribute}: un argumento no puede ser ${typeof value === 'function' ? 'una función' : 'un objeto, manda su id'}. Por ejemplo, ${attribute}="borrar(\${producto.id})".`);
  }
  const known = ['string', 'number', 'boolean'].includes(typeof value) || value === null || value === undefined;
  if (place === 'argument') return escapeHtml(JSON.stringify((known ? value : String(value)) ?? null));
  return escapeHtml(JSON.stringify(String(value ?? '')).slice(1, -1).replace(/\\"/g, '\\u0022').replace(/'/g, '\\u0027'));
}

function problemOf(name: string, written: string, isForm: boolean): string {
  const event = name.replace(/^(@|on)/, '');
  if (event === 'submit' && !isForm) return 'solo vale en un <form>: <form @submit="guardar">. En una pantalla con un solo formulario basta la acción "submit" de "actions".';
  const reason = name[0] === '@' ? 'no es el nombre de una acción' : 'se quitó: el HTML de una pantalla no lleva código';
  if (!isTemplateEvent(event)) return `${name[0] === '@' ? 'no existe' : reason}. Solo hay @click, @input, @change y, en un <form>, @submit.`;
  // `return borrar('a')`, `this.borrar()`, `borrar(t.id)`
  const [, call = 'guardar', args] = /^(?:return\s+)?(?:this\.)?([\p{L}\p{N}_-]+)\s*(?:\(\s*(.*?)\s*\)\s*;?)?$/su.exec(written) ?? [];
  if (args && !parseCall(`${call}(${args})`)) {
    return `no se entiende: entre paréntesis solo van textos con comillas, números, true, false o null. En html\`…\`, un dato va con \${}: @${event}="${call}(\${${/^[\w$.]+$/.test(args) ? args : 'producto.id'}})".`;
  }
  return `${reason}. Escribe @${event}="${call}${args ? `(${args})` : ''}" y pon la función "${call}" en "actions".`;
}

/** Lo que se escribe así en otras librerías, y qué se escribe aquí. El saneado lo quita sin decir nada. */
const FOREIGN: Array<[RegExp, (event: string, value: string) => string]> = [
  [/^(?:\(([\w.-]+)\)|(?:v-on|on|x-on):([\w.-]+))$/, (event) => `Escribe @${/^(ng)?submit\b/i.test(event) ? 'submit' : event === 'input' || event === 'change' ? event : 'click'}="guardar", con el nombre de una acción de "actions".`],
  [/^(?:\*ngif|v-if|v-show|v-else-if|v-else|x-if|x-show)$/, (_, value) => `Usa una condición: \${${value || 'activo'} && html\`…\`}.`],
  [/^(?:\*ngfor|v-for|x-for)$/, () => 'Usa una lista: ${lista.map((item) => html`…`)}.'],
  [/^(?:\[\(?ngmodel\)?\]|v-model|x-model)$/, () => 'Declara el campo en "fields" y colócalo con ${fields.nombre}.'],
  [/^(?:\[([\w.-]+)\]|(?:v-bind)?:([\w.-]+))$/, (name, value) => `Escribe ${name}="\${${value || 'valor'}}".`],
];

/** Devuelve si lo es, y ya se avisó. */
function warnForeign(name: string, value: string): boolean {
  for (const [pattern, advice] of FOREIGN) {
    const found = pattern.exec(name);
    if (!found) continue;
    warnOnce(`[html] ${name}="${value.slice(0, 80)}" no es de aquí, y se quitó. ${advice(found[1] ?? found[2] ?? '', value)}`);
    return true;
  }
  return false;
}

/** `<mi-tarjeta>` o `<Tarjeta>`: el saneado quita la etiqueta y deja su contenido, y no se sabría por qué. Devuelve si avisó de ella. */
export function warnUnknownTag(element: Node, tag: string): boolean {
  if (!(element instanceof HTMLElement) || (!tag.includes('-') && !(element instanceof HTMLUnknownElement))) return false;
  warnOnce(
    customComponent(tag)
      ? `[html] <${tag}> es un componente, no una etiqueta. Ponlo con \${}: \${tarjeta({ … })}, donde "tarjeta" es lo que devolvió component('${tag}', …).`
      : `[html] <${tag}> no es una etiqueta de HTML, y se quitó. Si es un componente, ponlo con \${}: \${tarjeta({ … })}. Si es de otra librería, créala desde una pieza, con UXDriven.piece: ver docs/piezas.md.`,
  );
  return true;
}
