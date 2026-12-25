import { ActionHandler, ApiDrivenContent, SCREEN_NAMES, ScreenContext, ScreenModule, screen, screenId, screenTitle } from '@ux-driven-viewer/engine';

/** Una pantalla abierta: su copia de `data`, que las acciones cambian, y lo último que pintó. */
export class ScreenInstance {
  readonly id: string;
  readonly data: Record<string, any>;
  private painted = '';

  constructor(
    private readonly module: ScreenModule,
    private readonly context: ScreenContext,
  ) {
    this.id = screenId(module);
    this.data = copy(module.data ?? {});
    const unknown = Object.keys(module).filter((name) => !SCREEN_NAMES.includes(name));
    if (unknown.length > 0) {
      console.warn(`[UXWidget] La pantalla "${this.id}" exporta ${unknown.join(', ')}, que no se usa. Los nombres son: ${SCREEN_NAMES.join(', ')}.`);
    }
  }

  action(name: string): ActionHandler | undefined {
    const actions = this.module.actions;
    return actions && Object.hasOwn(actions, name) ? actions[name] : undefined;
  }

  /** La sección con los datos actuales, o `null` si se vería igual que ahora. */
  render(onError: (message: string) => void): ApiDrivenContent | null {
    const { route, shared, setTitle } = this.context;
    const scope = { ...this.data, route, shared };
    const section = screen(this.module, scope, onError);
    setTitle?.(screenTitle(this.module, scope));
    const painted = JSON.stringify(section);
    if (painted === this.painted) return null;
    this.painted = painted;
    return section;
  }
}

/** Sin app: no hay rutas, y `go` es una navegación normal del navegador. */
export const standaloneContext = (): ScreenContext => ({
  route: { path: location.pathname, params: {}, query: Object.fromEntries(new URLSearchParams(location.search)) },
  shared: {},
  go: (path) => location.assign(path),
});

/** El módulo se comparte entre visores y no debe cambiar: cada uno trabaja sobre su copia. */
function copy(data: Record<string, any>): Record<string, any> {
  try {
    return structuredClone(data);
  } catch {
    return { ...data }; // tiene funciones u otros valores que no se pueden clonar
  }
}

/** Importa un archivo de pantalla. Es código: solo se acepta del mismo origen que la página. */
export async function importScreen(url: string): Promise<Record<string, unknown>> {
  const resolved = new URL(url, document.baseURI);
  if (resolved.origin !== location.origin) {
    throw new Error('el archivo está en otro origen. Impórtalo tú y asigna el módulo a "viewer.screen"');
  }
  return import(resolved.href);
}
