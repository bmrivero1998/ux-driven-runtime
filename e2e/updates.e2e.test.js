/**
 * "Solo ese cachito": al cambiar un dato se toca únicamente lo que depende de él.
 * Con el bundle compilado, en un Chromium real. `WIDGET=otro.js` prueba otro bundle.
 */
const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { launchBrowser } = require('../scripts/browser');
const { createE2eServer } = require('./server');
const { startIme } = require('./typing');

let server, browser, context, page, crashes;

before(async () => {
  server = createE2eServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  browser = await launchBrowser();
});
after(async () => {
  await browser?.close();
  await new Promise((resolve) => server?.close(resolve));
});
beforeEach(async () => {
  context = await browser.newContext();
  context.setDefaultTimeout(8000);
  page = await context.newPage();
  crashes = [];
  page.on('pageerror', (error) => crashes.push(String(error)));
  if (process.env.WIDGET) await page.route('**/widget.js', (route) => route.fulfill({ path: process.env.WIDGET, contentType: 'text/javascript' }));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.evaluate(async () => {
    await customElements.whenDefined('ux-driven-viewer');
    const viewer = document.getElementById('viewer');
    const settle = () => new Promise((resolve) => setTimeout(resolve, 80));
    window.html = UXDriven.html;
    /** Abre una pantalla; `d` son sus datos, observables. */
    window.open_ = async (screen) => {
      const { load } = screen.actions ?? {};
      viewer.screen = { ...screen, actions: { ...screen.actions, load(context) { window.d = context.data; return load?.(context); } } };
      await settle();
    };
    window.sections = async (sections) => { viewer.localSchema = sections; await settle(); };
    window.$ = (selector) => viewer.querySelector(selector);
    window.$$ = (selector) => [...viewer.querySelectorAll(selector)];
    /** Lo que cambió en la página mientras se ejecuta `change`. */
    window.changes = async (change) => {
      const records = [];
      const observer = new MutationObserver((list) => records.push(...list));
      observer.observe(viewer, { subtree: true, childList: true, attributes: true, characterData: true });
      await change();
      await settle();
      records.push(...observer.takeRecords());
      observer.disconnect();
      return records.map((r) => (r.type === 'attributes' ? `${r.target.localName}@${r.attributeName}` : r.type === 'characterData' ? `texto:${r.target.data}` : `+${r.addedNodes.length}-${r.removedNodes.length}`));
    };
    window.set = async (selector, value) => {
      const input = $(selector);
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    };
    window.wait = settle;
  });
});
afterEach(async () => {
  await context.close();
  assert.deepEqual(crashes, []);
});

const run = (code, arg) => page.evaluate(code, arg);

test('un texto que se ve una vez es una sola mutación; lo que no se ve, ninguna', async () => {
  const result = await run(async () => {
    await open_({
      data: { n: 1, oculto: 1, clase: 'a', items: ['x', 'y'] },
      fields: { correo: { label: 'Correo', inputType: 'email', required: true }, pais: { type: 'select', options: ['MX', 'ES'] } },
      template: ({ n, oculto, clase, items, fields }) => html`<div class="caja ${clase}" title="${oculto && 'fijo'}"><h1>Hola ${n}!</h1><ul>${items.map((i) => html`<li>${i}</li>`)}</ul>${fields.correo}${fields.pais}<button type="submit">Enviar</button></div>`,
    });
    const events = [];
    document.getElementById('viewer').addEventListener('contentUpdated', (e) => events.push(e.detail.mode));
    return {
      texto: await changes(() => { d.n = 2; }),
      nada: await changes(() => { d.oculto = 5; }),
      clase: await changes(() => { d.clase = 'b'; }),
      fila: await changes(() => { d.items.push('z'); }),
      events,
      html: $('.caja').firstElementChild.outerHTML,
    };
  });
  assert.deepEqual(result, { texto: ['texto:Hola 2!'], nada: [], clase: ['div@class'], fila: ['+1-0'], events: ['patched', 'patched', 'patched'], html: '<h1>Hola 2!</h1>' });
});

