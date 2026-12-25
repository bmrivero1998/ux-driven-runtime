import { ActionContext, HttpConfig, HttpError, I18nConfig, Observer, SCREEN_NAMES, ScreenContext, ScreenModule, ScreenRoute, SessionConfig, frameworkText, http, i18n, readPath, screenTitle, session, sessionControl } from '@uxdriven/engine';
import { closeDialogs } from '../dialogs/dialogs';
import { state as dialogState } from '../dialogs/state';
import { toast } from '../dialogs/toast';
import { FORBIDDEN, GuardedRoute, RouteTarget, afterLogin, checkAccess, isAccess, isLogin, isPrivate, loginUrl, routeProblem, toGuarded } from './access';
import { logErrors } from '../widget/log-errors';
import { visit } from '../screen/screen-instance';
import { UXDrivenViewerElement } from '../widget/viewer-element';
import { RouteTable } from './routes';

export interface AppOptions {
  /** Dónde se pinta. Por defecto `#app`. */
  root?: string | HTMLElement;
  /** Cada `store` con el nombre que usarán las plantillas: `{{ carrito.total }}`. */
  stores?: Record<string, object>;
  /** Hojas de estilo para toda la app (Bootstrap, la tuya...). */
  stylesheets?: string[];
  /** Nombre de la app, para el título de la pestaña. Admite `{{ t.clave }}`. */
  title?: string;
  /** Carpeta donde se publica, si no es la raíz del sitio: `/mi-app`. Por defecto, la que se indicó al compilar. */
  base?: string;
  /** Cómo hablar con tu API: configura `UXDriven.http`. */
  http?: HttpConfig;
  /** Cómo entra el usuario: configura `UXDriven.session`, que las plantillas ven como `session`. */
  session?: SessionConfig;
  /** El idioma y los textos: configura `UXDriven.i18n`. */
  i18n?: I18nConfig;
  /**
   * Qué hacer cuando una acción falla y no captura su error. Por defecto, un aviso con el mensaje del servidor o uno
   * general; el detalle queda en la consola. `false` no muestra nada.
   */
  onError?: ((error: unknown, context: ActionContext) => void) | false;
}

/** Varias pantallas, en `routes`; o una sola, en `screen` o escrita aquí mismo: `createApp({ data, template, actions })`. */
export type AppConfig = AppOptions &
  (
    | {
        /** Las pantallas por su ruta: `/`, `/producto/:id`, `*` para "no encontrada" y `403` para "sin permiso". */
        routes: Record<string, RouteTarget>;
      }
    | (GuardedRoute & { routes?: undefined })
    | (ScreenModule & { routes?: undefined })
  );

export interface App {
  /** El `<ux-driven-viewer>` donde se pintan las pantallas. */
  viewer: UXDrivenViewerElement;
  /** Cambia de pantalla: `app.go('/contacto')`. */
  go: ScreenContext['go'];
}

const NOT_FOUND: ScreenModule = {
  title: '{{ t.ux.app.notFound }}',
  template: '<h1>{{ t.ux.app.notFound }}</h1><p><a href="/">{{ t.ux.app.home }}</a></p>',
};
const LOAD_FAILED: ScreenModule = {
  title: '{{ t.ux.app.loadFailed }}',
  template:
    '<h1>{{ t.ux.app.loadFailed }}</h1><p>{{ t.ux.app.checkConnection }}</p><button type="button" data-dynamic-action="retry">{{ t.ux.retry }}</button>',
  // Se recarga todo: el navegador puede recordar un import() fallido.
  actions: { retry: () => location.reload() },
};

/** Los mensajes de `HttpError` son para el usuario; los de otros errores, para quien programa. */
const showError = (error: unknown): void => toast(error instanceof HttpError ? error.message : frameworkText('app.actionFailed'), { type: 'error' });

const MAX_REDIRECTS = 10;

const APP_NAMES = ['routes', 'root', 'stores', 'stylesheets', 'title', 'base', 'http', 'session', 'i18n', 'onError'];

/** Las rutas de la app. Una sola pantalla se ve en cualquier dirección. */
function routesOf(config: AppConfig): Record<string, RouteTarget> {
  const names = Object.keys(config);
  if (names.includes('shared')) {
    throw new Error('createApp: "shared" ya no existe. Para datos de varias pantallas usa un store: export const visita = UXDriven.store({ nombre: "" }), y regístralo con stores: { visita }.');
  }
  const { routes } = config;
  if (!routes && !('screen' in config) && !('template' in config)) {
    throw new Error("createApp necesita qué mostrar: { routes: { '/': () => import('./screens/inicio.js') } }, o una sola pantalla: { template, data, actions }.");
  }
  const screenNames = routes ? [] : 'screen' in config ? ['screen', 'auth', 'roles', 'guard'] : SCREEN_NAMES;
  const unknown = names.filter((name) => !APP_NAMES.includes(name) && !screenNames.includes(name));
  const access = unknown.find(isAccess);
  if (access) {
    throw new Error(`createApp: "${access}" no protege nada aquí. Va en cada ruta: routes: { '/cuenta': { screen: () => import('./screens/cuenta.js'), auth: true } }. También hay "roles" y "guard".`);
  }
  if (unknown.length > 0) console.warn(`[app] createApp no conoce ${unknown.map((name) => `"${name}"`).join(', ')}, y no se usa. Las opciones son: ${[...APP_NAMES, ...screenNames].join(', ')}.`);
  return routes ?? { '*': Object.fromEntries(Object.entries(config).filter(([name]) => screenNames.includes(name))) as unknown as RouteTarget };
}

