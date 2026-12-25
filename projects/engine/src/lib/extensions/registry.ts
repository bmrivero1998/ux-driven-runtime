import { AbstractControl } from '@uxdriven/core';
import { UIComponent } from '../models/component.model';
import { FileUploader } from '../models/form-field-mapping.model';

/**
 * Registro de extensiones: componentes, validadores y acciones que el host
 * define en JavaScript y el JSON usa por su nombre.
 *
 * El JSON nunca trae código: solo puede nombrar lo que la página registró.
 */

/** Lo que puede devolver una plantilla: componentes, texto (se escapa) o listas. Lo vacío y los booleanos se omiten. */
export type Content = UIComponent | string | number | boolean | null | undefined | Content[];

/**
 * `icon`: un icono, o el nombre de uno permitido con `use`. `content`: una lista de componentes, además de `children`.
 * `items`: una lista de objetos, `[{ title, icon, children }]`; en cada uno, `icon` es un icono y `children`, componentes.
 */
export type PropType = 'string' | 'number' | 'boolean' | 'array' | 'object' | 'any' | 'icon' | 'content' | 'items';
/** `values`: los únicos valores que admite; con otro se avisa y se usa `default`. */
export type PropDefinition = PropType | { type: PropType; required?: boolean; default?: unknown; values?: readonly string[] };

/** Un dibujo: su nombre y lo que va dentro de `<svg viewBox="0 0 24 24">`. */
export interface Icon {
  name: string;
  body: string;
}

export type ComponentProps = Record<string, any>;

export interface ComponentDefinition<P extends object = ComponentProps> {
  /** Datos que acepta. Sirven para los valores por defecto y para que `validateSchema` avise de errores. */
  props?: Record<string, PropDefinition>;
  /** CSS del componente. Se agrega, una sola vez y aislado, a cada sección que lo usa. En una lista, lo que comparten varios va una vez. */
  css?: string | readonly string[];
  /** Debe devolver siempre lo mismo para los mismos datos: se puede ejecutar varias veces. */
  template: (props: P & { children: UIComponent[] }) => Content;
  /**
   * El componente es un campo de formulario: la plantilla pinta solo el
   * control y el motor pone etiqueta, ayuda, error, validación y condiciones.
   */
  field?: boolean;
  /** `false`: un JSON no lo puede nombrar hasta que la página lo permita con `use`. Para los componentes de una librería. */
  json?: boolean;
}

/** La función que usa un componente. Con `type` y `definition`, `use` lo permite en un JSON. */
export interface ComponentFactory<P extends object = ComponentProps> {
  (props?: P, ...children: Content[]): UIComponent;
  type: string;
  definition: ComponentDefinition<any>;
}

/**
 * `true` (o nada) si el valor es válido; `false` o un texto con el motivo si no.
 * No se llama con el campo vacío: de eso se encarga `required`.
 */
export type CustomValidator = (value: any, option: any, control: AbstractControl) => boolean | string | null | undefined;

/** La pantalla abierta, cuando la app usa rutas (`UXDriven.createApp`). */
export interface ScreenRoute {
  /** La ruta abierta: `/producto/7`. */
  path: string;
  /** Los `:param` de la ruta: en `/producto/:id`, `params.id`. */
  params: Record<string, string>;
  /** Lo que va tras `?` en la URL. */
  query: Record<string, string>;
}

/** Lo que una app da a sus pantallas. */
export interface ScreenContext {
  route: ScreenRoute;
  /** Los `store` de la app, por el nombre con que los usan las plantillas. */
  stores?: Record<string, object>;
  /** Cambia de pantalla: `go('/gracias')`. Con `{ replace: true }` no deja la actual en el historial. */
  go: (path: string, options?: { replace?: boolean }) => void;
  setTitle?: (title: string) => void;
  /** Solo si la pantalla se abrió con `UXDriven.modal`: cierra la ventana y devuelve `result` a quien la abrió. */
  close?: (result?: unknown) => void;
  /** Una acción falló y nadie capturó el error: cómo enterar al usuario. Lo pone `createApp`. Si devuelve una función, se llama cuando la misma acción vuelve a ejecutarse y termina bien. */
  onError?: (error: unknown, context: ActionContext) => unknown;
  /** Esta misma pantalla, que la compilación dejó pintada en el HTML: se sigue con sus nodos. Lo pone `createApp`. */
  prerendered?: Element;
}

