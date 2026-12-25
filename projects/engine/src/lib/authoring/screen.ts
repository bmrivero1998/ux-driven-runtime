import { InputComponent, SelectComponent, CheckboxComponent, FileComponent, RadioComponent, UIComponent } from '../models/component.model';
import { ApiDrivenContent } from '../models/dynamic-content.model';
import { ActionContext, ActionHandler, Content, FormValues, ScreenRoute, isMade, made, toComponents } from '../extensions/registry';
import { hasMember } from '../reactive/reactive';
import { Session } from '../session/session';
import { Translate, t } from '../i18n/i18n';
import { html } from './authoring';
import { INPUT_TYPES } from '../components/expand-components';
import { warnOnce } from '../util/warn-once';
import { fillComponents, listComponents } from './description';
import { warnMissingHtml } from './template-holes';

type FieldOptions<T> = Omit<T, 'name' | 'type'>;

/** Un campo de `fields`. Sin `type` es un `input`; su nombre es la clave. */
export type ScreenField =
  | (Omit<FieldOptions<InputComponent>, 'pattern'> & {
      /** `input`, el `type` de un `<input>` de HTML o `textarea`. */
      type?: 'input' | 'textarea' | NonNullable<InputComponent['inputType']>;
      /** Lo que debe cumplir el texto entero: `/\d{5}/`. */
      pattern?: RegExp | string;
    })
  | (FieldOptions<SelectComponent> & { type: 'select' })
  | (FieldOptions<CheckboxComponent> & { type: 'checkbox' })
  | (FieldOptions<RadioComponent> & { type: 'radio' })
  | (FieldOptions<FileComponent> & { type: 'file' })
  | { type: `${string}-${string}`; [option: string]: unknown };

// Tipos para anotar las constantes de un archivo de pantalla, también en
// JavaScript, y que el editor las complete. Ver `docs/types.md`.

/** `fields`: los campos del formulario, por su nombre. */
export type Fields = Record<string, ScreenField>;

/** `fields` como función, para traducir las etiquetas: `({ t }) => ({ correo: { label: t('correo') } })`. */
export type FieldsFunction<D extends object = Record<string, any>, S extends object = Record<string, any>> = (scope: Omit<TemplateScope<D, S>, 'fields'>) => Fields;
type FieldsOf<F> = F extends (...args: any[]) => infer R ? R : F;

/** `actions`: qué hace cada botón, por su nombre. `Actions<typeof data, typeof fields>` completa además los datos y los campos. */
export type Actions<D extends object = Record<string, any>, F extends object = Record<string, any>> = Record<string, ActionHandler<D, FieldsOf<F> & object>> & {
  /** Se ejecuta al abrir la pantalla y al desplazar la página, una vez por fotograma como mucho. `y` son los píxeles desde arriba: `scroll({ data }, y) { data.lejos = y > 400; }`. */
  scroll?: (context: ActionContext<D, FieldsOf<F> & object>, y: number) => unknown;
};

/**
 * Lo que reciben las acciones de una pantalla, para escribirlas en su propio
 * archivo: `@param {UXDriven.ContextOf<typeof import('../screens/contacto.js')>} context`.
 */
export type ContextOf<S extends object> = ActionContext<
  S extends { data: infer D extends object } ? D : Record<string, any>,
  S extends { fields: infer F } ? FieldsOf<F> & object : Record<string, any>
>;

/**
 * `template` como función. `Template<typeof data, { carrito: typeof carrito }, typeof fields>`
 * completa los datos de la pantalla, los `stores` que use y sus campos.
 */
export type Template<D extends object = Record<string, any>, S extends object = Record<string, any>, F extends object = Record<string, any>> = (
  scope: TemplateScope<D, S, F>,
) => Content;

/**
 * `components` como función: la lista de lo que se ve, según los datos. Los mismos tipos que `Template`.
 * Una lista fija se anota con `UXDriven.UIComponent[]`.
 */
export type Components<D extends object = Record<string, any>, S extends object = Record<string, any>, F extends object = Record<string, any>> = (
  scope: TemplateScope<D, S, F>,
) => Content;

/**
 * `validate`: revisa el formulario entero, para lo que no depende de un solo
 * campo. Devuelve el mensaje de cada campo que esté mal.
 */
export type Validate<D extends object = Record<string, any>, S extends object = Record<string, any>, F extends object = Record<string, any>> = (
  scope: Omit<TemplateScope<{}, S>, 'fields' | 'values'> & {
    data: D;
    /** Lo que recibiría `submit`: sin los campos ocultos. */
    values: FormValues<FieldsOf<F>>;
  },
) => { [Name in keyof FieldsOf<F>]?: string | string[] | false | null };

