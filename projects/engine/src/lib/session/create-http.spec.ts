import { Call, failure, fakeServer, json } from '../../../testing/fake-server';
import { Observer } from '../reactive/reactive';
import { HttpConfig, http as appHttp, shared } from '../http/http';
import { ClientSession, createHttp } from './create-http';
import { session as appSession } from './session';

const bearer = (call: Call) => call.headers.get('Authorization');
const VENTAS = 'https://ejemplo.test/api/ventas';
const RH = 'https://ejemplo.test/api/rh';
const PAGOS = 'https://pagos.test/v1';

describe('createHttp con su propia sesión', () => {
  const before = appHttp.config;
  let server: ReturnType<typeof fakeServer>;
  let answer: (call: Call) => Response | Promise<Response>;
  let id = 0;

  /** Un cliente con su sesión, ya sin nada que recuperar. */
  async function client(session: ClientSession, config: HttpConfig = {}) {
    const created = createHttp({ baseUrl: PAGOS, fetch: server.fetch, retries: 0, ...config, session: { key: `cliente-${++id}`, ...session } });
    await created.session.whenReady();
    return created;
  }
  /** La sesión de la app, en `VENTAS`. */
  async function main(config: Parameters<typeof appSession.configure>[0] = {}) {
    appHttp.config = { baseUrl: VENTAS, fetch: server.fetch, retries: 0 };
    appSession.configure({ key: `app-${++id}`, ...config });
    await appSession.whenReady();
    await appSession.set({ access: 'de-ventas', user: { nombre: 'Ana' } });
  }

  beforeEach(() => {
    localStorage.clear(); // lo que dejaran otras pruebas
    answer = () => json(null);
    server = fakeServer((call) => answer(call));
  });
  afterEach(async () => {
    appSession.configure({});
    await appSession.logout();
    shared.hook = null;
    appHttp.config = before;
    localStorage.clear();
    sessionStorage.clear();
  });

  it('la misma API que `UXDriven.session`, sin tocar la de la app', async () => {
    await main();
    answer = ({ path }) => (path === '/v1/entrar' ? json({ token: 'p1', user: { nombre: 'Beto', role: 'cajero' } }) : json(null));
    const pagos = await client({ login: '/entrar', logout: '/salir' });
    expect([pagos.session.isLoggedIn, pagos.session.ready, pagos.session.user]).toEqual([false, true, null]);
    expect(await pagos.session.login({ pin: 1 })).toEqual({ nombre: 'Beto', role: 'cajero' });
    expect([pagos.session.hasRole('cajero'), appSession.hasRole('cajero'), appSession.user]).toEqual([true, false, { nombre: 'Ana' }]);
    await pagos.get('/saldo');
    await appHttp.get('/pedidos');
    expect([server.to('/v1/saldo').map(bearer), server.to('/api/ventas/pedidos').map(bearer)]).toEqual([['Bearer p1'], ['Bearer de-ventas']]);

    await pagos.session.logout();
    expect(server.to('/v1/salir').map(bearer)).toEqual(['Bearer p1']);
    expect([pagos.session.isLoggedIn, appSession.isLoggedIn]).toEqual([false, true]);
    await pagos.session.set({ access: 'p2' });
    await appSession.logout();
    expect(pagos.session.isLoggedIn).toBe(true);
  });

  describe('qué sesión lleva cada petición', () => {
    it('ninguna credencial sale por otro cliente, tampoco en el mismo dominio con otra ruta', async () => {
      await main();
      const rh = await client({}, { baseUrl: RH });
      const pagos = await client({});
      await rh.session.set({ access: 'de-rh' });
      await pagos.session.set({ access: 'de-pagos' });
      const sent = async (request: Promise<unknown>) => (await request, bearer(server.calls.at(-1)!));

      expect(await sent(appHttp.get('/a'))).toBe('Bearer de-ventas');
      expect(await sent(rh.get('/a'))).toBe('Bearer de-rh');
      // Cuenta el cliente, no la ruta: cada uno lleva la suya aunque pida la URL del otro.
      expect(await sent(rh.get(`${VENTAS}/a`))).toBe('Bearer de-rh');
      expect(await sent(appHttp.get(`${RH}/a`))).toBe('Bearer de-ventas');
      // Fuera de sus orígenes no lleva la suya, ni la de la app.
      for (const url of [`${VENTAS}/a`, `${RH}/a`, 'https://otro.test/a']) expect(await sent(pagos.get(url))).withContext(url).toBeNull();
      expect(await sent(appHttp.get(`${PAGOS}/a`))).toBeNull();
      expect(await sent(rh.get('/a', { auth: false }))).toBeNull();
    });

    it('con su sesión cerrada, o recuperándose, tampoco usa la de la app', async () => {
      await main();
      let respond!: (response: Response) => void;
      answer = ({ path }) => (path === '/api/rh/renovar' ? new Promise((resolve) => (respond = resolve)) : json(null));
      const rh = createHttp({ baseUrl: RH, fetch: server.fetch, session: { refresh: '/renovar', key: `cliente-${++id}` } });
      const waiting = rh.get('/a');
      while (!respond) await new Promise((resolve) => setTimeout(resolve, 5));
      expect(server.to('/api/rh/a').length).toBe(0);
      respond(json(null, 401));
      await waiting;
      expect(server.to('/api/rh/a').map(bearer)).toEqual([null]);
    });

    it('sin `session`, la de la app si es de sus orígenes; con `session: false`, ninguna', async () => {
      await main();
      await createHttp({ baseUrl: RH, fetch: server.fetch }).get('/a');
      await createHttp({ baseUrl: RH, fetch: server.fetch, session: false }).get('/a');
      await createHttp({ baseUrl: PAGOS, fetch: server.fetch }).get('/a');
      expect(server.calls.map(bearer)).toEqual(['Bearer de-ventas', null, null]);
    });

    it('con cookies, `credentials` solo donde llega esa sesión', async () => {
      await main({ mode: 'cookie' });
      const modeOf = async (request: Promise<unknown>) => (await request, server.calls.at(-1)!.init.credentials);
      const pagos = await client({ mode: 'cookie' });
      expect(await modeOf(appHttp.get('/a'))).toBe('include');
      expect(await modeOf(pagos.get('/a'))).toBe('include');
      expect(await modeOf(pagos.get(`${VENTAS}/a`))).toBeUndefined();
      expect(await modeOf(createHttp({ baseUrl: PAGOS, fetch: server.fetch }).get('/a'))).toBeUndefined();
      expect(await modeOf(createHttp({ baseUrl: RH, fetch: server.fetch }).get('/a'))).toBe('include');
      expect(await modeOf(createHttp({ baseUrl: RH, fetch: server.fetch, session: false }).get('/a'))).toBeUndefined();
    });
  });

  it('401 a la vez en las dos: cada una renueva la suya, y si una termina la otra sigue', async () => {
    const valid = { ventas: 'v2', pagos: 'p2' };
    let refuse = false;
    answer = (call) => {
      if (call.path === '/api/ventas/renovar') return json({ access: 'v2' });
      if (call.path === '/v1/renovar') return refuse ? json(null, 401) : json({ access: 'p2' });
      return json(call.path, bearer(call) === `Bearer ${call.url.startsWith(PAGOS) ? valid.pagos : valid.ventas}` ? 200 : 401);
    };
    await main({ refresh: '/renovar' });
    const pagos = await client({ refresh: '/renovar' });
    await pagos.session.set({ access: 'p1', user: { nombre: 'Beto' } });
    server.calls.length = 0;
    expect(await Promise.all([appHttp.get('/a'), pagos.get('/a'), appHttp.get('/b'), pagos.get('/b')])).toEqual(['/api/ventas/a', '/v1/a', '/api/ventas/b', '/v1/b']);
    expect([server.to('/api/ventas/renovar').length, server.to('/v1/renovar').length]).toEqual([1, 1]);

    valid.pagos = 'p3';
    refuse = true;
    const error = await failure(pagos.get('/a'));
    expect([error.status, error.message, pagos.session.isLoggedIn, appSession.isLoggedIn]).toEqual([401, 'Tu sesión terminó. Vuelve a entrar.', false, true]);
    expect((shared.hook as unknown as { endedBy(e: unknown): boolean }).endedBy(error)).withContext('una acción que no la capture sí informa del fallo').toBe(false);
  });

  it('al terminar, se respeta lo que explique el servidor o la app; sin haber entrado, no se habla de la sesión', async () => {
    let body: unknown = null;
    answer = () => json(body, 401);
    const messageWith = async (config: HttpConfig, enter = true) => {
      const pagos = await client({}, config);
      if (enter) await pagos.session.set({ access: 'p1' });
      return (await failure(pagos.get('/a'))).message;
    };
    expect(await messageWith({ errorMessage: () => 'Entra otra vez a Pagos.' })).toBe('Entra otra vez a Pagos.');
    expect(await messageWith({}, false)).toBe('No pudimos comprobar tu identidad. Revisa tus datos de acceso.');
    body = { message: 'La caja se cerró.' };
    expect(await messageWith({})).toBe('La caja se cerró.');
  });

  it('se guarda aparte, con una clave por `baseUrl`, y se recupera al volver a crearlo', async () => {
    await main({ storage: 'local', key: undefined });
    const config = { baseUrl: RH, fetch: server.fetch, session: { storage: 'local' } } as const;
    const rh = createHttp(config);
    await rh.session.set({ access: 'de-rh', user: { nombre: 'Rita' } });
    expect(Object.keys(localStorage).sort()).toEqual(['ux-session', `ux-session:${RH}`]);
    spyOn(console, 'warn');
    const reloaded = createHttp(config);
    expect(reloaded.session.ready).toBe(false);
    await reloaded.session.whenReady();
    expect(reloaded.session.user).toEqual({ nombre: 'Rita' });
    await reloaded.session.logout();
    expect(Object.keys(localStorage)).toEqual(['ux-session']);
  });

  it('avisa si dos sesiones comparten la clave, y no al configurar otra vez la misma', async () => {
    const warn = spyOn(console, 'warn');
    const key = `repetida-${++id}`;
    const first = createHttp({ baseUrl: PAGOS, session: { key } });
    first.session.configure({ key });
    expect(warn).not.toHaveBeenCalled();
    const second = createHttp({ baseUrl: RH, session: { key } });
    expect(warn.calls.allArgs()).toEqual([[`"session.key" está repetida: dos sesiones usan "${key}" y se mezclarían. Pon otra en una, o crea ese cliente una sola vez.`]]);
    second.session.configure({ key: `${key}-b` });
    appSession.configure({ key });
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it('`whenReady` espera también si se configura otra vez mientras tanto', async () => {
    answer = ({ path }) => (path === '/v1/renovar' ? json({ access: 'p1', user: { nombre: 'Beto' } }) : json(null));
    const { session } = createHttp({ baseUrl: PAGOS, fetch: server.fetch, session: { key: `cliente-${++id}` } });
    const ready = session.whenReady().then(() => [session.ready, session.isLoggedIn]);
    session.configure({ key: `cliente-${id}`, refresh: '/renovar' });
    expect(await ready).toEqual([true, true]);
  });

  it('se observa como cualquier `store`', async () => {
    const pagos = await client({});
    const seen: boolean[] = [];
    const observer = new Observer(() => read());
    const read = () => void seen.push(observer.track(() => pagos.session.isLoggedIn));
    read();
    await pagos.session.set({ access: 'a' });
    await pagos.session.logout();
    await new Promise((resolve) => setTimeout(resolve));
    observer.stop();
    expect(seen).toEqual([false, true, false]);
  });
});
