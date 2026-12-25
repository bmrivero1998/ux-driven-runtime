import { InjectionToken, Injector, inject } from '@ux-driven-viewer/core';

class Service {}
class Consumer {
  static readonly deps = [Service];
  readonly fromField = inject(Service);
  constructor(readonly fromConstructor: Service) {}
}

describe('Injector', () => {
  it('crea una sola instancia de una clase no registrada, compartida por los inyectores hijos', () => {
    const root = new Injector();
    const child = new Injector([], root);
    expect(child.get(Service)).toBe(root.get(Service));
  });

  it('un proveedor del hijo da una instancia propia a ese ámbito', () => {
    const root = new Injector();
    const child = new Injector([Service], root);
    expect(child.get(Service)).not.toBe(root.get(Service));
  });

  it('resuelve igual en un campo con inject() que en el constructor con deps', () => {
    const consumer = new Injector().get(Consumer);
    expect(consumer.fromConstructor).toBeInstanceOf(Service);
    expect(consumer.fromField).toBe(consumer.fromConstructor);
  });

  it('admite valor, clase y función', () => {
    const URL_BASE = new InjectionToken<string>('URL_BASE');
    class Fake extends Service {}
    const injector = new Injector([
      { provide: URL_BASE, useFactory: () => (inject(Service) instanceof Fake ? 'ok' : 'mal') },
      { provide: Service, useClass: Fake },
    ]);
    expect(injector.get(URL_BASE)).toBe('ok');
  });

  it('un token sin proveedor falla, salvo que se pida como opcional', () => {
    const TOKEN = new InjectionToken<string>('TOKEN');
    expect(new Injector().get(TOKEN, { optional: true })).toBeNull();
    expect(() => new Injector().get(TOKEN)).toThrowError(/TOKEN/);
  });

  it('avisa si faltan deps, si hay un ciclo y si inject() se usa fuera de lugar', () => {
    class NoDeps {
      constructor(readonly service: Service) {}
    }
    class Cycle {
      readonly self: unknown = inject(Cycle);
    }
    expect(() => new Injector().get(NoDeps)).toThrowError(/static deps/);
    expect(() => new Injector().get(Cycle)).toThrowError(/circular/);
    expect(() => inject(Service)).toThrowError(/inject\(\)/);
  });
});
