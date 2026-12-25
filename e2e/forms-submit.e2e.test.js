/**
 * `<form @submit="guardar">`: varios formularios en la misma pantalla, cada uno
 * con sus campos, sus errores y su envío. Con el bundle compilado, escribiendo
 * con el teclado.
 */
const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { launchBrowser } = require('../scripts/browser');
const { createE2eServer } = require('./server');
const { replaceText } = require('./typing');

let server, browser, context, page, crashes, warnings, url;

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
  context.setDefaultTimeout(5000);
  page = await context.newPage();
  crashes = [];
  warnings = [];
  page.on('pageerror', (error) => crashes.push(String(error)));
  page.on('console', (message) => message.type() === 'warning' && warnings.push(message.text()));
  url = `http://127.0.0.1:${server.address().port}/`;
  await page.route('**/widget.js', (route) => route.fulfill({ path: path.resolve(__dirname, '../dist/elements/ux-driven-viewer.dev.js'), contentType: 'text/javascript' }));
  await page.route('**/discografia.js', (route) => route.fulfill({ path: path.join(__dirname, 'forms/discografia.js'), contentType: 'text/javascript' }));
  await page.goto(url);
  await page.evaluate(async () => {
    await customElements.whenDefined('ux-driven-viewer');
    const viewer = document.getElementById('viewer');
    window.html = UXDriven.html;
    window.sent = [];
    window.wait = (ms = 60) => new Promise((resolve) => setTimeout(resolve, ms));
    window.open_ = async ({ actions, ...screen }) => {
      viewer.screen = { ...screen, actions: { load: (context) => void (window.c = context), ...actions } };
      await wait();
    };
    /** Una acción que anota qué recibió. */
    window.note = (name) => ({ values }, ...args) => void sent.push([name, values, ...args]);
    window.$ = (selector) => viewer.querySelector(selector);
  });
});
afterEach(async () => {
  assert.equal(page.url(), url, 'la página no navega');
  await context.close();
  assert.deepEqual(crashes, []);
});

const sent = () => page.evaluate(() => sent.splice(0));
const button = (name, root = page) => root.getByRole('button', { name, exact: true });

const LIST = () => open_({
  data: { albums: [{ id: 1, title: 'Uno' }, { id: 2, title: 'Dos' }], other: true },
  template: ({ albums, other }) => html`
    ${other && html`<form id="person" @submit="saveName"><input name="name" required><input name="age" type="number" min="18"><input name="ok" type="checkbox"><input name="tag" type="checkbox" value="a"><input name="tag" type="checkbox" value="b"><button>Guardar</button></form>`}
    ${albums.map((album) => html`<form id="f${album.id}" data-key="${album.id}" @submit="saveAlbum(${album.id}, 'x')"><input name="title" value="${album.title}" required><button>Guardar</button></form>`)}`,
  actions: { saveName: note('saveName'), saveAlbum: note('saveAlbum') },
});

test('cada formulario envía lo suyo, con el botón y con Enter', async () => {
  await page.evaluate(LIST);
  await page.fill('#person [name=name]', 'Ana');
  await page.fill('#person [name=age]', '30');
  await page.check('#person [name=ok]');
  await page.check('#person [value=b]');
  await page.click('#person button');
  assert.deepEqual(await sent(), [['saveName', { name: 'Ana', age: 30, ok: true, tag: ['b'] }]]);
  await replaceText(page.locator('#f2 input'), 'Dos bis');
  await page.keyboard.press('Enter');
  assert.deepEqual(await sent(), [['saveAlbum', { title: 'Dos bis' }, 2, 'x']]);
  assert.deepEqual(warnings, []);
});

