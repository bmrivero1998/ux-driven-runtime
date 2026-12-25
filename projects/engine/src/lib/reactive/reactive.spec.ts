import { copyData, hasMember, isReactive, methodNames, reactive, watch, withData } from './reactive';
import { store } from './store';

const tick = () => new Promise<void>((resolve) => setTimeout(resolve));

describe('store y watch', () => {
  it('avisa una sola vez de varios cambios seguidos, con el valor nuevo y el anterior', async () => {
    const s = store({ a: 1, b: 1 });
    const calls: unknown[] = [];
    const stop = watch(() => s.a + s.b, (value, previous) => calls.push([value, previous]));
    s.a = 2;
    s.b = 5;
    await tick();
    expect(calls).toEqual([[7, 2]]);
    s.a = 2; // igual
    s.a = 3;
    s.b = 4; // la suma no cambia
    await tick();
    expect(calls.length).toBe(1);
    stop();
    s.a = 100;
    await tick();
    expect(calls.length).toBe(1);
  });

  it('valores calculados, funciones y cambios profundos en listas', async () => {
    const s = store({
      items: [] as { n: number }[],
      get total(): number { return this.items.reduce((sum, item) => sum + item.n, 0); },
      add(n: number) { this.items.push({ n }); },
    });
    const totals: number[] = [];
    const lists = jasmine.createSpy('lists');
    watch(() => s.total, (total) => totals.push(total));
    watch(() => s.items, lists);
    s.add(1); await tick();
    s.items[0].n = 5; await tick();
    s.items = [...s.items, { n: 1 }]; await tick();
    s.items.splice(0, 1); await tick();
    s.items.length = 0; await tick();
    expect(totals).toEqual([1, 5, 6, 1, 0]);
    expect(lists).toHaveBeenCalledTimes(5);
  });

  it('nota las claves que aparecen y desaparecen', async () => {
    const s = store({ map: {} as Record<string, number> });
    const seen: string[] = [];
    watch(() => Object.keys(s.map).join() + ('x' in s.map), (v) => seen.push(v));
    s.map['x'] = 1; await tick();
    delete s.map['x']; await tick();
    expect(seen).toEqual(['xtrue', 'false']);
  });

  it('solo depende de lo que leyó la última vez', async () => {
    const s = store({ on: true, a: 1, b: 1 });
    const source = jasmine.createSpy('source').and.callFake(() => (s.on ? s.a : s.b));
    watch(source, () => undefined);
    s.b = 2; await tick();
    expect(source).toHaveBeenCalledTimes(1);
    s.on = false; await tick();
    s.a = 9; await tick();
    expect(source).toHaveBeenCalledTimes(2);
  });

  it('buscar en una lista funciona con el objeto original y con el observable', () => {
    const raw = { id: 1 };
    const s = store({ items: [raw] });
    expect(s.items.includes(raw)).toBeTrue();
    expect(s.items.indexOf(s.items[0])).toBe(0);
    expect(reactive(raw)).toBe(s.items[0]);
  });

  it('no altera lo que no es un objeto normal', () => {
    const date = new Date();
    const frozen = Object.freeze({ a: { b: 1 } });
    const s = store({ date, map: new Map([[1, 2]]), frozen });
    expect(s.date.getTime()).toBe(date.getTime());
    expect(s.map.get(1)).toBe(2);
    expect(s.frozen).toBe(frozen);
  });

  it('un watch que se provoca a sí mismo se corta, y uno que falla no afecta a los demás', async () => {
    const error = spyOn(console, 'error');
    const s = store({ n: 0, m: 0 });
    const other = jasmine.createSpy('other');
    watch(() => s.n, () => { s.n++; });
    watch(() => s.m, () => { throw new Error('ups'); });
    watch(() => s.m, other);
    s.n = 1;
    s.m = 1;
    await tick();
    expect(s.n).toBeLessThan(200);
    expect(other).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledTimes(2);
  });

  it('save guarda los datos, no lo calculado, y los recupera; lo ilegible se ignora', async () => {
    const make = () => store({ n: 1, nuevo: 'x', get doble() { return this.n * 2; } }, { save: 'spec' });
    const key = 'ux-store:spec';
    localStorage.setItem(key, '{"n":5,"viejo":true}');
    const s = make();
    expect([s.n, s.nuevo, s.doble, 'viejo' in s]).toEqual([5, 'x', 10, false]);
    s.n = 6;
    await tick();
    expect(JSON.parse(localStorage.getItem(key)!)).toEqual({ n: 6, nuevo: 'x' });
    window.dispatchEvent(new StorageEvent('storage', { key, newValue: '{"n":7}' })); // otra pestaña
    expect(s.n).toBe(7);
    await tick();
    spyOn(console, 'warn');
    localStorage.setItem(key, '{');
    expect(make().n).toBe(1);
    localStorage.removeItem(key);
  });

  it('save: `session` guarda solo en la pestaña, y `local` es lo mismo que el nombre', async () => {
    for (const [storage, area, other] of [['session', sessionStorage, localStorage], ['local', localStorage, sessionStorage]] as const) {
      const make = () => store({ n: 1 }, { save: { key: 'spec', storage } });
      make().n = 2;
      await tick();
      expect([area.getItem('ux-store:spec'), other.getItem('ux-store:spec'), make().n]).toEqual(['{"n":2}', null, 2]);
      area.removeItem('ux-store:spec');
    }
    const s = store({ n: 1 }, { save: { key: 'spec', storage: 'session' } });
    window.dispatchEvent(new StorageEvent('storage', { key: 'ux-store:spec', newValue: '{"n":7}' })); // de un store de `local`
    expect(s.n).toBe(1);
  });

  it('save: un almacén propio, con el contrato de `session.storage`', async () => {
    let saved: string | null = '{"n":5}';
    const storage = { get: () => saved, set: (text: string) => void (saved = text), remove: () => void (saved = null) };
    const s = store({ n: 1 }, { save: { key: 'propio', storage } });
    expect(s.n).toBe(5);
    s.n = 6;
    await tick();
    expect([saved, localStorage.getItem('ux-store:propio')]).toEqual(['{"n":6}', null]);
  });

  it('save: explica un almacén async, una clave que falta y un nombre mal escrito', () => {
    const own = { get: async () => null, set: () => undefined, remove: () => undefined };
    expect(() => store({ n: 1 }, { save: { key: 'spec', storage: own as never } })).toThrowError(/al momento.*"get" devuelve una promesa \("spec"\).*"http" desde una acción/);
    expect(() => store({ n: 1 }, { save: { storage: 'session' } as never })).toThrowError(/le falta "key"/);
    const warn = spyOn(console, 'warn');
    store({ n: 1 }, { save: { key: 'spec', storage: 'sesion' as 'session' } });
    expect(warn).toHaveBeenCalledOnceWith('"save.storage" no admite "sesion": se usa "local". Valen "local", "session" o { get, set, remove }.');
  });

  it('save: si el almacén falla, los datos funcionan sin él', () => {
    const warn = spyOn(console, 'warn');
    const broken = { get: () => { throw new Error('bloqueado'); }, set: () => fail(), remove: () => undefined };
    const s = store({ n: 1 }, { save: { key: 'spec', storage: broken } });
    s.n = 2;
    expect([s.n, warn.calls.count()]).toEqual([2, 1]);
  });

  describe('clases', () => {
    class Lista {
      items: { n: number }[] = [];
      nota = '';
      get total(): number { return this.items.reduce((sum, { n }) => sum + n, 0); }
      agregar(n: number): this { this.items.push({ n }); return this; }
      vaciar(): void { this.items = []; }
    }
    class Carrito extends Lista {
      envio = 0;
      override get total(): number { return super.total + this.envio; }
      override agregar(n: number): this { this.envio = 5; return super.agregar(n); }
    }
    /** Lo que ve un `watch`, en orden. */
    const seen = <T>(source: () => T) => {
      const values: T[] = [];
      watch(source, (value) => values.push(value));
      return values;
    };

    it('una instancia se observa con métodos, getters, herencia y super', async () => {
      const original = new Carrito();
      const carrito = store(original);
      expect(store(carrito)).toBe(carrito);
      expect([carrito instanceof Carrito, carrito instanceof Lista, carrito.constructor === Carrito]).toEqual([true, true, true]);
      const totals = seen(() => carrito.total);
      carrito.agregar(1); await tick();
      carrito.items[0].n = 3; await tick();
      carrito.vaciar(); await tick();
      expect(totals).toEqual([6, 8, 5]);
      expect(carrito.agregar(1)).toBe(carrito);
      expect(JSON.parse(JSON.stringify(carrito))).toEqual({ items: [{ n: 1 }], nota: '', envio: 5 });
    });

    it('nota un campo que no estaba declarado', async () => {
      const lista = store(new Lista()) as Lista & { error?: string };
      const errors = seen(() => lista.error);
      lista.error = 'ups'; await tick();
      lista.error = 'otro'; await tick();
      expect(errors).toEqual(['ups', 'otro']);
    });

    it('un `set` de la clase avisa de lo que cambia, y no se repite si queda igual', async () => {
      class Precio {
        _valor = 1;
        get valor() { return this._valor; }
        set valor(value) { this._valor = Math.max(0, value); }
      }
      const precio = store(new Precio());
      const values = seen(() => precio.valor);
      precio.valor = 5; await tick();
      precio.valor = 5; await tick();
      precio.valor = -1; await tick();
      expect(values).toEqual([5, 0]);
    });

    it('con campos #privados, un mensaje claro: en métodos, `async`, getters y setters', async () => {
      const message = 'Una clase con campos #privados no se puede observar: usa _campo';
      class Cuenta {
        #saldo = 0;
        get saldo() { return this.#saldo; }
        set saldo(value) { this.#saldo = value; }
        leer() { return this.#saldo; }
        sumar() { this.#sumar(); }
        externo() { this.leer(); }
        async cobrar() { await tick(); return this.#saldo; }
        async falla() { throw new Error('ups'); }
        otra(): never { throw new TypeError('es private'); }
        #sumar() { this.#saldo++; }
      }
      const cuenta = store(new Cuenta());
      expect(() => cuenta.saldo).toThrowError(TypeError, message);
      expect(() => (cuenta.saldo = 1)).toThrowError(TypeError, message);
      for (const name of ['leer', 'sumar', 'externo'] as const) expect(() => cuenta[name]()).withContext(name).toThrowError(TypeError, message);
      await expectAsync(cuenta.cobrar()).toBeRejectedWithError(TypeError, message);
      // Los demás errores llegan tal cual.
      await expectAsync(cuenta.falla()).toBeRejectedWithError('ups');
      expect(() => cuenta.otra()).toThrowError('es private');
    });

    it('un método que se llama desde un watch no lo repite sin fin', async () => {
      const error = spyOn(console, 'error');
      const lista = store(new Lista());
      let calls = 0;
      watch(() => lista, () => { calls++; lista.items.includes({ n: 1 }); lista.agregar.name; lista.toString(); });
      lista.nota = 'a'; await tick();
      expect([calls, error.calls.count()]).toEqual([1, 0]);
    });

    it('una instancia que va dentro también se observa; lo del navegador no se toca', async () => {
      const intactos = { fecha: new Date(0), mapa: new Map(), conjunto: new Set(), abortar: new AbortController(), nodo: document.createElement('p') };
      const s = store({ cliente: new Lista(), ...intactos });
      expect(isReactive(s.cliente)).toBeTrue();
      const totals = seen(() => s.cliente.total);
      s.cliente.agregar(2); await tick();
      expect(totals).toEqual([2]);
      for (const [name, value] of Object.entries(intactos)) expect((s as any)[name]).withContext(name).toBe(value);
      expect(s.fecha.getTime()).toBe(0);
      s.abortar.abort();
      expect(s.abortar.signal.aborted).toBeTrue();
    });

    it('la clase sin `new` se explica', () => {
      expect(() => store(Carrito as never)).toThrowError(/store\(new Carrito\(\)\)/);
    });

    it('save guarda los campos de la instancia', async () => {
      let saved: string | null = null;
      const save = { key: 'spec', storage: { get: () => saved, set: (text: string) => void (saved = text), remove: () => undefined } };
      store(new Carrito(), { save }).agregar(2);
      await tick();
      expect(JSON.parse(saved!)).toEqual({ items: [{ n: 2 }], nota: '', envio: 5 });
      expect(store(new Carrito(), { save }).total).toBe(7);
    });

    it('hasMember no llega a lo que traen todos los objetos', () => {
      const carrito = new Carrito();
      for (const target of [carrito, store(new Carrito())]) {
        expect(['items', 'total', 'agregar', 'vaciar'].every((name) => hasMember(target, name))).toBeTrue();
        for (const name of ['constructor', '__proto__', 'toString', 'hasOwnProperty', '__defineGetter__', 'nada']) expect(hasMember(target, name)).withContext(name).toBeFalse();
      }
      expect(hasMember({ constructor: 1 }, 'constructor')).toBeFalse();
      expect(hasMember(Object.assign(Object.create(null), { a: 1 }), 'a')).toBeTrue();
    });

    it('methodNames: los métodos propios y heredados, sin ejecutar lo calculado ni llegar a Object', () => {
      class Base { get roto(): number { throw new Error('no'); } cargar() {} }
      class Hija extends Base { n = 1; flecha = () => 1; override cargar() {} borrar() {} }
      expect(methodNames(new Hija()).sort()).toEqual(['borrar', 'cargar', 'flecha']);
      expect(methodNames({ uno() {}, dos: 2 })).toEqual(['uno']);
      expect(methodNames(Object.assign(Object.create(null), { uno() {} }))).toEqual(['uno']);
    });

    it('avisa una vez por clase de un método escrito como flecha, en store y dentro de los datos', () => {
      const warn = spyOn(console, 'warn');
      class Cesta { n = 0; agregar = () => { this.n++; }; }
      class Dentro { sumar = () => 1; }
      class Bien { hacer = function () {}; sumar() {} }
      store(new Cesta());
      store(new Cesta());
      reactive({ dentro: new Dentro() }).dentro;
      store(new Bien());
      store({ sumar: () => 1 });
      expect(warn.calls.allArgs()).toEqual([
        ['Cesta.agregar está escrita como flecha y la pantalla no se entera de sus cambios. Escríbela como método: agregar() { … }'],
        ['Dentro.sumar está escrita como flecha y la pantalla no se entera de sus cambios. Escríbela como método: sumar() { … }'],
      ]);
    });

    it('copyData copia a cualquier profundidad: cada instancia conserva su clase, y un store se comparte', () => {
      const compartido = store({ n: 1 });
      const abortar = new AbortController();
      const data = Object.freeze({
        a: [{ n: 1 }], get largo(): number { return this.a.length; }, sumar(this: any) { this.a.push({ n: 2 }); },
        lista: new Carrito(), dentro: [new Lista()], compartido, abortar, fecha: new Date(0),
      });
      const copy = copyData(data);
      copy.sumar();
      expect([data.largo, copy.largo]).toEqual([1, 2]);
      copy.lista.agregar(1);
      copy.dentro[0].agregar(1);
      expect([copy.lista.total, copy.dentro[0].total, data.lista.total, data.dentro[0].total]).toEqual([6, 1, 0, 0]);
      expect([copy.lista instanceof Carrito, copy.dentro[0] instanceof Lista]).toEqual([true, true]);
      expect([copy.compartido === compartido, copy.abortar === abortar]).toEqual([true, true]);
      expect(copy.fecha).toEqual(data.fecha);
      expect(copy.fecha).not.toBe(data.fecha);
      const ciclo: { yo?: unknown } = {};
      ciclo.yo = ciclo;
      const otro = copyData(ciclo);
      expect([otro.yo === otro, otro === ciclo]).toEqual([true, false]);
    });

    it('withData cambia algunos datos sin tocar los originales ni perder la clase', () => {
      const lista = new Carrito();
      const data = withData(lista, { nota: 'b', total: 9 });
      expect([data instanceof Carrito, data['nota'], data['total'], lista.nota, lista.total]).toEqual([true, 'b', 9, '', 0]);
      expect(withData(undefined, undefined)).toEqual({});
    });
  });
});
