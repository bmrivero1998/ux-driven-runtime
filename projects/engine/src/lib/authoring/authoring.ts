import {
  ButtonComponent,
  CheckboxComponent,
  ContainerComponent,
  HtmlComponent,
  InputComponent,
  SelectComponent,
  TextComponent,
  UIComponent,
} from '../models/component.model';
import { ApiDrivenContent } from '../models/dynamic-content.model';
import {
  ComponentDefinition,
  ComponentProps,
  Content,
  SLOT,
  escapeHtml,
  isComponent,
  registerComponent,
  toComponents,
} from '../extensions/registry';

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

export const text = (value: string, options: Options<TextComponent> = {}): TextComponent => ({ ...options, type: 'text', text: value });

export const input = (name: string, options: Options<InputComponent> = {}): InputComponent => ({ ...options, type: 'input', name });

export const select = (name: string, options: Options<SelectComponent>): SelectComponent => ({ ...options, type: 'select', name });

export const checkbox = (name: string, options: Options<CheckboxComponent> = {}): CheckboxComponent => ({
  ...options,
  type: 'checkbox',
  name,
});

export const button = (label: string, options: Options<ButtonComponent> = {}): ButtonComponent => ({
  ...options,
  type: 'button',
  text: label,
});

type ContainerOptions = Omit<Options<ContainerComponent>, 'direction'>;

/** Reparte su contenido en fila. */
export const row = (...content: Array<ContainerOptions | Content>): ContainerComponent => container('row', content);

/** Apila su contenido. */
export const column = (...content: Array<ContainerOptions | Content>): ContainerComponent => container('column', content);

function container(direction: 'row' | 'column', content: Array<ContainerOptions | Content>): ContainerComponent {
  const [options, children] = splitOptions<ContainerOptions>(content);
  return { ...options, type: 'container', direction, children };
}

/**
 * Plantilla HTML. Los valores se escapan; los componentes, otras plantillas y
 * las listas se insertan en su sitio:
 *
 *     html`<ul>${items.map((item) => html`<li>${item.nombre}</li>`)}</ul>`
 */
export function html(strings: TemplateStringsArray, ...values: Content[]): HtmlComponent {
  const children: UIComponent[] = [];
  const insert = (value: Content): string => {
    if (Array.isArray(value)) return value.map(insert).join('');
    if (value === null || value === undefined || typeof value === 'boolean') return '';
    if (!isComponent(value)) return escapeHtml(value);
    if (value.type === 'html') {
      children.push(...(value.children ?? []));
      return value.html;
    }
    children.push(value);
    return SLOT;
  };
  const markup = strings.reduce((result, part, i) => result + insert(values[i - 1]) + part);
  return { type: 'html', html: markup.trim(), ...(children.length > 0 ? { children } : {}) };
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
): (props?: P, ...children: Content[]) => UIComponent {
  registerComponent(name, definition);
  return (props, ...children) => ({
    ...props,
    type: name,
    ...(children.length > 0 ? { children: toComponents(children) } : {}),
  });
}

/** Las opciones son opcionales: si lo primero ya es contenido, no hay. */
function splitOptions<T extends object>(content: Array<T | Content>): [T, UIComponent[]] {
  const [first] = content;
  const hasOptions = typeof first === 'object' && first !== null && !Array.isArray(first) && !isComponent(first);
  return [(hasOptions ? first : {}) as T, toComponents((hasOptions ? content.slice(1) : content) as Content[])];
}