test('contentUpdated y ready llegan con el contenido ya en la página y sus piezas montadas', async () => {
  const result = await run(async () => {
    const viewer = document.getElementById('viewer');
    const seen = [];
    for (const name of ['contentUpdated', 'ready']) viewer.addEventListener(name, ({ detail }) => seen.push([detail.mode ?? name, ...$$('h1').map((title) => title.textContent + title.isConnected), $$('b').length]));
    UXDriven.piece('punto', (element) => void element.append(document.createElement('b')));
    const section = (id, title, renderType = 'dynamic') => ({ id_DocumentHTMLCSS: id, renderType, htmlComponent: `<h1>${title}</h1><i data-piece="punto"></i>` });
    const step = async (change) => {
      await change();
      await wait();
      return seen.splice(0);
    };
    const screen = (title) => ({ data: { title }, template: ({ title }) => html`<h1>${title}</h1><i data-piece="punto"></i>` });
    const got = {
      primera: await step(() => { viewer.screen = screen('Uno'); }),
      otra: await step(() => open_(screen('Dos'))),
      dato: await step(() => { d.title = 'Tres'; }),
    };
    viewer.remove();
    const other = document.createElement('ux-driven-viewer');
    other.id = 'viewer';
    window.$$ = (selector) => [...other.querySelectorAll(selector)];
    for (const name of ['contentUpdated', 'ready']) other.addEventListener(name, ({ detail }) => seen.push([detail.mode ?? name, $$('h1').map((title) => title.textContent).join(), $$('b').length]));
    other.localSchema = [section('a', 'A', 'static')];
    got.json = await step(() => document.body.append(other));
    got.nueva = await step(() => void other.updateSections([section('b', 'B')]));
    got.dos = await step(() => { other.updateSections([section('b', 'C')]); other.updateSections([section('b', 'D')]); });
    got.recarga = await step(() => { other.localSchema = [section('a', 'E', 'static')]; });
    return got;
  });
  assert.deepEqual(result, {
    primera: [['initial', 'Unotrue', 1], ['ready', 'Unotrue', 1]],
    otra: [['initial', 'Dostrue', 1], ['ready', 'Dostrue', 1]],
    dato: [['patched', 'Trestrue', 1]],
    json: [['initial', 'A', 1], ['ready', 'A', 1]],
    nueva: [['patched', 'A,B', 2]],
    dos: [['patched', 'A,C', 2], ['patched', 'A,D', 2]],
    recarga: [['reloaded', 'E', 1], ['ready', 'E', 1]],
  });
});

test('una plantilla de texto con {{ }} también cambia solo su texto', async () => {
  const result = await run(async () => {
    await open_({ data: { a: 1, b: 'x' }, template: '<p id="p">{{ a }} y {{ b }}</p><a id="a" href="/p/{{ a }}">ir</a><input id="i">' });
    const [p, i] = [$('#p'), $('#i')];
    i.value = 'escrito';
    const list = await changes(() => { d.a = 2; });
    return [list, p === $('#p'), i === $('#i'), i.value, $('#p').textContent, $('#a').getAttribute('href')];
  });
  assert.deepEqual(result, [['texto:2 y x', 'a@href'], true, true, 'escrito', '2 y x', '/p/2']);
});

test('todo lo demás conserva su identidad y lo que otros scripts le hicieron', async () => {
  const result = await run(async () => {
    await open_({
      data: { n: 1, aviso: '', clase: 'uno', ancho: 10 },
      fields: { nombre: { label: 'Nombre' } },
      template: ({ n, aviso, clase, ancho, fields }) => html`
        ${aviso && html`<p class="aviso">${aviso}</p>`}
        <p>fijo</p>
        <details id="det"><summary>Más</summary>${n}</details>
        <video id="vid"></video>
        <div id="col" class="collapse ${clase}" style="width: ${ancho}px; color: red">texto ${n}</div>
        <svg viewBox="0 0 9 9"><circle id="cir" r="${n}"></circle>${n > 1 && html`<rect id="rect" width="${n}"/>`}</svg>
        ${fields.nombre}`,
    });
    const ids = ['#det', '#vid', '#col', '#cir', 'input', 'form', 'p'];
    const nodes = ids.map($);
    let clicks = 0;
    $('#vid').addEventListener('click', () => clicks++);
    $('#det').open = true;
    $('#col').classList.add('show');
    $('#col').style.height = '40px';
    $('#col').setAttribute('data-otro', '1');
    const extra = $('#col').appendChild(document.createElement('b'));
    Object.assign(d, { n: 2, aviso: 'Cuidado', clase: 'dos', ancho: 20 });
    await wait();
    $('#vid').click();
    const col = $('#col');
    return {
      same: ids.map((id, i) => (id === 'p' ? $$('p')[1] : $(id)) === nodes[i]),
      open: $('#det').open, clicks, clase: col.className, estilo: col.style.cssText, otro: col.dataset.otro, extra: extra.parentNode === col,
      svg: [$('#cir').getAttribute('r'), $('#rect') instanceof SVGRectElement],
    };
  });
  assert.deepEqual(result, {
    same: [true, true, true, true, true, true, true], open: true, clicks: 1,
    clase: 'collapse show dos', estilo: 'width: 20px; color: red; height: 40px;', otro: '1', extra: true, svg: ['2', true],
  });
});

