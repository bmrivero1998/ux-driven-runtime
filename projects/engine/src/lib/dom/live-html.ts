import { sanitizeToFragment } from './sanitize-html';

/** Qué se tocó en el DOM vivo al pasar de un pintado a otro. */
export interface HtmlChanges {
  added: Node[];
  removed: Node[];
  /** Los que siguen y tienen un atributo, unas opciones o un texto inicial distintos. */
  updated: Set<Element>;
}

/**
 * El HTML de una sección en la página. Guarda una copia inerte de lo último que
 * se pintó, con el nodo vivo de cada uno de los suyos. Un pintado nuevo se
 * compara con esa copia, y al DOM vivo solo va la diferencia: lo demás (lo
 * escrito, un vídeo, lo que cambió Bootstrap) no se toca.
 */
export class LiveHtml {
  private html = '';
  private readonly tree = document.createElement('template').content;
  private readonly live = new WeakMap<Node, Node>();
  private changes!: HtmlChanges;
  /** `isEqualNode` no mira dentro de un `<template>`. */
  private hasTemplates = false;

  /** `prepare` recibe el HTML nuevo, ya saneado, antes de que llegue a la página. */
  constructor(container: Element, private readonly prepare: (html: DocumentFragment) => void = () => undefined) {
    this.live.set(this.tree, container);
  }

  /** Sanea `html` y lleva a la página lo que cambia. Devuelve `null` si es el mismo. */
  update(html: string): HtmlChanges | null {
    if (html === this.html) return null;
    this.hasTemplates = /<template/i.test(this.html + html);
    this.html = html;
    this.changes = { added: [], removed: [], updated: new Set() };
    const next = sanitizeToFragment(html);
    this.prepare(next);
    this.retag(next);
    this.children(this.tree, next);
    return this.changes;
  }

  /**
   * Sigue con lo que hay en `from`, que la compilación dejó pintado: sus nodos
   * pasan a esta sección y el próximo `update` solo cambia lo que sea distinto.
   */
  adopt(from: Element): void {
    // El saneado quita los comentarios. Los `<style>` son del visor, que pondrá el suyo.
    const comments = document.createTreeWalker(from, NodeFilter.SHOW_COMMENT);
    const extra: Comment[] = [];
    while (comments.nextNode()) extra.push(comments.currentNode as Comment);
    extra.forEach((comment) => comment.remove());
    const nodes = [...from.childNodes];
    moveAll(from, this.liveOf(this.tree as Node) as Element);
    // En el documento inerte de la copia: en el de la página, clonar una imagen la pide otra vez.
    for (const live of nodes) if (live.nodeName !== 'STYLE') this.link(this.tree.appendChild(this.tree.ownerDocument.importNode(live, true)), live);
    // La copia es lo que se escribió, no lo que el usuario abrió o eligió desde entonces.
    this.tree.querySelectorAll('details').forEach((details) => {
      details.toggleAttribute('open', details.hasAttribute(WAS_OPEN));
      for (const element of [details, this.liveOf(details)]) element.removeAttribute(WAS_OPEN);
    });
    this.tree.querySelectorAll('option').forEach((option) => (option.selected = option.defaultSelected));
    this.html = '<template'; // distinto de cualquiera, y puede tener alguno dentro
  }

  /** Los elementos que cumplen `selector` en la plantilla: cada uno de la página, con su copia. */
  written<T extends HTMLElement>(selector: string): Map<T, T> {
    return new Map(Array.from(this.tree.querySelectorAll<T>(selector), (written) => [this.liveOf(written), written]));
  }

  /** Deja dentro de `live` solo lo que puso la plantilla, y en su orden. Lo que no haga falta mover no se mueve. */
  restore(live: Element, written: Element): void {
    const own = Array.from(written.childNodes, (node) => this.liveOf<Node>(node));
    for (const child of [...live.childNodes]) if (!own.includes(child)) child.remove();
    if (own.some((node, i) => node !== live.childNodes[i])) live.append(...own);
  }