test('solo se validan sus campos: el navegador muestra el mensaje en el primero que esté mal', async () => {
  await page.evaluate(LIST);
  await page.fill('#f1 input', '');
  await page.click('#f2 button');
  assert.deepEqual(await sent(), [['saveAlbum', { title: 'Dos' }, 2, 'x']], 'los demás no lo impiden');
  await page.fill('#person [name=age]', '5');
  await page.click('#person button');
  assert.deepEqual(await sent(), []);
  assert.equal(await page.evaluate(() => document.activeElement === $('#person [name=name]')), true);
  await page.keyboard.type('Ana');
  await page.keyboard.press('Enter');
  assert.deepEqual(await sent(), []);
  assert.equal(await page.evaluate(() => document.activeElement.name), 'age');
});

test('aparecen, desaparecen y cambian de orden sin rehacer lo demás', async () => {
  await page.evaluate(LIST);
  await page.fill('#f1 input', 'escrito');
  await page.evaluate(async () => {
    window.nodes = [$('#f1'), $('#f1 input'), $('#f2')];
    c.data.other = false;
    await wait();
    c.data.albums = [{ id: 3, title: 'Tres' }, { id: 2, title: 'Dos' }, { id: 1, title: 'Uno' }];
    await wait();
  });
  assert.deepEqual(await page.evaluate(() => [$('#f1') === nodes[0], $('#f1 input') === nodes[1], $('#f2') === nodes[2], $('#person')]), [true, true, true, null]);
  await page.click('#f1 button');
  await page.click('#f3 button');
  assert.deepEqual(await sent(), [['saveAlbum', { title: 'escrito' }, 1, 'x'], ['saveAlbum', { title: 'Tres' }, 3, 'x']]);
  await page.evaluate(async () => { c.data.other = true; await wait(); });
  await page.fill('#person [name=name]', 'Ana');
  await page.click('#person button');
  assert.deepEqual((await sent()).map(([name]) => name), ['saveName']);
});

test('con `fields` o `submit`, el primer formulario que sale tampoco rehace la pantalla', async () => {
  await page.evaluate(() => open_({
    data: { edit: false },
    fields: { email: { label: 'Correo', type: 'email', required: true } },
    template: ({ edit, fields }) => html`<input name="q"> ${fields.email} <button type="submit">Enviar</button> <video></video> ${edit && html`<form @submit="save"><input name="title"><button>Guardar</button></form>`}`,
    actions: { submit: note('submit'), save: note('save') },
  }));
  await page.locator('[name=q]').pressSequentially('hola');
  const result = await page.evaluate(async () => {
    const before = [$('[name=q]'), $('[name=email]'), $('video')];
    const isSame = () => before.every((node, i) => node === [$('[name=q]'), $('[name=email]'), $('video')][i]) && document.activeElement === before[0];
    c.data.edit = true;
    await wait();
    const shown = isSame();
    c.data.edit = false;
    await wait();
    const hidden = isSame();
    c.data.edit = true;
    await wait();
    return [shown, hidden, isSame()];
  });
  assert.deepEqual(result, [true, true, true]);
  // Los de fuera siguen siendo de `submit`, con el botón y con Enter.
  await page.keyboard.press('Enter');
  assert.deepEqual(await sent(), []);
  assert.equal(await page.evaluate(() => document.activeElement.name), 'email');
  await page.keyboard.type('ana@ejemplo.com');
  await page.keyboard.press('Enter');
  await button('Enviar').click();
  const values = { email: 'ana@ejemplo.com', q: 'hola' };
  assert.deepEqual(await sent(), [['submit', values], ['submit', values]]);
  await page.fill('[name=title]', 'x');
  await page.keyboard.press('Enter');
  assert.deepEqual(await sent(), [['save', { title: 'x' }]]);
});

test('mientras se guarda: su botón se ve ocupado, los demás no, y no se envía dos veces', async () => {
  await page.evaluate(() => open_({
    template: () => html`${[1, 2].map((id) => html`<form id="f${id}" @submit="save"><input name="n" value="${id}"><button>Guardar</button></form>`)}`,
    actions: { save: ({ values }) => { sent.push(values.n); return new Promise((resolve) => (window.finish = resolve)); } },
  }));
  await page.click('#f1 button');
  await page.evaluate(() => $('#f1 button').click());
  await page.focus('#f1 input');
  await page.keyboard.press('Enter');
  assert.deepEqual(await sent(), ['1']);
  assert.deepEqual(await page.evaluate(() => [$('#f1 button').ariaBusy, $('#f2 button').ariaBusy]), ['true', null]);
  await page.evaluate(() => finish());
  await page.waitForFunction(() => !$('#f1 button').ariaBusy);
  await page.click('#f1 button');
  assert.deepEqual(await sent(), ['1']);
});

