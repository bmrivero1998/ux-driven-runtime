import { text } from '../i18n/i18n';
import { reactive } from '../reactive/reactive';
import { browserStorage } from '../util/browser-storage';
import { Http, HttpError, HttpOptions, OutgoingRequest, Pass, SessionHook, at, http, isOwn, shared } from '../http/http';

/**
 * La sesión del usuario: entrar, salir, recuperarla al recargar y renovarla
 * cuando caduca. No supone ningún protocolo: cada paso se configura con una
 * URL o con una función. Ver `docs/session.md`.
 *
 * Los tokens viven en el cierre de `createSession`: ni `session` ni los
 * eventos ni los mensajes de error los muestran.
 */

/** Lo que se sabe de una sesión. */
export interface SessionData {
  /** La credencial que acompaña a cada petición: un JWT, un token opaco, una API key... */
  access?: string;
  /** La credencial con la que se pide otra cuando `access` caduca. */
  refresh?: string;
  /** Segundos de vida de `access`. Sin ellos, se renueva cuando el servidor lo rechaza. */
  expiresIn?: number;
  /** Los datos del usuario: `session.user`. */
  user?: Record<string, any> | null;
}
type Tokens = Pick<SessionData, 'access' | 'refresh'>;

/**
 * Un paso de la sesión: su URL, su URL con más detalles, o una función. `body`
 * puede ser una función que recibe lo mismo que recibiría el paso.
 */
export type SessionStep<A> =
  | string
  | (Omit<HttpOptions, 'auth' | 'as'> & { url: string; method?: string; body?: string | object | ((input: A) => unknown) })
  | ((input: A) => unknown);

/** Dónde se guarda la sesión. Recibe y devuelve texto. */
export interface SessionStorage {
  get(): string | null | undefined | Promise<string | null | undefined>;
  set(value: string): unknown;
  remove(): unknown;
}

export interface SessionConfig {
  /** `token`: la app envía una credencial. `cookie`: el navegador envía la del servidor. */
  mode?: 'token' | 'cookie';
  /** Dónde se guarda. Por defecto `memory`: se pierde al recargar, salvo que haya `refresh` o `me`. */
  storage?: 'memory' | 'session' | 'local' | SessionStorage;
  /** Cómo se entra: la URL a la que enviar los datos, o una función. */
  login?: SessionStep<any>;
  /** Avisa al servidor. La sesión se cierra en la app aunque falle. */
  logout?: SessionStep<Tokens>;
  /** Obtiene otra credencial cuando caduca y al recargar la página. */
  refresh?: SessionStep<Tokens>;
  /** Devuelve el usuario. Si se indica, `user` sale siempre de aquí. */
  me?: SessionStep<Tokens>;
  /** Cómo leer lo que responden `login` y `refresh`: la ruta de cada dato, o una función. */
  map?: Partial<Record<keyof SessionData, string>> | ((response: any) => SessionData | null | undefined);
  /** Cómo se envía la credencial. Por defecto `Authorization: Bearer ...`. */
  credential?: { header?: string; scheme?: string } | ((request: OutgoingRequest, access: string) => unknown);
  /** Cuándo una respuesta significa "sesión caducada". Por defecto, el estado 401. */
  expired?: number | number[] | ((error: HttpError) => boolean);
  /** De dónde salen los roles: su ruta en el usuario o una función. Por defecto `roles` o `role`. */
  roles?: string | ((user: any) => string[]);
  /** La pantalla para entrar. Por defecto `/login`. */
  loginRoute?: string;
  /** A dónde ir después de entrar, si no se venía de otra pantalla. Por defecto `/`. */
  afterLogin?: string;
  /** A dónde ir al salir desde una pantalla privada. Por defecto, `loginRoute`. */
  afterLogout?: string;
  /** Parámetro de `loginRoute` con la pantalla a la que volver. Por defecto `next`. */
  nextParam?: string;
  /** Distingue la sesión de otras del mismo origen. Por defecto `ux-session`; en `createHttp`, `ux-session:` y su `baseUrl`. */
  key?: string;
}