  /** La sección deja de ir dentro de un `<form>`, porque ahora trae los suyos: cambia solo esa etiqueta. */
  private retag(next: DocumentFragment): void {
    const [old, root] = [this.tree, next].map(({ children }) => children[0]);
    if (old?.localName !== 'form' || root?.localName !== 'div' || !/^ux-cont(ent|ainer)$/.test(old.className) || old.className !== root.className) return;
    const before = this.liveOf(old);
    const copy = root.cloneNode() as Element;
    const live = document.importNode(copy);
    this.live.set(copy, live);
    before.before(live);
    moveAll(before, live);
    before.remove();
    copy.append(...old.childNodes);
    old.replaceWith(copy);
    this.changes.updated.add(live);
  }

  private liveOf<T extends Node>(node: T): T {
    return this.live.get(node) as T;
  }

  private link(node: Node, live: Node): void {
    this.live.set(node, live);
    if (isTemplate(node)) this.link(node.content, (live as HTMLTemplateElement).content);
    let other = live.firstChild;
    for (let child = node.firstChild; child && other; child = child.nextSibling, other = other.nextSibling) this.link(child, other);
  }

  private same(old: Node, next: Node): boolean {
    return old.isEqualNode(next) && !(this.hasTemplates && old instanceof Element && old.outerHTML !== (next as Element).outerHTML);
  }

  // --- Hijos ---

  private children(parent: Node, next: Node): void {
    let olds = [...parent.childNodes] as Node[];
    let news = [...next.childNodes] as Node[];
    let start = 0;
    let end = 0;
    const shortest = Math.min(olds.length, news.length);
    while (start < shortest && this.same(olds[start], news[start])) start++;
    while (end < shortest - start && this.same(olds.at(-1 - end)!, news.at(-1 - end)!)) end++;
    let after: Node | null = end > 0 ? olds.at(-end)! : null;
    olds = olds.slice(start, olds.length - end);
    news = news.slice(start, news.length - end);

    if (olds.length === news.length && olds.every((old, i) => kind(old) === kind(news[i]) && (olds.length === 1 || isClear(old, news[i])))) {
      olds.forEach((old, i) => this.node(old, news[i]));
      return;
    }

    const pairs = pair(olds, news);
    const kept = new Set(pairs);
    for (const old of olds) if (!kept.has(old)) this.remove(parent, old);

    const places = new Map(olds.map((old, i) => [old, i]));
    const from = pairs.map((old) => (old instanceof Element ? places.get(old)! : -1));
    const still = longestRun(from, 'moveBefore' in Element.prototype ? -1 : this.focused(olds));
    for (let i = news.length - 1; i >= 0; i--) {
      const old = pairs[i];
      const node = old ?? news[i];
      if (!old) this.create(node);
      // Lo que ya está en su sitio no se mueve: un elemento que se mueve puede perder el foco, y un iframe se recarga.
      if (!old || (!still.has(i) && old.nextSibling !== after)) this.place(parent, node, after);
      if (old) this.node(old, news[i]);
      after = node;
    }
  }

  private focused(olds: Node[]): number {
    const active = document.activeElement;
    return olds.findIndex((old) => this.liveOf(old).contains(active));
  }

  private create(node: Node): void {
    const live = document.importNode(node, true);
    this.link(node, live);
    this.changes.added.push(live);
  }

  private place(parent: Node, node: Node, before: Node | null): void {
    const into = this.liveOf(parent) as Element;
    const live = this.liveOf(node);
    let anchor: Node | null = null;
    // El siguiente puede no estar ya: lo quitó o se lo llevó otro script.
    for (let next = before; next && !anchor; next = next.nextSibling) anchor = childWith(into, this.liveOf(next));
    parent.insertBefore(node, before);
    moveBefore(into, childWith(into, live) ?? live, anchor);
  }

