/**
 * Formularios escritos a mano en un archivo de pantalla: `<input name="correo">`
 * y `<button type="submit">`, sin declararlos en `fields`. Con el bundle
 * compilado, en un Chromium real, escribiendo con el teclado.
 */
const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { launchBrowser } = require('../scripts/browser');
const { createE2eServer } = require('./server');
const { replaceText, startIme } = require('./typing');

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
/** Las que comprueban un aviso: necesitan el script de desarrollo. */
const REPEATED = 'un nombre repetido en `fields` y a mano: gana `fields`, con un solo aviso';
const UNKNOWN = 'setValues con un campo que no está a la vista: lo dice en la consola, y escribe los demás';
beforeEach(async (t) => {
  context = await browser.newContext();
  context.setDefaultTimeout(5000);
  page = await context.newPage();
  crashes = [];
  warnings = [];
  page.on('pageerror', (error) => crashes.push(String(error)));
  page.on('console', (message) => message.type() === 'warning' && warnings.push(message.text()));
  url = `http://127.0.0.1:${server.address().port}/`;
  if ([REPEATED, UNKNOWN].includes(t.name)) await page.route('**/widget.js', (route) => route.fulfill({ path: path.resolve(__dirname, '../dist/elements/ux-driven-viewer.dev.js'), contentType: 'text/javascript' }));
  await page.goto(url);
  await page.evaluate(async () => {
    await customElements.whenDefined('ux-driven-viewer');
    const viewer = document.getElementById('viewer');
    window.html = UXDriven.html;
    window.sent = [];
    window.wait = (ms = 60) => new Promise((resolve) => setTimeout(resolve, ms));
    /** Abre una pantalla. `c` es el contexto de sus acciones; `paints`, cuántas veces se ejecutó su plantilla. */
    window.open_ = async ({ template, actions, ...screen }) => {
      window.paints = 0;
      viewer.screen = {
        ...screen,
        template: typeof template === 'function' ? (scope) => (paints++, template(scope)) : template,
        actions: { load: (context) => void (window.c = context), ...actions },
      };
      await wait();
    };
    window.submit = ({ values }) => void sent.push(values);
    window.$ = (selector) => viewer.querySelector(selector);
  });
});
afterEach(async () => {
  assert.equal(page.url(), url, 'la página no navega');
  await context.close();
  assert.deepEqual(crashes, []);
});

const sent = () => page.evaluate(() => sent);
const texts = (selector) => page.locator(selector).allTextContents();
/** El mensaje que muestra el navegador en un campo, y dónde está el foco. */
const problem = (name) => page.evaluate((name) => [$(`[name="${name}"]`).validationMessage, document.activeElement.name], name);

const CONTACT = `
  <h1>Contacto</h1>
  <label>Nombre <input name="nombre" required></label>
  <label>Correo <input name="correo" type="email" required></label>
  <label>Edad <input name="edad" type="number" min="18"></label>
  <label>Mensaje <textarea name="mensaje"></textarea></label>
  <label>País <select name="pais"><option value="mx">México</option><option value="es">España</option></select></label>
  <label><input name="acepto" type="checkbox"> Acepto</label>
  <button type="submit">Enviar</button>`;
const contact = (extra = '') => page.evaluate(([template]) => open_({ template, actions: { submit } }), [CONTACT + extra]);

test('un formulario de contacto a mano: se envía una vez con el botón y con Enter, con sus valores', async () => {
  await contact();
  await page.fill('[name=nombre]', 'Ana');
  await page.fill('[name=correo]', 'ana@ejemplo.com');
  await page.fill('[name=edad]', '30');
  await page.fill('[name=mensaje]', 'Hola\nqué tal');
  await page.selectOption('[name=pais]', 'es');
  await page.check('[name=acepto]');
  await page.click('button');
  const values = { nombre: 'Ana', correo: 'ana@ejemplo.com', edad: 30, mensaje: 'Hola\nqué tal', pais: 'es', acepto: true };
  assert.deepEqual(await sent(), [values]);
  await page.press('[name=nombre]', 'Enter');
  assert.deepEqual(await sent(), [values, values]);
  assert.equal(await page.locator('form').count(), 1);
});