export interface Session {
  /** Los datos del usuario, o `null` si no ha entrado. */
  readonly user: Record<string, any> | null;
  /** ¿Ha entrado? */
  readonly isLoggedIn: boolean;
  /** `false` mientras se averigua, al cargar la página, si había una sesión. */
  readonly ready: boolean;
  /** Espera a que `ready` sea `true`. Para un `guard`, que al recargar puede llegar antes. */
  whenReady(): Promise<void>;
  /** Entra con lo que pida `login`. Falla con un mensaje que se puede mostrar. */
  login(credentials?: unknown): Promise<Session['user']>;
  /** Sale. En una pantalla privada, la app va a la de entrar. */
  logout(): Promise<void>;
  /** ¿Tiene alguno de estos roles? */
  hasRole(...roles: string[]): boolean;
  /** Abre una sesión obtenida por otro medio (un SDK, la vuelta de OAuth...). */
  set(data: SessionData): Promise<void>;
  /** Lo mismo que `createApp({ session })`, para usarla sin app. */
  configure(config: SessionConfig): void;
}

export type SessionChange = 'login' | 'logout' | 'expired';

/** Lo que necesita `createApp`. */
export interface SessionControl extends SessionHook {
  config: SessionConfig;
  /** Con la que se guarda, y se entiende con las demás pestañas. */
  key: string;
  restored(): Promise<void>;
  /** ¿Es la respuesta que dio por terminada la sesión? La app ya va a la pantalla de entrar. */
  endedBy(error: unknown): boolean;
  onChange: (change: SessionChange) => void;
}

interface Saved extends SessionData {
  /** Cuándo conviene renovar, un poco antes de que caduque. */
  renewAt?: number;
}
interface SessionPass extends Pass {
  epoch: number;
  turn: number;
  /** La petición es parte de entrar, renovar o salir: no se renueva ni se descarta. */
  free: boolean;
  access?: string;
}

const REFRESH_TIMEOUT = 30_000;

/** Lee los nombres más habituales. */
function readResponse(response: any): SessionData {
  if (typeof response === 'string') return { access: response };
  const first = (...names: string[]) => names.map((name) => response?.[name]).find((value) => value !== undefined && value !== null);
  return {
    access: first('access', 'access_token', 'accessToken', 'token', 'jwt'),
    refresh: first('refresh', 'refresh_token', 'refreshToken'),
    expiresIn: first('expiresIn', 'expires_in'),
    user: isObject(response?.user) ? response.user : undefined,
  };
}

// Un arreglo no: `[]` es como algunos servidores escriben "sin usuario".
const isObject = (value: unknown): value is Record<string, any> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** ¿Son los mismos datos? Al enviar dos veces el formulario de entrar (doble clic) hay un solo intento. */
function isSame(a: unknown, b: unknown): boolean {
  if (!isObject(a) || !isObject(b)) return false;
  const names = Object.keys(a);
  return names.length > 0 && names.length === Object.keys(b).length && names.every((name) => a[name] === b[name]);
}

