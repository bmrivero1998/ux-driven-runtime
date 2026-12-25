import { UIComponent } from '../models/component.model';
import { ApiDrivenContent } from '../models/dynamic-content.model';
import { Content, SLOT, SOURCE, contentNames, definitionOf, isComponent, isMade, itemsOf, propNames, toComponents } from '../extensions/registry';
import { isReactive } from '../reactive/reactive';
import { fillBraces } from '../util/braces';
import { isPlain } from '../util/is-plain';
import { warnOnce } from '../util/warn-once';
import type { ScreenModule } from './screen';

/** Una pantalla descrita por un servidor: datos, nunca código. Lleva `components`, `template` o `sections`: uno de los tres. */
export interface ScreenDescription {
  /** Título de la pestaña. Admite `{{ dato }}`. En cualquier texto, `\{{` es un `{{` tal cual. */
  title?: string;
  /** Lo que muestran los `{{ dato }}`, y el `data` que reciben las acciones. */
  data?: Record<string, any>;
  /** CSS que solo afecta a esta pantalla: un texto, o una lista de textos. */
  styles?: string | string[];
  components?: UIComponent[];
  /** HTML con `{{ dato }}`. */
  template?: string;
  /** El JSON de secciones: ver `docs/schema.md`. */
  sections?: ApiDrivenContent[];
}

/** Marca una pantalla que no escribió la app. Sus textos solo ven sus propios datos: un `{{ values.clave }}` en la URL de una imagen los sacaría de la página. */
export const DESCRIBED = Symbol('described');
export type DescribedScreen = ScreenModule & { [DESCRIBED]: { sections?: unknown[] } };

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** La respuesta de un servidor, como pantalla. Un arreglo son sus `sections`. Solo se toma lo que puede traer. */
export function describedScreen(answer: unknown): DescribedScreen {
  if (!Array.isArray(answer) && !isObject(answer)) throw new Error('La descripción de una pantalla es un objeto: { "title", "data", "components" }.');
  // Muchos servidores mandan `null` en lo que no usan.
  const { title, data, styles, components, template, sections, ...rest } = Object.fromEntries(
    Object.entries(Array.isArray(answer) ? { sections: answer } : answer).filter(([, value]) => value !== null),
  ) as Record<string, any>;
  if (globalThis.UX_DEV !== false && Object.keys(rest).length > 0) {
    warnOnce(`[UXDriven] La descripción de una pantalla trae ${Object.keys(rest).map((name) => `"${name}"`).join(', ')}, que no se usa. Puede llevar: title, data, styles, components, template y sections.`);
  }
  const found = Object.entries({ components, template, sections }).filter(([, value]) => value !== undefined);
  if (found.length !== 1) {
    throw new Error(`La descripción de la pantalla ${found.length ? `trae ${found.map(([name]) => `"${name}"`).join(' y ')}: deja solo uno` : 'no dice qué pintar: falta "components"'}.`);
  }
  const [[name, value]] = found;
  if (name === 'template' ? typeof value !== 'string' : !Array.isArray(value)) throw new Error(`En la descripción de la pantalla, "${name}" debe ser ${name === 'template' ? 'un texto' : 'una lista'}.`);
  if (data !== undefined && !isObject(data)) throw new Error('En la descripción de la pantalla, "data" debe ser un objeto.');
  if (styles !== undefined && ![styles].flat().every((css) => typeof css === 'string')) throw new Error('En la descripción de la pantalla, "styles" debe ser un texto con CSS, o una lista de textos.');
  if (globalThis.UX_DEV !== false && styles !== undefined && sections) warnOnce('[UXDriven] La descripción de una pantalla trae "styles" con "sections", y no se usa: cada sección lleva su "cssComponent".');
  return { ...(title === undefined ? {} : { title: String(title) }), data, ...(styles === undefined ? {} : { styles: [styles].flat().join('\n') }), components, template, [DESCRIBED]: { sections } } as DescribedScreen;
}

/** `{{ dato }}` como todo el texto. */
const WHOLE = /^\s*\{\{([^{}]*)\}\}\s*$/;
/** Ahí un `{{ dato }}` es una lista, y sin dato, una vacía. */
const LISTS = /^(rows|options|children|columns|actions)$/;
/** Ahí un sí o no, o un número, es un valor. En los demás es un texto. */
const VALUES = /^(value|required|alwaysDisabled|disabled|newTab|lazy|width|height)$/;
/** Sin dato, como si no estuvieran. */
const OPTIONAL = /^(disabled|newTab|lazy|width|height|props)$/;

export interface Fill {
  /** El dato en esa ruta. */
  read: (path: string) => Content;
  /** El HTML con sus datos, escapados. */
  html: (source: string) => UIComponent;
}

