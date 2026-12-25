import {
  ButtonComponent,
  CheckboxComponent,
  ContainerComponent,
  FileComponent,
  HtmlComponent,
  InputComponent,
  RadioComponent,
  SelectComponent,
  StepComponent,
  StepsComponent,
  TableColumn,
  TableComponent,
  TextComponent,
  UIComponent,
} from '../models/component.model';
import { ApiDrivenContent } from '../models/dynamic-content.model';
import {
  ComponentDefinition,
  ComponentFactory,
  ComponentProps,
  Content,
  DEFINITION,
  SLOT,
  contentNames,
  contentOf,
  itemsOf,
  propNames,
  escapeHtml,
  isComponent,
  isMade,
  made,
  registerComponent,
  toComponents,
} from '../extensions/registry';
import { attribute, inTag, templateOf, warnMissingHtml } from './template-holes';

/**
 * Funciones para escribir pantallas en JavaScript. Cada una devuelve un objeto
 * plano: el resultado es el mismo JSON de siempre, así que se puede asignar a
 * `localSchema` o enviar desde un backend. No usan el DOM: funcionan en Node.
 */

type Options<T> = Omit<T, 'type' | 'name' | 'text' | 'children'>;

export interface SectionOptions extends Partial<Omit<ApiDrivenContent, 'id_DocumentHTMLCSS' | 'components' | 'htmlComponent'>> {
  /** Atajo de `cssComponent`. */
  css?: string;
  /** Atajo de `formInitialData`. */
  values?: ApiDrivenContent['formInitialData'];
}

/** Una sección de la pantalla. Por defecto es `dynamic`: al cambiar se actualiza solo ella. */
export function section(id: string, ...content: Array<SectionOptions | Content>): ApiDrivenContent {
  const [options, children] = splitOptions<SectionOptions>(content);
  const { css: cssComponent, values: formInitialData, ...rest } = options;
  return {
    id_DocumentHTMLCSS: id,
    renderType: 'dynamic',
    ...rest,
    ...(cssComponent === undefined ? {} : { cssComponent }),
    ...(formInitialData === undefined ? {} : { formInitialData }),
    components: children,
  };
}

/** Un texto. `as` es la etiqueta con la que se pinta: `text('Contacto', { as: 'h1' })`. */
export const text = (value: string, options: Options<TextComponent> = {}): TextComponent => made({ ...options, type: 'text', text: value });

/** Un campo de texto, número, fecha... o de varias líneas: `input('correo', { label: 'Correo', inputType: 'email' })`. */
export const input = (name: string, options: Options<InputComponent> = {}): InputComponent => made({ ...options, type: 'input', name });

/** Una lista desplegable: `select('pais', { options: ['México', 'España'] })`. */
export const select = (name: string, options: Options<SelectComponent>): SelectComponent => made({ ...options, type: 'select', name });

/** Una casilla: su valor es `true` o `false`. */
export const checkbox = (name: string, options: Options<CheckboxComponent> = {}): CheckboxComponent =>
  made({ ...options, type: 'checkbox', name });

/** Una opción entre varias, todas a la vista: `radio('pago', { options: ['Tarjeta', 'Efectivo'] })`. */
export const radio = (name: string, options: Options<RadioComponent>): RadioComponent => made({ ...options, type: 'radio', name });

/** Uno o varios archivos: `file('foto', { accept: 'image/*', maxSize: '5MB' })`. */
export const file = (name: string, options: Options<FileComponent> = {}): FileComponent => made({ ...options, type: 'file', name });

/** Un botón. Sin `action` valida y envía el formulario: `button('Borrar', { action: 'borrar', params: { id: 7 } })`. */
export const button = (label: string, options: Options<ButtonComponent> = {}): ButtonComponent =>
  made({ ...options, type: 'button', text: label });

type ContainerOptions = Omit<Options<ContainerComponent>, 'direction'>;

/** Reparte su contenido en fila. */
export const row = (...content: Array<ContainerOptions | Content>): ContainerComponent => container('row', content);

/** Apila su contenido. */
export const column = (...content: Array<ContainerOptions | Content>): ContainerComponent => container('column', content);

function container(direction: 'row' | 'column', content: Array<ContainerOptions | Content>): ContainerComponent {
  const [options, children] = splitOptions<ContainerOptions>(content);
  return made({ ...options, type: 'container', direction, children });
}

type StepOptions = Omit<Options<StepComponent>, 'title'>;

/** Un formulario por pasos: `steps(step('Datos', input('nombre')), step('Pago', ...))`. */
export function steps(...content: Array<Options<StepsComponent> | Content>): StepsComponent {
  const [options, children] = splitOptions<Options<StepsComponent>>(content);
  return made({ ...options, type: 'steps', children });
}

