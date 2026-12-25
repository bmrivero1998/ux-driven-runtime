/**
 * Atributos sin valor, espacios de las plantillas, opciones que cambian y los
 * avisos de desarrollo. Con el script de desarrollo, en un navegador real.
 */
const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { launchBrowser } = require('../scripts/browser');
const { createE2eServer } = require('./server');

const DEV = process.env.WIDGET || path.resolve(__dirname, '../dist/elements/ux-driven-viewer.dev.js');
const FINAL = path.resolve(__dirname, '../dist/elements/ux-driven-viewer.js');
let server, browser, context, page, crashes, warnings;

before(async () => {
  server = createE2eServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  browser = await launchBrowser();
});
after(async () => {
  await browser?.close();
  await new Promise((resolve) => server?.close(resolve));
});
beforeEach(() => newPage());
afterEach(async () => {
  await context.close();
  assert.deepEqual(crashes, []);
});

async function newPage(widget = DEV) {
  await context?.close();
  context = await browser.newContext();
  context.setDefaultTimeout(5000);
  page = await context.newPage();
  crashes = [];
  warnings = [];
  page.on('pageerror', (error) => crashes.push(String(error)));
  page.on('console', (message) => message.type() === 'warning' && /^\[(html|UXDriven)\]/.test(message.text()) && warnings.push(message.text()));
  await page.route('**/widget.js', (route) => route.fulfill({ path: widget, contentType: 'text/javascript' }));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.evaluate(async () => {
    await customElements.whenDefined('ux-driven-viewer');
    const viewer = document.getElementById('viewer');
    window.html = UXDriven.html;
    window.sent = [];
    window.wait = (ms = 60) => new Promise((resolve) => setTimeout(resolve, ms));
    window.open_ = async (screen) => {
      viewer.screen = { ...screen, actions: { load: ({ data }) => void (window.d = data), ...screen.actions } };
      await wait();
    };
    window.change = async (data) => { Object.assign(d, data); await wait(); };
    window.submit = ({ values }) => void sent.push(values);
    window.$ = (selector) => viewer.querySelector(selector);
    window.$$ = (selector) => [...viewer.querySelectorAll(selector)];
  });
}
const run = (code, arg) => page.evaluate(code, arg);

test('un atributo que vale undefined o null no se pone, y se quita si deja de tener valor', async () => {
  const state = () => run(() => $$('main > *').map((element) => element.cloneNode(false).outerHTML));
  await run(() => open_({
    data: { v: 'a', x: null },
    template: ({ v, x }) => html`<main><img src="${v}" alt="${x?.y}"><a href=${v} class="b ${v}">x</a><input id="i" pattern="${v}" value="${v}"><p title='${v}' style="${v && 'color: red'}">y</p></main>`,
  }));
  assert.deepEqual(await state(), ['<img src="a">', '<a href="a" class="b a"></a>', '<input id="i" pattern="a" value="a">', '<p title="a" style="color: red"></p>']);
  await page.fill('#i', 'escrito');
  await page.locator('#i').blur();
  await run(() => { window.nodes = $$('main > *'); return change({ v: undefined }); });
  assert.deepEqual(await state(), ['<img>', '<a class="b"></a>', '<input id="i">', '<p></p>']);
  assert.deepEqual(await run(() => [$('#i').value, nodes.every((node, i) => node === $$('main > *')[i])]), ['', true]);
  await run(() => change({ v: 'z' }));
  assert.deepEqual((await state())[0], '<img src="z">');
  assert.equal(await page.inputValue('#i'), 'z');
});

test('lo mismo en {{ }}, y con `pattern` sin valor el formulario se envía', async () => {
  await run(() => open_({ data: { regla: undefined, user: null }, template: '<input name="a" pattern="{{ regla }}" title="{{ user.nombre }}"><button type="submit">Enviar</button>', actions: { submit } }));
  await page.fill('[name=a]', 'hola');
  await page.click('button');
  assert.deepEqual(await run(() => [sent, $('input').getAttributeNames().includes('title')]), [[{ a: 'hola' }], false]);
  assert.deepEqual(warnings, []);
});

test('el espacio de los extremos de una plantilla se queda; la sangría, no', async () => {
  const texts = await run(async () => {
    const out = [];
    const cases = [
      () => html`<b>a${html` <em>x</em>`}</b>`,
      () => html`<b>${html`<em>x</em> `}a</b>`,
      () => html`<b>${['a', 'b'].map((x) => html`<i>${x}</i> `)}</b>`,
      () => html`<b>a${html` `}b</b>`,
      () => html`<b>${html`
        <i>x</i>
      `}</b>`,
    ];
    for (const template of cases) { await open_({ template }); out.push($('b').innerHTML); }
    return out;
  });
  assert.deepEqual(texts, ['a <em>x</em>', '<em>x</em> a', '<i>a</i> <i>b</i> ', 'a b', '<i>x</i>']);
});

