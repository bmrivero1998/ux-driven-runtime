/**
 * Inyección de dependencias mínima.
 *
 * - Una clase se puede inyectar sin registrarla: si nadie la provee, se crea
 *   una sola vez en el inyector raíz (es un singleton).
 * - Registrarla en los `providers` de un inyector hijo (por ejemplo, los de un
 *   componente) da una instancia propia a ese ámbito.
 * - Un `InjectionToken` siempre hay que proveerlo, o pedirlo como opcional.
 *
 * Las dependencias se piden con `inject()` en un campo, o se declaran en
 * `static deps` si llegan por el constructor.
 */
export class InjectionToken<T> {
  // Solo para que TypeScript distinga InjectionToken<A> de InjectionToken<B>.
  declare protected readonly _type: T;

  constructor(private readonly description: string) {}

  toString(): string {
    return `InjectionToken ${this.description}`;
  }
}

export interface Type<T> {
  new (...args: any[]): T;
}

export type ProviderToken<T> = (abstract new (...args: any[]) => T) | InjectionToken<T>;

export interface ValueProvider {
  provide: ProviderToken<any>;
  useValue: unknown;
}
export interface ClassProvider {
  provide: ProviderToken<any>;
  useClass: Type<any>;
}
export interface FactoryProvider {
  provide: ProviderToken<any>;
  useFactory: () => unknown;
}
/** Una clase suelta equivale a `{ provide: Clase, useClass: Clase }`. */
export type Provider = Type<any> | ValueProvider | ClassProvider | FactoryProvider | Provider[];

interface Record_ {
  factory: () => unknown;
  state: 'idle' | 'creating' | 'ready';
  value?: unknown;
}

let currentInjector: Injector | null = null;

export class Injector {
  private readonly records = new Map<ProviderToken<any>, Record_>();

  constructor(providers: Provider[] = [], private readonly parent: Injector | null = null) {
    this.records.set(Injector, { factory: () => this, state: 'ready', value: this });
    this.register(providers);
  }

  get<T>(token: ProviderToken<T>, options: { optional: true }): T | null;
  get<T>(token: ProviderToken<T>): T;
  get<T>(token: ProviderToken<T>, options?: { optional?: boolean }): T | null {
    let root: Injector = this;
    for (let injector: Injector | null = this; injector; injector = injector.parent) {
      const record = injector.records.get(token);
      if (record) return injector.resolve(token, record) as T;
      root = injector;
    }

    if (typeof token === 'function') {
      const record: Record_ = { factory: () => root.instantiate(token as Type<T>), state: 'idle' };
      root.records.set(token, record);
      return root.resolve(token, record) as T;
    }

    if (options?.optional) return null;
    throw new Error(`No hay ningún proveedor para ${String(token)}.`);
  }

  /** Crea una instancia nueva de `type` con las dependencias de este inyector. */
  instantiate<T>(type: Type<T>): T {
    return this.run(() => {
      const deps = (type as { deps?: readonly ProviderToken<any>[] }).deps ?? [];
      if (type.length > deps.length) {
        throw new Error(`${type.name} recibe ${type.length} parámetros en el constructor y declara ${deps.length} en "static deps".`);
      }
      return new type(...deps.map((dep) => this.get(dep)));
    });
  }

  /** Ejecuta `fn` de forma que `inject()` resuelva contra este inyector. */
  run<R>(fn: () => R): R {
    const previous = currentInjector;
    currentInjector = this;
    try {
      return fn();
    } finally {
      currentInjector = previous;
    }
  }

  private register(providers: Provider[]): void {
    for (const provider of providers) {
      if (Array.isArray(provider)) {
        this.register(provider);
      } else if (typeof provider === 'function') {
        this.records.set(provider, { factory: () => this.instantiate(provider), state: 'idle' });
      } else if ('useValue' in provider) {
        this.records.set(provider.provide, { factory: () => provider.useValue, state: 'ready', value: provider.useValue });
      } else if ('useClass' in provider) {
        this.records.set(provider.provide, { factory: () => this.instantiate(provider.useClass), state: 'idle' });
      } else {
        this.records.set(provider.provide, { factory: () => this.run(provider.useFactory), state: 'idle' });
      }
    }
  }

  private resolve(token: ProviderToken<any>, record: Record_): unknown {
    if (record.state === 'creating') {
      throw new Error(`Dependencia circular al crear ${typeof token === 'function' ? token.name : String(token)}.`);
    }
    if (record.state === 'idle') {
      record.state = 'creating';
      try {
        record.value = record.factory();
        record.state = 'ready';
      } catch (error) {
        record.state = 'idle';
        throw error;
      }
    }
    return record.value;
  }
}

/** Pide una dependencia. Solo se puede llamar mientras un inyector está creando algo (campos y constructor). */
export function inject<T>(token: ProviderToken<T>, options: { optional: true }): T | null;
export function inject<T>(token: ProviderToken<T>): T;
export function inject<T>(token: ProviderToken<T>, options?: { optional: true }): T | null {
  if (!currentInjector) {
    throw new Error('inject() solo se puede usar mientras se crea una clase con un inyector.');
  }
  return options ? currentInjector.get(token, options) : currentInjector.get(token);
}