/**
 * Arranca una app de varias pantallas, cada una con su URL: `createApp({ routes: { '/': () => import('./screens/inicio.js') } })`.
 * De una sola, sin rutas: `createApp({ data, template, actions })`.
 */
export function createApp(config: AppConfig): App {
  const root = typeof config.root === 'object' ? config.root : document.querySelector<HTMLElement>(config.root ?? '#app');
  if (!root) throw new Error(`createApp: no existe el elemento "${config.root ?? '#app'}" en la página.`);

  const table = routesOf(config);
  for (const [path, target] of Object.entries(table)) {
    if (!/object|function/.test(typeof target) || !target) throw new Error(`createApp: la ruta "${path}" necesita una pantalla: () => import('./screens/...').`);
    const problem = routeProblem(target);
    if (problem) throw new Error(`createApp: la ruta "${path}" ${problem}`);
  }
  const routes = new RouteTable(table);
  // La escribe `npm run build:app` cuando se compila para una carpeta.
  const builtFor = document.querySelector<HTMLMetaElement>('meta[name="ux-base"]')?.content;
  const base = `/${(config.base ?? builtFor ?? '').replace(/^\/+|\/+$/g, '')}`.replace(/^\/$/, '');
  if (config.http) http.config = config.http;
  const languageReady = config.i18n && i18n.configure(config.i18n);
  if (config.session) session.configure(config.session);
  else if (Object.values(table).some((target) => isPrivate(toGuarded(target))) && !sessionControl()) {
    throw new Error('createApp: hay rutas con "auth" o "roles", pero falta configurar "session".');
  }
  const stores = { ...(sessionControl() ? { session } : {}), ...config.stores };
  const viewer = document.createElement('ux-driven-viewer') as UXDrivenViewerElement;
  if (config.stylesheets) viewer.stylesheets = config.stylesheets;
  logErrors(viewer, 'app');
  // Recibe el foco al cambiar de pantalla, para que un lector de pantalla siga desde ahí.
  viewer.tabIndex = -1;
  viewer.style.outline = 'none';
  root.replaceChildren(viewer);

  /** La ruta dentro de la app: sin `base`. */
  const pathOf = (url: URL): string => {
    const inside = base && (url.pathname === base || url.pathname.startsWith(`${base}/`));
    return (inside ? url.pathname.slice(base.length) : url.pathname) || '/';
  };

  let navigation = 0;
  let current = '';
  let opening: Promise<void>;
  let currentEntry: GuardedRoute = { screen: NOT_FOUND };
  let redirects = 0;

  async function open(isFirst: boolean): Promise<void> {
    const id = ++navigation;
    const url = new URL(location.href);
    current = url.pathname + url.search;
    const path = pathOf(url);
    const match = routes.match(path);
    const route: ScreenRoute = { path, params: match?.params ?? {}, query: Object.fromEntries(url.searchParams) };
    const entry = (currentEntry = toGuarded(match?.target ?? routes.fallback ?? NOT_FOUND));
    if (entry.screen === NOT_FOUND) console.warn(`[app] Ninguna ruta coincide con "${path}", y la app no tiene "*".`);

    let module: ScreenModule;
    try {
      const access = await checkAccess(entry, { route, session }, url.pathname + url.search + url.hash);
      if (id !== navigation) return opening;
      if (typeof access === 'string') {
        if (++redirects > MAX_REDIRECTS) throw new Error(`Las rutas se redirigen entre sí sin fin: la última, de "${path}" a "${access}".`);
        leave(access);
        return id === navigation ? undefined : opening; // la otra pantalla
      }
      const { screen } = access ? entry : toGuarded(routes.forbidden ?? FORBIDDEN);
      module = typeof screen === 'function' ? await screen() : screen;
      if (!module) throw new Error(`[app] La función de la ruta "${path}" no devuelve la pantalla. Quita las llaves: () => import('./screens/...').`);
      const misplaced = routeProblem(module, false);
      if (misplaced) {
        console.error(`[app] La ruta "${path}" ${misplaced} Va en "routes", no en el archivo de la pantalla.`);
        module = FORBIDDEN;
      }
    } catch (error) {
      console.error(error);
      module = LOAD_FAILED;
    }
    if (languageReady) await languageReady; // para no enseñar las claves de los textos
    if (id !== navigation) return opening; // mientras cargaba se fue a otra

    redirects = 0;
    viewer.screenContext = {
      route,
      stores,
      go,
      onError: config.onError === false ? undefined : (config.onError ?? showError),
      setTitle: (title) => {
        // El de una sola pantalla escrita ahí mismo ya es el suyo.
        const appTitle = !('template' in config) && config.title && screenTitle({ title: config.title, template: '' }, stores);
        if (id === navigation) document.title = [title, appTitle].filter(Boolean).join(' · ') || document.title;
      },
    };
    if (!isFirst) closeDialogs(); // las que se abrieron mientras se descargaba
    dialogState.context = viewer.screenContext;
    viewer.screen = { ...module };
    markCurrentLinks(url);

    const scroll = Number(history.state?.scroll) || 0;
    requestAnimationFrame(() => {
      if (id !== navigation) return;
      window.scrollTo(0, scroll);
      if (!isFirst) viewer.focus({ preventScroll: true });
    });
  }

  function go(to: string, options: { replace?: boolean } = {}): void {
    const url = new URL(to, location.href);
    // Sin rutas, otra dirección es otra página.
    if (url.origin !== location.origin || (!config.routes && url.pathname !== location.pathname)) return visit(url.href);
    if (base && !url.pathname.startsWith(`${base}/`)) url.pathname = base + url.pathname;
    clearTimeout(scrollTimer);
    if (options.replace || url.href === location.href) {
      history.replaceState({}, '', url);
    } else {
      saveScroll();
      history.pushState({}, '', url);
    }
    navigate();
  }

  /** Abre la pantalla de la URL actual y cierra las ventanas de la anterior. */
  function navigate(): void {
    opening = open(false);
    closeDialogs(opening);
  }

  /** Sale de la pantalla sin dejarla en el historial. La de entrar puede ser del servidor, no de la app. */
  function leave(to: string): void {
    const url = new URL(to, location.href);
    if (isLogin(url.pathname) && !routes.match(url.pathname)) visit(url.href);
    else go(to, { replace: true });
  }

  const control = sessionControl();
  if (control) {
    control.onChange = (change) => {
      const { config: options } = control;
      const url = new URL(location.href);
      if (change === 'expired') {
        if (!isLogin(pathOf(url))) leave(loginUrl(current + url.hash));
      } else if (change === 'login' && isLogin(pathOf(url))) {
        leave(afterLogin({ path: '', params: {}, query: Object.fromEntries(url.searchParams) }));
      } else if (isPrivate(currentEntry) || currentEntry.guard) {
        if (change === 'logout' && isPrivate(currentEntry)) leave(options.afterLogout ?? options.loginRoute ?? '/login');
        else navigate(); // entró otra persona, o cambió lo que mira el `guard`
      } else if (change === 'logout') closeDialogs(); // podían mostrar datos suyos
    };
  }

  // El navegador no puede devolver el scroll solo: el contenido se pinta después.
  history.scrollRestoration = 'manual';
  let scrollTimer: ReturnType<typeof setTimeout> | undefined;
  const saveScroll = () => history.replaceState({ ...history.state, scroll: window.scrollY }, '');
  window.addEventListener('scroll', () => {
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(saveScroll, 100);
  });

  window.addEventListener('popstate', () => {
    clearTimeout(scrollTimer);
    // Un cambio solo de `#ancla` no es otra pantalla.
    if (location.pathname + location.search !== current) navigate();
  });

  // En captura, antes que el visor: él cancela los enlaces para que decida el host.
  document.addEventListener(
    'click',
    (event) => {
      const link = (event.target as Element | null)?.closest?.('a');
      if (!(link instanceof HTMLAnchorElement) || !link.href || link.getAttribute('href')!.startsWith('#')) return;
      if (viewer.contains(link)) event.stopPropagation();

      const plainClick = event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;
      const url = new URL(link.href);
      if (event.defaultPrevented || !plainClick || link.hasAttribute('download') || (link.target && link.target !== '_self')) return;
      if (url.origin !== location.origin || !routes.match(pathOf(url))) return;
      event.preventDefault();
      go(url.href);
    },
    true,
  );

  /** Los enlaces de la página (el menú) a la pantalla abierta llevan `aria-current="page"`. */
  function markCurrentLinks(url: URL): void {
    document.querySelectorAll<HTMLAnchorElement>('a[href]').forEach((link) => {
      if (viewer.contains(link)) return;
      const target = new URL(link.href);
      const isCurrent = target.origin === url.origin && !target.hash && pathOf(target) === pathOf(url);
      if (isCurrent) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
  }

  const paintPage = () => bindPageTexts(root, stores);
  if (languageReady) void languageReady.then(paintPage);
  else paintPage();
  void open(true);
  return { viewer, go };
}

/**
 * Lo que está fuera de la app (el menú) también puede mostrar datos:
 * `<span data-text="carrito.total">0</span>`, y textos: `data-text="t.menu.inicio"`.
 * Se escribe como texto.
 */
function bindPageTexts(root: HTMLElement, scope: Record<string, unknown>): void {
  document.querySelectorAll<HTMLElement>('[data-text]').forEach((element) => {
    if (root.contains(element)) return;
    const path = element.dataset['text']!.trim();
    const paint = () => {
      const value = observer.track(() => String(readPath(path, scope, (message) => console.warn(`[app] ${message}`)) ?? ''));
      if (element.textContent !== value) element.textContent = value;
    };
    const observer = new Observer(paint);
    paint();
  });
}