test('setErrors, setValues, reset y values son de su formulario, también en @click, @input y @change', async () => {
  await page.evaluate(() => open_({
    template: () => html`<input name="title" value="fuera"><button type="button" id="out" @click="press">x</button>
      ${[1, 2].map((id) => html`<form id="f${id}" @submit="save"><input name="title" value="v${id}" @input="press"><button type="button" @click="press">x</button><button type="button" class="r" @click="reset">r</button><button>Guardar</button></form>`)}`,
    actions: { save: (context) => void (window.s = context), press: (context) => { window.p = context; sent.push(context.values); } },
  }));
  const read = () => page.evaluate(() => [...document.querySelectorAll('[name=title]')].map(({ value }) => value));
  await page.click('#f2 button:not([type])');
  await page.evaluate(() => s.setErrors({ title: 'Ya existe' }));
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('[name=title]')].map((input) => input.validationMessage)), ['', '', 'Ya existe']);
  await page.evaluate(() => s.setValues({ title: 'nuevo' }));
  assert.deepEqual(await read(), ['fuera', 'v1', 'nuevo']);
  await page.evaluate(() => s.reset());
  assert.deepEqual(await read(), ['fuera', 'v1', 'v2']);
  assert.equal(await page.evaluate(() => $('#f2 input').validationMessage), '');

  await page.click('#f1 button');
  await page.evaluate(() => p.setValues({ title: 'con click' }));
  assert.deepEqual(await read(), ['fuera', 'con click', 'v2']);
  await page.click('#out');
  await page.locator('#f2 input').press('End');
  await page.keyboard.type('!');
  assert.deepEqual(await sent(), [{ title: 'v1' }, { title: 'fuera' }, { title: 'v2!' }]);
  await page.fill('#out ~ #f1 input', 'otro');
  await page.click('#f2 .r');
  assert.deepEqual(await read(), ['fuera', 'otro', '']);
});

test('los `fields` de un formulario son suyos, con sus validadores y sus mensajes', async () => {
  await page.evaluate(() => open_({
    fields: { email: { label: 'Correo', type: 'email', required: true, value: 'a@b.co' }, note: { label: 'Nota', required: true } },
    template: ({ fields }) => html`<form id="a" @submit="saveEmail">${fields.email}<button>Guardar</button></form><form id="b" @submit="saveNote">${fields.note}<button>Guardar</button></form>`,
    actions: { saveEmail: note('email'), saveNote: ({ values, setErrors }) => { sent.push(values); setErrors({ note: 'No vale' }); } },
  }));
  await page.click('#a button');
  assert.deepEqual(await sent(), [['email', { email: 'a@b.co' }]]);
  await page.click('#b button');
  assert.deepEqual(await sent(), []);
  assert.notEqual(await page.textContent('#b [id$="-error"]'), '');
  assert.equal(await page.evaluate(() => document.activeElement.name), 'note');
  await page.keyboard.type('x');
  await page.keyboard.press('Enter');
  assert.deepEqual(await sent(), [{ note: 'x' }]);
  assert.equal(await page.textContent('#b [id$="-error"]'), 'No vale');
  assert.deepEqual(warnings, []);
});

test('avisos: @submit fuera de un <form>, un nombre que no existe, y `submit` sin campos propios', async () => {
  await page.evaluate(() => open_({
    template: () => html`<div @submit="save">x</div><form @submit="sav"><input name="a"><button>Guardar</button></form>`,
    actions: { submit() {}, save() {} },
  }));
  await button('Guardar').click();
  const found = (text) => warnings.filter((warning) => warning.includes(text)).length;
  assert.deepEqual([found('solo vale en un <form>'), found('Usa una cosa o la otra'), found('@submit="sav". ¿Quisiste decir "save"?')], [1, 1, 1], warnings.join('\n'));
});

