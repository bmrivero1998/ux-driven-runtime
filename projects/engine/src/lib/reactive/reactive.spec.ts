import { reactive, watch } from './reactive';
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
});