/** Un paso de `steps`. */
export function step(title: string, ...content: Array<StepOptions | Content>): StepComponent {
  const [options, children] = splitOptions<StepOptions>(content);
  return made({ ...options, type: 'step', title, children });
}

export interface TableOptions<T extends object = any> extends Omit<TableComponent, 'type' | 'columns' | 'rows'> {
  /** Con `cell`, el contenido de la celda lo decide una función: ``cell: (fila) => html`<b>${fila.nombre}</b>` ``. */
  columns: Array<Omit<TableColumn, 'cells'> & { cell?: (row: T) => Content }>;
  rows: T[];
}

/** Una tabla: `table({ columns: [{ key: 'nombre', label: 'Producto' }], rows })`. `cell` se ejecuta aquí mismo: el resultado sigue siendo JSON. */
export function table<T extends object = any>(options: TableOptions<T>): TableComponent {
  const columns = options.columns.map(({ cell, ...column }) =>
    cell ? { ...column, cells: (options.rows ?? []).map((row) => toComponents(cell(row), isMade)) } : column,
  );
  return made({ ...options, type: 'table', columns });
}

/**
 * Plantilla HTML. Los valores se escapan; los componentes, otras plantillas y
 * las listas se insertan en su sitio:
 *
 *     html`<ul>${items.map((item) => html`<li>${item.nombre}</li>`)}</ul>`
 *
 * En un atributo, `disabled="${false}"` lo quita, y `undefined` o `null`, cualquiera.
 * Ver `template-holes.ts`.
 */
export function html(strings: TemplateStringsArray, ...values: Content[]): HtmlComponent {
  const children: UIComponent[] = [];
  const insert = (value: Content): string => {
    if (Array.isArray(value)) {
      if (globalThis.UX_DEV !== false) warnMissingHtml(value);
      return value.map(insert).join('');
    }
    if (value === null || value === undefined || typeof value === 'boolean') return '';
    if (!isMade(value)) return escapeHtml(value);
    if (value.type === 'html') {
      children.push(...(value.children ?? []));
      return value.html;
    }
    children.push(value);
    return SLOT;
  };
  const { texts, holes } = templateOf(strings);
  const markup = texts.reduce((result, part, i) => {
    const hole = holes[i - 1];
    return result + (hole ? (hole.inTag ? inTag(hole, values[i - 1]) : attribute(hole, values[i - 1])) : insert(values[i - 1])) + part;
  });
  return made({ type: 'html', html: trimLines(markup), ...(children.length > 0 ? { children } : {}) });
}

/** Quita el espacio de los extremos si tiene un salto de línea: es la sangría. Uno suelto separa palabras. */
function trimLines(markup: string): string {
  const content = markup.trim();
  const start = markup.indexOf(content);
  const outer = (space: string) => (space.includes('\n') ? '' : space);
  return outer(markup.slice(0, start)) + content + outer(markup.slice(start + content.length));
}

/** CSS como texto. La etiqueta sirve para que el editor lo coloree. */
export const css = (strings: TemplateStringsArray, ...values: Array<string | number>): string => String.raw(strings, ...values).trim();

/**
 * Registra un componente propio y devuelve la función para usarlo:
 *
 *     const tarjeta = component('mi-tarjeta', { template: ({ titulo }) => html`<h3>${titulo}</h3>` });
 *     tarjeta({ titulo: 'Hola' });
 *
 * Desde un JSON se usa por su nombre: `{ "type": "mi-tarjeta", "titulo": "Hola" }`.
 */
export function component<P extends object = ComponentProps>(
  name: `${string}-${string}`,
  definition: ComponentDefinition<P>,
): ComponentFactory<P> {
  const isPublic = definition.json !== false;
  if (isPublic) registerComponent(name, definition);
  const own = isPublic ? {} : { [DEFINITION]: () => definition };
  const make = (props?: P, ...children: Content[]): UIComponent => {
    const given: Record<string, any> = { ...props };
    // Aquí aún se sabe cuáles son un dato: al pasar a JSON se pierde la marca.
    for (const list of contentNames(definition)) if (given[list] !== undefined) given[list] = contentOf(given[list]);
    for (const list of propNames(definition, 'items')) if (given[list] !== undefined) given[list] = itemsOf(given[list], contentOf);
    if (children.length > 0) given['children'] = toComponents(children, isMade);
    return made({ ...given, ...own, type: name });
  };
  return Object.assign(make, { type: name, definition });
}

/** Las opciones son opcionales: si lo primero ya es contenido, no hay. */
function splitOptions<T extends object>(content: Array<T | Content>): [T, UIComponent[]] {
  const [first] = content;
  const hasOptions = typeof first === 'object' && first !== null && !Array.isArray(first) && !isComponent(first);
  return [(hasOptions ? first : {}) as T, toComponents((hasOptions ? content.slice(1) : content) as Content[])];
}