test('nunca navega: sin acción, mal escrita, o con su propio `action`', async () => {
  await page.evaluate(() => open_({
    template: () => html`<form id="a" @submit="${false}"><input name="x"><button>1</button></form><form id="b" @submit="save(x.y)"><input name="x"><button>2</button></form><form id="c" action="/otra" @submit="save"><input name="x"><button>3</button></form>`,
    actions: { save: note('save') },
  }));
  for (const id of ['a', 'b', 'c']) await page.click(`#${id} button`);
  assert.deepEqual(await sent(), [['save', { x: '' }]]);
});

test('con `novalidate`, la acción recibe los valores como están; setErrors sigue valiendo', async () => {
  const open = () => open_({
    data: { free: true },
    fields: { correo: { label: 'Correo', inputType: 'email', required: true } },
    template: ({ free, fields }) => html`<form id="a" @submit="save(1)" ?novalidate="${free}">${fields.correo}<input name="n" required minlength="3"><button>Guardar</button></form>
      <form id="b" @submit="save(2)"><input name="n" required><button>Otro</button></form>`,
    actions: { save: ({ values, setErrors }, id) => { sent.push([id, values]); if (values.n === 'x') setErrors({ n: 'Muy corto', correo: 'Falta' }); } },
  });
  await page.evaluate(open);
  await button('Guardar').click();
  assert.deepEqual(await sent(), [[1, { correo: '', n: '' }]]);
  await page.locator('#a [name=n]').pressSequentially('x');
  await page.keyboard.press('Enter');
  assert.deepEqual(await sent(), [[1, { correo: '', n: 'x' }]]);
  assert.equal(await page.evaluate(() => $('#a [name=n]').validationMessage), 'Muy corto');
  await page.locator('#a').getByText('Falta').waitFor();
  await button('Guardar').click();
  assert.deepEqual(await sent(), [[1, { correo: '', n: 'x' }]], 'los errores del servidor tampoco lo impiden');

  await button('Otro').click();
  assert.deepEqual(await sent(), [], 'sin él, como siempre');
  await page.evaluate(() => { c.data.free = false; return wait(); });
  await button('Guardar').click();
  assert.deepEqual(await sent(), [], 'y si se quita');
  await page.evaluate(() => { c.data.free = true; return wait(); });
  await button('Guardar').click();
  assert.equal((await sent()).length, 1);
});

test('`novalidate` en un modal del JSON; en el formulario de la pantalla no cambia nada', async () => {
  await page.evaluate(async () => {
    await open_({ template: '<p>x</p>' });
    UXDriven.action('guardar', ({ values }) => void sent.push(values));
    document.getElementById('viewer').modalSchema = [{ id_DocumentHTMLCSS: 'm', renderType: 'dynamic', htmlComponent: '<form @submit="guardar" novalidate><input name="n" required><button>Del modal</button></form>' }];
    await wait();
  });
  await button('Del modal').click();
  assert.deepEqual(await sent(), [{ n: '' }]);
  await page.locator('app-modal-frame .btn-close').click();
  await page.evaluate(() => open_({ template: () => html`<form novalidate><input name="n" required><button>Enviar</button></form>`, actions: { submit: note('submit') } }));
  await button('Enviar').click();
  assert.deepEqual(await sent(), []);
});

test('en una ventana de UXDriven.modal', async () => {
  await page.evaluate(() => {
    UXDriven.modal({
      template: () => html`<form @submit="add"><input name="a" required><button>Agregar</button></form><form @submit="done"><input name="b" required><button>Listo</button></form>`,
      actions: { add: ({ values, reset }) => { sent.push(values); reset(); }, done: ({ values, close }) => close(values) },
    }).then((result) => sent.push(result));
  });
  await page.fill('dialog [name=a]', '1');
  await page.keyboard.press('Enter');
  assert.equal(await page.inputValue('dialog [name=a]'), '');
  await page.fill('dialog [name=b]', '2');
  await button('Listo').click();
  await page.locator('dialog').waitFor({ state: 'detached' });
  assert.deepEqual(await sent(), [{ a: '1' }, { b: '2' }]);
});

