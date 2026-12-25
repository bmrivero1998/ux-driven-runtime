import { ComponentFixture, TestBed, provideHttpClientTesting } from '@uxdriven/core/testing';
import { ActionContext, ScreenModule, html } from '@uxdriven/engine';
import { state as dialogState } from '../dialogs/state';
import { UXDrivenViewerWidgetComponent } from './ux-driven-viewer.component';

/** Lo que falta en `e2e/forms-submit`: los casos raros de los `<form @submit>`. */
describe('pantallas: varios formularios con @submit', () => {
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
      actions: { load: (received: ActionContext) => void (context = received), save: ({ values }: ActionContext, ...args: unknown[]) => void sent.push([values, ...args]), ...screen.actions },
    });
    fixture.detectChanges();
    await wait();
  }
  const $ = <T extends HTMLElement = HTMLInputElement>(selector: string) => host.querySelector<T>(selector)!;
  const type = async (selector: string, value: string) => {
    $(selector).value = value;
    $(selector).dispatchEvent(new Event('input', { bubbles: true }));
    await wait();
  };
  const submit = async (selector: string) => {
    $<HTMLFormElement>(selector).requestSubmit();
    await wait();
  };
  const toasts = () => [...document.querySelectorAll('.ux-toast-text')].map((element) => element.textContent);

  it('sus campos no están en los `values` de la pantalla, y `validate` no los revisa', async () => {
    const checked: unknown[] = [];
    await open({
      fields: { note: { label: 'Nota' } },
      validate: ({ values }) => (checked.push(values), { title: 'mal' }),
      template: ({ values, fields }) => html`<input name="q"><i>${Object.keys(values).join()}|${values.title}</i><form id="a" @submit="save(1)">${fields.note}<input name="title" value="x"></form>`,
    });
    await type('[name=q]', 'hola');
    expect($('i').textContent).toBe('q|');
    expect(checked.at(-1)).toEqual({ q: 'hola' });
    await submit('#a');
    expect(sent).toEqual([[{ note: '', title: 'x' }, 1]]);
    expect($('[name=q]').validationMessage).toBe('');
  });

  it('con `submit`, cada uno envía lo suyo; `@submit="submit"` también vale', async () => {
    await open({
      template: () => html`<input name="q" value="1"><button type="submit" id="out">x</button><form id="a" @submit="submit"><input name="title" value="x"></form>`,
      actions: { submit: ({ values }: ActionContext) => void sent.push(values) },
    });
    $('#out').click();
    await submit('#a');
    expect(sent).toEqual([{ q: '1' }, { title: 'x' }]);
  });

  it('un nombre integrado (`close`, `reset`, `submitOrder`) es solo el de su acción, y antes se valida', async () => {
    await open({
      template: () => html`${['close', 'reset', 'submitOrder'].map((name) => html`<form id="${name}-form" @submit="${name}"><input name="a" required></form>`)}`,
      actions: Object.fromEntries(['close', 'reset', 'submitOrder'].map((name) => [name, ({ values }: ActionContext) => void sent.push([name, values])])),
    });
    for (const name of ['close', 'reset', 'submitOrder']) await submit(`#${name}-form`);
    expect(sent).toEqual([]);
    for (const name of ['close', 'reset', 'submitOrder']) {
      await type(`#${name}-form input`, 'x');
      await submit(`#${name}-form`);
    }
    expect(sent).toEqual([['close', { a: 'x' }], ['reset', { a: 'x' }], ['submitOrder', { a: 'x' }]]);
  });

  it('un botón con la acción `submit` envía su formulario', async () => {
    await open({
      template: () => html`<form id="a" @submit="save"><input name="a" required><button type="button" @click="submit">x</button></form>`,
    });
    $('button').click();
    await wait();
    expect(sent).toEqual([]);
    await type('[name=a]', 'x');
    $('button').click();
    expect(sent).toEqual([[{ a: 'x' }]]);
  });

  it('si su formulario ya no está, `reset` no toca los demás y un error sale en un aviso', async () => {
    let received!: ActionContext;
    await open({
      data: { edit: true },
      template: ({ edit }) => html`<input name="q" value="1">${edit && html`<form id="a" @submit="edit"><input name="a"></form>`}`,
      actions: { edit: (context: ActionContext) => void (received = context) },
    });
    await submit('#a');
    await type('[name=q]', '2');
    context.data['edit'] = false;
    await wait();
    received.reset();
    expect($('[name=q]').value).toBe('2');
    received.setErrors({ a: 'Ya existe' });
    await wait(150);
    expect(toasts()).toEqual(['Ya existe']);
  });

  it('un campo que pasa a otro formulario, o que cambia de reglas, cuenta donde está', async () => {
    await open({
      data: { inside: false, required: false },
      fields: ({ required }) => ({ email: { label: 'Correo', required, validators: undefined } }),
      template: ({ inside, fields }) => html`${!inside && fields.email}<form id="a" @submit="save"><input name="n" value="1">${inside && fields.email}</form>`,
    });
    await submit('#a');
    context.data['inside'] = true;
    await wait();
    await submit('#a');
    context.data['required'] = true;
    await wait();
    await submit('#a');
    expect(sent).toEqual([[{ n: '1' }], [{ email: '', n: '1' }]]);
    await type('[name=email]', 'x');
    await submit('#a');
    expect(sent.at(-1)).toEqual([{ email: 'x', n: '1' }]);
  });

  it('`data-disable-when` mira su formulario, y `<button type="reset">` vacía solo el suyo', async () => {
    await open({
      template: () => html`<input name="q" required>
        <form id="a" @submit="save"><input name="a" required><button type="reset"></button><button id="ba" data-disable-when="formIsInvalid">x</button></form>
        <form id="b" @submit="save"><input name="b" value="1" required><button id="bb" data-disable-when="formIsInvalid">x</button></form>`,
    });
    expect([$<HTMLButtonElement>('#ba').disabled, $<HTMLButtonElement>('#bb').disabled]).toEqual([true, false]);
    await type('[name=a]', 'x');
    await type('[name=b]', '2');
    expect($<HTMLButtonElement>('#ba').disabled).toBeFalse();
    $('[type=reset]').click();
    await wait();
    expect([$('[name=a]').value, $('[name=b]').value, $<HTMLButtonElement>('#ba').disabled]).toEqual(['', '2', true]);
  });

  it('un formulario GET sin @submit sigue como siempre a su lado', async () => {
    await open({ template: () => html`<form id="get" action="/buscar"><input name="q"></form><form id="a" @submit="save"><input name="a"></form>` });
    expect([$('#get').getAttribute('action'), $('#get').hasAttribute('novalidate'), $('#a').hasAttribute('novalidate')]).toEqual(['/buscar', false, true]);
    await submit('#a');
    expect(sent.length).toBe(1);
  });

  it('una acción que falla deja de estar ocupada, y se puede repetir', async () => {
    let fail = true;
    await open({
      template: () => html`<form id="a" @submit="edit"><input name="a"><button>x</button></form>`,
      actions: { edit: async () => { if (fail) throw new Error('no'); sent.push('ok'); } },
    });
    spyOn(console, 'error');
    await submit('#a');
    expect($('button').getAttribute('aria-busy')).toBeNull();
    fail = false;
    await submit('#a');
    expect(sent).toEqual(['ok']);
  });

  it('en una sección de JSON: `actionTriggered` con lo escrito, solo si es válido', async () => {
    const events: any[] = [];
    fixture.componentInstance.actionTriggered.subscribe((event) => events.push([event.action, event.args, event.formData]));
    fixture.componentRef.setInput('localSchema', [{ id_DocumentHTMLCSS: 'json', renderType: 'dynamic', htmlComponent: '<form id="a" @submit="guardar(3)"><input name="a" required></form><form id="b" @submit="otra"><input name="a" value="b"></form>' }]);
    fixture.detectChanges();
    await wait();
    await submit('#a');
    await submit('#b');
    await type('#a input', 'x');
    await submit('#a');
    expect(events).toEqual([['otra', undefined, { a: 'b' }], ['guardar', [3], { a: 'x' }]]);
  });
});