test('cada tipo de campo: grupos de casillas, opciones, varios, archivos, y lo que no cuenta', async () => {
  await page.evaluate(() =>
    open_({
      template: `
        <input type="checkbox" name="extras" value="a" checked><input type="checkbox" name="extras" value="b"><input type="checkbox" name="extras" value="c">
        <input type="checkbox" name="solo">
        <input type="radio" name="pago" value="tarjeta"><input type="radio" name="pago" value="efectivo">
        <input type="radio" name="envio" value="casa" checked><input type="radio" name="envio" value="tienda">
        <select name="varios" multiple><option selected>1</option><option>2</option><option selected>3</option></select>
        <input type="file" name="foto"><input type="file" name="fotos" multiple>
        <input type="hidden" name="id" value="7">
        <input name="apagado" value="x" disabled><fieldset disabled><input name="grupo" value="x"></fieldset>
        <input type="submit" name="boton" value="Enviar"><button name="otro" value="1">Enviar</button>`,
      actions: { submit: ({ values }) => sent.push({ ...values, foto: values.foto?.name ?? null, fotos: values.fotos?.map((file) => file.name) ?? null }) },
    }),
  );
  await page.click('[name=boton]');
  await page.check('[value=c]');
  await page.check('[value=efectivo]');
  await page.selectOption('[name=varios]', ['2']);
  const file = (name) => ({ name, mimeType: 'text/plain', buffer: Buffer.from('hola') });
  await page.setInputFiles('[name=foto]', file('a.txt'));
  await page.setInputFiles('[name=fotos]', [file('b.txt'), file('c.txt')]);
  await page.click('[name=otro]');
  assert.deepEqual(await sent(), [
    { extras: ['a'], solo: false, pago: '', envio: 'casa', varios: ['1', '3'], foto: null, fotos: null, id: '7' },
    { extras: ['a', 'c'], solo: false, pago: 'efectivo', envio: 'casa', varios: ['2'], foto: 'a.txt', fotos: ['b.txt', 'c.txt'], id: '7' },
  ]);
});

test('un campo mal: el navegador dice por qué, no se envía, y al corregirlo sí', async () => {
  await contact();
  await page.click('button');
  let [message, focus] = await problem('nombre');
  assert.ok(message);
  assert.equal(focus, 'nombre');
  await page.keyboard.type('Ana');
  await page.fill('[name=correo]', 'no es un correo');
  await page.keyboard.press('Enter');
  [message, focus] = await problem('correo');
  // El mismo que da el navegador, en su idioma, a un campo sin framework con ese texto.
  const native = await page.evaluate(() => Object.assign(document.createElement('input'), { type: 'email', required: true, value: 'no es un correo' }).validationMessage);
  assert.ok(native);
  assert.equal(message, native);
  assert.equal(focus, 'correo');
  await replaceText(page.locator('[name=correo]'), 'ana@ejemplo.com');
  await page.fill('[name=edad]', '5');
  await page.keyboard.press('Enter');
  assert.equal((await problem('edad'))[1], 'edad');
  assert.deepEqual(await sent(), []);
  await page.fill('[name=edad]', '');
  await page.keyboard.press('Enter');
  assert.deepEqual((await sent()).map(({ edad }) => edad), [null]);
});

test('solo con el teclado', async () => {
  await contact();
  await page.focus('[name=nombre]');
  await page.keyboard.type('José');
  await page.keyboard.press('Tab');
  await page.keyboard.type('jose@ejemplo.com');
  for (const key of ['Tab', '2', '0', 'Tab', 'Tab', 'e', 'Tab', 'Space', 'Tab', 'Enter']) await page.keyboard.press(key);
  assert.deepEqual(await sent(), [{ nombre: 'José', correo: 'jose@ejemplo.com', edad: 20, mensaje: '', pais: 'es', acepto: true }]);
});

