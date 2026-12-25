import { Http, HttpConfig, createClient } from '../http/http';
import { Session, SessionConfig, SessionControl, checkKey, createSession } from './session';

/** La sesión de un cliente: como la de la app, sin lo que decide a qué pantalla ir. */
export type ClientSession = Omit<SessionConfig, 'loginRoute' | 'afterLogin' | 'afterLogout' | 'nextParam'>;

export interface ClientConfig extends HttpConfig {
  /**
   * La sesión de esta API, independiente de la de la app: `cliente.session`. Con
   * `false`, ninguna. Sin indicarla, la de la app, si la URL es de sus orígenes.
   */
  session?: ClientSession | false;
}

/** Un cliente con su propia sesión. */
export interface HttpWithSession extends Http {
  /** Como `UXDriven.session`, pero solo de esta API. En plantillas: `stores: { pagos: pagos.session }`. */
  readonly session: Session;
}

/** Crea un cliente para otra API, con su propia sesión si se indica `session`. El de tu app es `UXDriven.http`. */
export function createHttp(config: HttpConfig & { session: ClientSession }): HttpWithSession;
export function createHttp(config?: ClientConfig): Http;
export function createHttp(config: ClientConfig = {}): Http {
  if (!config.session) return createClient(config, config.session === false ? () => null : undefined);
  // Mientras no haya control no sale nada: nunca se usa la sesión de la app en su lugar.
  let control: SessionControl | null = null;
  const client = createClient(config, () => control);
  const session = createSession(client, (own) => checkKey((control = own)), () => `ux-session:${client.config.baseUrl ?? ''}`);
  session.configure(config.session);
  return Object.assign(client, { session });
}