for (const [type, keys, expected] of [
  ['text', 'hola mundo', 'hola mundo'],
  ['email', 'ana@correo.com', 'ana@correo.com'],
  ['number', '12.5', '12.5'],
  ['tel', '555-123', '555-123'],
  ['search', 'algo', 'algo'],
  ['url', 'http://a.b', 'http://a.b'],
  ['password', 'secreto', 'secreto'],
  ['date', '12312026', '2026-12-31'],
  ['time', '0930AM', '09:30'],
]) {
  test(`escribir en un campo ${type} mientras la pantalla cambia cada 60 ms`, async () => {
    await run(async (inputType) => {
      await open_({
        data: { n: 0 },
        fields: ({ n }) => ({ campo: { label: `Campo ${n}`, inputType, required: true } }),
        template: ({ n, fields }) => html`<p id="n">${n}</p>${n % 2 ? html`<i>impar</i>` : ''}${fields.campo}<ul>${Array.from({ length: n % 5 }, (_, i) => html`<li>${i}</li>`)}</ul>`,
      });
      window.input = $('input');
      $('input').focus();
      window.timer = setInterval(() => d.n++, 60);
    }, type);
    await page.keyboard.type(keys, { delay: 80 });
    const result = await run(async () => {
      clearInterval(timer);
      await wait();
      return [input.value, input === $('input'), document.activeElement === input, d.n > 3];
    });
    assert.deepEqual(result, [expected, true, true, true]);
  });
}

test('un número a medias ("12.") y la selección siguen igual tras un cambio', async () => {
  await run(async () => {
    await open_({ data: { n: 0 }, fields: { a: { inputType: 'number' }, b: {}, c: { multiline: true } }, template: ({ n, fields }) => html`<p>${n}</p>${fields.a}${fields.b}${fields.c}` });
    $('input').focus();
  });
  await page.keyboard.type('12.');
  await run(() => { d.n++; return wait(); });
  await page.keyboard.type('5');
  await run(async () => { $$('input')[1].focus(); });
  await page.keyboard.type('hola mundo');
  const result = await run(async () => {
    const [a, b] = $$('input');
    b.setSelectionRange(2, 5, 'backward');
    d.n++;
    await wait();
    return [a.value, b.selectionStart, b.selectionEnd, b.selectionDirection, document.activeElement === b];
  });
  assert.deepEqual(result, ['12.5', 2, 5, 'backward', true]);
});

test('una composición (IME) a medias no se corta', async () => {
  await run(async () => {
    await open_({ data: { n: 0 }, fields: { b: {} }, template: ({ n, fields }) => html`<p>${n}</p>${fields.b}` });
    window.log = [];
    for (const name of ['compositionstart', 'compositionend']) $('input').addEventListener(name, () => log.push(name));
    $('input').focus();
  });
  const ime = await startIme(page);
  await ime.compose('に');
  await run(() => { d.n++; return wait(); });
  await ime.compose('にほ');
  await run(() => { d.n++; return wait(); });
  await ime.commit('日本');
  assert.deepEqual(await run(() => [$('input').value, log]), ['日本', ['compositionstart', 'compositionend']]);
});

