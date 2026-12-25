import { HttpError, session, sessionControl } from '@uxdriven/engine';
import { runAction } from './run-action';

describe('runAction', () => {
  let errors: string[];
  let told: unknown[];
  let leave: AbortController;
  const run = async (handler: () => unknown, action = 'guardar') => {
    runAction(handler, { action }, {
      viewer: document.body, data: {}, route: { path: '/', params: {}, query: {} }, go: () => undefined,
      setErrors: () => undefined, setValues: () => undefined, reset: () => undefined, updateSections: () => undefined, signal: leave.signal,
      onError: (message) => errors.push(message),
      tellUser: (error, context) => {
        told.push([(error as Error).message, context.action]);
        throw new Error('onError también falla');
      },
    });
    await new Promise((resolve) => setTimeout(resolve));
  };

  beforeEach(() => {
    errors = [];
    told = [];
    leave = new AbortController();
    spyOn(console, 'error');
  });

  it('informa de un fallo, también si es de la API', async () => {
    await run(() => {
      throw new Error('roto');
    });
    await run(async () => {
      throw new HttpError({ kind: 'http', status: 500 });
    });
    expect(errors).toEqual(['La acción "guardar" falló: roto', 'La acción "guardar" falló: El servidor no está disponible. Inténtalo más tarde.']);
  });

  it('avisa al usuario, y un fallo de ese aviso no se escapa', async () => {
    await run(() => Promise.reject(new Error('roto')));
    expect(told).toEqual([['roto', 'guardar']]);
    expect(errors.length).toBe(1);
  });

  it('si el usuario ya se fue, le importa lo que pidió, pero no la carga de aquella pantalla', async () => {
    leave.abort();
    await run(() => Promise.reject(new Error('uno')), 'load');
    await run(() => Promise.reject(new Error('dos')));
    expect(told).toEqual([['dos', 'guardar']]);
    expect(errors.length).toBe(2);
  });

  it('cierra el aviso de la vez anterior cuando la misma acción termina bien', async () => {
    const closed: string[] = [];
    let count = 0;
    const act = async (handler: () => unknown, id: string) => {
      const clickedElement = document.createElement('button');
      clickedElement.dataset['id'] = id;
      await runAction(async () => handler(), { action: 'borrar', clickedElement }, {
        viewer: document.body, data: {}, route: { path: '/', params: {}, query: {} }, go: () => undefined,
        setErrors: () => undefined, setValues: () => undefined, reset: () => undefined, updateSections: () => undefined, signal: leave.signal, onError: () => undefined,
        tellUser: () => {
          const name = `${id}-${++count}`;
          return () => closed.push(name);
        },
      });
    };
    const fail = () => {
      throw new Error('roto');
    };
    await act(fail, '1');
    await act(() => undefined, '2');
    expect(closed).withContext('es otra fila').toEqual([]);
    await act(fail, '1');
    expect(closed).withContext('un fallo nuevo sustituye al anterior').toEqual(['1-1']);
    await act(() => undefined, '1');
    await act(() => undefined, '1');
    expect(closed).toEqual(['1-1', '1-2']);
  });

  it('devuelve una promesa que nunca falla si la acción es asíncrona, y nada si no', async () => {
    const host = { viewer: document.body, data: {}, route: { path: '/', params: {}, query: {} }, go: () => undefined, setErrors: () => undefined, setValues: () => undefined, reset: () => undefined, updateSections: () => undefined, signal: leave.signal, onError: () => undefined };
    expect(runAction(() => 1, { action: 'a' }, host)).toBeUndefined();
    await expectAsync(runAction(() => Promise.reject(new Error('x')), { action: 'a' }, host)!).toBeResolvedTo(undefined);
  });

  it('una petición cancelada, o el 401 que terminó la sesión, no son un fallo de la acción', async () => {
    await run(() => Promise.reject(new HttpError({ kind: 'aborted' })));
    await run(() => Promise.reject(new DOMException('cancelado', 'AbortError')));
    session.configure({});
    const control = sessionControl()!;
    await control.restored();
    const ended = new HttpError({ kind: 'http', status: 401 });
    spyOn(control, 'endedBy').and.callFake((error) => error === ended);
    await run(() => Promise.reject(ended));
    expect(errors).toEqual([]);
    await run(() => Promise.reject(new HttpError({ kind: 'http', status: 401 })));
    expect(errors.length).toBe(1);
  });
});
