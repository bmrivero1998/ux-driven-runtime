import { InputComponent, SelectComponent, CheckboxComponent, FileComponent, RadioComponent, UIComponent } from '../models/component.model';
import { ApiDrivenContent } from '../models/dynamic-content.model';
import { ActionHandler, Content, toComponents } from '../extensions/registry';
import { t } from '../i18n/i18n';
import { html } from './authoring';

type FieldOptions<T> = Omit<T, 'name' | 'type'>;

/** Un campo de `fields`. Sin `type` es un `input`; su nombre es la clave. */
export type ScreenField =
  | (FieldOptions<InputComponent> & { type?: 'input' })
  | (FieldOptions<SelectComponent> & { type: 'select' })
  | (FieldOptions<CheckboxComponent> & { type: 'checkbox' })
  | (FieldOptions<RadioComponent> & { type: 'radio' })
  | (FieldOptions<FileComponent> & { type: 'file' })
  | { type: `${string}-${string}`; [option: string]: unknown };

/**
 * Un archivo de pantalla: un módulo que exporta estas constantes, siempre con
 * estos nombres. Solo `template` es obligatoria. Ver `docs/javascript.md`.
 */
export interface ScreenModule {
  /** Título de la pestaña, en una app con rutas. Admite `{{ dato }}`. */
  title?: string;
  /** Identifica la pantalla y su formulario. Por defecto `screen`. */
  id?: string;
  data?: Record<string, any>;
  styles?: string;
  /** Texto con `{{ dato }}` y `{{ t.clave }}`, o una función si necesitas listas o condiciones. */
  template: string | ((data: any) => Content);
  /** Una función si dependen de los datos o del idioma: `({ t }) => ({ nombre: { label: t('nombre') } })`. */
  fields?: Record<string, ScreenField> | ((data: any) => Record<string, ScreenField>);
  /** Por el nombre del botón. `load` se ejecuta al abrir la pantalla y `submit`, al enviar un formulario válido. */
  actions?: Record<string, ActionHandler>;
}

export const SCREEN_NAMES = ['id', 'title', 'data', 'styles', 'template', 'fields', 'actions'];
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
  const { template, styles } = module;
  if (typeof template !== 'string' && typeof template !== 'function') {
    throw new Error('La pantalla necesita exportar "template": un texto o una función.');
  }

  const fields: Record<string, UIComponent> = {};
  const scope: Record<string, unknown> = { t, ...data, fields };
  for (const [name, options] of Object.entries((typeof module.fields === 'function' ? module.fields(scope) : module.fields) ?? {})) {
    fields[name] = { type: 'input', ...options, name } as UIComponent;
  }
  const content = typeof template === 'function' ? template(scope) : interpolate(template, scope, onError);

  return {
    id_DocumentHTMLCSS: screenId(module),
    renderType: 'dynamic',
    ...(styles ? { cssComponent: styles } : {}),
    components: toComponents(content),
  };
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

/** El dato en `ruta.al.dato`, solo entre propiedades propias. `t.clave` es un texto de la app, salvo que haya un dato llamado `t`. */
export function readPath(path: string, scope: Record<string, unknown>, onError: (message: string) => void): Content {
  if (!/^[\p{L}\p{N}_$]+(\.[\p{L}\p{N}_$]+)*$/u.test(path)) {
    onError(`"{{ ${path} }}" no es válido: solo admite el nombre de un dato. Para lógica, escribe "template" como función.`);
    return '';
  }
  const translate = Object.hasOwn(scope, 't') ? scope['t'] : t;
  if (path.startsWith('t.') && typeof translate === 'function') return translate(path.slice(2));
  let value: unknown = scope;
  for (const key of path.split('.')) {
    if (value === null) return ''; // aún no hay dato, como `session.user` antes de entrar
    if (typeof value !== 'object' || value === null || !Object.hasOwn(value, key)) {
      onError(`"{{ ${path} }}" no existe: no está en "data", "fields" ni en los "stores" de la app.`);
      return '';
    }
    value = (value as Record<string, unknown>)[key];
  }
  return value as Content;
}