for (const [kind, key] of [['los mismos nodos', ''], ['otros nodos', 'data-key']]) {
  test(`radios con otras opciones (${kind}): si lo elegido ya no está, manda la plantilla; si sigue, se conserva`, async () => {
    await run((key) => open_({
      data: { tallas: ['S', 'M', 'L'] },
      template: ({ tallas }) => html`${tallas.map((talla, i) => html`<label data-key="${key ? talla : undefined}"><input type="radio" name="talla" value="${talla}" checked="${i === 0}"> ${talla}</label>`)}<button type="submit">Enviar</button>`,
      actions: { submit },
    }), key);
    const chosen = async () => { await page.click('button'); return run(() => [$(':checked')?.value, sent.at(-1).talla]); };
    await page.check('[value=M]');
    await run(() => change({ tallas: ['38', '40', '42'] }));
    assert.deepEqual(await chosen(), ['38', '38']);
    await page.check('[value="42"]');
    await run(() => change({ tallas: ['36', '42', '44'] }));
    assert.deepEqual(await chosen(), ['42', '42']);
    await run(() => change({ tallas: ['1', '2', '3'] }));
    assert.deepEqual(await chosen(), ['1', '1']);
    // Nadie ha elegido desde entonces: sigue mandando la plantilla.
    await run(() => change({ tallas: ['5', '6'] }));
    assert.deepEqual(await chosen(), ['5', '5']);
  });
}

test('un <select> con otras opciones, con `name` y sin él', async () => {
  await run(() => open_({
    data: { ops: ['a', 'b', 'c'], fija: 1 },
    template: ({ ops, fija }) => { const list = () => ops.map((op, i) => html`<option value="${op}" selected="${i === fija}">${op}</option>`); return html`<select name="s">${list()}</select><select id="libre">${list()}</select><select name="varios" multiple>${list()}</select><button type="submit">Enviar</button>`; },
    actions: { submit },
  }));
  const chosen = async () => { await page.click('button'); return run(() => [sent.at(-1).s, $('#libre').value, sent.at(-1).varios]); };
  for (const selector of ['[name=s]', '#libre', '[name=varios]']) await page.selectOption(selector, 'c');
  await run(() => change({ ops: ['x', 'b', 'c'] }));
  assert.deepEqual(await chosen(), ['c', 'c', ['c']]);
  await run(() => change({ ops: ['x', 'y', 'z'] }));
  assert.deepEqual(await chosen(), ['y', 'y', ['y']]);
});

test('con `fields`, si la opción elegida desaparece vuelve a contar `value`', async () => {
  await run(() => open_({
    data: { ops: ['a', 'b', 'c'] },
    fields: ({ ops }) => ({ r: { type: 'radio', options: ops, value: 'a' }, s: { type: 'select', options: ops, value: 'a' }, libre: { type: 'radio', options: ops } }),
    template: ({ fields }) => html`${fields.r}${fields.s}${fields.libre}<button type="submit">Enviar</button>`,
    actions: { submit },
  }));
  const chosen = async () => { await page.click('button'); return run(() => [sent.at(-1), $$('input:checked').map(({ value }) => value), $('select').value]); };
  await page.check('[name$=r][value=b]');
  await page.check('[name$=libre][value=b]');
  await page.selectOption('select', 'b');
  await run(() => change({ ops: ['c', 'b', 'a'] }));
  assert.deepEqual(await chosen(), [{ r: 'b', s: 'b', libre: 'b' }, ['b', 'b'], 'b']);
  await run(() => change({ ops: ['c', 'd', 'a'] }));
  assert.deepEqual(await chosen(), [{ r: 'a', s: 'a', libre: '' }, ['a'], 'a']);
});

test('un envío bloqueado sin que se vea por qué se avisa una vez, y dice qué hacer', async () => {
  await run(() => open_({
    data: { visible: false },
    template: ({ visible }) => html`<input name="oculto" required style="${visible || 'display: none'}"><input name="cero" type="file" required style="width: 0; height: 0; padding: 0; border: 0"><input name="vacio" pattern="" value="x"><button type="submit">Enviar</button>`,
    actions: { submit },
  }));
  await page.click('button');
  await page.click('button');
  assert.equal(warnings.length, 3, warnings.join('\n'));
  assert.match(warnings[0], /"oculto" está mal y no se ve.*required="\$\{visible\}"/);
  assert.match(warnings[1], /"cero" está mal y no se ve/);
  assert.match(warnings[2], /"vacio" está mal y tiene pattern="".*\$\{regla \|\| undefined\}/);
  assert.deepEqual(await run(() => sent), []);
});

