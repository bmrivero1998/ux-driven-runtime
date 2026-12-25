import { logErrors } from './log-errors';

describe('logErrors', () => {
  it('lo que el usuario ya ve va como `info`, que el panel de desarrollo no muestra; lo demás, como aviso', () => {
    const info = spyOn(console, 'info');
    const warn = spyOn(console, 'warn');
    const viewer = document.createElement('div');
    logErrors(viewer, 'app');
    for (const code of ['form-invalid', 'form-pending', 'load-failed', 'screen-failed', undefined]) {
      viewer.dispatchEvent(Object.assign(new CustomEvent('errorOccurred', { detail: `${code}` }), { code }));
    }
    expect(info.calls.allArgs()).toEqual([['[app] form-invalid'], ['[app] form-pending'], ['[app] load-failed']]);
    expect(warn.calls.allArgs()).toEqual([['[app] screen-failed'], ['[app] undefined']]);
  });
});
