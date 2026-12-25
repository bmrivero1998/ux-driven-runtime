import { Actions, SCREEN_NAMES, ScreenModule, ScreenRoute, Session, session, sessionControl } from '@uxdriven/engine';

/** Cómo importar una pantalla. Con `() => import(...)` se descarga solo al abrirla. */
export type ScreenSource = ScreenModule | (() => ScreenModule | Promise<ScreenModule>);

export interface GuardContext {
  route: ScreenRoute;
  session: Session;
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

/** Una ruta cuya pantalla describe tu servidor. Ver `docs/apps.md`. */
export interface ServerRoute extends Omit<GuardedRoute, 'screen'> {
  /** De dónde pedirla en cada visita, con `http`: `/screens/producto/:id`. Los `:param` son los de la ruta. */
  from: string;
  /** Lo que hacen sus botones, por su nombre. El servidor solo puede nombrarlas. */
  actions?: Actions<any, any> | object;
}

export type RouteTarget = ScreenSource | GuardedRoute | ServerRoute;

export const FORBIDDEN: ScreenModule = {
  title: '{{ t.ux.app.forbiddenTitle }}',
  template: '<h1>{{ t.ux.app.forbidden }}</h1><p><a href="/">{{ t.ux.app.home }}</a></p>',
};

const hasOptions = (target: RouteTarget): target is GuardedRoute | ServerRoute => 'screen' in target || 'from' in target;
export const toGuarded = (target: RouteTarget): GuardedRoute | ServerRoute => (hasOptions(target) ? target : { screen: target });

const ACCESS_NAMES = ['auth', 'roles', 'guard'] as const;
/** Nombres con los que se intenta proteger una pantalla, aquí o en otros frameworks. */
const ACCESS = /^(auth(enticated|orized|Required)?|(is|needs?|requires?)_?(auth|login|session|user|private|protected)\w*|loginRequired|roles?|guards?|permissions?|private|protected|canActivate|beforeEnter|middleware|privad[oa]|protegid[oa]|permisos?|rol)$/i;
export const isAccess = (name: string): boolean => ACCESS.test(name);

/**
 * Por qué no se puede abrir una ruta, si lo que pide para entrar está mal
 * escrito: sin decirlo, una pantalla privada quedaría abierta.
 */
export function routeProblem(target: RouteTarget, isRoute = hasOptions(target)): string | undefined {
  if (typeof target === 'function') return undefined;
  const known: string[] = [...('from' in target ? ['from', 'actions'] : ['screen']), ...ACCESS_NAMES];
  const unknown = Object.keys(target).filter((name) => (isRoute ? !known.includes(name) : !SCREEN_NAMES.includes(name) && isAccess(name)));
  if (unknown.length > 0) {
    return `no se abre: ${unknown.map((name) => `"${name}"`).join(', ')} no es una opción. Para que sea privada, { screen: () => import('./screens/...'), auth: true }; por rol, "roles: ['admin']"; con tu propia regla, "guard: ({ session }) => ...".`;
  }
  // Una condición sin valor es casi siempre un nombre mal escrito: `roles: ROLES.admn`.
  const empty = isRoute && ACCESS_NAMES.find((name) => name in target && ((target as GuardedRoute)[name] ?? '') === '');
  return empty ? `no se abre: "${empty}" no tiene valor. Pónselo, o quítalo si cualquiera puede entrar.` : undefined;
}

/** La dirección de `from` con los `:param` de la ruta. Los que no estén en `path` son un error al escribirla. */
export function serverUrl(from: string, params: Record<string, string>): string {
  return from.replace(/:([A-Za-z_]\w*)/g, (_, name) => encodeURIComponent(params[name]));
}
export function fromProblem(path: string, target: RouteTarget): string | undefined {
  if (!('from' in target)) return undefined;
  if (typeof target.from !== 'string' || !target.from) return `necesita en "from" la dirección de su pantalla: { from: '/screens/promo' }.`;
  const missing = [...target.from.matchAll(/:([A-Za-z_]\w*)/g)].find(([param]) => !path.split('/').includes(param));
  return missing && `pide "${target.from}", y "${missing[0]}" no está en la ruta.`;
}

export const isPrivate = ({ auth, roles }: GuardedRoute | ServerRoute): boolean => !!(auth || roles);

/** ¿Es la pantalla para entrar? */
export const isLogin = (path: string): boolean => {
  const control = sessionControl();
  const clean = (route: string) => route.split(/[?#]/)[0].replace(/(?!^)\/+$/, '');
  return !!control && clean(path) === clean(control.config.loginRoute ?? '/login');
};

/** Decide si se abre la ruta: `true`, `false` si falta permiso, o la ruta a la que ir. */
export async function checkAccess(entry: GuardedRoute | ServerRoute, context: GuardContext, here: string): Promise<boolean | string> {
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
