import { ActionContext, HttpConfig, HttpError, I18nConfig, LocalLink, Observer, SCREEN_NAMES, ScreenContext, ScreenModule, ScreenRoute, SessionConfig, describedScreen, findAnchor, frameworkText, http, i18n, readPath, routeLinks, screenTitle, scrollToAnchor, session, sessionControl } from '@uxdriven/engine';
import { closeDialogs } from '../dialogs/dialogs';
import { state as dialogState } from '../dialogs/state';
import { toast } from '../dialogs/toast';
import { FORBIDDEN, GuardedRoute, RouteTarget, ServerRoute, afterLogin, checkAccess, fromProblem, isAccess, isLogin, isPrivate, loginUrl, routeProblem, serverUrl, toGuarded } from './access';
import { logErrors } from '../widget/log-errors';
import { visit } from '../screen/screen-instance';
import { UXDrivenViewerElement, ViewerProperties } from '../widget/viewer-element';
import { atAnchor, focusAnchor, keepPlaced, keepPosition } from './page-position';
import { RouteTable } from './routes';

/** Lo que se puede ajustar del visor de una app. Son sus propiedades: ver docs/getting-started.md. */
export type ViewerOptions = Pick<
  ViewerProperties,
  'showBackToTop' | 'backToTopThreshold' | 'scrollOffset' | 'gridGap' | 'errorClass' | 'successClass' | 'allowedOrigins' | 'debug' | 'formStateDebounce'
>;

export interface AppOptions {
  /** Dónde se pinta. Por defecto `#app`. */
  root?: string | HTMLElement;
  /** Cada `store` con el nombre que usarán las plantillas: `{{ carrito.total }}`. */
  stores?: Record<string, object>;
  /** Hojas de estilo para toda la app (Bootstrap, la tuya...). */
  stylesheets?: string[];
  /** Nombre de la app, para el título de la pestaña. Admite `{{ t.clave }}`. */
  title?: string;
  /** Opciones del visor donde se pintan las pantallas: `{ showBackToTop: true, scrollOffset: 72, successClass: '' }`. */
  viewer?: ViewerOptions;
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
  onError?: ((error: unknown, context: ActionContext) => unknown) | false;
}

/** Varias pantallas, en `routes`; o una sola, en `screen` o escrita aquí mismo: `createApp({ data, components, actions })`. */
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
/** No hubo respuesta. Lo demás es un fallo del código, y revisar la conexión no lo arregla. */
const isOffline = (error: unknown): boolean =>
  error instanceof HttpError
    ? error.status === 0
    : error instanceof TypeError && /^(Failed to fetch|error loading dynamically|Importing a module script failed|NetworkError|Load failed)/i.test(error.message);
const loadFailed = (error: unknown): ScreenModule => ({
  title: '{{ t.ux.app.loadFailed }}',
  template:
    '<h1>{{ t.ux.app.loadFailed }}</h1><p>{{ t.ux.app.' + (isOffline(error) ? 'checkConnection' : 'actionFailed') + ' }}</p><button type="button" data-dynamic-action="retry">{{ t.ux.retry }}</button>',
  // Se recarga todo: el navegador puede recordar un import() fallido.
  actions: { retry: () => location.reload() },
});

/** Los mensajes de `HttpError` son para el usuario; los de otros errores, para quien programa. */
const showError = (error: unknown) => toast(error instanceof HttpError ? error.message : frameworkText('app.actionFailed'), { type: 'error' });

const MAX_REDIRECTS = 10;

const APP_NAMES = ['routes', 'root', 'stores', 'stylesheets', 'title', 'viewer', 'base', 'http', 'session', 'i18n', 'onError'];

/** La pantalla está escrita ahí mismo. */
const isScreen = (config: object): boolean => 'template' in config || 'components' in config;