test('si el usuario ve el error no se avisa: a mano, con `fields`, por pasos y con `validate`', async () => {
  await run(() => open_({
    fields: { correo: { required: true } },
    validate: () => ({ total: 'Elige algo', nota: 'Mal' }),
    template: ({ fields }) => html`${fields.correo}<input name="a" required><input name="nota"><input type="hidden" name="total"><button type="submit">Enviar</button>`,
    actions: { submit },
  }));
  await page.click('button');
  await run(() => { document.getElementById('viewer').screen = undefined; });
  await run(async () => {
    const { section, steps, step, input, button } = UXDriven;
    document.getElementById('viewer').localSchema = [section('p', steps(step('Uno', input('uno', { required: true })), step('Dos', input('dos', { required: true }))))];
    await wait();
    document.querySelector('#viewer form').requestSubmit();
    await wait();
  });
  assert.deepEqual(warnings, []);
});

test('un campo de un JSON sin sitio para su error se avisa', async () => {
  await run(async () => {
    document.getElementById('viewer').localSchema = [{
      id_DocumentHTMLCSS: 'j', renderType: 'dynamic', htmlComponent: '<form><input id="x"><button type="submit">Enviar</button></form>',
      formMappings: [{ controlName: 'x', domSelector: '#x', validatorConfig: [{ type: 'required' }] }],
    }];
    await wait();
  });
  await page.click('#viewer button');
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /"x" está mal.*errorDisplaySelector/);
});

test('contenteditable, <iframe> y etiquetas de otros: dice que van en una pieza, una vez', async () => {
  await run(() => open_({ data: { n: 0 }, template: ({ n }) => html`<p contenteditable="true">${n}</p><iframe src="/x"></iframe><mapa-raro>${n}</mapa-raro>` }));
  await run(() => change({ n: 1 }));
  assert.equal(warnings.length, 2, warnings.join('\n'));
  const [tag, removed] = [warnings.find((text) => text.includes('<mapa-raro>')), warnings.find((text) => text.includes('Por seguridad'))];
  assert.match(tag, /UXDriven\.piece: ver docs\/piezas\.md/);
  assert.match(removed, /<iframe>/);
  assert.match(removed, /contenteditable de <p>/);
  assert.equal(removed.match(/UXDriven\.piece: ver docs\/piezas\.md/g).length, 2);
});

test('fetchpriority vale en un <img>, con sus tres valores', async () => {
  await run(() => open_({ template: () => html`${['high', 'low', 'AUTO', 'ya'].map((value) => html`<img alt="" fetchpriority="${value}">`)}<p fetchpriority="high">x</p><link rel="preload" fetchpriority="high">` }));
  assert.deepEqual(await run(() => [...$$('img'), $('p')].map((element) => element.getAttribute('fetchpriority'))), ['high', 'low', 'AUTO', null, null]);
  assert.equal(await run(() => $$('link').length), 0);
  assert.match(warnings.join(), /fetchpriority de <img>.*fetchpriority de <p>/);
});

test('el script final no lleva ninguno de estos avisos', async () => {
  await newPage(FINAL);
  await run(() => open_({ template: () => html`<p contenteditable="true">x</p><iframe></iframe><mapa-raro></mapa-raro><input name="a" required style="display: none"><button type="submit">Enviar</button>`, actions: { submit } }));
  await page.click('button');
  assert.deepEqual(warnings, []);
});

test('docs/javascript.md: limpiar lo que se escribe, y un botón ocupado sin atenuar', async () => {
  await run(() => open_({
    data: { telefono: '' },
    template: ({ telefono }) => html`<input type="tel" value="${telefono}" @input="limpiar">`,
    actions: { limpiar({ data, value, element }) { data.telefono = value.replace(/\D/g, ''); element.value = data.telefono; } },
  }));
  await page.click('input');
  await page.keyboard.type('1a2bb3');
  assert.deepEqual(await run(() => [$('input').value, d.telefono]), ['123', '123']);

  const opacity = async (styles) => {
    await run((styles) => open_({ styles, template: () => html`<button type="button" @click="tardar">Ir</button>`, actions: { tardar: () => wait(400) } }), styles);
    await page.click('button');
    return run(() => [$('button').getAttribute('aria-busy'), getComputedStyle($('button')).opacity, getComputedStyle($('button')).cursor]);
  };
  assert.deepEqual(await opacity(''), ['true', '0.6', 'progress']);
  assert.deepEqual(await opacity('[aria-busy="true"] { opacity: 1; cursor: inherit; }'), ['true', '1', await run(() => getComputedStyle($('button').parentElement).cursor)]);
});