test('con su propio <form> se usa ese, también con `fields` y con un `action`', async () => {
  await page.evaluate(() =>
    open_({
      fields: { correo: { label: 'Correo', required: true } },
      template: ({ fields }) => html`<h1>Alta</h1><form id="mio" class="mio" action="/otra" method="post">${fields.correo}<input name="nombre"><button>Enviar</button></form><p>Pie</p>`,
      actions: { submit },
    }),
  );
  assert.deepEqual(await page.evaluate(() => [document.querySelectorAll('#viewer form').length, $('form').id, $('p').closest('form')]), [1, 'mio', null]);
  await page.click('button');
  assert.deepEqual(await sent(), []);
  await page.fill('[name=correo]', 'a@b.co');
  await page.fill('[name=nombre]', 'Ana');
  await page.keyboard.press('Enter');
  assert.deepEqual(await sent(), [{ correo: 'a@b.co', nombre: 'Ana' }]);
});

const SEARCH = () =>
  open_({
    data: { productos: ['Café', 'Té', 'Cafetera', 'Niño'], otro: 0 },
    template: ({ productos, values, otro }) => html`<input name="buscar" type="search"><input name="nota"><b>${otro}</b><ul>${productos.filter((p) => p.toLowerCase().includes(values.buscar)).map((p) => html`<li>${p}</li>`)}</ul>`,
  });

test('una búsqueda en vivo, con acentos, sin perder el foco ni el cursor', async () => {
  await page.evaluate(SEARCH);
  assert.equal((await texts('li')).length, 4);
  await page.focus('[name=buscar]');
  await page.keyboard.type('caf');
  assert.deepEqual(await texts('li'), ['Café', 'Cafetera']);
  await page.keyboard.type('é');
  assert.deepEqual(await texts('li'), ['Café']);
  await page.keyboard.press('Home');
  await page.keyboard.type('x');
  assert.deepEqual(await texts('li'), []);
  assert.deepEqual(await page.evaluate(() => [$('[name=buscar]').value, $('[name=buscar]').selectionStart, document.activeElement.name]), ['xcafé', 1, 'buscar']);
});

test('una búsqueda en vivo con un teclado que compone (IME): no se corta lo que se está escribiendo', async () => {
  await page.evaluate(SEARCH);
  await page.focus('[name=buscar]');
  await page.evaluate(() => {
    window.cuts = 0;
    $('[name=buscar]').addEventListener('compositionend', () => cuts++);
  });
  await page.keyboard.type('ni');
  const ime = await startIme(page);
  for (const text of ['~', 'ñ']) await ime.compose(text);
  await page.evaluate(() => wait());
  assert.deepEqual(await page.evaluate(() => [$('[name=buscar]').value, cuts]), ['niñ', 0]);
  assert.deepEqual(await texts('li'), ['Niño']);
  await ime.commit('ño');
  assert.deepEqual(await page.evaluate(() => [$('[name=buscar]').value, cuts]), ['niño', 1]);
  assert.deepEqual(await texts('li'), ['Niño']);
});

test('solo se vuelve a pintar si cambia un valor que la plantilla lee', async () => {
  await page.evaluate(SEARCH);
  let before = await page.evaluate(() => paints);
  await page.fill('[name=nota]', 'no se lee');
  assert.equal(await page.evaluate(() => paints), before);
  await page.fill('[name=buscar]', 'té');
  assert.ok((await page.evaluate(() => paints)) > before);

  await contact();
  before = await page.evaluate(() => c.data && document.querySelector('#viewer').innerHTML);
  await page.evaluate((template) => open_({ template: () => html([template]), actions: { submit } }), CONTACT);
  assert.equal(await page.evaluate(() => paints), 1);
  await page.fill('[name=nombre]', 'Ana');
  await page.check('[name=acepto]');
  assert.equal(await page.evaluate(() => paints), 1);
});

test('`values` es solo para leer, se escapa, vale \'\' si el campo no está, y también se escribe {{ values.x }}', async () => {
  await page.evaluate(() => open_({ template: '<input name="nombre"><p>{{ values.nombre }}|{{ values.nada }}|</p>' }));
  await page.fill('[name=nombre]', '<img src=x onerror=alert(1)>');
  assert.deepEqual(await texts('#viewer p'), ['<img src=x onerror=alert(1)>||']);
  assert.equal(await page.locator('#viewer img').count(), 0);

  const errors = await page.evaluate(async () => {
    const errors = [];
    document.getElementById('viewer').addEventListener('errorOccurred', ({ detail }) => errors.push(detail));
    await open_({ template: ({ values }) => ((values.x = 1), 'x') });
    return errors;
  });
  assert.match(errors[0], /"values" es solo para leer/);
});