test('lo escrito gana; un campo sin tocar recibe el valor que llega después', async () => {
  const result = await run(async () => {
    await open_({
      data: { cliente: { nombre: '', correo: '', activo: false, pais: '' }, paises: [] },
      fields: ({ cliente, paises }) => ({
        nombre: { value: cliente.nombre }, correo: { value: cliente.correo }, activo: { type: 'checkbox', value: cliente.activo },
        pais: { type: 'select', options: paises, value: cliente.pais }, talla: { type: 'radio', options: ['S', 'M'], value: cliente.talla },
      }),
      template: ({ fields }) => html`${fields.nombre}${fields.correo}${fields.activo}${fields.pais}${fields.talla}`,
    });
    const nodes = $$('input, select');
    await set('[id$=nombre]', 'Escrito');
    d.cliente = { nombre: 'Ana', correo: 'ana@b.c', activo: true, pais: 'ES', talla: 'M' };
    await wait();
    d.paises = ['MX', 'ES'];
    await wait();
    return [$('[id$=nombre]').value, $('[id$=correo]').value, $('[id$=activo]').checked, $('select').value, $('input[value=M]').checked, nodes.every((node, i) => node === $$('input, select')[i])];
  });
  assert.deepEqual(result, ['Escrito', 'ana@b.c', true, 'ES', true, true]);
});

test('listas: insertar, quitar y reordenar con clave conserva cada fila y el foco', async () => {
  const result = await run(async () => {
    const out = {};
    for (const [name, row] of Object.entries({
      'data-key': (p) => html`<li data-key="${p.id}"><input value="${p.id}">${p.n}</li>`,
      id: (p) => html`<li id="fila-${p.id}"><input value="${p.id}">${p.n}</li>`,
    })) {
      await open_({ data: { items: [1, 2, 3, 4, 5].map((id) => ({ id, n: 'n' + id })) }, template: ({ items }) => html`<ul>${items.map(row)}</ul>` });
      const by = Object.fromEntries($$('li').map((li) => [li.textContent, li]));
      const input = by.n4.querySelector('input');
      input.focus();
      let blurs = 0;
      input.addEventListener('blur', () => blurs++);
      const check = () => $$('li').every((li) => !by[li.textContent] || by[li.textContent] === li) && $$('li').map((li) => li.textContent[1]).join('');
      const steps = [];
      d.items.unshift({ id: 9, n: 'n9' }); await wait(); steps.push(check());
      d.items.splice(1, 1); await wait(); steps.push(check());
      d.items = [...d.items].reverse(); await wait(); steps.push(check());
      d.items = [...d.items.slice(1), d.items[0]]; await wait(); steps.push(check());
      out[name] = [steps, document.activeElement === input, blurs];
    }
    return out;
  });
  const expected = [['912345', '92345', '54329', '43295'], true, 0];
  assert.deepEqual(result, { 'data-key': expected, id: expected });
});

test('listas sin clave: lo que se ve es correcto, y quitar una fila es una sola mutación', async () => {
  const result = await run(async () => {
    await open_({ data: { items: ['a', 'b', 'c', 'd'] }, template: ({ items }) => html`<ul>${items.map((i) => html`<li>${i}</li>`)}</ul>` });
    const text = () => $$('li').map((li) => li.textContent).join('');
    const one = await changes(() => { d.items.splice(1, 1); });
    const steps = [text()];
    d.items = ['d', 'x', 'a']; await wait(); steps.push(text());
    d.items = []; await wait(); steps.push(text());
    d.items = ['q']; await wait(); steps.push(text());
    return [one, steps];
  });
  assert.deepEqual(result, [['+0-1'], ['acd', 'dxa', '', 'q']]);
});

test('tabla: con `id`, cada fila es la misma; si se quita la fila con el foco, pasa a la siguiente', async () => {
  const result = await run(async () => {
    const { table } = UXDriven;
    await open_({
      data: { rows: [{ id: 1, n: 'a' }, { id: 2, n: 'b' }, { id: 3, n: 'c' }] },
      template: ({ rows }) => table({ columns: [{ key: 'n', label: 'N' }, { label: 'X', cell: (r) => html`<i>${r.n}</i>` }], rows, actions: [{ text: 'Quitar', action: 'quitar' }] }),
      actions: { quitar: ({ data, params }) => { data.rows = data.rows.filter((r) => String(r.id) !== params.id); } },
    });
    const [, , , last] = $$('tr');
    $$('button')[1].focus();
    $$('button')[1].click();
    await wait();
    return [$$('tbody tr').map((tr) => tr.textContent), $$('tr')[2] === last, document.activeElement.closest('tr') === last];
  });
  assert.deepEqual(result, [['aaQuitar', 'ccQuitar'], true, true]);
});