/** Los valores de un formulario, con los nombres de sus campos si se conocen. */
export type FormValues<F> = 0 extends 1 & F ? any : { [Name in keyof F]: any };

/** Un mensaje, o varios que se muestran juntos, para cada campo. */
export type FieldErrors<F> = { [Name in keyof F]?: string | string[] | null };

/**
 * Lo que recibe una acción. Con los tipos de la pantalla, el editor completa sus
 * datos y sus campos: `ActionContext<typeof data, typeof fields>`.
 */
export interface ActionContext<D extends object = Record<string, any>, F extends object = Record<string, any>>
  extends Omit<ScreenContext, 'setTitle' | 'stores' | 'onError' | 'prerendered'> {
  /** El nombre de la acción: el del `@click` del botón o el `@submit` del formulario. */
  action: string;
  /** Con `@input` o `@change`, lo que vale ahora el campo: un texto, o `true` / `false` en una casilla. */
  value?: any;
  /** Atributos `data-*` del botón. */
  params: Record<string, string>;
  /** El `data` de la pantalla: al cambiarlo, la pantalla se actualiza sola. */
  data: D;
  /** Lo escrito en el formulario. Dentro de un `<form @submit>`, solo lo de ese; `setValues`, `setErrors` y `reset` también son de él. */
  values: FormValues<F>;
  /** ¿Es válido el formulario? */
  valid: boolean;
  /**
   * Muestra en cada campo lo que respondió tu servidor: `setErrors({ correo: 'Ya está registrado.' })`.
   * Sustituye a lo anterior, y cada error se quita al cambiar su campo o al volver a enviar. No impide enviar.
   */
  setErrors: (errors: FieldErrors<F>) => void;
  /** Escribe solo en esos campos y quita sus errores: `setValues({ nombre: 'Ana' })`. Los demás siguen igual. */
  setValues: (values: Partial<FormValues<F>>) => void;
  /** Deja el formulario como recién abierto; `values` cambia algunos de sus valores iniciales. */
  reset: (values?: Partial<FormValues<F>>) => void;
  /** Se cancela al salir de la pantalla o cerrar la ventana: `http.get('/informe', { signal })`. En `@input`, también al escribir otra vez. */
  signal: AbortSignal;
  /**
   * Cambia o añade secciones en esta pantalla, y ya están pintadas al volver. Si el usuario ya salió de ella no hace
   * nada: con `viewer.updateSections`, una respuesta que llega tarde las pondría en la siguiente.
   */
  updateSections: (sections: unknown) => void;
  /** El botón pulsado. En `@input`, `@change` y `@submit`, el elemento que los lleva. */
  element?: HTMLElement;
  /** El `<ux-driven-viewer>` donde ocurrió. */
  viewer: HTMLElement & { updateSections(sections: unknown): unknown; refresh(): void };
}
/** Una acción. Tras el contexto recibe sus argumentos: con `@click="borrar(5)"`, `borrar: ({ data }, id) => …`. Puede ser `async`: mientras no termine, no se vuelve a ejecutar; si falla, se informa con `errorOccurred`. */
export type ActionHandler<D extends object = any, F extends object = any> = (context: ActionContext<D, F>, ...args: any[]) => unknown;

interface Registry {
  components: Map<string, ComponentDefinition>;
  validators: Map<string, CustomValidator>;
  actions: Map<string, ActionHandler>;
  uploaders: Map<string, FileUploader>;
  icons: Map<string, Icon>;
}