test('lo escrito solo se pisa si la plantilla cambia ese valor; lo que no se ha tocado sigue a los datos', async () => {
  await page.evaluate(() =>
    open_({
      data: { nombre: 'Ana', ciudad: 'Lima', hecha: false, clara: false, n: 0 },
      template: ({ nombre, ciudad, hecha, clara, n }) => html`<p>${n}</p>
        <input name="nombre" value="${nombre}"><input name="ciudad" value="${ciudad}">
        ${html([`<input id="tarea" type="checkbox" ${hecha ? 'checked' : ''}>`])}
        ${html([`<input name="clave" type="${clara ? 'text' : 'password'}">`])}`,
    }),
  );
  await page.fill('[name=nombre]', 'Berta');
  await page.fill('[name=clave]', 'secreta');
  await page.check('#tarea');
  await page.evaluate(async () => {
    Object.assign(c.data, { ciudad: 'Quito', clara: true, n: 1 });
    await wait();
  });
  const state = () => page.evaluate(() => [...document.querySelectorAll('#viewer input')].map((input) => (input.type === 'checkbox' ? input.checked : input.value)));
  assert.deepEqual(await state(), ['Berta', 'Quito', true, 'secreta']);
  await page.evaluate(async () => {
    c.data.hecha = true;
    await wait();
    c.data.hecha = false;
    await wait();
  });
  assert.deepEqual(await state(), ['Berta', 'Quito', false, 'secreta']);
  await page.evaluate(async () => {
    c.data.nombre = 'Carla';
    await wait();
  });
  assert.deepEqual(await state(), ['Carla', 'Quito', false, 'secreta']);
  await page.fill('[name=nombre]', 'Berta');
  // Como recién abierto, y a partir de ahí vuelve a seguir a los datos.
  await page.evaluate(() => c.reset());
  assert.deepEqual(await state(), ['Carla', 'Quito', false, '']);
  await page.evaluate(async () => {
    c.data.nombre = 'Dora';
    await wait();
  });
  assert.deepEqual(await state(), ['Dora', 'Quito', false, '']);
});

for (const name of ['', 'name="t${t.id}"']) {
  test(`una casilla de una lista, con checked y @change${name && ', y con name'}: sigue siempre a los datos`, async () => {
    await page.evaluate((name) =>
      open_({
        data: { tareas: [{ id: 1, hecha: false }, { id: 2, hecha: true }], vez: 0 },
        template: name
          ? ({ tareas, vez }) => html`<p>${vez}</p>${tareas.map((t) => html`<input type="checkbox" name="t${t.id}" checked="${t.hecha}" @change="marcar(${t.id})">`)}`
          : ({ tareas, vez }) => html`<p>${vez}</p>${tareas.map((t) => html`<input type="checkbox" checked="${t.hecha}" @change="marcar(${t.id})">`)}`,
        actions: { marcar: ({ data, value }, id) => { data.vez++; data.tareas.find((t) => t.id === id).hecha = value; } },
      }), name);
    const state = () => page.evaluate(() => [c.data.tareas.map((t) => t.hecha), [...document.querySelectorAll('#viewer input')].map((input) => input.checked)]);
    const same = async (...expected) => assert.deepEqual(await state(), [expected, expected]);
    await same(false, true);
    await page.locator('#viewer input').nth(0).click();
    await same(true, true);
    await page.locator('#viewer input').nth(1).click();
    await same(true, false);
    // Ya pulsadas por el usuario, las cambia el código: "marcar todas" y al revés.
    await page.evaluate(async () => { c.data.tareas.forEach((t) => (t.hecha = true)); await wait(); });
    await same(true, true);
    await page.evaluate(async () => { c.data.tareas.forEach((t) => (t.hecha = false)); await wait(); });
    await same(false, false);
    await page.evaluate(async () => { c.data.tareas.reverse(); c.data.tareas[0].hecha = true; await wait(); });
    await same(true, false);
  });
}

