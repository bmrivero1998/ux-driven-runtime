import { HttpError, session, sessionControl } from '@ux-driven-viewer/engine';
import { runAction } from './run-action';

describe('runAction', () => {
  let errors: string[];
  const run = async (handler: () => unknown) => {
    runAction(handler, { action: 'guardar' }, {
      viewer: document.body, data: {}, shared: {}, route: { path: '/', params: {}, query: {} }, go: () => undefined,
      onError: (message) => errors.push(message),
    });
    await new Promise((resolve) => setTimeout(resolve));
  };

  beforeEach(() => {
    errors = [];
    spyOn(console, 'error');
  });

  it('informa de un fallo, también si es de la API', async () => {
    await run(() => {
      throw new Error('roto');
    });
    await run(() => Promise.reject(new HttpError({ kind: 'http', status: 500 })));
    expect(errors).toEqual(['La acción "guardar" falló: roto', 'La acción "guardar" falló: El servidor no está disponible. Inténtalo más tarde.']);
  });

  it('una petición cancelada, o el 401 que terminó la sesión, no son un fallo de la acción', async () => {
    await run(() => Promise.reject(new HttpError({ kind: 'aborted' })));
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
