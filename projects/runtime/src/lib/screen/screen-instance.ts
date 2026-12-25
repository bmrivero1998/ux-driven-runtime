import { ActionHandler, ApiDrivenContent, Observer, SCREEN_NAMES, ScreenContext, ScreenModule, isReactive, reactive, screen, screenId, screenTitle } from '@ux-driven-viewer/engine';

/** Una pantalla abierta: su copia de `data`, lo último que pintó y de qué datos dependía. */
export class ScreenInstance {
  readonly id: string;
  readonly data: Record<string, any>;
  private painted = '';
  private readonly observer: Observer;
  /** Las funciones de lo último que se pintó (`upload`, por ejemplo), que no caben en un JSON. */
  private functions: Function[] = [];
  private readonly functionKey = `function-${Math.random()}`;

  constructor(
    private readonly module: ScreenModule,
    private readonly context: ScreenContext,
    onChange: (screen: ScreenInstance) => void,
  ) {
    this.observer = new Observer(() => onChange(this));
    this.id = screenId(module);
    this.data = reactive(copy(module.data ?? {}));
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
    const { route, shared, stores, setTitle } = this.context;
    const functions: Function[] = [];
    const [painted, title] = this.observer.track(() => {
      const scope = { ...stores, ...this.data, route, shared };
      const replaceFunctions = (_: string, value: unknown) =>
        typeof value === 'function' ? { [this.functionKey]: functions.push(value) - 1 } : value;
      return [JSON.stringify(screen(this.module, scope, onError), replaceFunctions), screenTitle(this.module, scope)];
    });
    this.functions = functions;
    setTitle?.(title);
    if (painted === this.painted) return null;
    this.painted = painted;
    // Una copia: lo pintado no debe cambiar cuando cambien los datos.
    return JSON.parse(painted, (_, value) => {
      const index = value?.[this.functionKey];
      // Siempre la última versión: la plantilla puede crear la función en cada pintado, con otros datos.
      return index === undefined ? value : (...args: unknown[]) => this.functions[index](...args);
    });
  }

  /** Deja de observar sus datos. */
  close(): void {
    this.observer.stop();
  }
}

/** Sin app: no hay rutas, y `go` es una navegación normal del navegador. */
export const standaloneContext = (): ScreenContext => ({
  route: { path: location.pathname, params: {}, query: Object.fromEntries(new URLSearchParams(location.search)) },
  shared: reactive({}),
  go: (path) => location.assign(path),
});

/** El módulo se comparte entre visores y no debe cambiar: cada uno trabaja sobre su copia. */
function copy(data: Record<string, any>): Record<string, any> {
  return Object.fromEntries(Object.entries(data).map(([name, value]) => [name, copyValue(value)]));
}

function copyValue(value: unknown): unknown {
  if (isReactive(value)) return value; // un `store`: se comparte a propósito
  try {
    return structuredClone(value);
  } catch {
    return value; // tiene funciones u otros valores que no se pueden clonar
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