const MIXED = () =>
  open_({
    fields: { correo: { label: 'Correo', required: true } },
    template: ({ fields }) => html`<input name="nombre" required>${fields.correo}<input name="nota"><button type="submit">Enviar</button>`,
    validate: ({ values }) => ({ nota: values.nota === values.nombre && values.nota && 'Repite el nombre' }),
    actions: { submit },
  });

test('mezclado con `fields`: primero sus errores, luego los del navegador, luego `validate`', async () => {
  await page.evaluate(MIXED);
  await page.click('button');
  assert.equal(await page.evaluate(() => document.activeElement.name), 'correo');
  assert.equal(await page.locator('.ux-field-error').textContent().then(Boolean), true);
  await page.keyboard.type('a@b.co');
  await page.keyboard.press('Enter');
  assert.equal((await problem('nombre'))[1], 'nombre');
  await page.keyboard.type('Ana');
  await page.fill('[name=nota]', 'Ana');
  await page.keyboard.press('Enter');
  assert.deepEqual(await problem('nota'), ['Repite el nombre', 'nota']);
  assert.deepEqual(await sent(), []);
  await page.keyboard.type('!');
  assert.equal((await problem('nota'))[0], '');
  await page.keyboard.press('Enter');
  assert.deepEqual(await sent(), [{ correo: 'a@b.co', nombre: 'Ana', nota: 'Ana!' }]);
});

test(REPEATED, async () => {
  await page.evaluate(() =>
    open_({
      data: { n: 0 },
      fields: { correo: { label: 'Correo', value: 'del campo' }, sinPoner: {} },
      template: ({ fields, n }) => html`${n}${fields.correo}<input name="correo" id="amano" value="a mano"><input name="sinPoner" value="cuenta"><button type="submit">Enviar</button>`,
      actions: { submit },
    }),
  );
  await page.evaluate(async () => { c.data.n++; await wait(); });
  await page.click('button');
  assert.deepEqual(await sent(), [{ correo: 'del campo', sinPoner: 'cuenta' }]);
  const about = (name) => warnings.filter((text) => text.includes(`"${name}" está en "fields"`)).length;
  assert.deepEqual([about('correo'), about('sinPoner')], [1, 1]);
});

test('setErrors en un campo a mano: el navegador lo muestra, se quita al editar y no impide reenviar', async () => {
  await page.evaluate((template) => open_({ template, actions: { submit: async ({ values, setErrors }) => { sent.push(values); setErrors({ correo: 'Ya está registrado.' }); } } }), CONTACT);
  await page.fill('[name=nombre]', 'Ana');
  await page.fill('[name=correo]', 'ana@ejemplo.com');
  await page.click('button');
  assert.deepEqual(await problem('correo'), ['Ya está registrado.', 'correo']);
  assert.equal(await page.locator('.ux-toast-text').count(), 0);
  await page.click('button');
  assert.equal((await sent()).length, 2);
  await replaceText(page.locator('[name=correo]'), 'ana2@ejemplo.com');
  assert.equal((await problem('correo'))[0], '');
  await page.evaluate(() => c.setErrors({ correo: 'Otra vez.' }));
  await page.evaluate(() => c.reset());
  assert.deepEqual(await page.evaluate(() => [$('[name=correo]').value, $('[name=correo]').validity.customError]), ['', false]);
});

test('reset devuelve cada campo a lo que trae el HTML, con otros valores si se piden', async () => {
  await contact('<input name="plan" value="gratis"><input type="checkbox" name="g" value="1" checked><input type="checkbox" name="g" value="2">');
  await page.fill('[name=nombre]', 'Ana');
  await page.locator('[name=edad]').pressSequentially('1e');
  await page.fill('[name=plan]', 'caro');
  await page.selectOption('[name=pais]', 'es');
  await page.check('[name=acepto]');
  await page.uncheck('[name=g][value="1"]');
  await page.evaluate(() => c.reset({ nombre: 'Berta' }));
  await page.fill('[name=correo]', 'b@b.co');
  await page.click('button');
  assert.deepEqual(await sent(), [{ nombre: 'Berta', correo: 'b@b.co', edad: null, mensaje: '', pais: 'mx', acepto: false, plan: 'gratis', g: ['1'] }]);
});