/** Las rutas de la app. Una sola pantalla se ve en cualquier dirección. */
function routesOf(config: AppConfig): Record<string, RouteTarget> {
  const names = Object.keys(config);
  if (globalThis.UX_DEV !== false && names.includes('shared')) {
    throw new Error('createApp: "shared" ya no existe. Para datos de varias pantallas usa un store: export const visita = UXDriven.store({ nombre: "" }), y regístralo con stores: { visita }.');
  }
  const { routes } = config;
  if (!routes && !('screen' in config) && !isScreen(config)) {
    throw new Error("createApp necesita qué mostrar: { routes: { '/': () => import('./screens/inicio.js') } }, o una sola pantalla: { components, data, actions }.");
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
 * De una sola, sin rutas: `createApp({ data, components, actions })`.
 */
export function createApp(config: AppConfig): App {
  const root = typeof config.root === 'object' ? config.root : document.querySelector<HTMLElement>(config.root ?? '#app');
  if (!root) throw new Error(`createApp: no existe el elemento "${config.root ?? '#app'}" en la página.`);

  const table = routesOf(config);
  for (const [path, target] of Object.entries(table)) {
    if (!/object|function/.test(typeof target) || !target) throw new Error(`createApp: la ruta "${path}" necesita una pantalla: () => import('./screens/...').`);
    const problem = routeProblem(target) ?? fromProblem(path, target);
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
  // Una app tiene su propio diseño: ni el botón "volver arriba" ni los campos en verde al rellenarlos se ponen solos.
  Object.assign(viewer, { showBackToTop: false, successClass: '' }, config.viewer);
  if (config.stylesheets) viewer.stylesheets = config.stylesheets;
  logErrors(viewer, 'app');
  // Recibe el foco al cambiar de pantalla, para que un lector de pantalla siga desde ahí.
  viewer.tabIndex = -1;
  viewer.style.outline = 'none';
  /** La primera pantalla, que la compilación dejó pintada en el HTML (scripts/lib/prerender.js): se ve hasta que la app pinta la suya, con esos mismos nodos. */
  let painted = root.querySelector<HTMLElement>(':scope > [data-ux-prerender]');
  if (painted) {
    viewer.style.display = 'none'; // aún vacío: que no ocupe sitio al lado
    painted.before(viewer);
    for (const node of [...root.childNodes]) if (node !== painted && node !== viewer) node.remove();
  } else root.replaceChildren(viewer);
  /** Se va a ver otra cosa. */
  const dropPainted = () => {
    painted?.remove();
    painted = null;
    viewer.style.display = '';
  };

  /** La ruta dentro de la app: sin `base`. */
  const pathOf = (url: URL): string => {
    const inside = base && (url.pathname === base || url.pathname.startsWith(`${base}/`));
    return (inside ? url.pathname.slice(base.length) : url.pathname) || '/';
  };

  /** En las pantallas se escribe `/contacto` aunque la app esté en `/mi-app`. */
  const addBase = (url: URL): void => {
    if (base && url.pathname !== base && !url.pathname.startsWith(`${base}/`)) url.pathname = base + url.pathname;
  };

  let navigation = 0;
  let current = '';
  let opening: Promise<void>;
  let currentEntry: GuardedRoute | ServerRoute = { screen: NOT_FOUND };
  let redirects = 0;
  /** Se cancela al ir a otra pantalla: la descripción de esta ya no hace falta. */
  let leaving = new AbortController();
  /** Se ve la pantalla de `current`, y no un fallo ni "sin permiso": un enlace a ella no tiene que volver a abrirla. */
  let isShown = false;

  async function load(entry: GuardedRoute | ServerRoute, route: ScreenRoute): Promise<ScreenModule> {
    const { path, params } = route;
    if ('from' in entry) {
      const { signal } = leaving;
      const url = serverUrl(entry.from, params);
      try {
        return { ...describedScreen(await http.get(url, { signal })), actions: entry.actions };
      } catch (error) {
        if (!(error instanceof HttpError)) throw new Error(`[app] La ruta "${path}", que pide "${url}": ${error instanceof Error ? error.message : error}`);
        if (error.status !== 404) throw error;
        // No existe ese producto: como una dirección que no existe.
        console.warn(`[app] "${url}" respondió 404, y la ruta "${path}" no se encuentra.`);
        const fallback = toGuarded(routes.fallback ?? NOT_FOUND);
        return load(fallback === entry || isPrivate(fallback) || fallback.guard ? { screen: NOT_FOUND } : fallback, route);
      }
    }
    const { screen } = entry;
    const module = typeof screen === 'function' ? await screen() : screen;
    if (!module) throw new Error(`[app] La función de la ruta "${path}" no devuelve la pantalla. Quita las llaves: () => import('./screens/...').`);
    return module;
  }

  async function open(isFirst: boolean): Promise<void> {
    const id = ++navigation;
    leaving.abort();
    const { signal } = (leaving = new AbortController());
    const url = new URL(location.href);
    current = url.pathname + url.search;
    const path = pathOf(url);
    const match = routes.match(path);
    const route: ScreenRoute = { path, params: match?.params ?? {}, query: Object.fromEntries(url.searchParams) };
    const entry = (currentEntry = toGuarded(match?.target ?? routes.fallback ?? NOT_FOUND));
    if ('screen' in entry && entry.screen === NOT_FOUND) console.warn(`[app] Ninguna ruta coincide con "${path}", y la app no tiene "*".`);

    if (!isFirst || routes.match(painted?.dataset['uxPrerender'] ?? '')?.target !== match?.target) dropPainted();

    let module: ScreenModule;
    let isRight = true;
    isShown = false;
    try {
      const access = await checkAccess(entry, { route, session }, url.pathname + url.search + url.hash);
      if (id !== navigation) return opening;
      if (typeof access === 'string') {
        if (++redirects > MAX_REDIRECTS) throw new Error(`Las rutas se redirigen entre sí sin fin: la última, de "${path}" a "${access}".`);
        leave(access);
        return id === navigation ? undefined : opening; // la otra pantalla
      }
      isRight = access;
      module = await load(access ? entry : toGuarded(routes.forbidden ?? FORBIDDEN), route);
      const misplaced = routeProblem(module, false);
      if (misplaced) {
        console.error(`[app] La ruta "${path}" ${misplaced} Va en "routes", no en el archivo de la pantalla.`);
        module = FORBIDDEN;
      }
    } catch (error) {
      if (signal.aborted) return opening; // ya se fue a otra
      console.error(error);
      module = loadFailed(error);
      isRight = false;
    }
    if (languageReady) await languageReady; // para no enseñar las claves de los textos
    if (id !== navigation) return opening; // mientras cargaba se fue a otra

    redirects = 0;
    if (!isRight) dropPainted();
    // Mientras se descargaba la app, el usuario ya pudo moverse por la página: se queda donde está.
    const hasMoved = !!painted && (painted.hasAttribute('data-ux-moved') || (window.scrollY > 0 && typeof history.state?.scroll !== 'number' && !location.hash));
    const prerendered = painted ?? undefined;
    painted = null; // lo quita el visor
    viewer.style.display = '';
    viewer.screenContext = {
      prerendered,
      route,
      stores,
      go,
      onError: config.onError === false ? undefined : (config.onError ?? showError),
      setTitle: (title) => {
        // El de una sola pantalla escrita ahí mismo ya es el suyo.
        const appTitle = !isScreen(config) && config.title && screenTitle({ title: config.title, template: '' }, stores);
        const fullTitle = [title, appTitle].filter(Boolean).join(' · ');
        if (id === navigation && fullTitle && fullTitle !== document.title) document.title = fullTitle;
      },
    };
    if (!isFirst) closeDialogs(); // las que se abrieron mientras se descargaba
    dialogState.context = viewer.screenContext;
    viewer.screen = { ...module };
    isShown = isRight;
    markCurrentLinks(url);

    requestAnimationFrame(() => {
      if (id !== navigation) return;
      // Si una pieza de la pantalla nueva ya tomó el foco, es suyo.
      if (!isFirst && !viewer.contains(document.activeElement)) viewer.focus({ preventScroll: true });
      if (hasMoved) placing.abort(), leavePosition();
      else placePage();
    });
  }

  /** Mientras la página se está colocando, lo que se ve no es donde la dejó el usuario. */
  let placing = new AbortController();
  /** Donde estaba, si se vuelve a ella; si no, el ancla de la URL o arriba. */
  function placePage(): void {
    placing.abort();
    applyOffset();
    const scroll = history.state?.scroll;
    const goesToAnchor = typeof scroll !== 'number' && location.hash.length > 1;
    if (!goesToAnchor) saveScroll(scroll ?? 0); // también las que nunca se movieron
    placing = goesToAnchor ? keepPlaced(viewer, atAnchor()) : keepPosition(viewer, scroll ?? 0);
  }

  /** Las anclas las sigue el navegador, que del visor no sabe nada, pero sí respeta `scroll-padding-top`. */
  function applyOffset(): void {
    if (viewer.scrollOffset) document.documentElement.style.scrollPaddingTop = `${viewer.scrollOffset}px`;
  }

  /** ¿Es la pantalla que se ve? */
  const isHere = (url: URL) => isShown && url.origin === location.origin && url.pathname + url.search === current;

  /** Otro sitio de la misma pantalla: no se vuelve a abrir, y lo escrito sigue ahí. Lo hace el navegador, como en cualquier página. */
  function goToAnchor(url: URL, replace?: boolean): void {
    leavePosition();
    closeDialogs();
    if (replace) location.replace(url.href);
    else location.assign(url.href);
  }

  /** La página se va a mover: recuerda dónde estaba, para Atrás. */
  function leavePosition(): void {
    clearTimeout(scrollTimer);
    if (placing.signal.aborted) saveScroll();
    placing.abort();
    applyOffset();
  }

  function go(to: string, options: { replace?: boolean } = {}): void {
    const url = new URL(to, location.href);
    // Sin rutas, otra dirección es otra página.
    if (url.origin !== location.origin || (!config.routes && url.pathname !== location.pathname)) return visit(url.href);
    addBase(url);
    if (url.hash && isHere(url)) goToAnchor(url, options.replace);
    else change(url, options.replace);
  }

  function change(url: URL, replace?: boolean): void {
    leavePosition();
    if (replace || url.href === location.href) history.replaceState({}, '', url);
    else history.pushState({}, '', url);
    navigate();
  }

  /** Abre la pantalla de la URL actual y cierra las ventanas de la anterior. */
  function navigate(): void {
    placing.abort();
    opening = open(false);
    closeDialogs(opening);
  }

  /** Sale de la pantalla sin dejarla en el historial. La de entrar puede ser del servidor, no de la app. */
  function leave(to: string): void {
    isShown = false;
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
  const saveScroll = (scroll = window.scrollY) => history.replaceState({ ...history.state, scroll }, '');
  window.addEventListener('scroll', () => {
    clearTimeout(scrollTimer);
    if (placing.signal.aborted) scrollTimer = setTimeout(() => saveScroll(), 100);
  });

  window.addEventListener('popstate', () => {
    clearTimeout(scrollTimer);
    if (location.pathname + location.search !== current) return navigate();
    // Solo cambió el `#ancla`: no es otra pantalla.
    const target = findAnchor(location.hash);
    if (typeof history.state?.scroll === 'number' || !target) {
      closeDialogs();
      placePage();
    } else {
      // Acaba de llegar, y el navegador ya va hacia ella.
      if (placing.signal.aborted) saveScroll();
      focusAnchor(target);
    }
  });

  routeLinks((found, event) => {
    const isRoute = !!routes.match(pathOf(found.url));
    if (isRoute) addBase(found.url);
    if (isHere(found.url)) return followInPage(found, event);
    if (!isRoute) return;
    event.preventDefault();
    change(found.url);
  });

  /** Un enlace a la pantalla abierta: a una de sus anclas, o a ella misma. */
  function followInPage({ link, url }: LocalLink, event: MouseEvent): void {
    const dialog = link.closest('dialog');
    const isAnchor = url.href.includes('#');
    const target = isAnchor ? findAnchor(url.hash) : null;
    // El resto lo hace el navegador, salvo que por su cuenta fuera a otra página: con un <base>, o sin la carpeta de la app.
    if (isAnchor && !dialog && (link as HTMLAnchorElement).href === url.href) return leavePosition();
    event.preventDefault();
    // Dentro de una ventana, un ancla suya no cambia la URL de lo que hay debajo.
    if (dialog && target && dialog.contains(target)) return scrollToAnchor(target);
    if (dialog && isAnchor && !url.hash) return;
    if (isAnchor) return goToAnchor(url);
    leavePosition();
    closeDialogs();
    if (url.href !== location.href) history.pushState({ scroll: 0 }, '', url);
    window.scrollTo({ top: 0 });
  }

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
