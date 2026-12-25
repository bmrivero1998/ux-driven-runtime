import { ComponentFixture, HttpTestingController, TestBed, provideHttpClientTesting } from '@uxdriven/core/testing';
import { ActionContext, ScreenModule, action, button as makeButton, html, store } from '@uxdriven/engine';
import { state as dialogState } from '../dialogs/state';
import { UXDrivenViewerWidgetComponent } from './ux-driven-viewer.component';

/** Las acciones y los formularios de una pantalla, con el widget y sus servicios de verdad. */
describe('pantallas: acciones y formularios', () => {
  let fixture: ComponentFixture<UXDrivenViewerWidgetComponent>;
  let host: HTMLElement;
  let context: ActionContext;
  let errors: string[];
  const wait = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

  beforeEach(() => TestBed.configureTestingModule({ providers: [provideHttpClientTesting()] }));
  afterEach(() => {
    fixture?.destroy();
    dialogState.region?.remove();
    dialogState.region = undefined;
    dialogState.toasts.clear();
  });

  async function open(screen: Partial<ScreenModule>, stores = {}): Promise<void> {
    if (!fixture || !host?.isConnected) {
      fixture = TestBed.createComponent(UXDrivenViewerWidgetComponent);
      host = fixture.nativeElement;
      errors = [];
      fixture.componentInstance.errorOccurred.subscribe((message) => errors.push(message));
      fixture.componentRef.setInput('screenContext', { route: { path: '/', params: {}, query: {} }, stores, go: () => undefined });
    }
    fixture.componentRef.setInput('screen', { template: '', ...screen });
    fixture.detectChanges();
    await wait();
  }
  /** Una acción que deja su contexto a mano. */
  const keep = (received: ActionContext) => void (context = received);
  const button = (action = 'guardar') => host.querySelector<HTMLButtonElement>(`[data-dynamic-action="${action}"]`)!;
  const input = (name: string) => host.querySelector<HTMLInputElement>(`[id="screen-${name}"]`)!;
  const type = (name: string, value: string) => {
    input(name).value = value;
    input(name).dispatchEvent(new Event('input', { bubbles: true }));
  };
  const toasts = () => [...document.querySelectorAll('.ux-toast-text')].map((element) => element.textContent);

  describe('setErrors y reset', () => {
    const screen: Partial<ScreenModule> = {
      data: { extra: false, n: 0 },
      fields: ({ extra }) => ({ monto: { label: 'Monto', value: '5' }, ...(extra ? { motivo: { label: 'Motivo' } } : {}) }),
      template: ({ fields, n }) => [fields.monto, fields.motivo, `n: ${n}`, makeButton('Guardar', { action: 'guardar' }), makeButton('Enviar')],
      actions: { guardar: keep, submit: keep },
    };

    it('sobreviven a un cambio de datos, y ya encuentran los campos que ese cambio puso', async () => {
      await open(screen);
      button().click();
      context.data['extra'] = true;
      context.setErrors({ motivo: ['Falta', 'el motivo.'] });
      expect(host.textContent).toContain('Falta el motivo.');
      expect(document.activeElement).toBe(input('motivo'));
      context.data['n'] = 1;
      await wait();
      expect(host.textContent).toContain('n: 1');
      expect(host.textContent).toContain('Falta el motivo.');
      expect(document.activeElement).toBe(input('motivo'));
      expect(toasts()).toEqual([]);
    });

    it('lo que no es de un campo a la vista sale en un aviso, y se avisa a quien programa', async () => {
      const warn = spyOn(console, 'warn');
      await open(screen);
      button().click();
      context.setErrors({ monto: 'Mucho.', cuenta: 'Está bloqueada.', otro: { a: 1 } as never });
      await wait(150);
      expect(host.textContent).toContain('Mucho.');
      expect(toasts()).toEqual(['Está bloqueada. Valor no válido.']);
      expect(warn.calls.mostRecent().args[0]).toContain('"cuenta", "otro"');
      context.setErrors(undefined as never);
      await wait(150);
      expect(toasts()).toContain('Valor no válido.');
    });

    it('no impiden volver a enviar, y al enviar se quitan', async () => {
      await open(screen);
      const submit = [...host.querySelectorAll('button')].at(-1)!;
      submit.click();
      const first = context;
      first.setErrors({ monto: 'Mucho.' });
      submit.click();
      expect(context).not.toBe(first);
      expect(host.textContent).not.toContain('Mucho.');
    });

    it('reset vuelve a los valores iniciales aunque la pantalla se haya vuelto a pintar', async () => {
      await open(screen);
      type('monto', '8');
      button().click();
      context.data['n'] = 2;
      await wait();
      expect(input('monto').value).toBe('8');
      button().focus();
      context.reset();
      expect(input('monto').value).toBe('5');
      expect(document.activeElement).toBe(button());
      context.reset({ monto: '1' });
      expect(input('monto').value).toBe('1');
    });

    it('de una pantalla que ya no está no hacen nada', async () => {
      await open(screen);
      button().click();
      const old = context;
      await open(screen);
      type('monto', '8');
      old.reset();
      old.setErrors({ monto: 'Mucho.' });
      expect(input('monto').value).toBe('8');
      expect(host.textContent).not.toContain('Mucho.');
    });
  });

  describe('acciones en marcha', () => {
    const template = [1, 2].map((id) => makeButton(`${id}`, { action: 'guardar', params: { id } }));

    it('una asíncrona no se repite hasta que termina, también si falla; con otros parámetros, en paralelo', async () => {
      spyOn(console, 'error');
      const calls: string[] = [];
      let fail!: (error: Error) => void;
      await open({ template: () => [...template], actions: { guardar: ({ params }) => (calls.push(params['id']), new Promise((_, reject) => (fail = reject))) } });
      const triggered = jasmine.createSpy('actionTriggered');
      fixture.componentInstance.actionTriggered.subscribe(triggered);
      const [one, two] = host.querySelectorAll('button');
      one.click();
      one.click();
      expect(triggered).toHaveBeenCalledTimes(1);
      expect([one.getAttribute('aria-busy'), one.disabled, two.getAttribute('aria-busy')]).toEqual(['true', false, null]);
      fail(new Error('x'));
      await wait();
      expect(one.hasAttribute('aria-busy')).toBeFalse();
      one.click();
      two.click();
      expect(calls).toEqual(['1', '1', '2']);
    });

    it('una síncrona cuenta todas las veces', async () => {
      await open({ data: { n: 0 }, template: ({ n }) => [`n: ${n}`, ...template], actions: { guardar: ({ data }) => { data['n']++; } } });
      host.querySelector('button')!.click();
      host.querySelector('button')!.click();
      await wait();
      expect(host.textContent).toContain('n: 2');
    });

    it('un envío a la vez: Enter y el botón son lo mismo; `formSubmit` tampoco se repite', async () => {
      let finish!: (value?: unknown) => void;
      const submitted = jasmine.createSpy('formSubmit');
      const submit = jasmine.createSpy('submit').and.callFake(() => new Promise((resolve) => (finish = resolve)));
      await open({ data: { n: 0 }, fields: { monto: { label: 'Monto' } }, template: ({ fields, n }) => [`n: ${n}`, fields.monto, makeButton('Enviar')], actions: { submit } });
      fixture.componentInstance.formSubmit.subscribe(submitted);
      const send = () => host.querySelector('form')!.requestSubmit();
      host.querySelector('button')!.click();
      send();
      submit.calls.mostRecent().args[0].data.n = 1; // se vuelve a pintar
      await wait();
      expect(host.textContent).toContain('n: 1');
      expect(host.querySelector('button')!.getAttribute('aria-busy')).toBe('true');
      host.querySelector('button')!.click();
      expect([submit.calls.count(), submitted.calls.count()]).toEqual([1, 1]);
      finish();
      await wait();
      expect(host.querySelector('button')!.hasAttribute('aria-busy')).toBeFalse();
      send();
      expect(submit).toHaveBeenCalledTimes(2);
    });

    it('`load` no bloquea su botón, y otra pantalla empieza de cero', async () => {
      const load = jasmine.createSpy('load').and.callFake(() => new Promise(() => undefined));
      const screen = { template: '<button type="button" data-dynamic-action="load">Actualizar</button>', actions: { load } };
      await open(screen);
      button('load').click();
      button('load').click();
      expect(load).toHaveBeenCalledTimes(2);
      await open(screen);
      button('load').click();
      expect(load).toHaveBeenCalledTimes(4);
    });
  });

  it('`signal` se cancela al cambiar de pantalla y al quitar el visor', async () => {
    const signals: AbortSignal[] = [];
    const screen = { actions: { load: ({ signal }: ActionContext) => void signals.push(signal) } };
    await open(screen);
    await open(screen);
    expect(signals.map(({ aborted }) => aborted)).toEqual([true, false]);
    fixture.destroy();
    expect(signals[1].aborted).toBeTrue();
  });

  describe('la acción `scroll`', () => {
    let space: HTMLElement;
    const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve)));
    const moveTo = async (top: number) => {
      window.scrollTo(0, top);
      await frame();
      await frame();
    };
    beforeEach(() => {
      space = document.body.appendChild(document.createElement('div'));
      space.style.height = '5000px';
    });
    afterEach(() => {
      space.remove();
      window.scrollTo(0, 0);
    });

    it('recibe la posición al abrir, sin esperar a `load`, y luego la última de cada fotograma', async () => {
      await moveTo(300);
      const calls: unknown[] = [];
      await open({ actions: { load: () => (calls.push('load'), new Promise(() => undefined)), scroll: (received: ActionContext, y: number) => (keep(received), void calls.push(y)) } });
      await frame();
      expect(calls).toEqual(['load', 300]);
      expect([context.action, context.viewer as HTMLElement, context.signal.aborted]).toEqual(['scroll', host, false]);
      for (const top of [400, 500, 600]) {
        window.scrollTo(0, top);
        window.dispatchEvent(new Event('scroll'));
      }
      await frame();
      await frame();
      expect(calls).toEqual(['load', 300, 600]);
    });

    it('solo se vuelve a pintar si cambia un dato', async () => {
      const template = jasmine.createSpy('template').and.callFake(({ lejos }) => `lejos: ${lejos}`);
      const scroll = jasmine.createSpy('scroll').and.callFake(({ data }: ActionContext, y: number) => { data['lejos'] = y > 400; });
      await open({ data: { lejos: false }, template, actions: { scroll } });
      await frame();
      const painted = template.calls.count();
      for (const top of [100, 200, 300]) await moveTo(top);
      expect(scroll).toHaveBeenCalledTimes(4);
      expect(template).toHaveBeenCalledTimes(painted);
      await moveTo(500);
      expect(host.textContent).toContain('lejos: true');
      const far = template.calls.count();
      await moveTo(600);
      expect(template).toHaveBeenCalledTimes(far);
    });

    it('deja de ejecutarse al cambiar de pantalla y al quitar el visor, y sin la acción no se escucha nada', async () => {
      const listen = spyOn(window, 'addEventListener').and.callThrough();
      const listeners = () => listen.calls.allArgs().filter(([type, , options]) => (type as string) === 'scroll' && !!(options as AddEventListenerOptions).signal);
      await open({ actions: { load: () => undefined } });
      expect(listeners()).toEqual([]);
      const [first, second] = [jasmine.createSpy('first'), jasmine.createSpy('second')];
      await open({ actions: { scroll: first } });
      expect(listeners().map(([, , options]) => (options as AddEventListenerOptions).passive)).toEqual([true]);
      await frame();
      await open({ actions: { scroll: second } });
      await moveTo(100);
      expect(first).toHaveBeenCalledTimes(1);
      const before = second.calls.count();
      window.scrollTo(0, 200);
      window.dispatchEvent(new Event('scroll')); // el fotograma ya está pedido
      fixture.destroy();
      await frame();
      await frame();
      expect(second).toHaveBeenCalledTimes(before);
    });

    it('asíncrona no espera a la anterior ni ocupa nada; el botón que se llama igual sigue funcionando', async () => {
      const calls: unknown[][] = [];
      const scroll = (_: ActionContext, ...args: unknown[]) => (calls.push(args), new Promise(() => undefined));
      await open({ template: '<button type="button" @click="scroll(\'boton\')">Mover</button>', actions: { scroll } });
      await moveTo(100);
      await moveTo(200);
      expect(host.querySelector('[aria-busy]')).toBeNull();
      button('scroll').click();
      button('scroll').click(); // en marcha: no se repite
      expect(button('scroll').getAttribute('aria-busy')).toBe('true');
      await moveTo(300);
      expect(calls.map(([value]) => value).filter((value) => value !== 0)).toEqual([100, 200, 'boton', 300]);
    });

    it('un fallo se informa como los demás, pero el mismo no se repite hasta que vaya bien', async () => {
      const log = spyOn(console, 'error');
      await open({ actions: { scroll: (_: ActionContext, y: number) => { if (y > 50) throw new Error('uno'); } } });
      for (const top of [100, 200, 300]) await moveTo(top);
      expect(errors).toEqual(['La acción "scroll" falló: uno']);
      expect(log).toHaveBeenCalledTimes(1);
      await moveTo(0);
      await moveTo(100);
      expect(errors.length).toBe(2);
      await open({ actions: { scroll: async () => { throw new Error('dos'); } } });
      for (const top of [200, 300]) await moveTo(top);
      expect(errors.slice(2)).toEqual(['La acción "scroll" falló: dos']);
    });

    it('en una ventana no se ejecuta', async () => {
      await open({});
      const dialog = document.body.appendChild(document.createElement('dialog'));
      dialog.append(host);
      const scroll = jasmine.createSpy('scroll');
      await open({ actions: { scroll } });
      await moveTo(100);
      expect(scroll).not.toHaveBeenCalled();
      dialog.remove();
    });
  });

  describe('validate', () => {
    const fields = { monto: { label: 'Monto', value: '50' } };
    const submitButton = makeButton('Enviar');

    it('impide enviar, y se vuelve a comprobar si cambian los datos o los stores que lee', async () => {
      const cuenta = store({ saldo: 10 });
      const submit = jasmine.createSpy('submit');
      const seen: unknown[] = [];
      await open(
        {
          data: { extra: 0 },
          fields,
          template: ({ fields }) => [fields.monto, submitButton],
          validate: ({ values, data, cuenta, route, t }) => {
            seen.push([route.path, typeof t]);
            return Number(values.monto) > cuenta.saldo + data.extra ? { monto: 'Supera tu presupuesto' } : {};
          },
          actions: { submit, load: keep },
        },
        { cuenta },
      );
      expect(host.textContent).not.toContain('Supera');
      host.querySelector('button')!.click();
      expect(submit).not.toHaveBeenCalled();
      expect(errors).toEqual(['El formulario contiene errores.']);
      expect(host.textContent).toContain('Supera tu presupuesto');
      cuenta.saldo = 45;
      context.data['extra'] = 5;
      await wait();
      expect(host.textContent).not.toContain('Supera');
      host.querySelector('button')!.click();
      expect(submit).toHaveBeenCalledTimes(1);
      expect(seen[0]).toEqual(['/', 'function']);
    });

    it('un error que no es de un campo sale en un aviso al enviar; el de un campo que no se pintó no cuenta', async () => {
      spyOn(console, 'warn');
      const submit = jasmine.createSpy('submit');
      await open({
        fields: { ...fields, rfc: { label: 'RFC' } },
        template: ({ fields }) => [fields.monto, submitButton],
        validate: ({ values }) => ({ rfc: 'Falta.', total: values.monto === '50' && 'Elige algo.' }),
        actions: { submit },
      });
      host.querySelector('button')!.click();
      await wait(150);
      expect([toasts(), submit.calls.count()]).toEqual([['Elige algo.'], 0]);
      type('monto', '1');
      host.querySelector('button')!.click();
      expect(submit).toHaveBeenCalledTimes(1);
    });

    it('si falla, o es asíncrona, se informa una vez y no impide enviar', async () => {
      const error = spyOn(console, 'error');
      const submit = jasmine.createSpy('submit');
      await open({ fields, template: ({ fields }) => [fields.monto, submitButton], validate: ({ data }) => data.nada.saldo, actions: { submit } });
      type('monto', '1');
      type('monto', '2');
      expect(errors.length).toBe(1);
      expect(errors[0]).toMatch(/^"validate" falló: /);
      expect(error).toHaveBeenCalledTimes(1);
      host.querySelector('button')!.click();
      expect(submit).toHaveBeenCalledTimes(1);
      await open({ fields, template: ({ fields }) => [fields.monto], validate: (async () => ({})) as never });
      expect(errors.at(-1)).toContain('no puede ser "async"');
    });
  });

  describe('@click', () => {
    let warn: jasmine.Spy;
    beforeEach(() => (warn = spyOn(console, 'warn')));

    it('ejecuta la acción de la pantalla desde cualquier elemento, con sus `data-*` en `params`', async () => {
      await open({ template: '<p @click="guardar" @input="otra" data-id="7"><b>x</b></p>', actions: { guardar: keep } });
      host.querySelector('b')!.click();
      expect([context.action, context.params, context.element]).toEqual(['guardar', { id: '7' }, host.querySelector('p')!]);
      expect(warn).not.toHaveBeenCalled();
    });

    it('avisa si la acción no está en la pantalla', async () => {
      await open({ id: 'at', template: '<button type="button" @click="guadar">x</button>', actions: { guardar: keep } });
      button('guadar').click();
      button('guadar').click();
      expect(warn).toHaveBeenCalledOnceWith(jasmine.stringContaining('¿Quisiste decir "guardar"?'));
    });

    it('no avisa en una pantalla suelta y sin `actions`: puede que la página escuche `actionTriggered`', async () => {
      await open({});
      fixture.componentRef.setInput('screenContext', null);
      await open({ id: 'at2', template: '<button type="button" @click="like">x</button>' });
      button('like').click();
      expect(warn).not.toHaveBeenCalled();
    });

    it('funciona en el HTML de un JSON y en el de un modal', async () => {
      action('t-json', keep);
      fixture = TestBed.createComponent(UXDrivenViewerWidgetComponent);
      host = fixture.nativeElement;
      const section = [{ id_DocumentHTMLCSS: 'j', renderType: 'dynamic', htmlComponent: '<button type="button" @click="t-json" data-id="1">x</button>' }];
      fixture.componentRef.setInput('localSchema', section);
      fixture.detectChanges();
      await wait();
      button('t-json').click();
      expect(context.params).toEqual({ id: '1' });
      fixture.componentRef.setInput('modalSchema', [{ ...section[0], id_DocumentHTMLCSS: 'm', htmlComponent: '<i @click="t-json" data-id="2">x</i>' }]);
      fixture.detectChanges();
      document.querySelector<HTMLElement>('app-modal-frame i')!.click();
      expect(context.params).toEqual({ id: '2' });
      document.querySelector<HTMLElement>('app-modal-frame .btn-close')!.click();
    });
  });

  describe('@click, @input y @change', () => {
    const fire = (element: HTMLInputElement, value: string | boolean, type: string) => {
      if (typeof value === 'boolean') element.checked = value;
      else element.value = value;
      element.dispatchEvent(new Event(type, { bubbles: true }));
    };
    const find = <T extends HTMLElement = HTMLInputElement>(selector: string) => host.querySelector<T>(selector)!;

    it('la acción recibe el contexto y sus argumentos con su tipo; actionTriggered, el nombre', async () => {
      const calls: unknown[] = [];
      const run = ({ action, params, value }: ActionContext, ...args: unknown[]) => void calls.push([action, args, params, value]);
      await open({ template: () => html`<b @click="ver(${7}, ${"a')"}, ${true}, ${null})" data-x="1">x</b><i @click="ver">y</i>`, actions: { ver: run } });
      const events: any[] = [];
      fixture.componentInstance.actionTriggered.subscribe((event) => events.push(event));
      find('b').click();
      find('i').click();
      expect(calls).toEqual([['ver', [7, "a')", true, null], { x: '1' }, undefined], ['ver', [], {}, undefined]]);
      expect(events.map(({ action, args }) => [action, args])).toEqual([['ver', [7, "a')", true, null]], ['ver', undefined]]);
    });

    it('@input con cada tecla y @change al terminar, con el valor del campo', async () => {
      const calls: unknown[] = [];
      const keepValue = ({ action, value }: ActionContext, ...args: unknown[]) => void calls.push([action, value, ...args]);
      await open({
        template: () => html`<input id="a" type="number" @input="teclea(${1})" @change="acaba">
          <input id="b" type="checkbox" @change="acaba"><select id="c" @change="acaba"><option>x</option><option>y</option></select>
          <div @input="grupo"><textarea id="d"></textarea></div>`,
        actions: { teclea: keepValue, acaba: keepValue, grupo: keepValue },
      });
      fire(find('#a'), '1', 'input');
      fire(find('#a'), '12', 'input');
      fire(find('#a'), '12', 'change');
      fire(find('#b'), true, 'change');
      fire(find('#b'), false, 'change');
      fire(find('#c'), 'y', 'change');
      fire(find('#d'), 'z', 'input');
      expect(calls).toEqual([['teclea', '1', 1], ['teclea', '12', 1], ['acaba', '12'], ['acaba', true], ['acaba', false], ['acaba', 'y'], ['grupo', 'z']]);
    });

    it('al volver a pintar por lo que se escribe, no se pierden ni el texto ni el foco; el `value` de la plantilla manda', async () => {
      await open({
        data: { texto: '', otro: 'A' },
        template: ({ texto, otro }) => html`<input class="suelto" @input="buscar"><input class="atado" value="${otro}" @input="mayusculas"><p>${texto}-${otro}</p>`,
        actions: { buscar: ({ data, value }) => void (data['texto'] = value), mayusculas: ({ data, value }) => void (data['otro'] = value.toUpperCase()) },
      });
      find('.suelto').focus();
      fire(find('.suelto'), 'ca', 'input');
      await wait();
      expect([find('p').textContent, find('.suelto').value]).toEqual(['ca-A', 'ca']);
      expect(document.activeElement).toBe(find('.suelto'));
      fire(find('.atado'), 'abc', 'input');
      await wait();
      expect([find('p').textContent, find('.suelto').value, find('.atado').value]).toEqual(['ca-ABC', 'ca', 'ABC']);
    });

    it('en marcha: otros argumentos van en paralelo, y lo que se escribe no espera', async () => {
      const calls: unknown[] = [];
      const forever = ({ value }: ActionContext, id?: number) => (calls.push(id ?? value), new Promise(() => undefined));
      await open({ template: () => html`${[1, 2].map((id) => html`<button @click="borrar(${id})">${id}</button>`)}<input @input="buscar">`, actions: { borrar: forever, buscar: forever } });
      const [one, two] = host.querySelectorAll('button');
      one.click();
      one.click();
      expect([one, two].map((element) => element.getAttribute('aria-busy'))).toEqual(['true', null]);
      two.click();
      for (const value of ['a', 'ab']) fire(find('input'), value, 'input');
      expect(calls).toEqual([1, 2, 'a', 'ab']);
      expect(find('input').hasAttribute('aria-busy')).toBeFalse();
    });

    it('en el HTML de un JSON y en su modal', async () => {
      const calls: unknown[] = [];
      action('ver-json', ({ value }, ...args) => void calls.push([value, ...args]));
      const section = (id: string) => ({ id_DocumentHTMLCSS: id, renderType: 'dynamic', htmlComponent: `<button @click="ver-json('${id}', 2)">x</button><input @change="ver-json(3)">` });
      fixture = TestBed.createComponent(UXDrivenViewerWidgetComponent);
      host = fixture.nativeElement;
      fixture.componentRef.setInput('localSchema', [section('s')]);
      fixture.detectChanges();
      await wait();
      fixture.componentRef.setInput('modalSchema', [section('m')]);
      fixture.detectChanges();
      await wait();
      const modal = document.querySelector('app-modal-frame')!;
      for (const root of [host, modal]) {
        root.querySelector<HTMLElement>('.modal-body button, button:not(.btn-close)')!.click();
        fire(root.querySelector('input')!, 'v', 'change');
      }
      expect(calls).toEqual([[undefined, 's', 2], ['v', 3], [undefined, 'm', 2], ['v', 3]]);
      modal.querySelector<HTMLElement>('.btn-close')!.click();
    });
  });

  describe('la acción de la pantalla con ese nombre exacto gana a las palabras integradas', () => {
    const names = ['submitOrder', 'cancel_order', 'resetAll', 'reset', 'close'];
    const buttons = (list: string[]) => list.map((name) => makeButton(name, { action: name }));

    it('si existe, solo se ejecuta ella', async () => {
      const calls: string[] = [];
      const closed = jasmine.createSpy('close');
      await open({
        fields: { nombre: { label: 'Nombre', required: true, value: '' } },
        template: ({ fields }) => [fields.nombre, ...buttons(names)],
        actions: Object.fromEntries([...names, 'submit'].map((name) => [name, ({ action }: ActionContext) => void calls.push(action)])),
      });
      fixture.componentRef.setInput('screenContext', { ...fixture.componentInstance.screenContext!, close: closed });
      const sent = jasmine.createSpy('formSubmit');
      fixture.componentInstance.formSubmit.subscribe(sent);
      type('nombre', '');
      names.forEach((name) => button(name).click());
      expect(calls).toEqual(names); // aunque el formulario no sea válido
      type('nombre', 'Ana');
      names.forEach((name) => button(name).click());
      expect(input('nombre').value).toBe('Ana');
      expect([sent.calls.count(), closed.calls.count()]).toEqual([0, 0]);
    });

    it('`submit` valida antes, y sin acción propia valen las palabras', async () => {
      const calls: unknown[] = [];
      await open({
        fields: { nombre: { label: 'Nombre', required: true } },
        template: ({ fields }) => [fields.nombre, ...buttons(['submit', 'submitOrder', 'reset_form'])],
        actions: { submit: ({ values }) => void calls.push(values) },
      });
      button('submit').click();
      button('submitOrder').click();
      expect(calls).toEqual([]);
      type('nombre', 'Ana');
      button('submit').click();
      button('submitOrder').click();
      expect(calls).toEqual([{ nombre: 'Ana' }, { nombre: 'Ana' }]);
      button('reset_form').click();
      expect(input('nombre').value).toBe('');
    });

    it('también en un modal JSON abierto desde la pantalla', async () => {
      const calls: string[] = [];
      await open({ template: 'Hola', actions: { cancel_order: ({ action }) => void calls.push(action) } });
      fixture.componentRef.setInput('modalSchema', [{ id_DocumentHTMLCSS: 'm', renderType: 'dynamic', components: buttons(['cancel_order', 'cancel']) }]);
      fixture.detectChanges();
      const modal = document.querySelector('app-modal-frame')!;
      modal.querySelector<HTMLElement>('[data-dynamic-action="cancel_order"]')!.click();
      expect([calls, modal.isConnected]).toEqual([['cancel_order'], true]);
      modal.querySelector<HTMLElement>('[data-dynamic-action="cancel"]')!.click();
      expect(modal.isConnected).toBeFalse();
    });
  });

  it('un formulario válido sin acción "submit" avisa: se perdería sin decir nada', async () => {
    const warn = spyOn(console, 'warn');
    await open({ id: 'sin-envio', fields: { nombre: { label: 'Nombre' } }, template: ({ fields }) => [fields.nombre, makeButton('Enviar')], actions: { otra: keep } });
    for (let i = 0; i < 2; i++) button('submit_form').click();
    expect(warn.calls.allArgs().map(([message]) => message)).toEqual([jasmine.stringContaining('"sin-envio" envió su formulario, pero no tiene la acción "submit"')]);
  });

  it('una acción propia en el modal del visor: sus errores van a los campos del modal', async () => {
    const section = (id: string, components: unknown[]) => ({ id_DocumentHTMLCSS: id, renderType: 'dynamic', components });
    let calls = 0;
    action('probar-modal', (received) => {
      calls++;
      context = received;
      return new Promise(() => undefined);
    });
    await open({ template: 'Hola' });
    fixture.componentRef.setInput('modalSchema', [section('m', [{ type: 'input', name: 'correo', label: 'Correo', value: 'a' }, { type: 'button', text: 'Probar', action: 'probar-modal' }])]);
    fixture.detectChanges();
    const modal = () => document.querySelector('app-modal-frame')!;
    const probe = modal().querySelector<HTMLButtonElement>('[data-dynamic-action="probar-modal"]')!;
    probe.click();
    probe.click();
    expect([calls, probe.getAttribute('aria-busy')]).toEqual([1, 'true']);
    context.setErrors({ correo: 'Ya está.' });
    expect(modal().textContent).toContain('Ya está.');
    modal().querySelector<HTMLElement>('.btn-close')!.click();
    expect(context.signal.aborted).toBeTrue();
    TestBed.inject(HttpTestingController).verify();
  });

  it('volver a guardar en el modal del visor quita los errores que dijo el servidor', async () => {
    action('save-modal', keep);
    await open({ template: 'Hola' });
    fixture.componentRef.setInput('modalSchema', [
      { id_DocumentHTMLCSS: 'm', renderType: 'dynamic', components: [{ type: 'input', name: 'correo', label: 'Correo' }, { type: 'button', text: 'Guardar', action: 'save-modal' }] },
    ]);
    fixture.detectChanges();
    const modal = document.querySelector('app-modal-frame')!;
    const save = modal.querySelector<HTMLButtonElement>('[data-dynamic-action="save-modal"]')!;
    save.click();
    context.setErrors({ correo: 'Ya está.' });
    expect(modal.textContent).toContain('Ya está.');
    save.click();
    expect(modal.textContent).not.toContain('Ya está.');
    modal.querySelector<HTMLElement>('.btn-close')!.click();
  });

  it('sin pantalla, reset vuelve a `initial-data`', async () => {
    action('vaciar-todo', keep);
    fixture = TestBed.createComponent(UXDrivenViewerWidgetComponent);
    host = fixture.nativeElement;
    fixture.componentRef.setInput('initialData', { correo: 'ana@b.co' });
    fixture.componentRef.setInput('localSchema', [
      { id_DocumentHTMLCSS: 's', renderType: 'dynamic', components: [{ type: 'input', name: 'correo', label: 'Correo' }, { type: 'button', text: 'x', action: 'vaciar-todo' }] },
    ]);
    fixture.detectChanges();
    await wait(80);
    const correo = host.querySelector('input')!;
    correo.value = 'otro';
    correo.dispatchEvent(new Event('input', { bubbles: true }));
    button('vaciar-todo').click();
    context.reset();
    expect(correo.value).toBe('ana@b.co');
  });

  describe('@input en un buscador', () => {
    const screen = (cambio: (context: ActionContext) => unknown): Partial<ScreenModule> => ({
      data: { hallados: '' },
      fields: { nombre: { label: 'Nombre', required: true }, acepta: { type: 'checkbox', label: 'Acepto' } },
      template: `<div @input="cambio"><input id="buscar">{{ fields.nombre }}</div><div @change="cambio">{{ fields.acepta }}</div><p>{{ hallados }}</p>
        <button id="plano" type="submit" data-disable-when="formIsInvalid" data-otro="1">Enviar</button>`,
      actions: { cambio },
    });

    it('se ejecuta con cada cambio del usuario, con los valores ya puestos, también en un campo que no es de `fields`', async () => {
      const seen: unknown[] = [];
      await open(screen(({ value, values, valid }) => void seen.push([value, values['nombre'], values['acepta'], valid])));
      type('nombre', 'Ana');
      input('nombre').dispatchEvent(new Event('change', { bubbles: true })); // al salir del campo: no es otro cambio
      input('acepta').click();
      const search = host.querySelector<HTMLInputElement>('#buscar')!;
      search.value = 'flauta';
      search.dispatchEvent(new Event('input', { bubbles: true }));
      expect(seen).toEqual([
        ['Ana', 'Ana', false, true],
        [true, 'Ana', true, true],
        ['flauta', 'Ana', true, true],
      ]);
    });

    it('cada cambio cancela lo que esperaba el anterior, que ya no pinta ni avisa', async () => {
      const pending: Array<{ signal: AbortSignal; finish: (error?: Error) => void; context: ActionContext }> = [];
      await open({ ...screen((context) => new Promise<void>((resolve, reject) => pending.push({ context, signal: context.signal, finish: (error) => (error ? reject(error) : resolve()) }))) });
      type('nombre', 'a');
      type('nombre', 'ab');
      expect(pending.map(({ signal }) => signal.aborted)).toEqual([true, false]);
      expect(host.querySelector('[aria-busy]')).toBeNull();
      spyOn(console, 'error');
      pending[0].context.updateSections([{ id_DocumentHTMLCSS: 'tarde', renderType: 'dynamic', htmlComponent: '<b>tarde</b>' }]);
      pending[0].finish(new Error('de lo que ya no se busca'));
      await wait();
      expect([host.querySelector('b'), errors.length]).toEqual([null, 1]);
      await open({ template: '<p>Otra</p>' });
      expect(pending[1].signal.aborted).toBeTrue();
    });

    it('no se ejecuta al abrir ni al vaciar, y una acción que se llame `change` no se ejecuta sola', async () => {
      const seen = jasmine.createSpy('cambio');
      await open({ ...screen(seen), actions: { cambio: seen, change: seen, guardar: keep }, template: '<div @input="cambio">{{ fields.nombre }}</div><button type="button" data-dynamic-action="guardar">Guardar</button>' });
      button().click();
      context.reset({ nombre: 'Luis' });
      await wait();
      expect(input('nombre').value).toBe('Luis');
      expect(seen).not.toHaveBeenCalled();
      type('nombre', 'Eva');
      expect(seen).toHaveBeenCalledTimes(1);
    });

    it('`data-disable-when` desactiva un botón escrito en la plantilla, y no llega como dato de la acción', async () => {
      await open(screen(() => undefined));
      const plain = () => host.querySelector<HTMLButtonElement>('#plano')!;
      expect(plain().disabled).toBeTrue();
      type('nombre', 'Ana');
      expect(plain().disabled).toBeFalse();
      type('nombre', '');
      expect(plain().disabled).toBeTrue();
      await open({ template: '<button type="button" data-dynamic-action="guardar" data-disable-when="neverDisable" data-otro="1">x</button>', actions: { guardar: keep } });
      button().click();
      expect(context.params).toEqual({ otro: '1' });
    });
  });

  describe('el formulario y los demás scripts de la página', () => {
    it('`formId` es el id del <form> y el nombre con que se envía; el evento submit solo se ve si se envía, y antes que la acción', async () => {
      const log: unknown[] = [];
      const watch = (event: Event) => log.push(['script', (event.target as HTMLElement).id, new FormData(event.target as HTMLFormElement).get('name')]);
      document.addEventListener('submit', watch);
      const sent: unknown[] = [];
      await open({
        id: 'contacto',
        formId: 'form_tracking',
        fields: { name: { id: 'form_tracking_name', label: 'Nombre', required: true } },
        template: ({ fields }) => [fields.name, makeButton('Enviar', { id: 'btn_tracking_enviar' })],
        actions: { submit: ({ values, reset }: ActionContext) => { log.push(['acción', values['name']]); reset(); } },
      });
      fixture.componentInstance.formSubmit.subscribe((detail) => sent.push(detail));
      const field = () => host.querySelector<HTMLInputElement>('#form_tracking_name')!;
      const send = () => host.querySelector<HTMLButtonElement>('#btn_tracking_enviar')!;

      send().click();
      expect(log).toEqual([]);
      expect(document.activeElement).toBe(field());
      expect(field().getAttribute('aria-invalid')).toBe('true');
      expect(document.getElementById(field().getAttribute('aria-describedby')!)!.textContent).toBe('Este campo es obligatorio.');

      field().value = 'Ana';
      field().dispatchEvent(new Event('input', { bubbles: true }));
      send().click();
      expect(log).toEqual([['script', 'form_tracking', 'Ana'], ['acción', 'Ana']]);
      expect(sent).toEqual([{ form_tracking: { name: 'Ana' } }]);
      expect(field().value).toBe('');
      document.removeEventListener('submit', watch);
    });

    it('un segundo clic mientras se envía no es otro submit', async () => {
      const seen = jasmine.createSpy('submit');
      document.addEventListener('submit', seen);
      let finish!: () => void;
      await open({ fields: { a: { label: 'A' } }, template: '{{ fields.a }}<button type="submit">Enviar</button>', actions: { submit: () => new Promise<void>((resolve) => (finish = resolve)) } });
      const send = () => host.querySelector('button')!.click();
      send();
      send();
      expect(seen).toHaveBeenCalledTimes(1);
      finish();
      await wait();
      send();
      expect(seen).toHaveBeenCalledTimes(2);
      document.removeEventListener('submit', seen);
    });
  });

  describe('clases, donde va un objeto', () => {
    const saludar = makeButton('Saludar', { action: 'saludar' });

    it('acciones: heredadas, con `this`, super y #privados; un JSON no puede nombrar lo que traen todos los objetos', async () => {
      const calls: string[] = [];
      class Base {
        load() { calls.push('load'); }
        saludar() { calls.push(`base ${this.nombre()}`); }
        nombre() { return 'Ana'; }
      }
      class Acciones extends Base {
        #veces = 0;
        override saludar() { this.#veces++; super.saludar(); calls.push(`${this.#veces}`); }
      }
      const names = ['constructor', '__proto__', 'toString', 'valueOf', 'hasOwnProperty', '__defineSetter__'];
      await open({ template: () => [saludar, ...names.map((action) => makeButton(action, { action }))], actions: new Acciones() });
      host.querySelectorAll('button').forEach((element) => element.click());
      expect(calls).toEqual(['load', 'base Ana', '1']);
      expect(errors).toEqual([]);
    });

    it('acciones: `this` también vale en un objeto normal, y la clase sin `new` se explica', async () => {
      const calls: string[] = [];
      await open({ template: () => [saludar], actions: { saludar(this: any) { this.otra(); }, otra: () => calls.push('otra') } as object });
      button('saludar').click();
      expect(calls).toEqual(['otra']);
      const warn = spyOn(console, 'warn');
      await open({ template: () => [saludar], actions: class Acciones {} });
      expect(warn.calls.mostRecent().args[0]).toContain('new Acciones()');
    });

    class Contador {
      n = 0;
      paso = 1;
      get doble(): number { return this.n * 2; }
      sumar(): void { this.n += this.paso; }
      triple(): number { return this.n * 3; }
    }
    const boton = '<button type="button" data-dynamic-action="saludar"></button>';
    const parrafo = () => host.querySelector('p')!.textContent;

    it('una instancia dentro de `data` conserva su clase, se observa y empieza de cero en cada visita', async () => {
      const contador = new Contador();
      const pantalla = {
        data: { contador },
        template: `<p>{{ contador.doble }}</p>${boton}`,
        actions: { saludar: async ({ data }: any) => { data.contador.sumar(); await wait(20); data.contador.sumar(); } },
      };
      await open(pantalla);
      expect(parrafo()).toBe('0');
      button('saludar').click();
      await wait();
      expect(parrafo()).toBe('2');
      await wait(60);
      expect(parrafo()).toBe('4');
      expect(contador.n).toBe(0);
      await open(pantalla);
      expect(parrafo()).toBe('0');
      expect(errors).toEqual([]);
    });

    it('`data` entero puede ser una instancia: la plantilla ve sus getters y sus métodos', async () => {
      const data = new Contador();
      await open({ data, template: ({ doble, triple }) => [`doble: ${doble}, triple: ${triple()}`, saludar], actions: { saludar: (context) => context.data['sumar']() } });
      button('saludar').click();
      await wait();
      expect(host.textContent).toContain('doble: 2, triple: 3');
      expect(data.n).toBe(0);
    });

    it('con #privados en `data`, la acción falla con el mensaje claro', async () => {
      class Privada { #n = 1; sumar() { this.#n++; } }
      await open({ data: { privada: new Privada() }, template: boton, actions: { saludar: ({ data }) => data['privada'].sumar() } });
      button('saludar').click();
      await wait();
      expect(errors.join()).toContain('Una clase con campos #privados no se puede observar: usa _campo');
    });

    it('un store de una clase: `{{ }}` lee sus getters y se actualiza desde fuera; un método en `{{ }}` se explica', async () => {
      const contador = store(new Contador());
      await open({ template: '<p>{{ contador.doble }}</p>{{ contador.triple }}{{ contador.constructor }}' }, { contador });
      contador.sumar();
      await wait();
      expect(parrafo()).toBe('2');
      expect(errors.some((message) => message.includes('"{{ contador.triple }}" es una función'))).toBeTrue();
      expect(errors.some((message) => message.includes('"{{ contador.constructor }}" no existe'))).toBeTrue();
    });

    it('lo calculado con `get` en un `data` normal se vuelve a calcular', async () => {
      await open({ data: { items: [1], get total() { return this['items'].length; } }, template: '<p>{{ total }}</p><button type="button" data-dynamic-action="saludar"></button>', actions: { saludar: ({ data }) => void data['items'].push(2) } });
      button('saludar').click();
      await wait();
      expect(host.querySelector('p')!.textContent).toBe('2');
    });
  });
});