for (const kind of ['con `fields`', 'a mano']) {
  test(`tras ${kind === 'a mano' ? 'un reset, campos a mano' : 'un reset, con `fields`'}: ningún error hasta volver a tocar un campo, con el ratón y con Enter`, async () => {
    await page.evaluate((isNative) =>
      open_({
        data: { lista: [] },
        ...(isNative ? {} : { fields: { nombre: { label: 'Nombre', required: true }, correo: { label: 'Correo', type: 'email', required: true } } }),
        template: ({ fields, lista }) => html`${isNative ? html`<input name="nombre" required><input name="correo" type="email" required>` : [fields.nombre, fields.correo]}
          <button type="submit">Enviar</button><button type="button" @click="limpiar">Limpiar</button><p>${lista.join(',')}</p>`,
        actions: { submit({ data, values, reset }) { data.lista.push(values.nombre); reset(); }, limpiar: ({ reset }) => reset() },
      }), kind === 'a mano');
    const errors = () => page.evaluate(() => [[...document.querySelectorAll('.ux-field-error')].map((e) => e.textContent).join(''), document.querySelectorAll('[aria-invalid]').length]);
    for (const [name, send] of [['Ana', () => page.click('button', { delay: 60 })], ['Berta', () => page.click('button')], ['Carla', () => page.keyboard.press('Enter')]]) {
      await page.click('[name=nombre]');
      await page.keyboard.type(name);
      await page.click('[name=correo]');
      await page.keyboard.type('a@b.co');
      await send();
      await page.waitForFunction((name) => $('p').textContent.endsWith(name), name);
      await page.waitForTimeout(200);
      assert.deepEqual(await errors(), ['', 0], name);
    }
    // Sin haber escrito nada tampoco.
    await page.click('[name=nombre]');
    await page.getByText('Limpiar').click({ delay: 60 });
    await page.waitForTimeout(100);
    assert.deepEqual(await errors(), ['', 0]);
    if (kind === 'a mano') return;
    await page.click('[name=nombre]');
    await page.click('[name=correo]');
    await page.getByText('Este campo es obligatorio.').waitFor();
  });
}

const EDIT = () =>
  open_({
    data: { n: 0 },
    fields: { nombre: { label: 'Nombre', required: true }, plan: { label: 'Plan', type: 'select', options: ['basico', 'pro'] }, activo: { label: 'Activo', type: 'checkbox' }, pago: { label: 'Pago', type: 'radio', options: ['efectivo', 'tarjeta'] }, oculto: {} },
    template: ({ fields, n }) => html`<i>${n}</i>${fields.nombre}${fields.plan}${fields.activo}${fields.pago}
      <input name="correo" type="email" required><textarea name="nota"></textarea><select name="pais"><option value="mx">M</option><option value="es">E</option></select>
      <input type="checkbox" name="acepto"><input type="checkbox" name="extras" value="a"><input type="checkbox" name="extras" value="b"><input type="radio" name="envio" value="casa"><input type="radio" name="envio" value="tienda"><input name="edad" type="number">
      <button type="submit">Enviar</button>`,
    actions: { submit },
  });

test('setValues escribe solo esos campos, de cualquier tipo, y quita sus errores', async () => {
  await page.evaluate(EDIT);
  await page.fill('[name=nota]', 'mía');
  await page.locator('[name=edad]').pressSequentially('1e');
  await page.evaluate(() => c.setErrors({ nombre: 'Ya existe.', correo: 'Ya está.', nota: 'Muy corta.' }));
  await page.evaluate(() => c.setValues({ nombre: 'Ana', plan: 'pro', activo: true, pago: 'tarjeta', correo: 'a@b.co', pais: 'es', acepto: true, extras: ['b'], envio: 'tienda', edad: 30 }));
  assert.equal(await page.getByText('Ya existe.').count(), 0);
  assert.deepEqual([(await problem('correo'))[0], (await problem('nota'))[0]], ['', 'Muy corta.']);
  assert.deepEqual(await page.evaluate(() => [$('[name=nombre]').value, $('[name=correo]').value, $('[name=extras][value=b]').checked]), ['Ana', 'a@b.co', true]);
  await page.evaluate(async () => { c.data.n++; await wait(); });
  await page.click('button[type=submit]');
  const all = { nombre: 'Ana', plan: 'pro', activo: true, pago: 'tarjeta', correo: 'a@b.co', nota: 'mía', pais: 'es', acepto: true, extras: ['b'], envio: 'tienda', edad: 30 };
  assert.deepEqual(await sent(), [all]);
  // Los demás se quedan como estaban, y `reset` sigue vaciando.
  await page.evaluate(() => c.setValues({ correo: 'otro@b.co' }));
  await page.click('button[type=submit]');
  assert.deepEqual((await sent())[1], { ...all, correo: 'otro@b.co' });
  await page.evaluate(() => c.reset());
  assert.deepEqual(await page.evaluate(() => [$('[name=nombre]').value, $('[name=correo]').value, $('[name=acepto]').checked]), ['', '', false]);
  assert.equal(await page.locator('[aria-invalid]').count(), 0);
});