  private remove(parent: Node, node: Node): void {
    const live = this.liveOf(node);
    // El motor (o la página) pudo meterlo en otro elemento: también sobra, si no tiene nada más.
    const around = childWith(this.liveOf(parent), live);
    const isShared = around !== live && [...parent.childNodes].some((other) => other !== node && around?.contains(this.liveOf(other)));
    (parent as ParentNode & Node).removeChild(node);
    this.changes.removed.push(live);
    (((!isShared && around) || live) as ChildNode).remove();
  }

  // --- Un nodo que sigue ---

  private node(old: Node, next: Node): void {
    if (this.same(old, next)) return;
    const live = this.liveOf(old);
    if (!(old instanceof Element)) {
      (old as Text).data = (next as Text).data;
      this.write(old, live as Text);
      return;
    }
    this.attributes(old, next as Element, live as Element);
    if (isTemplate(old)) return this.children(old.content, (next as HTMLTemplateElement).content);

    const isSelect = live instanceof HTMLSelectElement;
    const before = isBound(next as Element) && writtenValue(old);
    const chosen = isSelect && selected(live) !== selected(old as HTMLSelectElement) && selected(live);
    this.children(old, next);
    const written = before !== false && writtenValue(old);
    const isNew = before !== written && !!written;
    if (isNew && live instanceof HTMLTextAreaElement) setValue(live, live.defaultValue);
    if (isSelect) {
      // Lo que eligió el usuario, si sigue estando; si no eligió nada, lo que diga el HTML.
      const kept: string[] = chosen === false || isNew ? [] : JSON.parse(chosen);
      const isKept = chosen === '[]' || [...live.options].some(({ value }) => kept.includes(value));
      const wanted = isKept && !isNew ? kept : JSON.parse(selected(old as HTMLSelectElement));
      if (selected(live) !== JSON.stringify(wanted)) for (const option of live.options) option.selected = wanted.includes(option.value);
    }
    if (isSelect || live instanceof HTMLTextAreaElement) this.changes.updated.add(live as Element);
  }

  private write(old: Node, live: Text): void {
    const { data } = old as Text;
    if (live.data !== data) live.data = data;
    // Otro script cambió el texto con `textContent`: el nodo ya no está, y su elemento solo tiene texto.
    const parent = this.liveOf(old.parentNode!) as Element;
    if (live.parentNode === parent || old.parentNode!.childNodes.length > 1 || parent.childElementCount > 0) return;
    parent.replaceChildren(live);
  }

  private attributes(old: Element, next: Element, live: Element): void {
    for (const name of new Set([...old.getAttributeNames(), ...next.getAttributeNames()])) {
      const before = old.getAttribute(name);
      const value = next.getAttribute(name);
      if (before === value) continue;
      this.changes.updated.add(live);
      if (name === 'style') restyle(live as HTMLElement, old as HTMLElement, next as HTMLElement);
      // Al quitar `class`, quedan las que puso otro script.
      else setAttribute(live, next, name, name === 'class' ? mergeClasses(live, before, value) || value : value);
      setAttribute(old, next, name, value);
      if (isBound(next)) bind(live as HTMLInputElement, name, value);
    }
  }
}

/** Sin que pierda el foco ni se recargue lo que tiene dentro, si el navegador sabe hacerlo. */
export function moveBefore(parent: Element, node: Node, next: Node | null): void {
  if (node.isConnected && parent.isConnected && 'moveBefore' in parent) (parent as any).moveBefore(node, next);
  else parent.insertBefore(node, next);
}

/** La compilación marca así los `<details>` que la plantilla abre. */
const WAS_OPEN = 'data-ux-open';

/**
 * Pasa a `to` todo lo de `from`. Si al moverlo el navegador reinicia sus
 * animaciones o le quita el foco, siguen por donde iban.
 */
