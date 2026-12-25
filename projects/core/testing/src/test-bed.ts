import { ComponentFactory, ComponentRef, ComponentType, Injector, Provider, ProviderToken, ROOT_PROVIDERS } from '@ux-driven-viewer/core';

/** Un componente montado en la página de pruebas. */
export class ComponentFixture<T> {
  constructor(readonly componentRef: ComponentRef<T>) {}

  get componentInstance(): T {
    return this.componentRef.instance;
  }
  get nativeElement(): any {
    return this.componentRef.element;
  }
  get injector(): Injector {
    return this.componentRef.injector;
  }

  detectChanges(): void {
    this.componentRef.detectChanges();
  }

  destroy(): void {
    this.componentRef.destroy();
  }
}

let providers: Provider[] = [];
let injector: Injector | null = null;
let fixtures: ComponentFixture<any>[] = [];

/** Da a cada prueba su propio inyector raíz, con los servicios que quiera sustituir. */
export const TestBed = {
  configureTestingModule(options: { providers?: Provider[] }): void {
    if (injector) throw new Error('El inyector de la prueba ya se usó: llama antes a TestBed.resetTestingModule().');
    providers.push(...(options.providers ?? []));
  },

  inject<T>(token: ProviderToken<T>): T {
    injector ??= new Injector([...ROOT_PROVIDERS, ...providers]);
    return injector.get(token);
  },

  createComponent<T>(type: ComponentType<T>): ComponentFixture<T> {
    const ref = TestBed.inject(ComponentFactory).create(type);
    document.body.appendChild(ref.element);
    const fixture = new ComponentFixture(ref);
    fixtures.push(fixture);
    return fixture;
  },

  resetTestingModule(): void {
    fixtures.forEach((fixture) => fixture.destroy());
    fixtures = [];
    providers = [];
    injector = null;
  },
};

afterEach(() => TestBed.resetTestingModule());