test(UNKNOWN, async () => {
  await page.evaluate(EDIT);
  await page.evaluate(() => c.setValues({ nombre: 'Ana', corro: 'x', oculto: 1 }));
  assert.equal(await page.inputValue('[name=nombre]'), 'Ana');
  const about = warnings.filter((text) => text.includes('setValues'));
  assert.equal(about.length, 1);
  assert.match(about[0], /"corro", "oculto".*¿Quisiste decir "correo"\?/);
  assert.equal(await page.locator('.ux-toast-text').count(), 0);
});

test('si la plantilla cambia su valor, el campo lo toma aunque se hubiera escrito en él; con el foco, no', async () => {
  await page.evaluate(() =>
    open_({
      data: { v: 'uno', si: false, n: 0 },
      template: ({ v, si, n }) => html`<i>${n}</i><input name="a" value="${v}"><textarea name="b">${v}</textarea><input id="libre" value="${v}">
        <select name="s"><option selected="${v === 'uno'}">uno</option><option selected="${v === 'dos'}">dos</option><option>tres</option></select>
        <input type="checkbox" name="k" checked="${si}"><input type="radio" name="r" value="1" checked="${!si}"><input type="radio" name="r" value="2" checked="${si}"><input type="radio" name="r" value="3"><button type="submit">Enviar</button>`,
      actions: { submit },
    }),
  );
  const state = () => page.evaluate(() => [$('[name=a]').value, $('[name=b]').value, $('#libre').value, $('[name=s]').value, $('[name=k]').checked, $('[name=r]:checked').value]);
  const change = (data) => page.evaluate(async (data) => { Object.assign(c.data, data); await wait(); }, data);
  const write = async () => {
    await page.check('[name=k]');
    await page.check('[name=r][value="3"]');
    await page.selectOption('[name=s]', 'tres');
    await page.fill('[name=b]', 'mío');
    await page.fill('#libre', 'mío');
    await page.fill('[name=a]', 'mío');
  };
  await write();
  await page.focus('button');
  await change({ n: 1 });
  assert.deepEqual(await state(), ['mío', 'mío', 'mío', 'tres', true, '3']); // la plantilla dice lo mismo que antes
  await change({ v: 'dos', si: true });
  assert.deepEqual(await state(), ['dos', 'dos', 'dos', 'dos', true, '2']);
  await page.click('button');
  assert.deepEqual(await sent(), [{ a: 'dos', b: 'dos', s: 'dos', k: true, r: '2' }]);
  await write();
  await change({ v: 'uno' });
  assert.deepEqual(await state(), ['mío', 'uno', 'uno', 'uno', true, '3']); // el foco está en `a`
  await page.focus('[name=b]');
  await page.keyboard.type('!');
  await change({ v: 'dos', si: false });
  assert.deepEqual((await state()).slice(0, 3), ['dos', 'uno!', 'dos']);
  assert.deepEqual((await state()).slice(4), [false, '1']);
});

