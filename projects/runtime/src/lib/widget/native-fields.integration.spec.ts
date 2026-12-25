import { ComponentFixture, TestBed, provideHttpClientTesting } from '@uxdriven/core/testing';
import { ActionContext, ScreenModule, html } from '@uxdriven/engine';
import { state as dialogState } from '../dialogs/state';
import { UXDrivenViewerWidgetComponent } from './ux-driven-viewer.component';

/** Lo que falta en `e2e/natural-forms`: los casos raros de los campos escritos a mano. */
describe('pantallas: campos escritos a mano', () => {
  let fixture: ComponentFixture<UXDrivenViewerWidgetComponent>;
  let host: HTMLElement;
  let context: ActionContext;
  let sent: unknown[];
  const wait = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClientTesting()] });
    fixture = TestBed.createComponent(UXDrivenViewerWidgetComponent);
    host = fixture.nativeElement;
    document.body.append(host);
    sent = [];
  });
  afterEach(() => {
    fixture.destroy();
    host.remove();
    dialogState.region?.remove();
    dialogState.region = undefined;
    dialogState.toasts.clear();
  });

  async function open(screen: ScreenModule): Promise<void> {
    fixture.componentRef.setInput('screen', {
      ...screen,
      actions: { load: (received: ActionContext) => void (context = received), submit: ({ values }: ActionContext) => void sent.push(values), ...screen.actions },
    });
    fixture.detectChanges();
    await wait();
  }
  const input = (name: string) => host.querySelector<HTMLInputElement>(`[name="${name}"]`)!;
  const type = async (name: string, value: string) => {
    input(name).value = value;
    input(name).dispatchEvent(new Event('input', { bubbles: true }));
    await wait();
  };
  const submit = () => host.querySelector('form')!.requestSubmit();
  const toasts = () => [...document.querySelectorAll('.ux-toast-text')].map((element) => element.textContent);

  it('un campo que aparece y desaparece entra y sale de `values`', async () => {
    await open({ template: ({ values }) => html`<select name="tipo"><option>a</option><option>b</option></select>${values.tipo === 'b' && html`<input name="extra" value="x">`}<i>${values.extra}</i>` });
    input('tipo').value = 'b';
    input('tipo').dispatchEvent(new Event('input', { bubbles: true }));
    await wait();
    expect(host.querySelector('i')!.textContent).toBe('x');
    submit();
    input('tipo').value = 'a';
    input('tipo').dispatchEvent(new Event('input', { bubbles: true }));
    await wait();
    expect(host.querySelector('i')!.textContent).toBe('');
    submit();
    expect(sent).toEqual([{ tipo: 'b', extra: 'x' }, { tipo: 'a' }]);
  });

  it('uno desactivado no cuenta, y al activarlo conserva lo escrito', async () => {
    await open({ data: { apagado: false }, template: ({ apagado }) => html([`<input name="a" ${apagado ? 'disabled' : ''}><input name="b">`] as unknown as TemplateStringsArray) });
    await type('a', 'escrito');
    context.data['apagado'] = true;
    await wait();
    submit();
    context.data['apagado'] = false;
    await wait();
    submit();
    expect(sent).toEqual([{ b: '' }, { a: 'escrito', b: '' }]);
  });

  it('un valor que puso otro script sin avisar también se envía', async () => {
    await open({ template: '<input name="fecha" required>' });
    input('fecha').value = 'hoy';
    submit();
    expect(sent).toEqual([{ fecha: 'hoy' }]);
  });

  it('un botón `reset` del navegador deja `values` como la pantalla', async () => {
    await open({ template: '<input name="a" value="1"><b>{{ values.a }}</b><button type="reset">Limpiar</button>' });
    await type('a', '2');
    expect(host.querySelector('b')!.textContent).toBe('2');
    host.querySelector('button')!.click();
    await wait();
    await wait();
    expect(host.querySelector('b')!.textContent).toBe('1');
  });

  it('el error de un campo oculto, donde el navegador no muestra nada, sale en un aviso', async () => {
    let mal = false;
    await open({ template: '<input type="hidden" name="id" value="7"><input name="a">', validate: () => ({ id: mal && 'Ya no existe.' }) });
    context.setErrors({ id: 'Lo dice el servidor.' });
    await wait(150);
    expect(toasts()).toEqual(['Lo dice el servidor.']);
    mal = true;
    await type('a', 'x');
    submit();
    await wait(150);
    expect(sent).toEqual([]);
    expect(toasts()).toContain('Ya no existe.');
  });

  it('`data-disable-when` tiene en cuenta los campos a mano', async () => {
    await open({ template: '<input name="a" required><button type="submit" data-disable-when="formIsInvalid">Enviar</button>' });
    const button = host.querySelector('button')!;
    expect(button.disabled).toBeTrue();
    await type('a', 'x');
    expect(button.disabled).toBeFalse();
  });

  it('un grupo de casillas es una lista también en la plantilla', async () => {
    await open({ template: ({ values }) => html`<input type="checkbox" name="g" value="1" checked><input type="checkbox" name="g" value="2" checked>${values.g && String(values.g.length)}` });
    expect(host.textContent).toContain('2');
    submit();
    expect(sent).toEqual([{ g: ['1', '2'] }]);
  });

  it('una sección JSON sigue contando solo sus `formMappings`', async () => {
    let received: unknown;
    fixture.componentInstance.formSubmit.subscribe((value) => (received = value));
    fixture.componentRef.setInput('localSchema', [
      { id_DocumentHTMLCSS: 's', renderType: 'dynamic', htmlComponent: '<form><input id="a" name="a" value="1"><input name="b" value="2" required></form>', formMappings: [{ controlName: 'a', domSelector: '#a' }] },
    ]);
    fixture.detectChanges();
    await wait();
    input('b').value = '';
    submit();
    expect(received).toEqual({ s: { a: '1' } });
  });
});