/** Lo que recibe la plantilla: `data`, los `stores` y esto. */
export type TemplateScope<D extends object = Record<string, any>, S extends object = Record<string, any>, F extends object = Record<string, any>> = D &
  S & {
    /** Los campos, listos para colocarlos: `${fields.correo}`. */
    fields: { [Name in keyof FieldsOf<F>]: UIComponent };
    /** Lo escrito en el formulario de la pantalla (no en un `<form @submit>`), solo para leerlo: `${values.buscar}`. La plantilla se repite al cambiar lo que lea. */
    values: Readonly<FormValues<FieldsOf<F>> & Record<string, any>>;
    /** Un texto en el idioma de la app: `t('saludo', { nombre })`. */
    t: Translate;
    route: ScreenRoute;
    /** Solo si la app configura `session`. */
    session: Session;
  };

interface ScreenBase {
  /** Título de la pestaña, en una app con rutas. Admite `{{ dato }}`. */
  title?: string;
  /** Identifica la pantalla y su formulario. Por defecto `screen`. */
  id?: string;
  /** El `id` del `<form>` y el nombre con que llega en `formSubmit`. Por defecto, el `<form>` no tiene `id` y se usa el de la pantalla. */
  formId?: string;
  /** Los datos iniciales. Al cambiarlos desde una acción, la pantalla se actualiza sola. */
  data?: Record<string, any>;
  /** CSS que solo afecta a esta pantalla. */
  styles?: string;
  /** Lo que se ve, descrito: `[{ type: 'text', text: 'Hola, {{ nombre }}' }]`. Una función si necesitas listas o condiciones. Ver `docs/components.md`. */
  components?: Array<UIComponent | object> | ((data: any) => Content | object);
  /** Lo que se ve, con tu propio HTML: texto con `{{ dato }}` y `{{ t.clave }}`, o una función si necesitas listas o condiciones. */
  template?: string | ((data: any) => Content);
  /** Los campos del formulario, por su nombre. Se colocan con `{{ fields.correo }}`. Una función si dependen de los datos o del idioma: `({ t }) => ({ nombre: { label: t('nombre') } })`. */
  fields?: Fields | ((scope: any) => Fields);
  /** Revisa el formulario entero con cada cambio: `({ values, data }) => (values.monto > data.saldo ? { monto: 'Supera tu saldo.' } : {})`. */
  validate?: (scope: any) => Record<string, unknown>;
  /** Por el nombre del botón. `load` se ejecuta al abrir la pantalla; `submit`, al enviar un formulario válido (los de un `<form @submit="guardar">` ejecutan `guardar`), y `scroll`, al desplazar la página. */
  actions?: Actions<any, any> | object;
}

/**
 * Un archivo de pantalla: un módulo que exporta estas constantes, siempre con
 * estos nombres. Hace falta `components` o `template`. Ver `docs/lo-basico.md`.
 */
export type ScreenModule = ScreenBase & ({ components: NonNullable<ScreenBase['components']> } | { template: NonNullable<ScreenBase['template']> });

export const SCREEN_NAMES = ['id', 'formId', 'title', 'data', 'styles', 'components', 'template', 'fields', 'validate', 'actions'];
export const screenId = (module: ScreenModule): string => module.id || 'screen';

/**
 * Convierte un archivo de pantalla en su sección. `data` sustituye a los datos
 * del módulo. `onError` recibe los `{{ }}` que no se pueden resolver.
 */
export function screen(
  module: ScreenModule,
  data: Record<string, any> = module.data ?? {},
  onError: (message: string) => void = (message) => console.warn(message),
): ApiDrivenContent {
  const { template, components, styles } = module;
  if (template !== undefined && components !== undefined) throw new Error('La pantalla tiene "components" y "template": deja solo uno. En "components" puedes poner HTML con { type: \'html\', html: \'…\' }.');
  if (components !== undefined && !Array.isArray(components) && typeof components !== 'function') throw new Error('"components" debe ser una lista, o una función que la devuelva.');
  if (components === undefined && typeof template !== 'string' && typeof template !== 'function') {
    throw new Error('La pantalla no dice qué se ve: exporta "components" (una lista) o "template" (tu HTML).');
  }

  const fields: Record<string, UIComponent> = {};
  const scope: Record<string, unknown> = { t, ...data, fields };
  for (const [name, options] of Object.entries((typeof module.fields === 'function' ? module.fields(scope) : module.fields) ?? {})) {
    fields[name] = made(fieldOf(name, options));
  }
  const content = components ? listOf(components, scope, onError) : typeof template === 'function' ? template(scope) : interpolate(template!, scope, onError);
  if (globalThis.UX_DEV !== false) warnMissingHtml(content);

  return {
    id_DocumentHTMLCSS: screenId(module),
    renderType: 'dynamic',
    ...(module.formId ? { formId: module.formId } : {}),
    ...(styles ? { cssComponent: styles } : {}),
    components: components ? (content as UIComponent[]) : toComponents(content, isMade),
  };
}

