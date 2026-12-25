import { HTTP_INTERCEPTORS, HttpBackend, HttpClient, HttpErrorResponse, Injector } from '@uxdriven/core';
import { HttpTestingController, provideHttpClientTesting } from '@uxdriven/core/testing';
import { Call, failure, fakeServer, json } from '../../../testing/fake-server';
import { HttpConfig, HttpError, http as appHttp, shared } from '../http/http';
import { createHttp } from './create-http';
import { Session, SessionConfig, SessionControl, createSession } from './session';
import { sessionInterceptor } from './session-interceptor';

const API = 'https://api.test';
const settled = () => new Promise((resolve) => setTimeout(resolve, 5));
/** Espera a que ocurra: los candados y los avisos entre pestañas pasan por otro proceso. */
async function until<T>(check: () => T): Promise<NonNullable<T>> {
  for (;;) {
    const value = check();
    if (value) return value;
    await settled();
  }
}

describe('session', () => {
  let changes: string[];
  let control: SessionControl;

  /** Una app recién cargada: su cliente y su sesión, ya recuperada. */
  async function boot(config: SessionConfig, answer: (call: Call) => Response | Promise<Response>, httpConfig: HttpConfig = {}) {
    const server = fakeServer(answer);
    const http = createHttp({ baseUrl: API, fetch: server.fetch, retries: 0, ...httpConfig });
    const session = createSession(http, (created) => (shared.hook = control = created));
    session.configure({ key: `prueba-${Math.random()}`, ...config });
    const log = changes; // un aviso tardío de otra prueba no debe llegar a la siguiente
    control.onChange = (change) => log.push(change);
    return { http, session, server, restored: control.restored() };
  }
  const bearer = (call: Call) => call.headers.get('Authorization');

  beforeEach(() => (changes = []));
  afterEach(() => {
    shared.hook = null;
    localStorage.clear();
    sessionStorage.clear();
  });

  it('avisa de un `mode` o un `storage` mal escrito, y solo entonces', async () => {
    const warn = spyOn(console, 'warn');
    await boot({ mode: 'cookies' as 'cookie', storage: 'localStorage' as 'local' }, () => json(null));
    expect(warn.calls.allArgs().map(([message]) => message)).toEqual([
      '"session.mode" no admite "cookies": se usa "token". Valen "token", "cookie".',
      '"session.storage" no admite "localStorage": se usa "memory". Valen "memory", "session", "local".',
    ]);
    warn.calls.reset();
    await boot({}, () => json(null));
    await boot({ mode: 'cookie', storage: 'local' }, () => json(null));
    await boot({ storage: { get: () => null, set: () => undefined, remove: () => undefined } }, () => json(null));
    expect(warn).not.toHaveBeenCalled();
  });

  describe('un backend de cada tipo', () => {
    it('JWT en JSON: entra, envía el token, lo renueva una vez para varias peticiones y sale', async () => {
      let valid = 'a1';
      const { http, session, server, restored } = await boot({ login: '/login', refresh: '/refresh', logout: '/logout' }, (call) => {
        if (call.path === '/login') return json({ access_token: 'a1', refresh_token: 'r1', user: { nombre: 'Ana', role: 'admin' } });
        if (call.path === '/refresh') return call.body?.refresh_token === 'r1' ? json({ access_token: (valid = 'a2'), refresh_token: 'r2' }) : json(null, 401);
        return bearer(call) === `Bearer ${valid}` ? json(call.path) : json(null, 401);
      });
      await restored;
      expect([session.ready, session.isLoggedIn, session.user]).toEqual([true, false, null]);

      expect(await session.login({ correo: 'ana@x.com', clave: '1' })).toEqual({ nombre: 'Ana', role: 'admin' });
      expect(server.to('/login')[0].body).toEqual({ correo: 'ana@x.com', clave: '1' });
      expect([session.isLoggedIn, session.hasRole('admin'), session.hasRole('otro'), session.hasRole('otro', 'admin')]).toEqual([true, true, false, true]);

      valid = 'ninguno';
      const before = server.to('/refresh').length;
      expect(await Promise.all([http.get('/a'), http.get('/b'), http.post('/c', { x: 1 })])).toEqual(['/a', '/b', '/c']);
      expect(server.to('/refresh').length - before).toBe(1);
      expect(server.to('/c').map(bearer)).toEqual(['Bearer a1', 'Bearer a2']);
      expect(session.user!['nombre']).toBe('Ana');

      await session.logout();
      expect(bearer(server.to('/logout')[0])).toBe('Bearer a2');
      expect(server.to('/logout')[0].body).toEqual({ refresh_token: 'r2' });
      expect([session.isLoggedIn, session.user]).toEqual([false, null]);
      expect(changes).toEqual(['login', 'logout']);
    });

    it('nombres y sobres propios, con rutas; otro estado para "caducada"', async () => {
      let valid = 'j1';
      const { http, session } = await boot(
        {
          login: { url: '/auth/entrar', method: 'PUT', body: ({ correo }) => ({ u: correo }) },
          refresh: { url: '/auth/otra', body: ({ refresh }) => ({ renovar: refresh }) },
          map: { access: 'datos.jwt', refresh: 'datos.renovar', user: 'datos.perfil' },
          roles: 'permisos.lista',
          expired: [401, 419],
        },
        (call) => {
          if (call.path === '/auth/entrar') {
            expect([call.method, call.body]).toEqual(['PUT', { u: 'ana' }]);
            return json({ datos: { jwt: 'j1', renovar: 'r1', perfil: { permisos: { lista: ['ventas'] } } } });
          }
          if (call.path === '/auth/otra') return call.body.renovar === 'r1' ? json({ datos: { jwt: (valid = 'j2') } }) : json(null, 400);
          return bearer(call) === `Bearer ${valid}` ? json('ok') : json(null, 419);
        },
      );
      await session.login({ correo: 'ana' });
      expect(session.hasRole('ventas')).toBe(true);
      valid = 'j2';
      expect(await http.get('/x')).toBe('ok');
    });

    it('token opaco como texto, sin refresh ni me ni caducidad', async () => {
      const { http, session, server } = await boot({ login: '/token' }, ({ path }) => (path === '/token' ? new Response('opaco') : json(null, path === '/x' ? 200 : 401)));
      expect(await session.login({})).toBeNull();
      await http.get('/x');
      expect(bearer(server.calls[1])).toBe('Bearer opaco');
      expect((await failure(http.get('/caducada'))).status).toBe(401);
      expect([session.isLoggedIn, changes.at(-1)]).toEqual([false, 'expired']);
    });

    it('OAuth con formulario (password grant)', async () => {
      const { session, server } = await boot(
        { login: { url: 'https://auth.test/token', body: ({ correo, clave }) => new URLSearchParams({ grant_type: 'password', username: correo, password: clave }) } },
        () => json({ access_token: 'a', token_type: 'bearer', expires_in: '3600' }),
      );
      await session.login({ correo: 'ana', clave: 'x y' });
      expect(server.calls[0].url).toBe('https://auth.test/token');
      expect(String(server.calls[0].body)).toBe('grant_type=password&username=ana&password=x+y');
    });

    it('API key en una cabecera, sin login en el servidor', async () => {
      const { http, session, server } = await boot({ login: ({ clave }) => ({ access: clave }), credential: { header: 'X-Api-Key', scheme: '' }, storage: 'session' }, () => json(null));
      await session.login({ clave: 'k-1' });
      await http.get('/x');
      expect(server.calls[0].headers.get('X-Api-Key')).toBe('k-1');
      expect(server.calls[0].headers.has('Authorization')).toBe(false);
    });

    it('credencial en la URL o firmada, con una función; no aparece en el error', async () => {
      const { http, session, server } = await boot({ credential: async ({ url, headers }, access) => (url.searchParams.set('key', access), headers.set('X-Firma', `${url.pathname}#1`)) }, () => json(null, 404));
      await session.set({ access: 'secreta' });
      const error = await failure(http.get('/x?a=1'));
      expect(server.calls[0].path).toBe('/x?a=1&key=secreta');
      expect(server.calls[0].headers.get('X-Firma')).toBe('/x#1');
      expect(error.url).toBe(`${API}/x?a=1`);
    });

    it('cookies: no hay token; el usuario sale de `me`, también al recargar', async () => {
      let cookie = false;
      const answer = ({ path }: Call) => {
        if (path === '/login') return (cookie = true), new Response(null, { status: 204 });
        if (path === '/logout') return (cookie = false), new Response(null, { status: 204 });
        return cookie ? json({ user: { nombre: 'Ana' } }) : json(null, 401);
      };
      const config: SessionConfig = { mode: 'cookie', login: '/login', logout: '/logout', me: '/me' };
      const first = await boot(config, answer);
      await first.restored;
      expect([first.session.isLoggedIn, changes]).toEqual([false, []]);
      await first.session.login({ correo: 'ana' });
      expect(first.session.user).toEqual({ nombre: 'Ana' });
      expect(first.server.calls.every((call) => call.init.credentials === 'include' && !bearer(call))).toBe(true);
      await first.http.get('https://otro.test/x');
      expect(first.server.calls.at(-1)!.init.credentials).toBeUndefined();

      const reloaded = await boot(config, answer);
      expect(reloaded.session.ready).toBe(false);
      await reloaded.restored;
      expect([reloaded.session.ready, reloaded.session.user]).toEqual([true, { nombre: 'Ana' }]);
      await reloaded.session.logout();
      expect(cookie).toBe(false);
    });

    it('cookies: `me` que responde 200 vacío, o el HTML de otra página, es "sin sesión"', async () => {
      for (const response of [() => json(null), () => json({ user: null }), () => json([]), () => new Response('<!DOCTYPE html>')]) {
        const { session, restored } = await boot({ mode: 'cookie', me: '/me' }, response);
        await restored;
        expect([session.ready, session.isLoggedIn]).toEqual([true, false]);
      }
    });

    it('cookies con renovación', async () => {
      let valid = false;
      const { http, session, server, restored } = await boot({ mode: 'cookie', me: '/me', refresh: '/refresh' }, ({ path }) => {
        if (path === '/refresh') return (valid = true), new Response(null, { status: 204 });
        return valid ? json({ nombre: 'Ana' }) : json(null, 401);
      });
      await restored;
      expect([session.user, server.to('/refresh').length]).toEqual([{ nombre: 'Ana' }, 1]);
      valid = false;
      await Promise.all([http.get('/a'), http.get('/b')]);
      expect(server.to('/refresh').length).toBe(2);
    });

    it('cookies sin `me`: el usuario es lo que responde el login, y salir avisa siempre al servidor', async () => {
      const { session, server, restored } = await boot({ mode: 'cookie', login: '/login', logout: '/logout' }, () => json({ nombre: 'Ana' }));
      await restored;
      await session.logout();
      expect(server.to('/logout').length).toBe(1);
      expect(await session.login({})).toEqual({ nombre: 'Ana' });
    });

    it('un SDK (Firebase, Auth0, Supabase...): todo con funciones, sin una URL', async () => {
      // El SDK recuerda al usuario y da tokens nuevos por su cuenta.
      const sdk = { user: null as null | { uid: string }, count: 0, getToken: async () => `sdk-${++sdk.count}` };
      const current = async () => sdk.user && { access: await sdk.getToken(), expiresIn: 3600, user: sdk.user };
      const config: SessionConfig = {
        login: async ({ correo }) => ((sdk.user = { uid: correo }), current()),
        refresh: current,
        logout: () => (sdk.user = null),
      };
      const answer = (call: Call) => json(null, bearer(call) === `Bearer sdk-${sdk.count}` ? 200 : 401);
      const first = await boot(config, answer);
      await first.restored;
      expect(first.session.isLoggedIn).toBe(false);
      await first.session.login({ correo: 'ana' });
      sdk.count++; // el servidor ya no acepta el anterior
      await first.http.get('/x');

      const reloaded = await boot(config, answer);
      await reloaded.restored;
      expect(reloaded.session.user).toEqual({ uid: 'ana' });
      await reloaded.session.logout();
      expect(sdk.user).toBeNull();
    });

    it('OAuth con redirección: `login` se va a otra página y la vuelta usa `set`', async () => {
      let redirected = false;
      const { session } = await boot({ login: () => void (redirected = true) }, () => json(null));
      expect(await session.login()).toBeNull();
      expect([redirected, session.isLoggedIn]).toEqual([true, false]);
      await session.set({ access: 'de-la-vuelta', user: { nombre: 'Ana' } });
      expect([session.isLoggedIn, session.user!['nombre']]).toEqual([true, 'Ana']);
    });

    it('200 con error de sesión caducada dentro', async () => {
      let valid = false;
      const { http, session } = await boot(
        { refresh: () => ((valid = true), { access: 'b' }), expired: (error) => error.data?.code === 'EXPIRED' },
        () => (valid ? json({ data: 1 }) : json({ code: 'EXPIRED' })),
        {
          parse: (body) => {
            if (body.code) throw new Error(body.code);
            return body.data;
          },
        },
      );
      await session.set({ access: 'a' });
      valid = false;
      expect(await http.get('/x')).toBe(1);
    });

    it('`expired` no se pregunta por un fallo de red: ahí no hay `data`', async () => {
      const { http, session } = await boot({ expired: (error) => error.data.code === 'EXPIRED' }, () => Promise.reject(new TypeError('sin red')));
      await session.set({ access: 'a' });
      expect((await failure(http.get('/x'))).kind).toBe('network');
    });

    it('sin backend: basta una función', async () => {
      const { session } = await boot({ mode: 'cookie', login: ({ nombre }) => ({ user: { nombre } }) }, () => fail() as never);
      await session.login({ nombre: 'Ana' });
      expect(session.user).toEqual({ nombre: 'Ana' });
    });
  });

  describe('guardar y recuperar', () => {
    const login = () => json({ token: 'a1', refresh_token: 'r1', expires_in: 100, user: { nombre: 'Ana' } });

    for (const storage of ['session', 'local'] as const) {
      it(`${storage}: sigue al recargar, y al salir no queda nada`, async () => {
        const config = { login: '/login', storage, key: 'mia' };
        const first = await boot(config, login);
        await first.session.login({});
        const reloaded = await boot(config, () => json(null));
        await reloaded.restored;
        await reloaded.http.get('/x');
        expect([reloaded.session.user!['nombre'], bearer(reloaded.server.calls[0])]).toEqual(['Ana', 'Bearer a1']);
        await reloaded.session.logout();
        expect(localStorage.length + sessionStorage.length).toBe(0);
      });
    }

    it('memory no escribe nada; un almacén propio puede ser async', async () => {
      const first = await boot({ login: '/login' }, login);
      await first.session.login({});
      expect(localStorage.length + sessionStorage.length).toBe(0);

      let saved: string | null = null;
      const storage = { get: async () => saved, set: async (value: string) => void (saved = value), remove: async () => void (saved = null) };
      const own = await boot({ login: '/login', storage }, login);
      await own.session.login({});
      const reloaded = await boot({ storage }, login);
      await reloaded.restored;
      expect(reloaded.session.user).toEqual({ nombre: 'Ana' });
      await reloaded.session.logout();
      expect(saved).toBeNull();
    });

    it('las peticiones esperan a que se recupere la credencial, salvo con auth: false', async () => {
      let answer!: (response: Response) => void;
      const { http, server } = await boot({ refresh: '/refresh' }, ({ path }) => (path === '/refresh' ? new Promise((resolve) => (answer = resolve)) : json(null)));
      const waiting = http.get('/privado');
      await http.get('/publico', { auth: false });
      expect(server.to('/privado').length).toBe(0);
      (await until(() => answer))(json({ access: 'a' }));
      await waiting;
      expect(bearer(server.to('/privado')[0])).toBe('Bearer a');
    });

    it('renueva antes de tiempo si sabe cuándo caduca; sin conexión no cierra la sesión', async () => {
      let online = true;
      const { http, session, server } = await boot({ refresh: '/refresh' }, ({ path }) =>
        path !== '/refresh' ? json(null, online ? 200 : 401) : online ? json({ access: 'a2' }) : Promise.reject(new TypeError('sin red')),
      );
      await session.set({ access: 'a1', expiresIn: 0.001 });
      await settled();
      await http.get('/x');
      expect(server.to('/x').map(bearer)).toEqual(['Bearer a2']);
      online = false;
      expect((await failure(http.get('/x'))).kind).toBe('network');
      expect([session.isLoggedIn, changes]).toEqual([true, ['login']]);
    });

    it('al recargar sin conexión conserva la sesión guardada', async () => {
      const config: SessionConfig = { login: '/login', me: '/me', storage: 'local', key: 'mia' };
      const first = await boot(config, ({ path }) => (path === '/login' ? login() : json({ nombre: 'Ana' })));
      await first.session.login({});
      const reloaded = await boot(config, () => Promise.reject(new TypeError('sin red')));
      await reloaded.restored;
      expect(reloaded.session.user).toEqual({ nombre: 'Ana' });
      const revoked = await boot(config, () => json(null, 401));
      await revoked.restored;
      expect([revoked.session.isLoggedIn, localStorage.length]).toEqual([false, 0]);
    });
  });

  describe('carreras', () => {
    /** Un backend cuyas respuestas llegan cuando diga la prueba. */
    function manual() {
      const pending: Record<string, (response: Response) => void> = {};
      const answer = ({ path }: Call) => new Promise<Response>((resolve) => (pending[path] = resolve));
      /** Espera a que llegue la petición y devuelve cómo responderla. */
      const arrival = async (path: string) => {
        const respond = await until(() => pending[path]);
        delete pending[path];
        return respond;
      };
      return { answer, arrival };
    }

    it('lo que se pidió con una sesión no llega a la siguiente, ni su 401 la cierra', async () => {
      const { answer, arrival } = manual();
      const { http, session } = await boot({ refresh: () => ({ access: 'nuevo' }), storage: 'memory' }, answer);
      await session.set({ access: 'ana', user: { id: 1 } });
      const data = failure(http.get('/datos'));
      const expired = failure(http.get('/caducada'));
      const [respondData, respondExpired] = [await arrival('/datos'), await arrival('/caducada')];
      await session.logout();
      await session.set({ access: 'beto', user: { id: 2 } });
      respondData(json('de Ana'));
      respondExpired(json(null, 401));
      expect((await data).kind).toBe('aborted');
      expect((await expired).status).toBe(401);
      expect(session.user).toEqual({ id: 2 });
      expect(changes).toEqual(['login', 'logout', 'login']);
    });

    it('salir mientras se renueva: la respuesta no revive la sesión y se cierra la credencial nueva', async () => {
      const { answer, arrival } = manual();
      const { http, session, server } = await boot({ refresh: '/refresh', logout: '/logout' }, (call) => (call.path === '/x' ? json(null, 401) : answer(call)));
      const set = session.set({ access: 'a1', refresh: 'r1' });
      await set;
      const request = failure(http.get('/x'));
      const renew = await arrival('/refresh');
      const out = session.logout();
      expect(session.isLoggedIn).toBe(false);
      renew(json({ access: 'a2', refresh: 'r2' }));
      const close = await arrival('/logout');
      expect(server.to('/logout').map((call) => [bearer(call), call.body.refresh_token])).toEqual([['Bearer a2', 'r2']]);
      close(json(null));
      await out;
      expect((await request).status).toBe(401);
      expect(session.isLoggedIn).toBe(false);
    });

    it('salir durante el login lo cancela; de dos logins cuenta el último', async () => {
      const { answer, arrival } = manual();
      const { session } = await boot({ login: '/login' }, answer);
      const canceled = failure(session.login());
      const respond = await arrival('/login');
      await session.logout();
      respond(json({ access: 'a' }));
      expect((await canceled).kind).toBe('aborted');
      expect(session.isLoggedIn).toBe(false);

      const first = failure(session.login());
      const answerFirst = await arrival('/login');
      const second = session.login();
      (await arrival('/login'))(json({ access: 'b', user: { id: 2 } }));
      await second;
      answerFirst(json({ access: 'a', user: { id: 1 } }));
      expect((await first).kind).toBe('aborted');
      expect(session.user).toEqual({ id: 2 });
    });

    it('enviar dos veces el mismo formulario (doble clic) es un solo intento', async () => {
      const { answer, arrival } = manual();
      const { session, server } = await boot({ login: '/login' }, answer);
      const both = Promise.all([session.login({ clave: '1' }), session.login({ clave: '1' })]);
      (await arrival('/login'))(json({ access: 'a', user: { id: 1 } }));
      expect(await both).toEqual([{ id: 1 }, { id: 1 }]);
      expect(server.to('/login').length).toBe(1);
      const other = [failure(session.login({ clave: '1' })), session.login({ clave: '2' })] as const;
      await until(() => server.to('/login').length === 3);
      (await arrival('/login'))(json({ access: 'b', user: { id: 2 } }));
      expect(await other[1]).toEqual({ id: 2 });
    });

    it('lo que esperaba para repetirse no sale con las cookies del siguiente usuario', async () => {
      const { http, session, server } = await boot({ mode: 'cookie' }, () => json(null, 503, { 'Retry-After': '0.05' }), { retries: 2 });
      await session.set({ user: { id: 1 } });
      const pending = failure(http.put('/perfil', { nombre: 'Ana' }));
      await until(() => server.to('/perfil').length);
      await session.logout();
      await session.set({ user: { id: 2 } });
      expect((await pending).kind).toBe('aborted');
      expect(server.to('/perfil').length).toBe(1);
    });

    it('si se cancela mientras espera a la sesión, no llega a salir', async () => {
      const { answer, arrival } = manual();
      const { http, server, restored } = await boot({ refresh: '/refresh' }, answer);
      const controller = new AbortController();
      const pending = failure(http.put('/x', {}, { signal: controller.signal }));
      const respond = await arrival('/refresh');
      controller.abort();
      expect((await pending).kind).toBe('aborted');
      respond(json({ access: 'a' }));
      await restored;
      await settled();
      expect(server.to('/x').length).toBe(0);
    });

    it('entrar espera a que termine de cerrarse la anterior: su cookie borrada llegaría después', async () => {
      const { answer, arrival } = manual();
      const { session, server } = await boot({ mode: 'cookie', login: '/login', logout: '/logout' }, answer);
      const first = session.login();
      (await arrival('/login'))(json({ id: 1 }));
      await first;
      const out = session.logout();
      const again = session.login();
      await settled();
      expect(server.to('/login').length).toBe(1);
      (await arrival('/logout'))(json(null));
      await out;
      (await arrival('/login'))(json({ id: 2 }));
      expect(await again).toEqual({ id: 2 });
    });

    it('un refresh que falla cierra la sesión una sola vez, sin bucles', async () => {
      const { http, session, server } = await boot({ refresh: '/refresh', storage: 'local' }, () => json(null, 401));
      await session.set({ access: 'a', refresh: 'r' });
      const before = server.to('/refresh').length;
      const errors = await Promise.all(['/a', '/b', '/c'].map((path) => failure(http.get(path))));
      expect(errors.map((error) => error.status)).toEqual([401, 401, 401]);
      expect(server.to('/refresh').length - before).toBe(1);
      expect([changes, localStorage.length]).toEqual([['login', 'expired'], 0]);
    });

    it('si tras renovar sigue el 401, no insiste ni cierra la sesión', async () => {
      const { http, session, server } = await boot({ refresh: () => ({ access: 'otro' }) }, () => json(null, 401));
      await session.set({ access: 'a' });
      expect((await failure(http.get('/x'))).status).toBe(401);
      expect([server.calls.length, session.isLoggedIn]).toEqual([2, true]);
    });

    it('otra pestaña ya gastó el token de renovación: se usa la credencial que guardó', async () => {
      const key = `dos-${Math.random()}`;
      const { http, session, server } = await boot({ refresh: '/refresh', storage: 'local', key }, (call) => {
        if (call.path !== '/refresh') return json(null, bearer(call) === 'Bearer a2' ? 200 : 401);
        // Lo guardado por la otra se ve justo después de pedirlo.
        localStorage.setItem(key, JSON.stringify({ access: 'a2', refresh: 'r2' }));
        return json(null, 401);
      });
      await session.set({ access: 'a1', refresh: 'r1' });
      await http.get('/x');
      expect([session.isLoggedIn, server.to('/refresh').at(-1)!.body]).toEqual([true, { refresh_token: 'r1' }]);
    });

    it('si en otra pestaña entró otra persona, lo que estaba en curso no se repite con su credencial', async () => {
      const key = `dos-${Math.random()}`;
      const { http, session, server } = await boot({ refresh: '/refresh', storage: 'local', key }, () => json(null, 401));
      await session.set({ access: 'a1', user: { id: 1 } });
      localStorage.setItem(key, JSON.stringify({ access: 'b1', user: { id: 2 } }));
      server.calls.length = 0;
      expect((await failure(http.get('/x'))).status).toBe(401);
      expect(server.calls.map(bearer)).toEqual(['Bearer a1']);
      expect([session.user, changes]).toEqual([{ id: 2 }, ['login', 'login']]);
    });

    it('login fallido: error con mensaje, la sesión que había sigue, y no se intenta renovar', async () => {
      const { session, server } = await boot({ login: '/login', refresh: '/refresh' }, ({ path }) => json(path === '/login' ? { message: 'Clave incorrecta, revisa' } : null, 401));
      await session.set({ access: 'a', user: { id: 1 } });
      const before = server.calls.length;
      const error = await failure(session.login({}));
      expect([error instanceof HttpError, error.message, session.user, server.calls.length - before]).toEqual([true, 'Clave incorrecta, revisa', { id: 1 }, 1]);
    });
  });

  describe('la credencial no se escapa', () => {
    it('ni a otro origen, ni en `session`, ni en los errores', async () => {
      const { http, session, server } = await boot({ refresh: '/refresh' }, () => json(null, 401));
      await session.set({ access: 'secreto', refresh: 'secreto-2', user: { nombre: 'Ana' } });
      for (const url of ['https://otro.test/x', '//otro.test/x', 'http://api.test/x', 'https://api.test@otro.test/x']) {
        const error = await failure(http.get(url));
        expect(bearer(server.calls.at(-1)!)).withContext(url).toBeNull();
        expect(JSON.stringify([error, error.message, error.stack])).not.toContain('secreto');
      }
      expect(session.isLoggedIn).withContext('el 401 de otro no la cierra').toBe(true);
      expect(JSON.stringify(session)).not.toContain('secreto');
      expect(JSON.stringify(shared)).not.toContain('secreto');
      await session.set({ access: 'secreto\nroto' });
      expect((await failure(http.get('/x'))).message).not.toContain('secreto');
    });

    it('un segundo cliente al mismo origen también lleva la sesión; una cabecera propia manda', async () => {
      const { session, server } = await boot({}, () => json(null));
      await session.set({ access: 'a' });
      const second = createHttp({ baseUrl: 'https://segunda.test', fetch: server.fetch });
      await second.get('/x');
      await second.get(`${API}/x`);
      await second.get(`${API}/x`, { headers: { Authorization: 'Basic 1' } });
      expect(server.calls.map(bearer)).toEqual([null, 'Bearer a', 'Basic 1']);
    });
  });

  it('lo que se pide al cargar la página sirve aunque luego resulte que no había sesión', async () => {
    const saved = { get: () => JSON.stringify({ access: 'vieja' }), set: () => undefined, remove: () => undefined };
    for (const config of [{ mode: 'cookie', me: '/me' }, { storage: saved, me: '/me', refresh: '/refresh' }] as SessionConfig[]) {
      let answerPublic!: () => void;
      const { http, session, restored } = await boot(config, (call) =>
        call.path === '/publico' ? new Promise((resolve) => (answerPublic = () => resolve(json('hola')))) : json(null, 401),
      );
      const reading = http.get('/publico');
      await restored;
      await until(() => answerPublic);
      expect(session.isLoggedIn).toBe(false);
      answerPublic();
      expect(await reading).toBe('hola');
    }
  });

  it('si la credencial guardada ya no vale, lo público se vuelve a pedir sin ella', async () => {
    const storage = { get: () => JSON.stringify({ access: 'vieja' }), set: () => undefined, remove: () => undefined };
    const { http, server } = await boot({ storage, me: '/me', refresh: '/refresh' }, (call) => (bearer(call) || call.path !== '/publico' ? json(null, 401) : json('hola')));
    expect(await http.get('/publico')).toBe('hola');
    expect(server.to('/publico').map(bearer)).toEqual(['Bearer vieja', null]);
  });

  it('distingue el 401 que terminó la sesión del de quien nunca entró', async () => {
    const { http, session, restored } = await boot({}, () => json(null, 401));
    await restored;
    const anonymous = await failure(http.get('/a'));
    await session.set({ access: 'a' });
    const both = await Promise.all([failure(http.get('/a')), failure(http.get('/b'))]);
    expect([anonymous, ...both].map((error) => [error.status, control.endedBy(error)])).toEqual([[401, false], [401, true], [401, true]]);
    expect(changes).toEqual(['login', 'expired']);
  });

  describe('peticiones del propio widget', () => {
    function widget() {
      const injector = new Injector([provideHttpClientTesting(), { provide: HTTP_INTERCEPTORS, useValue: [sessionInterceptor] }]);
      return { client: injector.get(HttpClient), mock: injector.get(HttpBackend) as unknown as HttpTestingController };
    }

    const arrival = (mock: HttpTestingController, url: string) => until(() => mock.match(url)[0]);

    it('sin sesión configurada salen igual que siempre', () => {
      const { client, mock } = widget();
      client.get('/x', { params: { a: 1 } }).subscribe();
      const { request } = mock.expectOne('/x?a=1');
      expect([request.url, request.headers.has('Authorization'), request.withCredentials]).toEqual(['/x', false, false]);
    });

    it('sin sesión llevan también lo configurado en `http`, solo a tu API', async () => {
      const before = appHttp.config;
      appHttp.config = { baseUrl: API, headers: async () => ({ 'X-Tenant': 't1' }), credentials: 'include' };
      const { client, mock } = widget();
      client.post(`${API}/x`, {}).subscribe();
      client.post('https://otro.test/x', {}).subscribe();
      const sent = await arrival(mock, `${API}/x`);
      expect([sent.request.headers.get('X-Tenant'), sent.request.withCredentials]).toEqual(['t1', true]);
      const { request } = mock.expectOne('https://otro.test/x');
      expect([request.headers.has('X-Tenant'), request.withCredentials]).toEqual([false, false]);
      appHttp.config = before;
    });

    it('llevan la credencial solo a tu API, y se repiten una vez tras renovar', async () => {
      let count = 0;
      const { session } = await boot({ refresh: () => ({ access: `t${++count}` }) }, () => json(null));
      // El interceptor usa la configuración de `UXDriven.http` para el CSRF.
      const { client, mock } = widget();
      await session.set({ access: 't0' });

      client.get('https://otro.test/x').subscribe();
      expect(mock.expectOne('https://otro.test/x').request.headers.has('Authorization')).toBe(false);

      let result: unknown;
      const progress = client.request('POST', `${API}/subir`, { body: new FormData(), responseType: 'text' }).subscribe((body) => (result = body));
      const first = await arrival(mock, `${API}/subir`);
      expect(first.request.headers.get('Authorization')).toBe('Bearer t0');
      count = 0;
      first.flush('{}', { status: 401, statusText: 'No' });
      const second = await arrival(mock, `${API}/subir`);
      expect(second.request.headers.get('Authorization')).toBe('Bearer t1');
      expect(second.request.body).toBe(first.request.body);
      second.flush('listo');
      expect([result, progress.closed]).toEqual(['listo', true]);
    });

    it('cookies: con credenciales, CSRF y las cabeceras de tu API; el error conserva la URL sin la credencial', async () => {
      document.cookie = 'csrf_x=c1';
      const before = appHttp.config;
      appHttp.config = { baseUrl: API, csrf: { cookie: 'csrf_x', header: 'X-C' }, headers: { 'X-Tenant': 't1', 'X-Propia': 'no' } };
      const { session } = await boot({ mode: 'cookie' }, () => json(null));
      await session.set({ user: { id: 1 } });
      const { client, mock } = widget();
      let error!: HttpErrorResponse;
      client.post(`${API}/x`, {}, { headers: { 'X-Propia': 'si' } }).subscribe({ error: (e) => (error = e) });
      const sent = await arrival(mock, `${API}/x`);
      expect([sent.request.withCredentials, ...['X-C', 'X-Tenant', 'X-Propia'].map((name) => sent.request.headers.get(name))]).toEqual([true, 'c1', 't1', 'si']);
      sent.flush(null, { status: 500 });
      await until(() => error);
      expect([error.status, error.url]).toEqual([500, `${API}/x`]);
      appHttp.config = before;
      document.cookie = 'csrf_x=; max-age=0';
    });
  });

  it('dos sesiones del mismo origen (dos pestañas): entrar y salir se avisan, sin mandar tokens', async () => {
    const messages: unknown[] = [];
    const spy = new BroadcastChannel('pestanas');
    spy.onmessage = ({ data }) => messages.push(data);
    const config: SessionConfig = { login: '/login', storage: 'local', key: 'pestanas' };
    const answer = () => json({ token: 'secreto', user: { nombre: 'Ana' } });
    const other = (await boot(config, answer)).session as Session;
    const mine = (await boot(config, answer)).session;
    await mine.login({});
    await until(() => other.isLoggedIn);
    expect(other.user).toEqual({ nombre: 'Ana' });
    await other.logout();
    await until(() => !mine.isLoggedIn && messages.length > 1);
    expect(messages).toEqual(['login', 'logout']);
    spy.close();
  });

  it('el aviso de la otra pestaña llega antes que su credencial: se vuelve a mirar', async () => {
    let visible: string | null = null;
    const storage = {
      get: () => visible,
      set: (value: string) => void setTimeout(() => (visible = value), 25),
      remove: () => void (visible = null),
    };
    const config: SessionConfig = { login: '/login', storage, key: 'lenta' };
    const answer = () => json({ token: 'secreto', user: { nombre: 'Ana' } });
    const other = (await boot(config, answer)).session as Session;
    const mine = (await boot(config, answer)).session;
    await mine.login({});
    await until(() => other.isLoggedIn);
    expect(other.user).toEqual({ nombre: 'Ana' });
  });
});
