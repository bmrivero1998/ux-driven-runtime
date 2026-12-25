import { closeDialogs, confirm, modal } from './dialogs';
import { state } from './state';
import { toast } from './toast';

const wait = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));
const dialogs = () => [...document.querySelectorAll('dialog')];
const buttons = (host: ParentNode) => [...host.querySelectorAll('button')];
const toasts = () => [...document.querySelectorAll('.ux-toast-text')].map((element) => element.textContent);

describe('confirm y modal', () => {
  afterEach(() => {
    closeDialogs();
    expect(dialogs()).toEqual([]);
    expect(state.open.size).toBe(0);
  });

  it('usa textos por defecto y devuelve la respuesta', async () => {
    const answer = confirm('¿Seguir?');
    const [dialog] = dialogs();
    expect(dialog.getAttribute('aria-label')).toBe('¿Seguir?');
    expect(buttons(dialog).map((button) => button.textContent)).toEqual(['Cancelar', 'Aceptar']);
    buttons(dialog)[1].click();
    expect(await answer).toBeTrue();
  });

  it('closeDialogs las cancela todas, y avisa a quien las abrió cuando termina lo que se le indica', async () => {
    const log: unknown[] = [];
    void confirm('uno').then((value) => log.push(value));
    void confirm('dos').then((value) => log.push(value));
    closeDialogs(wait(20).then(() => log.push('pantalla nueva')));
    expect(dialogs()).toEqual([]);
    await wait(60);
    expect(log).toEqual(['pantalla nueva', false, false]);
  });

  it('un modal que se cancela mientras se descarga no llega a abrirse', async () => {
    const answer = modal(() => wait(20).then(() => ({ template: 'Hola' })));
    closeDialogs();
    expect(await answer).toBeUndefined();
    await wait(40);
    expect(dialogs()).toEqual([]);
  });
});

describe('toast', () => {
  const closeAll = () => document.querySelectorAll<HTMLElement>('.ux-toast .ux-close').forEach((button) => button.click());

  it('devuelve una función que lo cierra, también antes de que salga', async () => {
    const close = toast('uno', { type: 'error' });
    toast('dos', { type: 'error' });
    toast('tres', { type: 'error' })();
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(toasts()).toEqual(['uno', 'dos']);
    close();
    close();
    expect(toasts()).toEqual(['dos']);
  });

  afterEach(async () => {
    await wait(120);
    closeAll();
    expect(state.region).toBeUndefined();
    expect(document.querySelector('.ux-toasts')).toBeNull();
  });

  it('la región ya existe, vacía, antes de escribir en ella', async () => {
    toast('Hola');
    expect(document.querySelectorAll('.ux-toasts [role="status"], .ux-toasts [role="alert"]').length).toBe(2);
    expect(toasts()).toEqual([]);
    await wait(120);
    expect(toasts()).toEqual(['Hola']);
  });

  it('por defecto se va solo, salvo los errores y los que llevan un botón', async () => {
    toast('normal');
    toast('error', { type: 'error' });
    toast('con botón', { action: { text: 'Ver', run: () => undefined } });
    await wait(120);
    expect([...state.toasts.values()].map(({ duration }) => duration)).toEqual([5000, 0, 0]);
  });

  it('al pasar a otra ventana no se vuelve a anunciar', async () => {
    toast('Hola');
    await wait(120);
    const first = document.querySelector('.ux-toast')!;
    expect(first.hasAttribute('aria-live')).toBeFalse();
    const answer = confirm('¿Seguir?');
    expect(dialogs()[0].contains(first)).toBeTrue();
    expect(first.getAttribute('aria-live')).toBe('off');
    closeDialogs();
    await answer;
    expect(first.closest('.ux-toasts')!.parentElement).toBe(document.body);
  });
});