/** `register` recibe el control en cada `configure`, antes de que se haga ninguna petición. */
export function createSession(client: Http, register: (control: SessionControl) => void, defaultKey = () => 'ux-session'): Session {
  let config: SessionConfig = {};
  let cookies = false;
  let store: SessionStorage | null = null;
  let channel: BroadcastChannel | null = null;

  let saved: Saved = {};
  let active = false;
  /** Cambia con cada sesión: lo que empezó en otra no afecta a esta. */
  let epoch = 0;
  /** Cambia con cada renovación. */
  let turn = 0;
  /** Cambia con cada intento de entrar o salir: solo cuenta el último. */
  let attempt = 0;
  let renewing: { epoch: number; done: Promise<boolean>; data?: Saved | null } | null = null;
  let closing: Promise<unknown> | null = null;
  let entering: { attempt: number; credentials: unknown; done: Promise<Session['user']> } | null = null;
  /** El pase de las peticiones que hace ahora mismo un paso de la sesión. */
  let step: { pass: SessionPass } | null = null;
  let gate = openGate();
  /** Los `epoch` en los que se supo que había alguien dentro. */
  const known = new Set<number>();
  /** Los errores que se explican porque la sesión terminó. */
  const endings = new WeakSet<object>();

  const view = reactive({ user: null as Session['user'], isLoggedIn: false, ready: true });

  const control: SessionControl = {
    config,
    cookies,
    key: '',
    onChange: () => undefined,
    async restored() {
      while (!view.ready) await gate.ready; // `configure` pudo empezar otra vez mientras se esperaba
    },
    endedBy: (error) => endings.has(error as object),
    covers: (url) => isOwn(client.config, url),
    begin() {
      if (step) return step.pass;
      if (!gate.isOpen) return gate.tokens.then(() => fresh());
      return fresh();
    },
    async attach(pass, request): Promise<void> {
      const { access } = pass as SessionPass;
      if (!access) return;
      if (typeof config.credential === 'function') {
        await config.credential(request, access);
        return;
      }
      const { header = 'Authorization', scheme = 'Bearer' } = config.credential ?? {};
      if (request.headers.has(header)) return;
      try {
        request.headers.set(header, `${scheme} ${access}`.trim());
      } catch {
        throw new Error('La credencial tiene caracteres que no caben en una cabecera.'); // sin citarla
      }
    },
    check(pass) {
      const { active: carried, epoch: before, free } = (pass ?? {}) as SessionPass;
      if (!carried || free || before === epoch) return;
      // Al cargar la página se pide con lo guardado, sin saber aún si vale. Si no valía, y sigue sin haber nadie, la respuesta sirve.
      if (known.has(before) || known.has(epoch)) throw new HttpError({ kind: 'aborted', message: text('session.changed') });
    },
    async recover(pass, error) {
      const { active: carried, epoch: before, turn: used, free, access } = (pass ?? {}) as SessionPass;
      if (!carried || free || !isExpired(error)) return null;
      // Si otra petición ya la renovó mientras tanto, basta con repetir.
      if (before === epoch && (used !== turn || (await renew())) && before === epoch) return current();
      if (known.has(before)) {
        endings.add(error);
        // Había entrado: "revisa tus datos de acceso" no le dice qué hacer. Lo que explique el servidor, o la app, se respeta.
        if (error.message === text('http.unauthorized')) error.message = text('session.ended');
      }
      // Lo guardado no valía: se repite como quien no ha entrado, por si es un dato público.
      else if (access && !active) return current();
      return null;
    },
  };

  const isExpired = (error: unknown): boolean => {
    if (!(error instanceof HttpError) || error.kind !== 'http') return false;
    const { expired = 401 } = config;
    return typeof expired === 'function' ? expired(error) : [expired].flat().includes(error.status);
  };

  const current = (free = false): SessionPass => ({ active, epoch, turn, free, access: active ? saved.access : undefined });
  const isStale = (): boolean => !!saved.renewAt && saved.renewAt < Date.now();

  /** El pase actual, renovando antes si ya se sabe que caducó. */
  function fresh(): SessionPass | Promise<SessionPass> {
    if (!active || !config.refresh || !isStale()) return current();
    // Si no se pudo renovar por la red, quizá el servidor aún acepte la credencial.
    return renew().then(() => current(), () => current());
  }

  /** Ejecuta un paso. Las peticiones que haga sin esperar antes a nada salen con `pass`. */
  async function run<A>(name: SessionStep<A>, input: A, pass: SessionPass | null, method = 'POST', body?: unknown): Promise<unknown> {
    const previous = step;
    step = pass && { pass };
    try {
      if (typeof name === 'function') return name(input);
      const { url, method: verb = method, ...options } = typeof name === 'string' ? { url: name } : name;
      if ('body' in options) body = typeof options.body === 'function' ? (options.body as (input: A) => unknown)(input) : options.body;
      return client.request(verb, url, { ...options, body });
    } finally {
      step = previous;
    }
  }

  const anonymous = (): SessionPass => ({ active: false, epoch, turn, free: true });
  const refreshBody = ({ refresh }: Tokens) => (refresh ? { refresh_token: refresh } : undefined);

  /** Interpreta la respuesta de `login` o `refresh`. `null` si no trae una sesión. */
  function read(response: unknown): Saved | null {
    const { map } = config;
    let data: SessionData | null | undefined;
    if (typeof map === 'function') data = map(response);
    else {
      data = readResponse(response);
      for (const [name, path] of Object.entries(map ?? {})) data[name as keyof SessionData] = at(path, response);
    }
    return cookies || data?.access ? toSaved(data ?? {}) : null;
  }

  function toSaved({ access, refresh, user, expiresIn }: SessionData): Saved {
    if (cookies) return { user }; // la credencial es cosa del navegador
    const life = Number(expiresIn);
    return { access, refresh, user, renewAt: life > 0 ? Date.now() + Math.max(life - 10, life / 2) * 1000 : undefined };
  }

  // --- Guardar y recuperar ---

  async function load(): Promise<Saved | null> {
    try {
      const data = JSON.parse((await store?.get()) || 'null') as Saved | null;
      return data && (cookies || data.access) ? data : null;
    } catch {
      return null;
    }
  }

  async function save(): Promise<void> {
    try {
      await store?.set(JSON.stringify(saved));
    } catch {
      await forget();
      store = null;
      console.warn('No se pudo guardar la sesión: se perderá al recargar la página.');
    }
  }

  async function forget(): Promise<void> {
    try {
      await store?.remove();
    } catch {
      // un almacén que no deja escribir tampoco tenía nada
    }
  }

  /** Pide el usuario a `me`, si se configuró. `false` si el servidor no reconoce la sesión. */
  async function loadUser(): Promise<boolean> {
    if (!config.me) return true;
    const mine = epoch;
    const response = await run(config.me, saved, null, 'GET');
    if (mine !== epoch) return false;
    const user = typeof config.me !== 'function' && isObject(response) && typeof response['user'] === 'object' ? response['user'] : response;
    if (!isObject(user)) return false;
    saved.user = user;
    return true;
  }

  function publish(change?: SessionChange): void {
    known.add(epoch);
    view.user = saved.user ?? null;
    view.isLoggedIn = active = true;
    view.ready = true;
    gate.open();
    if (change) control.onChange(change);
  }

  function clear(change?: SessionChange): void {
    const wasLoggedIn = view.isLoggedIn;
    epoch++;
    saved = {};
    view.isLoggedIn = active = false;
    view.user = null;
    view.ready = true;
    gate.open();
    void forget();
    if (change && wasLoggedIn) control.onChange(change);
  }

  /** Al cargar la página: lo guardado, si lo hay; si no, lo que digan `me` o `refresh`. */
  async function restore(): Promise<void> {
    const mine = epoch;
    const found = await load();
    if (mine !== epoch) return;
    try {
      saved = found ?? {};
      active = !!found || (cookies && !!config.me);
      if (!found && !active && config.refresh) {
        active = true; // por confirmar: `view` no cambia hasta el final
        if (!(await renew())) return;
      } else if (found && isStale() && !(await renew())) return;
      if (mine !== epoch) return;
      gate.openTokens();
      if (active && !(await loadUser())) active = false;
    } catch (error) {
      if (mine !== epoch) return;
      // Sin conexión no se da por perdida una sesión que se tenía.
      active = !isExpired(error) && !!(found || saved.access);
    }
    if (mine !== epoch) return;
    if (!active) return clear();
    publish();
    await save();
  }

  // --- Entrar, renovar y salir ---

  async function start(data: Saved): Promise<void> {
    const mine = ++epoch;
    saved = data;
    active = true;
    gate.openTokens();
    await save();
    if (mine !== epoch) throw superseded();
    try {
      if (!(await loadUser()) && mine === epoch) throw new Error(text('session.unknown'));
    } catch (error) {
      if (mine === epoch) clear('logout');
      throw error;
    }
    if (mine !== epoch) throw superseded();
    publish('login');
    await save();
    if (mine === epoch) channel?.postMessage('login');
  }

  const superseded = () => new HttpError({ kind: 'aborted', message: text('session.changed') });

  /**
   * Renueva la credencial, una sola vez aunque la pidan varias peticiones.
   * `false` si la sesión terminó; falla si no se pudo saber (sin red, un 503...).
   */
  function renew(): Promise<boolean> {
    if (renewing?.epoch === epoch) return renewing.done;
    const mine = epoch;
    const job: NonNullable<typeof renewing> = { epoch: mine, done: Promise.resolve(false) };
    const asked = Date.now();
    // Se guarda antes de dejar paso a otra pestaña: si no, repetiría con el token viejo.
    job.done = exclusive(control.key, async () => {
      // Si hubo que esperar a otra: lo que guardó en localStorage tarda un poco en verse aquí.
      if (store && Date.now() - asked > 20) await new Promise((resolve) => setTimeout(resolve, 50));
      try {
        job.data = await requestTokens(mine);
      } catch (error) {
        job.data = await renewedElsewhere(mine);
        if (!job.data) return failed(error, mine);
      }
      return install(job.data, mine);
    });
    renewing = job;
    const finish = () => {
      if (renewing === job) renewing = null;
    };
    job.done.then(finish, finish);
    return job.done;
  }

  /** La credencial que ya renovó otra pestaña: gastar dos veces el mismo token cerraría la sesión en las dos. */
  async function renewedElsewhere(mine: number): Promise<Saved | null> {
    if (cookies || !saved.access || !store) return null;
    const other = await load();
    if (mine !== epoch || !other || other.access === saved.access) return null;
    if (JSON.stringify(other.user) === JSON.stringify(saved.user)) return other;
    // Entró otra persona: es otra sesión, y lo que se estaba pidiendo no es para ella.
    saved = other;
    epoch++;
    publish('login');
    return null;
  }

  async function requestTokens(mine: number): Promise<Saved | null> {
    if (mine !== epoch || !config.refresh) return null;
    const other = await renewedElsewhere(mine);
    if (other || mine !== epoch) return other;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tokens = { access: saved.access, refresh: saved.refresh };
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        console.error('"session.refresh" no terminó. Si hace varias peticiones con "http", usa { auth: false } en ellas.');
        reject(new HttpError({ kind: 'timeout' }));
      }, REFRESH_TIMEOUT);
    });
    try {
      const response = await Promise.race([run(config.refresh, tokens, anonymous(), 'POST', refreshBody(tokens)), late]);
      return read(response);
    } finally {
      clearTimeout(timer);
    }
  }

  async function install(next: Saved | null, mine: number): Promise<boolean> {
    if (mine !== epoch) return false;
    if (!next) return clear('expired'), false;
    saved = { ...next, refresh: next.refresh ?? saved.refresh, user: (!config.me && next.user) || saved.user };
    turn++;
    if (view.isLoggedIn) view.user = saved.user ?? null;
    await save();
    return mine === epoch;
  }

  function failed(error: unknown, mine: number): boolean {
    const isTemporary =
      error instanceof HttpError
        ? error.kind === 'network' || error.kind === 'timeout' || error.status === 429 || error.status >= 500
        : globalThis.navigator?.onLine === false; // un SDK lanza sus propios errores
    if (isTemporary) throw error;
    if (mine === epoch) clear('expired');
    return false;
  }

  function login(credentials?: unknown): Promise<Session['user']> {
    if (entering?.attempt === attempt && isSame(entering.credentials, credentials)) return entering.done;
    const done = enter(credentials);
    const mine = (entering = { attempt, credentials, done });
    const finish = () => {
      if (entering === mine) entering = null;
    };
    done.then(finish, finish);
    return done;
  }

  async function enter(credentials: unknown): Promise<Session['user']> {
    if (!config.login) throw new Error('Falta "session.login" en la configuración de la app.');
    const mine = ++attempt;
    // Las cookies que aún estén por llegar de la sesión anterior borrarían la nueva.
    if (closing || renewing) await Promise.allSettled([closing, renewing?.done]);
    if (mine !== attempt) throw superseded();
    const response = await run(config.login, credentials, anonymous(), 'POST', credentials);
    if (mine !== attempt) throw superseded();
    // Una función que no devuelve nada redirige a otra página (OAuth).
    if (!cookies && typeof config.login === 'function' && (response === undefined || response === null)) return null;
    const data = read(response);
    if (!data) throw new Error('La respuesta no trae una credencial. Indica dónde está con "session.map".');
    if (cookies && !config.me && !data.user && isObject(response)) data.user = response;
    await start(data);
    return view.user;
  }

  async function set(data: SessionData): Promise<void> {
    attempt++;
    const next = readResponse(data);
    if (!cookies && !next.access) throw new Error('session.set necesita al menos { access }.');
    await start(toSaved(next));
  }

  async function logout(): Promise<void> {
    attempt++;
    const pass = current(true);
    const tokens = { access: saved.access, refresh: saved.refresh };
    const pending = renewing?.epoch === epoch ? renewing : null;
    const wasActive = active;
    clear('logout');
    if (!wasActive && !cookies) return; // con cookies, puede haberla aunque aquí no se sepa
    channel?.postMessage('logout');
    if (!config.logout) return;
    const notify = async () => {
      // Si se estaba renovando, el servidor debe cerrar la credencial nueva, no la anterior.
      await pending?.done.catch(() => undefined);
      const next = pending?.data;
      if (next) Object.assign(tokens, { access: next.access ?? tokens.access, refresh: next.refresh ?? tokens.refresh });
      await run(config.logout!, tokens, { ...pass, access: tokens.access }, 'POST', refreshBody(tokens));
    };
    const mine = (closing = (pending ? notify() : run(config.logout, tokens, pass, 'POST', refreshBody(tokens))).catch(() => {
      console.warn('El servidor no confirmó el cierre de sesión.');
    }));
    await mine;
    if (closing === mine) closing = null;
  }

  /** En otra pestaña se inició sesión: aquí se toma la misma, si se puede. */
  async function follow(): Promise<void> {
    const mine = epoch;
    const before = active ? JSON.stringify(view.user) : null;
    let found = await load();
    // El aviso puede llegar antes que lo que la otra pestaña guardó en localStorage (Firefox).
    if (store && (!found || found.access === saved.access)) {
      await new Promise((resolve) => setTimeout(resolve, 50));
      found = await load();
    }
    if (mine !== epoch) return;
    if (found) {
      saved = found;
      turn++;
    } else if (!config.refresh && !(cookies && config.me)) return;
    active = true;
    try {
      if (!found && !(cookies && config.me) && !(await renew())) return;
      if (!found && !(await loadUser())) return mine === epoch ? clear('logout') : undefined;
    } catch {
      active = before !== null;
    }
    if (mine !== epoch || !active) return;
    if (before === JSON.stringify(saved.user ?? null)) return;
    epoch++;
    publish('login');
  }

  // --- Configuración ---

  function configure(next: SessionConfig): void {
    channel?.close();
    config = control.config = next;
    cookies = control.cookies = next.mode === 'cookie';
    const key = (control.key = next.key ?? defaultKey());
    // Un nombre mal escrito dejaría la sesión en otro modo sin que se note.
    const checkName = (option: 'mode' | 'storage', names: string[]) => {
      const value = next[option] ?? names[0];
      if (typeof value !== 'object' && !names.includes(value)) console.warn(`"session.${option}" no admite "${value}": se usa "${names[0]}". Valen ${names.map((name) => `"${name}"`).join(', ')}.`);
    };
    checkName('mode', ['token', 'cookie']);
    checkName('storage', ['memory', 'session', 'local']);
    store = typeof next.storage === 'object' ? next.storage : browserStorage(next.storage, key);
    epoch++;
    attempt++;
    saved = {};
    view.isLoggedIn = active = false;
    view.user = null;
    view.ready = false;
    gate.open();
    gate = closedGate();
    if (typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(key);
      channel.onmessage = ({ data }) => {
        if (data === 'login') void follow();
        else if (data === 'logout') clear('logout');
      };
    }
    register(control);
    void restore();
  }

  const session: Session = {
    get user() {
      return view.user;
    },
    get isLoggedIn() {
      return view.isLoggedIn;
    },
    get ready() {
      return view.ready;
    },
    whenReady: control.restored,
    login,
    logout,
    set,
    configure,
    hasRole(...roles) {
      const { roles: source } = config;
      const { user } = view;
      const own = user && (typeof source === 'function' ? source(user) : source ? at(source, user) : (user['roles'] ?? user['role']));
      return [own ?? []].flat().some((role) => roles.includes(role));
    },
  };
  return session;
}