test('lo nuevo queda conectado y lo que se quita, suelto: un clic es una acción y un envío, uno', async () => {
  const result = await run(async () => {
    const log = [];
    await open_({
      data: { mas: false, n: 0, cargando: true },
      fields: { a: { required: true }, b: { required: true, minLength: 3 } },
      template: ({ mas, n, cargando, fields }) => (cargando ? html`<video></video><p>Cargando ${n}</p>` : html`<p>${n}</p>${fields.a}${mas && html`<div>${fields.b}<button type="button" @click="extra">e</button></div>`}<button type="submit" id="ok">ok</button>`),
      actions: { submit: ({ values }) => { log.push(values); }, extra: () => { log.push('extra'); } },
    });
    const form = $('form');
    d.cargando = false; await wait();
    for (let i = 0; i < 5; i++) { d.mas = !d.mas; d.n++; await wait(); }
    await set('[id$=-a]', 'x');
    $('#ok').click(); await wait();
    const error = $('[id$=-b-error]').textContent;
    await set('[id$=-b]', 'abc');
    $('[data-dynamic-action=extra]').click();
    $('#ok').click(); await wait();
    d.mas = false; await wait();
    $('#ok').click(); await wait();
    return [form === $('form'), error, log];
  });
  assert.deepEqual(result, [true, 'Este campo es obligatorio.', ['extra', { a: 'x', b: 'abc' }, { a: 'x' }]]);
});

test('errores, tocado, botón ocupado, paso y archivos siguen igual tras un cambio', async () => {
  const result = await run(async () => {
    const { steps, step } = UXDriven;
    let finish;
    await open_({
      data: { n: 0 },
      fields: { a: { label: 'A', required: true }, f: { type: 'file', label: 'F' }, c: { label: 'C' } },
      template: ({ n, fields }) => html`<p>${n}</p>${steps(step(`Uno ${n}`, fields.a, fields.f), step('Dos', fields.c))}<button type="button" @click="lenta">l</button>`,
      actions: { lenta: ({ setErrors }) => { setErrors({ c: 'Del servidor' }); return new Promise((resolve) => (finish = resolve)); } },
    });
    await set('[id$=-a]', 'x');
    const files = new DataTransfer();
    files.items.add(new File(['1'], 'foto.png'));
    $('[type=file]').files = files.files;
    $('[type=file]').dispatchEvent(new Event('change', { bubbles: true }));
    $('[data-dynamic-action=next_step]').click();
    $('[data-dynamic-action=lenta]').click();
    d.n++; await wait();
    const state = () => [$('[data-dynamic-step][data-step-state=active]').dataset.stepTitle, $('[id$=-c-error]').textContent, $('[id$=-c]').className.includes('is-invalid'), $('[data-dynamic-action=lenta]').getAttribute('aria-busy'), $('[id$=-f-files]').textContent.includes('foto.png'), $('[type=file]').files.length, $$('.step-title')[0].textContent];
    const during = state();
    finish(); await wait();
    return [during, state()[3]];
  });
  assert.deepEqual(result, [['Dos', 'Del servidor', true, 'true', true, 1, 'Uno 1'], null]);
});

test('secciones JSON: updateSections con el mismo id solo cambia lo distinto', async () => {
  const result = await run(async () => {
    const viewer = document.getElementById('viewer');
    const crudo = (n, extra = '') => ({
      id_DocumentHTMLCSS: 'c', renderType: 'dynamic', formId: 'f', formMappings: [{ controlName: 'a', domSelector: '#a', validatorConfig: [{ type: 'required' }] }],
      htmlComponent: `${extra}<div class="fila"><h2>Uno ${n}</h2></div><div class="fila"><form><input id="a"><select id="s"><option>1</option></select></form></div><details id="det"><summary>s</summary></details>`,
    });
    const comps = (n) => ({ id_DocumentHTMLCSS: 'k', renderType: 'dynamic', components: [{ type: 'text', text: `Total ${n}` }, { type: 'html', html: '<div><!--ux-slot--></div>', children: [{ type: 'input', name: 'x', label: `L${n}` }] }, { type: 'input', name: 'y' }] });
    await sections([crudo(1), comps(1)]);
    await set('#a', 'hola'); await set('[id=k-x]', 'x'); await set('[id=k-y]', 'y');
    $('#det').open = true;
    const nodes = ['#a', '#det', '[id=k-x]', '[id=k-y]', '.ux-text'].map($);
    const one = await changes(() => viewer.updateSections([crudo(2)]));
    const two = (await changes(() => viewer.updateSections([comps(2)]))).sort();
    const three = await changes(() => viewer.updateSections([crudo(2, '<div class="alerta">Ojo</div>')]));
    const four = await changes(() => viewer.updateSections([crudo(2, '<div class="alerta">Ojo</div>')]));
    return [one, two, three, four, ['#a', '#det', '[id=k-x]', '[id=k-y]', '.ux-text'].every((s, i) => $(s) === nodes[i]), $('#a').value, $('[id=k-x]').value, $('#det').open];
  });
  assert.deepEqual(result, [['texto:Uno 2'], ['texto:L2', 'texto:Total 2'], ['+1-0'], [], true, 'hola', 'x', true]);
});

