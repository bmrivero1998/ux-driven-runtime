import { ActionScope } from './action-scope';

describe('ActionScope', () => {
  let root: HTMLElement;
  let scope: ActionScope;
  const paint = () =>
    (root.innerHTML = `
      <app-dynamic-viewer class="dynamic-a"><form>
        <button data-dynamic-action="quitar" data-id="1">1</button><button data-dynamic-action="quitar" data-id="2">2</button>
        <button data-dynamic-action="submit_form">Enviar</button><button>Enviar</button><button type="button">Nada</button>
      </form></app-dynamic-viewer>
      <app-dynamic-viewer class="dynamic-b"><button data-dynamic-action="quitar" data-id="1">1</button></app-dynamic-viewer>`);
  const buttons = () => [...root.querySelectorAll('button')];
  const busy = () => buttons().map((button) => (button.getAttribute('aria-busy') === 'true' && button.getAttribute('aria-disabled') === 'true' ? 1 : 0)).join('');
  const click = (index: number) => ({ action: buttons()[index].dataset['dynamicAction']!, clickedElement: buttons()[index] });
  const task = () => {
    let end!: () => void;
    return { done: new Promise<void>((resolve) => (end = resolve)), end: () => (end(), new Promise((resolve) => setTimeout(resolve))) };
  };

  beforeEach(() => {
    root = document.createElement('div');
    paint();
    scope = new ActionScope(() => root);
  });

  it('la misma acción con los mismos parámetros, en la misma sección; el resto va en paralelo', async () => {
    const [first, second] = [task(), task()];
    scope.run(click(0), first.done);
    expect([0, 1, 5].map((index) => scope.isRunning(click(index)))).toEqual([true, false, false]);
    expect(busy()).toBe('100000');
    scope.run(click(1), second.done);
    expect(busy()).toBe('110000');
    await first.end();
    expect([busy(), scope.isRunning(click(0))]).toEqual(['010000', false]);
  });

  it('un envío a la vez, venga de donde venga, y lo muestran los botones que envían', async () => {
    const sending = task();
    scope.run({ action: 'submit' }, sending.done);
    expect([scope.isRunning(click(2)), scope.isRunning({ action: 'submit' })]).toEqual([true, true]);
    expect(busy()).toBe('001100');
    await sending.end();
    expect(busy()).toBe('000000');
    expect(buttons()[2].hasAttribute('aria-disabled')).toBeFalse();
  });

  it('una acción de la pantalla que se llama como un envío va por su cuenta, también con otros argumentos', () => {
    const own = new ActionScope(() => root, (action) => action !== 'submit_form');
    const button = (action: string, args: string) => {
      const clickedElement = document.createElement('button');
      Object.assign(clickedElement.dataset, { dynamicAction: action, dynamicArgs: args });
      return { action, clickedElement };
    };
    own.run(button('submitOrder', '{"click":[1]}'), new Promise(() => undefined));
    const running = [button('submitOrder', '{"click":[1]}'), button('submitOrder', '{"click":[2]}'), click(2), { action: 'submit' }].map((payload) => own.isRunning(payload));
    expect(running).toEqual([true, false, false, false]);
  });

  it('se ve igual al volver a pintar, y nada queda ocupado al cerrar', async () => {
    const action = task();
    scope.run(click(1), action.done);
    paint();
    expect(busy()).toBe('000000');
    scope.paint();
    expect(busy()).toBe('010000');
    paint();
    scope.close();
    scope.paint();
    expect([busy(), scope.signal.aborted]).toEqual(['000000', true]);
    await action.end();
  });
});