function moveAll(from: Element, to: Element): void {
  const active = document.activeElement;
  const animations = (root: Element) => root.getAnimations({ subtree: true });
  const nameOf = (animation: Animation) => (animation as CSSAnimation).animationName;
  const partOf = ({ effect }: Animation) => effect as KeyframeEffect;
  const before = animations(from).map((animation) => ({ animation, time: animation.currentTime, target: partOf(animation).target }));
  for (const node of [...from.childNodes]) moveBefore(to, node, null);
  for (const animation of animations(to)) {
    const { target, pseudoElement } = partOf(animation);
    const old = before.find((other) => other.target === target && nameOf(other.animation) === nameOf(animation) && partOf(other.animation).pseudoElement === pseudoElement);
    if (old?.animation === animation) continue;
    if (old) animation.currentTime = old.time;
    else if (animation.effect!.getComputedTiming().endTime !== Infinity) animation.finish();
  }
  if (active !== document.activeElement && to.contains(active)) (active as HTMLElement).focus({ preventScroll: true });
}

const isTemplate = (node: Node): node is HTMLTemplateElement => node instanceof HTMLTemplateElement;

/** El hijo directo de `parent` que contiene a `node`, o es él. */
function childWith(parent: Node, node: Node | null): Node | null {
  while (node && node.parentNode !== parent) node = node.parentNode;
  return node;
}

const selected = (select: HTMLSelectElement): string => JSON.stringify(Array.from(select.selectedOptions, (option) => option.value));

/** `source` tiene el atributo: de ahí sale su espacio de nombres (`xlink:href` en un SVG). */
function setAttribute(element: Element, source: Element, name: string, value: string | null): void {
  if (value === null) element.removeAttribute(name);
  else if (element.getAttribute(name) !== value) element.setAttributeNS(source.getAttributeNode(name)?.namespaceURI ?? null, name, value);
}

// Un campo con `@input` o `@change` cuenta a su acción lo que se escribe: si la plantilla cambia su valor, manda ella.
const isBound = (field: Element): boolean => field.matches('[data-dynamic-input], [data-dynamic-change]');

function bind(live: HTMLInputElement, name: string, value: string | null): void {
  if (name === 'checked') live.checked = value !== null;
  if (name === 'value' && live instanceof HTMLInputElement) setValue(live, value ?? '');
}

/** Sin mover el cursor de quien está escribiendo. */
function setValue(live: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  if (live.value === value || live.type === 'file') return;
  const { selectionStart, selectionEnd } = live;
  live.value = value;
  if (selectionStart !== null && live === document.activeElement) live.setSelectionRange(selectionStart, selectionEnd);
}

/** El valor que la plantilla escribe dentro de un `<textarea>` o con `selected` en un `<select>`. Vacío, no escribe ninguno. */
const writtenValue = (field: Element): string =>
  field instanceof HTMLTextAreaElement ? field.defaultValue : Array.from(field.querySelectorAll('option[selected]'), (option) => (option as HTMLOptionElement).value).join('\n');

const words = (text: string | null): string[] => (text ?? '').split(/\s+/).filter(Boolean);

/** Las clases del pintado nuevo, con las que puso o quitó otro script. */
function mergeClasses(live: Element, before: string | null, value: string | null): string {
  const old = words(before);
  const next = words(value);
  const now = words(live.getAttribute('class'));
  return [...now.filter((name) => next.includes(name) || !old.includes(name)), ...next.filter((name) => !old.includes(name) && !now.includes(name))].join(' ');
}

/** Solo las propiedades que cambian: el motor oculta un campo o un paso con `display`. */
function restyle(live: HTMLElement, old: HTMLElement, next: HTMLElement): void {
  const value = next.getAttribute('style');
  if (live.getAttribute('style') === old.getAttribute('style')) {
    if (value === null) live.removeAttribute('style');
    else live.setAttribute('style', value);
    return;
  }
  for (const name of new Set([...old.style, ...next.style])) {
    const [now, priority] = [next.style.getPropertyValue(name), next.style.getPropertyPriority(name)];
    if (old.style.getPropertyValue(name) !== now || old.style.getPropertyPriority(name) !== priority) live.style.setProperty(name, now, priority);
  }
}

