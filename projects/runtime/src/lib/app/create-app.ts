import { Observer, ScreenContext, ScreenModule, ScreenRoute, reactive, readPath } from '@ux-driven-viewer/engine';
import { closeDialogs } from '../dialogs/dialogs';
import { state as dialogState } from '../dialogs/state';
import { RouteTable } from './routes';

/** Una pantalla ya importada o, mejor, cómo importarla: así se descarga solo al abrirla. */
export type RouteTarget = ScreenModule | (() => ScreenModule | Promise<ScreenModule>);

export interface AppConfig {
  /** Las pantallas por su ruta: `/`, `/producto/:id`, y `*` para "no encontrada". */
  routes: Record<string, RouteTarget>;
  /** Dónde se pinta. Por defecto `#app`. */
  root?: string | HTMLElement;
  /** Datos que comparten todas las pantallas. */
  shared?: Record<string, any>;
  /** Cada `store` con el nombre que usarán las plantillas: `{{ carrito.total }}`. */
  stores?: Record<string, object>;
  /** Hojas de estilo para toda la app (Bootstrap, la tuya...). */
  stylesheets?: string[];
  /** Nombre de la app, para el título de la pestaña. */
  title?: string;
  /** Carpeta donde se publica, si no es la raíz del sitio: `/mi-app`. Por defecto, la que se indicó al compilar. */
  base?: string;
}

export interface App {
  viewer: HTMLElement;
  shared: Record<string, any>;
  go: ScreenContext['go'];
}

type ViewerElement = HTMLElement & { screen?: ScreenModule; screenContext?: ScreenContext; stylesheets?: string[] };

const NOT_FOUND: ScreenModule = {
  title: 'Página no encontrada',
  template: '<h1>Página no encontrada</h1><p><a href="/">Ir al inicio</a></p>',
};
const LOAD_FAILED: ScreenModule = {
  title: 'No se pudo abrir la página',
  template:
    '<h1>No se pudo abrir la página</h1><p>Revisa tu conexión.</p><button type="button" data-dynamic-action="retry">Reintentar</button>',
  // Se recarga todo: el navegador puede recordar un import() fallido.
  actions: { retry: () => location.reload() },
};

/** Arranca una app de varias pantallas, cada una con su URL. */
export function createApp(config: AppConfig): App {
  const root = typeof config.root === 'object' ? config.root : document.querySelector<HTMLElement>(config.root ?? '#app');
  if (!root) throw new Error(`createApp: no existe el elemento "${config.root ?? '#app'}" en la página.`);

  const routes = new RouteTable(config.routes ?? {});
  // La escribe `npm run build:app` cuando se compila para una carpeta.
  const builtFor = document.querySelector<HTMLMetaElement>('meta[name="ux-base"]')?.content;
  const base = `/${(config.base ?? builtFor ?? '').replace(/^\/+|\/+$/g, '')}`.replace(/^\/$/, '');
  const shared = reactive(config.shared ?? {});
  const stores = config.stores ?? {};
  const viewer = document.createElement('ux-driven-viewer') as ViewerElement;
  if (config.stylesheets) viewer.stylesheets = config.stylesheets;
  viewer.addEventListener('errorOccurred', (event) => console.warn(`[app] ${(event as CustomEvent).detail}`));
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

  async function open(isFirst: boolean): Promise<void> {
    const id = ++navigation;
    const url = new URL(location.href);
    current = url.pathname + url.search;
    const path = pathOf(url);
    const match = routes.match(path);
    const target = match?.target ?? routes.fallback ?? NOT_FOUND;
    if (target === NOT_FOUND) console.warn(`[app] Ninguna ruta coincide con "${path}", y la app no tiene "*".`);

    let module: ScreenModule;
    try {
      module = typeof target === 'function' ? await target() : target;
    } catch (error) {
      console.error(error);
      module = LOAD_FAILED;
    }
    if (id !== navigation) return opening; // mientras cargaba se fue a otra

    const route: ScreenRoute = { path, params: match?.params ?? {}, query: Object.fromEntries(url.searchParams) };
    viewer.screenContext = {
      route,
      shared,
      stores,
      go,
      setTitle: (title) => {
        if (id === navigation) document.title = [title, config.title].filter(Boolean).join(' · ') || document.title;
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
    if (url.origin !== location.origin) {
      location.assign(url.href);
      return;
    }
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

  bindPageTexts(root, { ...stores, shared });
  void open(true);
  return { viewer, shared, go };
}

/**
 * Lo que está fuera de la app (el menú) también puede mostrar datos:
 * `<span data-text="carrito.total">0</span>`. Se escribe como texto.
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