test('cambio de idioma: cambian los textos, no los elementos ni lo escrito, también en un modal JSON', async () => {
  const result = await run(async () => {
    const { i18n } = UXDriven;
    const ux = { errors: { required: 'This field is required.' } };
    await i18n.configure({ locale: 'es', messages: { es: { hola: 'Hola' }, en: { ux, hola: 'Hello' } } });
    const modal = [{ id_DocumentHTMLCSS: 'm', renderType: 'dynamic', components: [{ type: 'input', name: 'z', label: 'Z', required: true }, { type: 'button', text: 'x' }] }];
    await open_({
      fields: { a: { label: 'A', required: true }, b: {} },
      template: ({ t, fields }) => html`<h1>${t('hola')}</h1>${fields.a}${fields.b}`,
    });
    const viewer = document.getElementById('viewer');
    viewer.modalSchema = modal;
    await wait();
    const m = (selector) => document.querySelector(`app-modal-frame ${selector}`);
    m('input').value = 'w'; m('input').dispatchEvent(new Event('input', { bubbles: true })); m('input').value = ''; m('input').dispatchEvent(new Event('input', { bubbles: true }));
    await set('[id$=-b]', 'escrito');
    $('[id$=-a]').focus(); $('[id$=-a]').blur();
    const nodes = [$('h1'), $('[id$=-a]'), $('[id$=-b]'), m('input')];
    const see = () => [$('h1').textContent, $('[id$=-a-error]').textContent, m('[id$=-z-error]').textContent];
    const before = see();
    i18n.locale = 'en';
    await wait(); await wait();
    return [before, see(), $('[id$=-b]').value, [$('h1'), $('[id$=-a]'), $('[id$=-b]'), m('input')].every((node, i) => node === nodes[i])];
  });
  assert.deepEqual(result, [['Hola', 'Este campo es obligatorio.', 'Este campo es obligatorio.'], ['Hello', 'This field is required.', 'This field is required.'], 'escrito', true]);
});

test('en una ventana, un cambio también es una sola mutación y no pierde lo escrito', async () => {
  const result = await run(async () => {
    let context;
    const done = UXDriven.modal({
      title: 'Editar',
      data: { n: 0 },
      fields: { a: { label: 'A' } },
      template: ({ n, fields }) => html`<p>${n}</p>${fields.a}<button type="submit" id="ok">ok</button>`,
      actions: { load(c) { context = c; }, submit: ({ close, values }) => close(values) },
    });
    await wait();
    const dialog = document.querySelector('dialog');
    const input = dialog.querySelector('input');
    input.value = 'hola';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    const records = [];
    const observer = new MutationObserver((list) => records.push(...list));
    observer.observe(dialog, { subtree: true, childList: true, attributes: true, characterData: true });
    context.data.n = 1;
    await wait();
    observer.disconnect();
    dialog.querySelector('#ok').click();
    return [records.map(({ type }) => type), input.isConnected || 'cerrada', await done];
  });
  assert.deepEqual(result, [['characterData'], 'cerrada', { a: 'hola' }]);
});

test('insertar una fila en una tabla no toca las demás', async () => {
  const result = await run(async () => {
    await open_({ data: { rows: [{ id: 1 }, { id: 2 }] }, template: ({ rows }) => UXDriven.table({ columns: [{ key: 'id', label: 'N' }], rows, actions: [{ text: 'Quitar', action: 'x' }] }) });
    return changes(() => { d.rows.unshift({ id: 3 }); });
  });
  assert.deepEqual(result, ['+1-0']);
});

