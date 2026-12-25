import { ScreenModule, ScreenRoute, Session, session, sessionControl } from '@uxdriven/engine';

/** Cómo importar una pantalla. Con `() => import(...)` se descarga solo al abrirla. */
export type ScreenSource = ScreenModule | (() => ScreenModule | Promise<ScreenModule>);

export interface GuardContext {
  route: ScreenRoute;
  session: Session;
  shared: Record<string, any>;
}

/** Una ruta con condiciones para entrar. Son comodidad para el usuario: quien protege los datos es el servidor. */
export interface GuardedRoute {
  /** El archivo de pantalla: `() => import('./screens/cuenta.js')`. */
  screen: ScreenSource;
  /** Solo con sesión. */
  auth?: boolean;
  /** Solo con este rol, o con alguno de estos. */
  roles?: string | string[];
  /** `true` para entrar, `false` si no tiene permiso, u otra ruta a la que ir. */
  guard?: (context: GuardContext) => boolean | string | Promise<boolean | string>;
}

export type RouteTarget = ScreenSource | GuardedRoute;

export const FORBIDDEN: ScreenModule = {
  title: '{{ t.ux.app.forbiddenTitle }}',
  template: '<h1>{{ t.ux.app.forbidden }}</h1><p><a href="/">{{ t.ux.app.home }}</a></p>',
};

export const toGuarded = (target: RouteTarget): GuardedRoute => ('screen' in target ? target : { screen: target });
export const isPrivate = ({ auth, roles }: GuardedRoute): boolean => !!(auth || roles);

/** ¿Es la pantalla para entrar? */
export const isLogin = (path: string): boolean => {
  const control = sessionControl();
  const clean = (route: string) => route.split(/[?#]/)[0].replace(/(?!^)\/+$/, '');
  return !!control && clean(path) === clean(control.config.loginRoute ?? '/login');
};

/** Decide si se abre la ruta: `true`, `false` si falta permiso, o la ruta a la que ir. */
export async function checkAccess(entry: GuardedRoute, context: GuardContext, here: string): Promise<boolean | string> {
  const { path } = context.route;
  const mustWait = isPrivate(entry) || entry.guard || isLogin(path);
  if (mustWait) await sessionControl()?.restored();
  if (isLogin(path)) {
    if (session.isLoggedIn) return afterLogin(context.route);
  } else if (isPrivate(entry)) {
    if (!session.isLoggedIn) return loginUrl(here);
    if (entry.roles && !session.hasRole(...[entry.roles].flat())) return false;
  }
  if (!entry.guard) return true;
  const answer = await entry.guard(context);
  return typeof answer === 'string' ? answer : answer === true;
}

/** `loginRoute` con la pantalla a la que volver. */
export function loginUrl(here: string): string {
  const { loginRoute = '/login', nextParam = 'next' } = sessionControl()?.config ?? {};
  return `${loginRoute}${loginRoute.includes('?') ? '&' : '?'}${nextParam}=${encodeURIComponent(here)}`;
}

export function afterLogin(route: ScreenRoute): string {
  const { nextParam = 'next', afterLogin: home = '/' } = sessionControl()?.config ?? {};
  return internalPath(route.query[nextParam]) ?? home;
}

/**
 * La ruta, si es de esta misma web; si no, `null`. Viene de la URL, que
 * cualquiera puede escribir: `//otra.com`, `/\otra.com` o `javascript:...` no
 * deben llevar al usuario a otro sitio.
 */
export function internalPath(value: string | undefined): string | null {
  const isLocal = (path: string) => /^\/(?![/\\])/.test(path);
  if (!value || !isLocal(value)) return null;
  const url = new URL(value, location.origin);
  const path = url.pathname + url.search + url.hash;
  // Se mira otra vez ya resuelta: "/.//otra.com" se vuelve "//otra.com".
  return url.origin === location.origin && isLocal(path) ? path : null;
}
