import { isPromise } from '../actions/run-action';
import { ActionHandler, ApiDrivenContent, Observer, SCREEN_NAMES, ScreenContext, ScreenModule, isReactive, reactive, screen, screenId, screenTitle, t } from '@uxdriven/engine';

/** Una pantalla abierta: su copia de `data`, lo último que pintó y de qué datos dependía. */
export class ScreenInstance {
  readonly id: string;
  /** Con qué nombre se envía su formulario. */
  readonly formId: string;
  readonly data: Record<string, any>;
  private painted = '';
  private readonly observer: Observer;
  /** Las funciones de lo último que se pintó (`upload`, por ejemplo), que no caben en un JSON. */
  private functions: Function[] = [];
  /** Lo que recibe el motor en su lugar: la misma en cada pintado, y ejecuta siempre la última versión. */
  private readonly callers: Function[] = [];
  private readonly functionKey = `function-${Math.random()}`;
  private readonly validation: Observer;
  /** Los campos que declara la pantalla, estén o no a la vista. */
  private declared: string[] = [];
  private onError: (message: string) => void = () => undefined;
  private lastFailure = '';

  constructor(
    private readonly module: ScreenModule,
    private readonly context: ScreenContext,
    onChange: (screen: ScreenInstance) => void,
    /** Cambió un dato del que depende `validate`. */
    revalidate: () => void,
  ) {
    this.observer = new Observer(() => onChange(this));
    this.validation = new Observer(revalidate);
    this.id = screenId(module);
    this.formId = module.formId || this.id;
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
    this.onError = onError;
    const { route, shared, stores, setTitle } = this.context;
    const module: ScreenModule = {
      ...this.module,
      fields: (data: object) => {
        const { fields } = this.module;
        const declared = (typeof fields === 'function' ? fields(data) : fields) ?? {};
        this.declared = Object.keys(declared);
        return declared;
      },
    };
    const functions: Function[] = [];
    const [painted, title] = this.observer.track(() => {
      const scope = { ...stores, ...this.data, route, shared };
      const replaceFunctions = (_: string, value: unknown) =>
        typeof value === 'function' ? { [this.functionKey]: functions.push(value) - 1 } : value;
      return [JSON.stringify(screen(module, scope, onError), replaceFunctions), screenTitle(this.module, scope)];
    });
    this.functions = functions;
    setTitle?.(title);
    if (painted === this.painted) return null;
    this.painted = painted;
    // Una copia: lo pintado no debe cambiar cuando cambien los datos.
    const section: ApiDrivenContent = JSON.parse(painted, (_, value) => {
      const index = value?.[this.functionKey];
      return index === undefined ? value : (this.callers[index] ??= (...args: unknown[]) => this.functions[index](...args));
    });
    // Un <form> aunque ahora no se vea ningún campo: al salir el primero, la pantalla no cambia de contenedor.
    return this.module.fields ? { ...section, formMappings: [] } : section;
  }

  /** El `validate` de la pantalla con sus datos de ahora, si lo tiene. Un fallo suyo se informa y no impide enviar. */
  get validate(): ((values: Record<string, unknown>) => Record<string, unknown>) | undefined {
    return this.module.validate && this.runValidate;
  }

  private readonly runValidate = (values: Record<string, unknown>): Record<string, unknown> => {
    const { route, shared, stores } = this.context;
    try {
      const errors = this.validation.track(() => this.module.validate!({ t, ...stores, data: this.data, values, route, shared })) ?? {};
      if (isPromise(errors)) throw new Error('no puede ser "async". Lo que depende del servidor se comprueba en "submit", con "setErrors"');
      this.lastFailure = '';
      // Un campo que ahora no se ve no se valida, como con sus propios validadores.
      return Object.fromEntries(Object.entries(errors).filter(([name]) => name in values || !this.declared.includes(name)));
    } catch (error) {
      const message = `"validate" falló: ${error instanceof Error ? error.message : String(error)}`;
      // Se ejecuta con cada tecla: el mismo fallo se informa una vez.
      if (message !== this.lastFailure) {
        console.error(error);
        this.onError(message);
      }
      this.lastFailure = message;
      return {};
    }
  };

  /** Deja de observar sus datos. */
  close(): void {
    this.observer.stop();
    this.validation.stop();
  }
}

/** Sin app: no hay rutas, y `go` es una navegación normal del navegador. */
export const standaloneContext = (): ScreenContext => ({
  route: { path: location.pathname, params: {}, query: Object.fromEntries(new URLSearchParams(location.search)) },
  shared: reactive({}),
  go: visit,
});

/** Sale a otra página. El destino puede venir de la URL (`?volver=`), y con `javascript:` ejecutaría código. */
export function visit(to: string): void {
  const url = new URL(to, document.baseURI);
  if (url.protocol === 'javascript:') throw new Error(`go: "${to}" no es la dirección de una página.`);
  location.assign(url.href);
}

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