test('lo que llega a un hueco pasa por el saneado', async () => {
  const result = await run(async () => {
    window.hacked = 0;
    const evil = '<img src=x onerror="hacked++">';
    await open_({
      data: { x: 'a', url: '/ok', n: 0, suelto: '', item: null },
      template: ({ x, url, suelto, item }) => html`<p id="p" title="${x}">${x}${item}</p><a id="a" href="${url}" onclick="${x}">a</a><button id="b" ${suelto}>b</button><img id="i" src="${url}"><textarea id="t">${x}</textarea><script>${x}</script><form action="${url}"></form><svg><a xlink:href="${url}" id="s">s</a></svg>`,
    });
    const inert = () => [$('#a').getAttribute('href'), $('#s').getAttribute('xlink:href'), $('#a').onclick, $('#b').onclick, $$('img').length, $$('script').length];
    d.x = evil; d.url = 'javascript:hacked++'; d.suelto = 'onclick="hacked++" onclick=hacked++ disabled'; d.item = { type: 'html', html: evil };
    await wait();
    const one = inert();
    $('#a').click(); $('#b').disabled = false; $('#b').click();
    d.url = '/otra'; await wait();
    return [one, hacked, $('#a').getAttribute('href'), $('#t').value, $('#p').title, $('#p').textContent.startsWith(evil)];
  });
  const evil = '<img src=x onerror="hacked++">';
  assert.deepEqual(result, [[null, null, null, null, 1, 0], 0, '/otra', evil, evil, true]);
});

test('un hueco dentro de <style> o <template> no se lleva lo que lo rodea', async () => {
  const result = await run(async () => {
    const out = [];
    for (const template of [
      ({ x }) => html`<section>a<style>p { color: ${x}; }</style></section>`,
      ({ x }) => html`<section>a<template>${x}</template></section>`,
      ({ x }) => html`<section><h${x}>t</h${x}><${'br'}></section>`,
      ({ x }) => html`<svg><g>${html`<rect width="${x}"/>`}</g></svg>`,
    ]) {
      await open_({ id: `p${out.length}`, data: { x: '1' }, template });
      const root = $('section, svg');
      d.x = '2'; await wait();
      out.push([root === $('section, svg'), root.outerHTML]);
    }
    return out;
  });
  assert.deepEqual(result, [
    [true, '<section>a</section>'], [true, '<section>a<template>2</template></section>'], [true, '<section><h2>t</h2><br></section>'], [true, '<svg><g><rect width="2"></rect></g></svg>'],
  ]);
});

test('plantillas difíciles: se ven como antes y se actualizan', async () => {
  const result = await run(async () => {
    await open_({
      data: { n: 1, filas: [1, 2], abierto: true },
      template: ({ n, filas, abierto }) => html`
        <table id="t">${filas.map((f) => html`<tr><td>${f * n}</td></tr>`)}</table>
        <table id="u"><tbody>${filas.map((f) => html`<tr><td>${f * n}</td></tr>`)}</tbody></table>
        <select id="s">${filas.map((f) => html`<option value="${f}" ${f === n ? 'selected' : ''}>v${f}</option>`)}</select>
        ${html`<ul id="l">`}${filas.map((f) => html`<li>${f * n}</li>`)}${html`</ul>`}
        <!-- comentario ${n} --><p data-${'k'}="${n}">sin cerrar ${n}
        <template id="tpl"><b>${n}</b></template>`,
    });
    const see = () => [$('#t').innerText, $$('#t tbody tr').length, $('#u').innerText, $('#s').value, $$('#l > li').map((li) => li.textContent).join(), $('p').textContent.trim(), $('#tpl').content.textContent].map((v) => (typeof v === 'string' ? v.replace(/\s+/g, ' ') : v));
    const before = see();
    d.n = 2; await wait();
    const after = see();
    d.filas = [1, 2, 3]; await wait();
    return [before, after, see()];
  });
  assert.deepEqual(result, [
    ['1 2', 2, '1 2', '1', '1,2', 'sin cerrar 1', '1'],
    ['2 4', 2, '2 4', '2', '2,4', 'sin cerrar 2', '2'],
    ['2 4 6', 3, '2 4 6', '2', '2,4,6', 'sin cerrar 2', '2'],
  ]);
});