test('una sección de un panel de administración: lista, ventana y canciones, cada una con su formulario', async () => {
  await page.evaluate(async () => {
    const albums = [{ id: 1, title: 'Uno', releaseDate: '2020-01-01', description: 'a', tracks: [] }, { id: 2, title: 'Dos', releaseDate: '2021-01-01', description: 'b', tracks: [{ id: 5, title: 'Intro', trackNumber: 1 }] }];
    window.api = async (call, id, values) => {
      if (call === 'GET albums') return albums;
      sent.push([call, id, { ...values, ...(values.cover ? { cover: values.cover.name } : {}) }]);
      if (values.title === 'Repetido') return { errors: { title: 'Ya hay un disco con ese título.' } };
      return { ...values, id: id ?? 10 + sent.length, ...(call === 'POST album' ? { tracks: [] } : {}) };
    };
    document.getElementById('viewer').screen = '/discografia.js';
  });
  const row = (name) => page.getByRole('form', { name, exact: true });
  await row('Uno').getByLabel('Nombre').fill('sin guardar');
  await replaceText(row('Dos').getByLabel('Nombre'), 'Dos bis');
  await page.keyboard.press('Enter');
  await row('Dos bis').waitFor();
  assert.deepEqual(await sent(), [['PUT album', 2, { title: 'Dos bis' }]]);

  await button('Editar', row('Uno')).click();
  const dialog = page.getByRole('dialog');
  assert.equal(await dialog.getByLabel('Título').inputValue(), 'Uno');
  await dialog.getByLabel('Título').fill('Repetido');
  await dialog.getByLabel('Portada').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: Buffer.from('x') });
  await button('Guardar', dialog).click();
  await page.waitForFunction(() => document.querySelector('[role=dialog] [name=title]').validationMessage === 'Ya hay un disco con ese título.');
  // Otro disco: es otro formulario, y empieza con lo suyo.
  await button('Editar', row('Dos bis')).click();
  assert.equal(await dialog.getByLabel('Título').inputValue(), 'Dos bis');
  await button('Guardar', dialog).click();
  await dialog.waitFor({ state: 'detached' });
  const [first, second] = await sent();
  assert.deepEqual(first, ['PUT album', 1, { title: 'Repetido', releaseDate: '2020-01-01', cover: 'a.png', description: 'a' }]);
  assert.deepEqual([second[1], second[2].title, second[2].description], [2, 'Dos bis', 'b']);
  assert.equal(await row('Uno').getByLabel('Nombre').inputValue(), 'sin guardar');

  await button('Nuevo disco').click();
  await button('Guardar', dialog).click();
  assert.deepEqual(await sent(), []);
  await dialog.getByLabel('Título').fill('Tres');
  await dialog.getByLabel('Fecha').fill('2022-02-02');
  await button('Guardar', dialog).click();
  await row('Tres').waitFor();
  await sent();

  await button('Canciones', row('Tres')).click();
  await button('Añadir canción').click();
  assert.equal(await dialog.getByLabel('Número').inputValue(), '1');
  await dialog.getByLabel('Canción', { exact: true }).fill('Final');
  await page.keyboard.press('Enter');
  await page.getByText('1. Final').waitFor();
  assert.deepEqual(await sent(), [['POST track', null, { title: 'Final', trackNumber: 1 }]]);
  await button('Editar Final').click();
  await replaceText(dialog.getByLabel('Canción', { exact: true }), 'Final bis');
  await page.keyboard.press('Enter');
  await page.getByText('1. Final bis').waitFor();
});