/**
 * Con la misma clave, dos sesiones se pisarían lo guardado, y salir de una cerraría la otra.
 * En un servidor no comparten nada, y puede haber una por petición: no se anotan.
 */
export function checkKey(control: SessionControl): void {
  if (typeof window === 'undefined') return;
  const sessions = (shared.sessions ??= new Set());
  if ([...sessions].some((other) => other !== control && other.key === control.key)) {
    console.warn(`"session.key" está repetida: dos sesiones usan "${control.key}" y se mezclarían. Pon otra en una, o crea ese cliente una sola vez.`);
  }
  sessions.add(control);
}

/** La sesión de la app. */
export const session: Session = (shared.session ??= createSession(http, (control) => checkKey((shared.hook = control)))) as Session;

/** Lo interno de la sesión, o `null` si la app no usa sesión. */
export const sessionControl = (): SessionControl | null => shared.hook as SessionControl | null;

/** Hace esperar a las peticiones hasta que hay credencial (`tokens`), y a las rutas privadas hasta saber quién es (`ready`). */
interface Gate {
  isOpen: boolean;
  tokens: Promise<void>;
  ready: Promise<void>;
  openTokens(): void;
  open(): void;
}

function closedGate(): Gate {
  let resolveTokens!: () => void;
  let resolveReady!: () => void;
  const gate: Gate = {
    isOpen: false,
    tokens: new Promise((resolve) => (resolveTokens = resolve)),
    ready: new Promise((resolve) => (resolveReady = resolve)),
    openTokens() {
      gate.isOpen = true;
      resolveTokens();
    },
    open() {
      gate.openTokens();
      resolveReady();
    },
  };
  return gate;
}

function openGate(): Gate {
  const gate = closedGate();
  gate.open();
  return gate;
}

/** Una pestaña cada vez, si el navegador lo permite. */
function exclusive<T>(name: string, task: () => Promise<T>): Promise<T> {
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
  return locks ? (locks.request(name, task) as Promise<T>) : task();
}