const textOf = (value: unknown): string => (value === null || value === undefined || typeof value === 'boolean' ? '' : String(value));

/** Los `components` de una lista fija, con los datos en su sitio. Lo que viene en un dato no se vuelve a mirar. */
export function fillComponents(value: unknown, fill: Fill, key = '', isValue = VALUES.test(key)): unknown {
  if (typeof value === 'string') {
    const [, whole] = WHOLE.exec(value) ?? [];
    if (whole === undefined) return fillBraces(value, (path) => textOf(fill.read(path)));
    const found: unknown = fill.read(whole.trim());
    if (found === null || found === undefined || found === '') return LISTS.test(key) ? [] : OPTIONAL.test(key) || (isValue && !VALUES.test(key)) ? undefined : '';
    return typeof found === 'object' || (typeof found !== 'string' && isValue) ? found : textOf(found);
  }
  if (Array.isArray(value)) return value.map((item) => fillComponents(item, fill, key));
  const source = (value as { [SOURCE]?: () => unknown } | null)?.[SOURCE];
  if (source) return fillComponents(source(), fill);
  if (!isPlain(value)) return value;
  // Un componente propio dice cuáles de sus opciones no son un texto.
  const definition = definitionOf(value);
  const props = definition?.props ?? {};
  const items = propNames(definition, 'items');
  /** Los de una opción `items` no dicen el tipo de cada cosa: un dato entero conserva el suyo. */
  const fillItem = (item: unknown): unknown =>
    Array.isArray(item) ? item.map(fillItem) : isObject(item) ? Object.fromEntries(Object.entries(item).map(([name, part]) => [name, fillComponents(part, fill, name, true)])) : item;
  const isOwnValue = (name: string) => Object.hasOwn(props, name) && (typeof props[name] === 'object' ? props[name].type : props[name]) !== 'string';
  const filled: Record<string, unknown> = Object.fromEntries(
    Object.entries(value).map(([name, item]) => [name, name === 'html' && value['type'] === 'html' ? item : items.includes(name) && Array.isArray(item) ? fillItem(item) : fillComponents(item, fill, name, VALUES.test(name) || isOwnValue(name))]),
  );
  if (value['type'] !== 'html' || typeof value['html'] !== 'string' || !value['html'].includes('{{')) return filled;
  // Cada hijo tiene su hueco: los que salgan de los datos van entre ellos.
  const parts = value['html'].split(SLOT).map((part) => fill.html(part) as { html: string; children?: UIComponent[] });
  const own = (filled['children'] ?? []) as UIComponent[];
  const children = parts.flatMap((part, i) => [...(i > 0 ? [own[i - 1] ?? { type: 'text', text: '' }] : []), ...(part.children ?? [])]);
  return { ...filled, html: parts.map(({ html }) => html).join(SLOT), ...(children.length > 0 ? { children } : {}) };
}

/** Aplana una lista: `map` y `condición && {…}` valen a cualquier profundidad. */
export function listComponents(content: unknown): UIComponent[] {
  // Un objeto escrito en la lista es un componente, aunque le falte el `type`: de eso avisa `validateSchema`. Un dato suelto, no.
  const accept = (value: unknown): value is UIComponent => (isReactive(value) ? isMade(value) : isObject(value));
  return toComponents(content as Content, accept).map((component) => {
    const { type, columns, rows } = component as Record<string, any>;
    const definition = definitionOf(component);
    const isList = (name: string) => Array.isArray((component as Record<string, any>)[name]);
    const lists = type === 'html' ? [] : contentNames(definition).filter(isList);
    const items = propNames(definition, 'items').filter(isList);
    if (lists.length + items.length > 0) {
      const changed = (names: string[], change: (list: any) => unknown) => Object.fromEntries(names.map((name) => [name, change((component as Record<string, any>)[name])]));
      return { ...component, ...changed(lists, nested), ...changed(items, (list) => itemsOf(list, (children) => nested([children]))) } as UIComponent;
    }
    if (type !== 'table' || !Array.isArray(columns)) return component;
    // `cell`, como en `table()`.
    const cellsOf = ({ cell, ...column }: Record<string, any>) => ({ ...column, cells: (rows ?? []).map((row: unknown) => listComponents(cell(row))) });
    return { ...component, columns: columns.map((column) => (typeof column?.cell === 'function' ? cellsOf(column) : column)) } as UIComponent;
  });
}

/** Lo que se pone dentro de un componente se pone a propósito, como en `column(dato)`. */
const nested = (children: unknown[]): UIComponent[] => children.flat(Infinity).map((child: any) => child?.[SOURCE]?.() ?? child).flatMap((child) => (isReactive(child) && isComponent(child) ? [child] : listComponents(child)));
