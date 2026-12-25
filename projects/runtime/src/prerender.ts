/**
 * Lo que usa `uxdriven build` para escribir en el HTML las pantallas ya
 * pintadas. Se ejecuta en Node, sin DOM: el HTML es texto. No forma parte del
 * widget ni de lo que importa una app. Ver scripts/lib/prerender.js.
 */
import './testing'; // pone el `UXDriven` que funciona sin navegador
import { DynamicViewerComponent, SCREEN_NAMES, ScreenModule, controls, expandComponents, i18n, readPath, scopeClassFor, scopeCss, screenTitle, session } from '@uxdriven/engine';
import type * as api from './api';
import { GuardedRoute, RouteTarget, isPrivate, routeProblem, toGuarded } from './lib/app/access';
import type { AppConfig } from './lib/app/create-app';
import { ScreenInstance } from './lib/screen/screen-instance';

export { scopeCss };
/** El CSS que el widget pone una vez en la página. */
export const baseCss = DynamicViewerComponent.component.styles!;

/** Lo que recibió `createApp`, o `undefined` si aún no se llamó. */
export const calls: AppConfig[] = [];
const global = globalThis as { UXDriven?: typeof api };
global.UXDriven = {
  ...global.UXDriven!,
  createApp(config) {
    calls.push(config);
    return { viewer: new EventTarget() as api.App['viewer'], go: () => undefined };
  },
};

/** `connect` cambia el HTML de un campo propio sin DOM. */
export const useControls = (connect: typeof controls.connect): void => void (controls.connect = connect);

/** Las pantallas de la app. Una sola, sin rutas, tiene `path` vacío. */
export function routesOf(config: AppConfig): Array<{ path: string; target: RouteTarget; isPublic: boolean }> {
  const table = config.routes ?? { '': 'screen' in config ? config : (Object.fromEntries(Object.entries(config).filter(([name]) => SCREEN_NAMES.includes(name))) as unknown as ScreenModule) };
  return Object.entries(table).map(([path, target]) => ({ path, target, isPublic: !/^(\*|403)$|\/:/.test(path) && !!target && !('from' in target) && !routeProblem(target) && !isPrivate(toGuarded(target)) && !toGuarded(target).guard }));
}

export const languagesOf = (config: AppConfig): string[] => Object.keys(config.i18n?.messages ?? {});

/** Prepara el idioma. Devuelve el de la página, si es la app quien lo decide. */
export async function configure(config: AppConfig, pageLanguage: string): Promise<string | undefined> {
  await i18n.configure({ locale: pageLanguage || 'es', ...config.i18n });
  return config.i18n && i18n.locale;
}

const storesOf = (config: AppConfig) => ({ ...(config.session ? { session } : {}), ...config.stores });

/** Los textos de fuera de la app: `<span data-text="carrito.total">`. */
export const pageText = (config: AppConfig, path: string): string => String(readPath(path, { ...storesOf(config) }, () => undefined) ?? '');

/** La pantalla con sus datos iniciales, como texto. `load` no se ejecuta. */
export async function renderRoute(config: AppConfig, path: string, target: RouteTarget) {
  const { screen } = toGuarded(target) as GuardedRoute;
  const module = typeof screen === 'function' ? await screen() : screen;
  if (!module) throw new Error('su función no devuelve la pantalla');
  const stores = storesOf(config);
  let title = '';
  const context = { route: { path: path || '/', params: {}, query: {} }, stores, go: () => undefined, setTitle: (text: string) => void (title = text) };
  const instance = new ScreenInstance({ ...module }, context, () => undefined, () => undefined);
  const section = expandComponents(instance.render(() => undefined)!);
  instance.close();
  const appTitle = !('template' in config || 'components' in config) && config.title && screenTitle({ title: config.title, template: '' }, stores);
  return {
    title: [title, appTitle].filter(Boolean).join(' · '),
    html: section.htmlComponent ?? '',
    css: section.cssComponent ?? '',
    id: section.id_DocumentHTMLCSS,
    scopeClass: scopeClassFor(section.id_DocumentHTMLCSS),
    /** Lo que el navegador cambia al conectar el formulario. */
    fields: (section.formMappings ?? []).map(({ domSelector, defaultValue, showIf, hideIf }) => ({ domSelector, value: defaultValue, isConditional: !!(showIf || hideIf) })),
  };
}