// En `globalThis` para que el script del widget y el paquete npm compartan
// registro aunque cada uno traiga su copia de este módulo.
const KEY = Symbol.for('ux-driven-viewer.extensions');
const registry: Registry = ((globalThis as Record<symbol, unknown>)[KEY] ??= {
  components: new Map(),
  validators: new Map(),
  actions: new Map(),
  uploaders: new Map(),
  icons: new Map(),
} satisfies Registry) as Registry;

// El guion separa los nombres propios de los del motor, como en los custom
// elements: agregar un componente al motor nunca pisará uno de la página.
const CUSTOM_NAME = /^[a-z][a-z0-9]*(-[a-z0-9]+)+$/;

function checkName(kind: string, name: string): void {
  if (!CUSTOM_NAME.test(name)) {
    throw new Error(`Nombre de ${kind} no válido: "${name}". Usa minúsculas y al menos un guion, por ejemplo "mi-${kind}".`);
  }
}

export function registerComponent(name: string, definition: ComponentDefinition<any>): void {
  checkName('componente', name);
  if (typeof definition?.template !== 'function') throw new Error(`El componente "${name}" necesita una función "template".`);
  registry.components.set(name, definition);
}

/**
 * Permite que un JSON use por su nombre los componentes e iconos de una librería:
 *
 *     UXDriven.use(Button, CartIcon); // { "type": "ui-button", "icon": "cart" }
 */
export function use(...items: Array<Icon | { type: string; definition: ComponentDefinition<any> }>): void {
  for (const item of items) {
    const { type, definition, name, body } = Object(item);
    if (definition) registerComponent(type, definition);
    else if (name && typeof body === 'string') registry.icons.set(name, { name, body });
    else throw new Error('UXDriven.use recibe componentes e iconos ya importados: UXDriven.use(Button, CartIcon).');
  }
}

/** Registra un validador para usarlo por su nombre en `validators` o en `validatorConfig`. */
export function registerValidator(name: string, validate: CustomValidator): void {
  checkName('validador', name);
  if (typeof validate !== 'function') throw new Error(`El validador "${name}" debe ser una función.`);
  registry.validators.set(name, validate);
}

/** Registra qué hacer cuando se pulsa un botón con esa acción. `actionTriggered` se emite igual. */
export function registerAction(name: string, handler: ActionHandler): void {
  if (!name || isSubmitAction(name)) {
    throw new Error(`Nombre de acción no válido: "${name}". Para el envío usa el evento "formSubmit".`);
  }
  if (typeof handler !== 'function') throw new Error(`La acción "${name}" debe ser una función.`);
  registry.actions.set(name, handler);
}

/** Registra cómo subir un archivo, para usarlo por su nombre en la opción `upload` de un campo de archivo. */
export function registerUploader(name: string, upload: FileUploader): void {
  checkName('subida', name);
  if (typeof upload !== 'function') throw new Error(`La subida "${name}" debe ser una función.`);
  registry.uploaders.set(name, upload);
}

export const customComponent = (name: unknown): ComponentDefinition | undefined => registry.components.get(name as string);
export const customIcon = (name: string): Icon | undefined => registry.icons.get(name);

/** Dónde lleva un componente su propia definición, si no está registrado. Es una función: en un JSON no puede venir. */
export const DEFINITION = '~definition';
export function definitionOf(component: unknown): ComponentDefinition | undefined {
  const { type, [DEFINITION]: own } = (component ?? {}) as Record<string, unknown>;
  return typeof own === 'function' ? own() : customComponent(type);
}

/** Las opciones de un componente que son una lista de componentes. */
export const contentNames = (definition: ComponentDefinition<any> | undefined): string[] => ['children', ...propNames(definition, 'content')];

/** Las que son de ese tipo. */
export const propNames = (definition: ComponentDefinition<any> | undefined, type: PropType): string[] =>
  Object.entries(definition?.props ?? {}).filter(([, prop]) => (typeof prop === 'object' ? prop.type : prop) === type).map(([name]) => name);