// --- Qué nodo de antes es cada uno de los nuevos ---

const FIELDS = ['INPUT', 'SELECT', 'TEXTAREA'];

/** Lo mínimo para ser el mismo: la etiqueta, el `data-key`, su pieza (deja cosas suyas en el elemento) y, en un campo, cuál es. */
function kind(node: Node): string {
  const { nodeName } = node;
  if (!(node instanceof Element)) return nodeName;
  const kind = `${nodeName}|${node.getAttribute('data-key')}|${node.getAttribute('data-piece')}`;
  return FIELDS.includes(nodeName) ? `${kind}|${node.getAttribute('type')}|${node.getAttribute('name')}|${node.id}` : kind;
}

/** Está en el mismo sitio y no cabe duda: tiene la misma clave, o nada dentro que se pueda confundir. */
const isClear = (old: Node, next: Node): boolean =>
  !(old instanceof Element) || (old.id === (next as Element).id && (!!old.id || old.hasAttribute('data-key') || !old.firstElementChild));

/** Cómo reconocerlo, de lo más seguro a lo menos. Cada forma da las señas de un nodo. */
const SIGNS: Array<(node: Node) => string[]> = [
  (node) => {
    if (!(node instanceof Element)) return [`${node.nodeName}|${node.nodeValue}`];
    const key = node instanceof HTMLOptionElement ? node.value : node.getAttribute('data-key') || node.id;
    return key ? [`${kind(node)}|${key}`] : [];
  },
  // Por lo que tiene dentro: el contenedor de un campo es el del mismo campo.
  (node) => {
    if (!(node instanceof Element)) return [];
    const inside = Array.from(node.querySelectorAll('[id], [name], [data-key]'), (element) => `${kind(node)}|${kind(element)}|${element.id}`);
    return inside.length > 0 || !node.textContent ? inside : [`${kind(node)}|${node.textContent}`];
  },
  (node) => (node instanceof Element ? [`${kind(node)}|${node.getAttribute('class')}`] : []),
  (node) => [kind(node)],
];

function pair(olds: Node[], news: Node[]): Array<Node | undefined> {
  const pairs: Array<Node | undefined> = news.map(() => undefined);
  const used = new Set<Node>();
  for (const signs of SIGNS) {
    if (used.size === olds.length || used.size === news.length) break;
    const found = new Map<string, Node[]>();
    for (const old of olds) {
      if (!used.has(old)) for (const sign of signs(old)) found.get(sign)?.push(old) ?? found.set(sign, [old]);
    }
    // Del revés para sacarlos en orden con `pop`, que es inmediato.
    found.forEach((nodes) => nodes.reverse());
    news.forEach((node, i) => {
      if (pairs[i]) return;
      for (const sign of signs(node)) {
        const nodes = found.get(sign);
        while (nodes?.length && !pairs[i]) {
          const old = nodes.pop()!;
          if (!used.has(old)) used.add((pairs[i] = old));
        }
        if (pairs[i]) return;
      }
    });
  }
  return pairs;
}

/** Las posiciones que se quedan quietas: la serie creciente más larga de `from`, con `pinned` dentro si está. Un -1 no cuenta. */
function longestRun(from: number[], pinned: number): Set<number> {
  const at = pinned < 0 ? -1 : from.indexOf(pinned);
  const previous: number[] = [];
  const ends: number[] = [];
  from.forEach((value, i) => {
    if (value < 0 || (at >= 0 && i !== at && value < pinned !== i < at)) return;
    let low = 0;
    let high = ends.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (from[ends[middle]] < value) low = middle + 1;
      else high = middle;
    }
    previous[i] = ends[low - 1] ?? -1;
    ends[low] = i;
  });
  const run = new Set<number>();
  for (let i = ends.at(-1) ?? -1; i >= 0; i = previous[i]) run.add(i);
  return run;
}