for (const kind of ['con `fields`', 'a mano']) {
  test(`un buscador sin \`name\` junto a un formulario ${kind} no es parte de él`, async () => {
    await page.evaluate((isNative) =>
      open_({
        data: { texto: '', fin: '' },
        ...(isNative ? {} : { fields: { correo: { label: 'Correo', required: true } } }),
        template: ({ fields, texto, fin }) => html`<input type="search" @input="buscar" @change="terminar"><p>${texto}|${fin}</p>${isNative ? html`<input name="correo" required>` : fields.correo}<button type="submit">Enviar</button>`,
        actions: { submit, buscar: ({ data, value }) => { data.texto = value; }, terminar: ({ data, value }) => { data.fin = value; } },
      }), kind === 'a mano');
    await page.click('[type=search]');
    await page.keyboard.type('caf');
    assert.deepEqual(await texts('#viewer p'), ['caf|']);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(100);
    assert.deepEqual(await page.evaluate(() => [document.activeElement.type, document.querySelectorAll('[aria-invalid]').length, $('[name=correo]').validity.customError]), ['search', 0, false]);
    assert.deepEqual(await texts('#viewer p'), ['caf|caf']); // Enter sigue terminando la búsqueda
    await page.fill('[name=correo]', 'a@b.co');
    await page.press('[type=search]', 'Enter');
    assert.deepEqual(await sent(), []);
    await page.press('[name=correo]', 'Enter');
    await page.click('button');
    assert.deepEqual(await sent(), [{ correo: 'a@b.co' }, { correo: 'a@b.co' }]);
    await page.evaluate(() => c.reset());
    assert.deepEqual(await page.evaluate(() => [$('[type=search]').value, $('[name=correo]').value]), ['caf', '']);
  });
}

test('si ningún campo del formulario tiene `name`, Enter lo envía', async () => {
  await page.evaluate(() => open_({ template: '<input id="libre"><button type="submit">Enviar</button>', actions: { submit } }));
  await page.press('#libre', 'Enter');
  assert.deepEqual(await sent(), [{}]);
});

test('dos pantallas seguidas: ni valores, ni errores, ni envíos de la anterior', async () => {
  await contact();
  await page.fill('[name=nombre]', 'Ana');
  await page.click('button');
  await page.evaluate(() => open_({ template: ({ values }) => html`<p>${values.nombre}|${values.correo}</p><input name="nombre"><button type="submit">Enviar</button>`, actions: { submit } }));
  assert.deepEqual(await texts('#viewer p'), ['|']);
  assert.equal(await page.inputValue('[name=nombre]'), '');
  await page.click('button');
  assert.deepEqual(await sent(), [{ nombre: '' }]);
});

test('sin acción `submit`, un <form action> es del navegador y la pantalla no se envuelve', async () => {
  await page.evaluate(() => open_({ template: '<form action="/buscar"><input name="q"></form>' }));
  assert.deepEqual(await page.evaluate(() => [$('form').getAttribute('action'), $('form').noValidate]), ['/buscar', false]);
  await page.evaluate(() => open_({ template: '<input name="q"><button type="button" @click="ver">Ver</button>', actions: { ver: submit } }));
  assert.equal(await page.locator('#viewer form').count(), 0);
  await page.fill('[name=q]', 'hola');
  await page.click('button');
  assert.deepEqual(await sent(), [{ q: 'hola' }]);
});

test('en una ventana de UXDriven.modal', async () => {
  await page.evaluate(() => {
    window.result = UXDriven.modal({ template: '<h2>Nota</h2><input name="nota" required><button type="submit">Guardar</button>', actions: { submit: ({ values, close }) => close(values.nota) } });
  });
  const input = page.locator('dialog [name=nota]');
  await input.waitFor();
  await page.keyboard.press('Enter');
  assert.ok(await input.evaluate((element) => element.validationMessage && element === document.activeElement));
  await page.keyboard.type('Comprar pan');
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => result), 'Comprar pan');
});

test('por pasos: no se avanza con un campo a mano mal, y el navegador dice por qué', async () => {
  await page.evaluate(() =>
    open_({
      template: () => { const { steps, step } = UXDriven; return steps(step('Uno', html`<input name="a" required>`), step('Dos', html`<input name="b" required>`)); },
      actions: { submit },
    }),
  );
  await page.click('text=Siguiente');
  assert.deepEqual(await page.evaluate(() => [document.activeElement.name, $('[name=a]').offsetParent !== null]), ['a', true]);
  await page.keyboard.type('1');
  await page.keyboard.press('Enter');
  await page.fill('[name=b]', '2');
  await page.keyboard.press('Enter');
  assert.deepEqual(await sent(), [{ a: '1', b: '2' }]);
});