test('junto con las piezas: una dentro del formulario recibe sus valores, y se respeta al actualizar', async () => {
  await page.evaluate(() => {
    window.log = [];
    UXDriven.piece('estrellas', (element, { options, send, signal }) => {
      log.push(`monta ${options.max}`);
      element.innerHTML = '<b tabindex="0">estrellas</b><input value="suelto">';
      element.firstChild.addEventListener('click', () => send(5), { signal });
      return () => log.push('limpia');
    });
    return open_({
      data: { stars: 0, max: 5, isOpen: true },
      template: (data) => html`<p id="total">${data.stars}</p>
        ${data.isOpen ? html`<form id="a" @submit="save">
          <input name="titulo"><div id="p" data-piece="estrellas" data-max="${data.max}" @change="rate"></div><button>Guardar</button>
        </form>` : ''}
        <form id="b" @submit="other"><input name="titulo" value="B"><button>Otro</button></form>`,
      actions: {
        rate({ data, value, values }) { data.stars = value; sent.push(['rate', value, values]); },
        save({ data, values }) { sent.push(['save', data.stars, values]); },
        other: note('other'),
        max({ data }) { data.max = 10; },
      },
    });
  });
  await page.fill('#a [name=titulo]', 'Uno');
  await page.click('#p b');
  await button('Guardar').click();
  await button('Otro').click();
  assert.equal(await page.textContent('#total'), '5');
  assert.deepEqual(await sent(), [['rate', 5, { titulo: 'Uno' }], ['save', 5, { titulo: 'Uno' }], ['other', { titulo: 'B' }]]);
  assert.deepEqual(await page.evaluate(() => log.splice(0)), ['monta 5'], 'los cambios de la pantalla no la vuelven a montar');
  await page.evaluate(async () => { c.data.max = 10; await wait(); });
  assert.deepEqual(await page.evaluate(() => log.splice(0)), ['limpia', 'monta 10']);
  assert.equal(await page.inputValue('#a [name=titulo]'), 'Uno', 'lo escrito sigue ahí');
  await page.evaluate(async () => { c.data.isOpen = false; await wait(); });
  assert.deepEqual(await page.evaluate(() => log.splice(0)), ['limpia']);
  await page.evaluate(async () => { c.data.isOpen = true; await wait(); });
  assert.deepEqual(await page.evaluate(() => log.splice(0)), ['monta 10']);
  await page.click('#p b');
  assert.deepEqual(await sent(), [['rate', 5, { titulo: '' }]]);
});

test('una pieza montada sigue ahí cuando la pantalla recibe su primer <form @submit>', async () => {
  await page.evaluate(() => {
    window.log = [];
    UXDriven.piece('mapa', (element) => { log.push('monta'); element.textContent = 'mapa'; return () => log.push('limpia'); });
    return open_({
      data: { isEditing: false },
      template: (data) => html`<div id="m" data-piece="mapa"></div><input name="nota"><button type="submit">Enviar</button>
        ${data.isEditing ? html`<form @submit="save"><input name="x"><button>Guardar</button></form>` : ''}`,
      actions: { submit: note('submit'), save: note('save') },
    });
  });
  await page.evaluate(async () => { $('#m').marca = 1; c.data.isEditing = true; await wait(); });
  assert.deepEqual(await page.evaluate(() => [log, $('#m').marca, $('#m').textContent]), [['monta'], 1, 'mapa']);
});

test('los avisos de errores que no se ven también valen en un <form @submit>, y un pattern sin valor no bloquea', async () => {
  await page.evaluate(() => open_({
    data: {},
    template: () => html`<form @submit="a"><input name="cp" value="1" pattern="${undefined}"><button>A</button></form>
      <form @submit="b"><div hidden><input name="oculto" required></div><button>B</button></form>`,
    actions: { a: note('a'), b: note('b') },
  }));
  await button('A').click();
  assert.deepEqual(await sent(), [['a', { cp: '1' }]]);
  assert.deepEqual(warnings, []);
  await button('B').click();
  assert.deepEqual(await sent(), []);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /oculto/);
});