/** Los objetos de una opción `items`, con `map` y `condición && {…}` a cualquier profundidad, y los `children` de cada uno pasados por `change`. */
export const itemsOf = (list: unknown, change: (children: any) => unknown): Array<Record<string, unknown>> =>
  [list].flat(Infinity).filter((item) => typeof item === 'object' && item !== null).map((item: any) => (item.children === undefined ? item : { ...item, children: change(item.children) }));

export const customValidator = (name: string): CustomValidator | undefined => registry.validators.get(name.toLowerCase());
export const customUploader = (name: string): FileUploader | undefined => registry.uploaders.get(name);
export const customAction = (name: string): ActionHandler | undefined => registry.actions.get(name);

/** ¿El nombre de la acción incluye la palabra `submit`? Esas validan y envían el formulario. */
export const isSubmitAction = (name: string): boolean => /((^|[^a-z])s|S)ubmit(?![a-z])/.test(name);

export const isComponent = (value: unknown): value is UIComponent =>
  typeof value === 'object' && value !== null && typeof (value as UIComponent).type === 'string';

/**
 * Distingue un componente creado con las funciones (`html`, `input`...) de un
 * dato con la misma forma: ni un símbolo ni su copia con `...` pueden venir en
 * un JSON. `Symbol.for`, para que valga entre el widget y el paquete npm.
 */
const MADE = Symbol.for('ux-driven-viewer.component');

export const made = <T extends UIComponent>(component: T): T => ({ ...component, [MADE]: true });

/** Avisa si es un dato con forma de componente: se muestra como texto, porque podría haberlo escrito un usuario. */
export function isMade(value: unknown): value is UIComponent {
  if (!isComponent(value) || (value as unknown as Record<symbol, unknown>)[MADE]) return isComponent(value);
  warnData(value);
  return false;
}

function warnData(value: UIComponent): void {
  console.warn(
    `Un dato con forma de componente ({ type: "${value.type}" }) se muestra como texto. ` +
      'Si es una pantalla que envía tu servidor, insértalo con column(dato). Ver docs/javascript.md.',
  );
}

/** En un texto: devuelve el objeto que se escribió ahí. Un símbolo, para que no pueda venir en un JSON ni salga en él. */
export const SOURCE = Symbol('source');

/**
 * `children: [{ type: 'input', … }]` de un componente propio. Como dato, se ve como texto; en una pantalla que se
 * describe es un componente más, y `listComponents` lo recupera de `SOURCE`.
 */
export function contentOf(content: Content): UIComponent[] {
  const plain = new Set<unknown>();
  const isPlain = (value: unknown) => isComponent(value) && !(value as unknown as Record<symbol, unknown>)[MADE] && !!plain.add(value);
  return toComponents(content, (value): value is UIComponent => isPlain(value) || isComponent(value)).map((component) => {
    if (!plain.has(component)) return component;
    let isUsed = false;
    queueMicrotask(() => isUsed || warnData(component));
    return { type: 'text', as: 'span', text: String(component), [SOURCE]: () => ((isUsed = true), component) } as UIComponent;
  });
}

/**
 * Aplana lo que devuelve una plantilla. Los textos sueltos se vuelven componentes
 * de texto. `accept` decide qué objetos son componentes: con datos, `isMade`.
 */
export function toComponents(content: Content, accept: typeof isComponent = isComponent): UIComponent[] {
  if (Array.isArray(content)) return content.flatMap((item) => toComponents(item, accept));
  if (accept(content)) return [content];
  if (content === null || content === undefined || typeof content === 'boolean' || content === '') return [];
  return [{ type: 'text', as: 'span', text: String(content) }];
}

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Marca, dentro del HTML de un componente `html`, el sitio de cada uno de sus `children`. */
export const SLOT = '<!--ux-slot-->';