function listOf(components: NonNullable<ScreenModule['components']>, scope: Record<string, unknown>, onError: (message: string) => void): UIComponent[] {
  if (typeof components !== 'function') {
    return listComponents(fillComponents(components, { read: (path) => readPath(path, scope, onError), html: (source) => interpolate(source, scope, onError) }));
  }
  const [, braces] = (globalThis.UX_DEV !== false && /\{\{\s*([\w$.]+)\s*\}\}/.exec(String(components))) || [];
  if (braces) warnOnce(`[UXDriven] "{{ ${braces} }}" solo vale si "components" es una lista. En una función escribe el dato: text: ${braces}, o \`Hola, \${${braces}}\`.`);
  return listComponents(components(scope));
}

/** Un campo de `fields` como componente: `type: 'email'` es un `input` con `inputType: 'email'`. */
function fieldOf(name: string, { type = 'input', ...options }: ScreenField): UIComponent {
  const { pattern } = options as { pattern?: unknown };
  if (pattern instanceof RegExp) {
    // Viaja como texto, igual que en el JSON.
    if (globalThis.UX_DEV !== false && /[^gy]/.test(pattern.flags)) warnOnce(`[html] El campo "${name}" usa ${pattern}: las letras del final (${pattern.flags}) no se tienen en cuenta. Usa un validador propio.`);
    options = { ...options, pattern: pattern.source } as typeof options;
  }
  if (type === 'textarea') return { ...options, type: 'input', multiline: true, name } as UIComponent;
  if (INPUT_TYPES.includes(type)) return { ...options, type: 'input', inputType: type, name } as UIComponent;
  if (globalThis.UX_DEV !== false && !type.includes('-') && !['input', 'select', 'checkbox', 'radio', 'file'].includes(type)) {
    warnOnce(`[html] El campo "${name}" no se ve: no existe el tipo "${type}". Los hay de ${[...INPUT_TYPES, 'textarea', 'select', 'checkbox', 'radio', 'file'].join(', ')}.`);
  }
  return { ...options, type, name } as UIComponent;
}

/** Sustituye cada `{{ ruta.al.dato }}`. Solo rutas: para lógica está la plantilla como función. */
function interpolate(template: string, scope: Record<string, unknown>, onError: (message: string) => void): UIComponent {
  // Con un grupo de captura, `split` alterna texto y ruta.
  const parts = template.split(/\{\{(.*?)\}\}/s);
  const texts = parts.filter((_, i) => i % 2 === 0);
  const values = parts.filter((_, i) => i % 2 === 1).map((path) => readPath(path.trim(), scope, onError));
  return html(Object.assign(texts, { raw: texts }), ...values);
}

/** El título con sus datos, como texto (no es HTML). */
export const screenTitle = (module: ScreenModule, data: Record<string, unknown>): string =>
  (module.title ?? '').replace(/\{\{(.*?)\}\}/gs, (_, path) => String(readPath(path.trim(), data, () => undefined) ?? ''));

/** El dato en `ruta.al.dato`: entre propiedades propias, y las que calcula su clase (`get total()`). `t.clave` es un texto de la app, salvo que haya un dato llamado `t`. */
export function readPath(path: string, scope: Record<string, unknown>, onError: (message: string) => void): Content {
  if (!/^[\p{L}\p{N}_$]+(\.[\p{L}\p{N}_$]+)*$/u.test(path)) {
    onError(`"{{ ${path} }}" no es válido: solo admite el nombre de un dato. Para lógica, escribe "components" o "template" como función.`);
    return '';
  }
  const translate = Object.hasOwn(scope, 't') ? scope['t'] : t;
  if (path.startsWith('t.') && typeof translate === 'function') return translate(path.slice(2));
  let value: unknown = scope;
  for (const key of path.split('.')) {
    if (value === null) return null; // aún no hay dato, como `session.user` antes de entrar
    if (typeof value !== 'object' || value === null || !hasMember(value, key)) {
      onError(`"{{ ${path} }}" no existe: no está en "data", "fields" ni en los "stores" de la app.`);
      return '';
    }
    value = (value as Record<string, unknown>)[key];
  }
  if (typeof value === 'function') {
    onError(`"{{ ${path} }}" es una función. Para llamarla, escribe "components" o "template" como función; o conviértela en un dato calculado: get ${path.split('.').at(-1)}() { ... }.`);
    return '';
  }
  return value as Content;
}
