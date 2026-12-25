/**
 * Pruebas e2e de las acciones y los formularios de una app: errores del servidor
 * en su campo, vaciar, acciones en marcha, `signal`, `validate` y `onError`.
 * Cada prueba describe su app y responde ella misma a `/api`.
 */
const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { launchBrowser } = require('../scripts/browser');

const WIDGET = path.resolve(__dirname, '..', 'dist/elements/ux-driven-viewer.js');
const PAGE = '<!doctype html><html lang="es"><meta charset="utf-8"><title>Prueba</title><link rel="icon" href="data:,"><script src="/widget.js"></script><div id="app"></div><script type="module" src="/index.js"></script></html>';

let server, url, browser, context, page, errors, logs;
/** La app de la prueba, lo que recibió la API y las respuestas que esperan. */
let source, calls, waiting;

before(async () => {
  assert.ok(fs.existsSync(WIDGET), 'Falta dist/elements: ejecuta `npm run build`.');
  server = http.createServer(async (req, res) => {
    if (req.url === '/widget.js') return res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' }).end(fs.readFileSync(WIDGET));
    if (req.url === '/index.js') return res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' }).end(source);
    if (!req.url.startsWith('/api/')) return res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(PAGE);
    let body = '';
    for await (const chunk of req) body += chunk;
    const call = { route: `${req.method} ${req.url.replace('/api', '')}`, body: body && JSON.parse(body), cancelled: false };
    calls.push(call);
    res.on('close', () => (call.cancelled = !res.writableEnded));
    waiting.push((status, json) => res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(json)));
  });
  url = await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${server.address().port}`)));
  browser = await launchBrowser();
});
after(async () => {
  await browser?.close();
  server?.closeAllConnections();
  await new Promise((resolve) => server?.close(resolve));
});
beforeEach(async () => {
  [calls, waiting, errors, logs] = [[], [], [], []];
  context = await browser.newContext();
  context.setDefaultTimeout(5000);
  page = await context.newPage();
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => logs.push(message.text()));
});
afterEach(async () => {
  await context.close();
  assert.deepEqual(errors, []);
  assert.deepEqual(logs.filter((text) => text.includes('form is not connected')), []);
});

/** Abre una app con esas rutas (código), sin reintentos para no esperar. */
async function open(routes, { config = '', before: setup = '' } = {}) {
  source = `const { createApp, html, http, modal, confirm, store, table, steps, step } = UXDriven;
    window.log = []; window.problems = [];
    document.addEventListener('errorOccurred', (event) => window.problems.push(event.detail), true);
    ${setup}
    window.app = createApp({ http: { baseUrl: '/api', retries: 0 }, ${config} routes: { ${routes} } });`;
  await page.goto(url);
}
const button = (name) => page.getByRole('button', { name, exact: true });
const field = (name) => page.getByRole('textbox', { name });
/** Playwright espera a que un botón con `aria-disabled` se active; el usuario no. */
const insist = (name) => button(name).click({ force: true });
const toast = (text) => page.getByRole('alert').getByText(text);
const read = (name) => page.evaluate((key) => window[key], name);
const go = (path) => page.evaluate((to) => window.app.go(to), path);
const busy = (name) => button(name).evaluate((el) => [el.getAttribute('aria-busy'), el.getAttribute('aria-disabled')].join());
const until = async (check) => {
  for (let i = 0; i < 100; i++) if (await check()) return; else await new Promise((resolve) => setTimeout(resolve, 20));
  assert.fail(`No ocurrió: ${check}`);
};
/** Responde a la petición más antigua que espera. */
async function answer(status, json = null) {
  await until(() => waiting.length);
  waiting.shift()(status, json);
}

// La acción es, literal, la de docs/http.md.
const GASTO = `{
  data: { intentos: 0 },
  fields: { monto: { label: 'Monto', required: true, value: '5' }, nota: { label: 'Nota' } },
  template: ({ fields, intentos }) => html\`<h1>Gasto</h1><p>Intentos: \${intentos}</p>\${fields.nota}\${fields.monto}<button type="submit">Enviar</button>\`,
  actions: {
    async submit({ data, values, setErrors, reset }) {
      data.intentos++;
      try {
        await http.post('/gastos', values);
        reset();
      } catch (error) { if (error.status === 422) return setErrors({ monto: error.data?.detalle }); throw error; }
    },
  },
}`;

test('el error que responde el servidor sale en su campo, con el foco, y no impide volver a enviar', async () => {
  await open(`'/': ${GASTO}`);
  await field('Nota').fill('Taxi');
  await field('Monto').fill('900');
  await button('Enviar').click();
  await answer(422, { detalle: 'Supera el límite de <b>500</b>.' });
  const message = page.getByText('Supera el límite de <b>500</b>.');
  await message.waitFor();
  const monto = field('Monto');
  assert.equal(await monto.evaluate((el) => el === document.activeElement), true);
  assert.equal(await monto.getAttribute('aria-invalid'), 'true');
  assert.equal(await monto.getAttribute('aria-describedby'), await message.getAttribute('id'));
  await page.getByText('Intentos: 1').waitFor();
  assert.equal(await field('Nota').inputValue(), 'Taxi');

  // Sin tocar nada se puede reenviar: decide el servidor.
  await button('Enviar').click();
  await answer(422, { otra: 'cosa' });
  await page.getByText('Valor no válido.').waitFor();
  await monto.fill('90');
  assert.equal(await page.getByText('Valor no válido.').count(), 0);
  assert.equal(await monto.getAttribute('aria-invalid'), null);

  // Al terminar bien, el formulario vuelve a empezar en la misma pantalla.
  await monto.press('Enter');
  await answer(200);
  await until(async () => (await monto.inputValue()) === '5');
  assert.equal(await field('Nota').inputValue(), '');
  assert.equal(await page.locator('.is-invalid').count(), 0);
  assert.deepEqual(calls.map(({ body }) => body.monto), ['900', '900', '90']);
  assert.deepEqual(await read('problems'), []);
});

test('por pasos: va al paso del campo; lo que no está a la vista sale en un aviso', async () => {
  await open(`'/': {
    fields: { correo: { label: 'Correo' }, plan: { label: 'Plan' } },
    template: ({ fields }) => steps({ submitText: 'Terminar' }, step('Cuenta', fields.correo), step('Plan', fields.plan)),
    actions: { submit: ({ values, setErrors, reset }) => values.plan === 'x' ? reset() : setErrors({ plan: 'No existe.', correo: ['Ya está', 'registrado.'], cupon: 'El cupón caducó.' }) },
  }`);
  await field('Correo').fill('ana');
  await button('Siguiente').click();
  await field('Plan').fill('oro');
  await button('Terminar').click();
  await page.getByText('Ya está registrado.').waitFor();
  assert.equal(await field('Correo').evaluate((el) => el === document.activeElement), true);
  await toast('El cupón caducó.').waitFor();
  assert.ok(logs.some((text) => text.includes('"cupon"')), logs.join('\n'));

  await button('Siguiente').click();
  await page.getByText('No existe.').waitFor();
  await field('Plan').fill('x');
  await button('Terminar').click();
  await field('Correo').waitFor();
  assert.deepEqual([await field('Correo').inputValue(), await page.locator('.is-invalid').count()], ['', 0]);
});

test('mientras se envía no se repite, y el botón lo muestra sin cambiar de tamaño ni perder el foco', async () => {
  await open(`'/': ${GASTO}`);
  const send = button('Enviar');
  const size = await send.boundingBox();
  await send.click();
  await page.getByText('Intentos: 1').waitFor(); // se volvió a pintar
  await insist('Enviar');
  await field('Monto').press('Enter');
  await send.focus();
  assert.equal(await busy('Enviar'), 'true,true');
  assert.equal(await send.evaluate((el) => getComputedStyle(el).opacity), '0.6');
  assert.equal(await send.evaluate((el) => el === document.activeElement), true);
  const now = await send.boundingBox();
  assert.deepEqual([now.width, now.height], [size.width, size.height]);
  await answer(500, { message: 'interno' });
  await toast('El servidor no está disponible. Inténtalo más tarde.').waitFor();
  await until(async () => (await busy('Enviar')) === ',');
  assert.equal(calls.length, 1);
  await send.click();
  await until(() => calls.length === 2);
});

test('el servidor manda: borrar filas a la vez, y pedir los datos otra vez si hay un conflicto', async () => {
  // Es el ejemplo de docs/http.md.
  await open(`'/': {
    data: { productos: [] },
    template: ({ productos }) => html\`<h1>Productos</h1>\${productos.map((p) => html\`<p>\${p.nombre} <button type="button" data-dynamic-action="borrar" data-id="\${p.id}">Borrar \${p.nombre}</button></p>\`)}\`,
    actions: {
      async load({ data, signal }) { data.productos = await http.get('/productos', { signal }); },
      async borrar({ data, params, signal }) {
        try {
          await http.delete('/productos/' + params.id);
          data.productos = data.productos.filter((producto) => producto.id !== params.id);
        } catch (error) {
          if (error.status !== 409) throw error;
          UXDriven.toast('Otra persona lo cambió. Estos son los datos de ahora.');
          data.productos = await http.get('/productos', { signal });
        }
      },
    },
  }`);
  await answer(200, [{ id: '1', nombre: 'Café' }, { id: '2', nombre: 'Taza' }, { id: '3', nombre: 'Té' }]);
  await button('Borrar Café').click();
  await insist('Borrar Café');
  await button('Borrar Taza').click();
  await until(() => calls.length === 3);
  assert.deepEqual(calls.map(({ route }) => route), ['GET /productos', 'DELETE /productos/1', 'DELETE /productos/2']);
  assert.deepEqual([await busy('Borrar Café'), await busy('Borrar Taza'), await busy('Borrar Té')], ['true,true', 'true,true', ',']);
  await answer(200);
  await button('Borrar Café').waitFor({ state: 'detached' });
  assert.equal(await busy('Borrar Taza'), 'true,true', 'sigue en marcha tras volver a pintar');
  await answer(409);
  await answer(200, [{ id: '2', nombre: 'Taza grande' }]);
  await button('Borrar Taza grande').waitFor();
  await page.getByText('Otra persona lo cambió').waitFor();
  await until(async () => (await busy('Borrar Taza grande')) === ',');
  assert.equal(await button('Borrar Té').count(), 0);
});

test('@click en un botón y en una fila, con los atributos escritos de cualquier forma', async () => {
  await open(`'/': {
    data: { productos: [{ id: 1, nombre: 'Café de olla' }, { id: 2, nombre: '"><img src=x onerror=window.hacked=1>' }], elegido: null },
    template: ({ productos, elegido }) => html\`<h1>Productos</h1>
      <ul>\${productos.map((p) => html\`<li @click="elegir" data-id=\${p.id} title=\${p.nombre}>\${p.nombre} <button type="button" @click="borrar" data-id=\${p.id}>Borrar \${p.id}</button></li>\`)}</ul>
      <button type="button" @click="limpiar" disabled="\${elegido === null}" aria-pressed="\${elegido !== null}">Limpiar</button>
      <a href="#" @click="limpiar">Quitar elección</a><p>Elegido: \${elegido ?? 'ninguno'}</p>\`,
    actions: {
      elegir: ({ data, params }) => { data.elegido = params.id; },
      borrar: ({ data, params }) => { data.productos = data.productos.filter((p) => String(p.id) !== params.id); },
      limpiar: ({ data }) => { data.elegido = null; },
    },
  }`);
  const clear = button('Limpiar');
  assert.deepEqual([await clear.isDisabled(), await clear.getAttribute('aria-pressed')], [true, 'false']);
  assert.deepEqual(await page.locator('li').evaluateAll((rows) => rows.map((row) => row.title)), ['Café de olla', '"><img src=x onerror=window.hacked=1>']);

  await page.locator('li').first().click({ position: { x: 5, y: 5 } });
  await page.getByText('Elegido: 1').waitFor();
  assert.deepEqual([await clear.isDisabled(), await clear.getAttribute('aria-pressed')], [false, 'true']);
  await button('Borrar 2').click(); // la acción es la del botón, no la de su fila
  await until(async () => (await page.locator('li').count()) === 1);
  await page.getByText('Elegido: 1').waitFor();
  await page.getByRole('link', { name: 'Quitar elección' }).click();
  await page.getByText('Elegido: ninguno').waitFor();
  assert.equal(new URL(page.url()).hash, '');
  assert.equal(await page.evaluate(() => window.hacked), undefined);
  assert.deepEqual(logs.filter((text) => text.startsWith('[')), []);
});

test('@click con argumentos, un buscador con @input y una casilla con @change', async () => {
  await open(`'/': {
    data: { filas: [{ id: 1, nombre: 'Café' }, { id: 2, nombre: "O'Té" }, { id: 'x"), borrar(1', nombre: '</button>' }], texto: '', solo: false, visto: '' },
    template: ({ filas, texto, solo, visto }) => html\`<h1>Lista</h1>
      <input type="search" aria-label="Buscar" @input="buscar"><label><input type="checkbox" checked="\${solo}" @change="filtrar"> Solo</label>
      <ul>\${filas.filter((f) => f.nombre.includes(texto)).map((f) => html\`<li>\${f.nombre} <button type="button" @click="borrar(\${f.id}, 'fila')">Borrar</button></li>\`)}</ul>
      <button type="button" @click="cancelOrder(\${null}, true)">Cancelar</button><output>\${visto}</output>\`,
    actions: {
      borrar: ({ data }, id, de) => { data.filas = data.filas.filter((f) => f.id !== id); data.visto = typeof id + ' ' + de; },
      buscar: ({ data, value }) => { data.texto = value; },
      filtrar: ({ data, value }) => { data.solo = value; data.visto = String(value); },
      cancelOrder: ({ data }, ...args) => { data.visto = JSON.stringify(args); },
    },
  }`);
  const rows = page.locator('li');
  const seen = (text) => page.locator('output').getByText(text, { exact: true }).waitFor();
  const search = page.getByRole('searchbox');
  await search.pressSequentially("O'T");
  await until(async () => (await rows.count()) === 1);
  assert.deepEqual([await search.inputValue(), await search.evaluate((field) => field === document.activeElement)], ["O'T", true]);
  await search.fill('');
  await until(async () => (await rows.count()) === 3);

  await rows.nth(2).getByRole('button').click(); // su id parece otra llamada
  await seen('string fila');
  await rows.nth(1).getByRole('button').click();
  await seen('number fila');
  assert.deepEqual([await rows.count(), await rows.first().textContent()], [1, 'Café Borrar']);
  await page.getByRole('checkbox').check();
  await seen('true');
  assert.equal(await page.getByRole('checkbox').isChecked(), true);
  await button('Cancelar').click();
  await seen('[null,true]');
  assert.deepEqual(logs.filter((text) => text.startsWith('[')), []);
});

test('una acción síncrona cuenta todas las veces, y una que espera a una ventana queda libre al cerrarla', async () => {
  await open(`'/': {
    data: { n: 0 },
    template: '<p>Van {{ n }}</p><button type="button" data-dynamic-action="sumar">Sumar</button> <button type="button" data-dynamic-action="preguntar">Preguntar</button>',
    actions: {
      sumar: ({ data }) => { data.n++; },
      preguntar: async () => { window.log.push(await confirm('¿Seguro?')); },
    },
  }`);
  await button('Sumar').dblclick();
  await page.getByText('Van 2').waitFor();
  await button('Preguntar').click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Cancelar' }).click();
  await page.getByRole('alertdialog').waitFor({ state: 'detached' });
  await until(async () => (await busy('Preguntar')) === ',');
  assert.equal(await button('Preguntar').evaluate((el) => el === document.activeElement), true);
  await button('Preguntar').click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Aceptar' }).click();
  await until(async () => (await read('log')).length === 2);
  assert.deepEqual(await read('log'), [false, true]);
});

test('con su ventana abierta, el botón de una acción no se ve ocupado; si sigue al cerrarla, sí', async () => {
  await open(`'/': {
    template: '<h1>Inicio</h1><button type="button" data-dynamic-action="ver">Ver</button> <button type="button" data-dynamic-action="borrar">Borrar</button> <button type="button" data-dynamic-action="otra">Otra</button>',
    actions: {
      ver: () => { window.log.push('ver'); return modal({
        template: '<p>Detalle</p><button type="button" data-dynamic-action="quitar">Quitar</button>',
        actions: { quitar: async ({ close }) => { if (await confirm('¿Quitar?')) { await http.delete('/quitar'); close(); } } },
      }); },
      borrar: async () => { await http.get('/antes'); if (await confirm('¿Borrar?')) await http.delete('/uno'); },
      otra: () => http.get('/otra'),
    },
  }`);
  const answerWindow = (name) => page.getByRole('alertdialog').getByRole('button', { name }).click();
  const state = (name) => page.locator('button', { hasText: name }).first().evaluate((el) => [el.getAttribute('aria-busy'), el.getAttribute('aria-disabled')].join());

  await button('Ver').click();
  await page.getByText('Detalle').waitFor();
  assert.equal(await state('Ver'), ',');
  await page.evaluate(() => [...document.querySelectorAll('#app button')][0].click());
  assert.deepEqual(await read('log'), ['ver'], 'sigue sin repetirse');
  // Una ventana abierta desde otra: cada botón, el suyo.
  await button('Quitar').click();
  await page.getByText('¿Quitar?').waitFor();
  assert.deepEqual([await state('Ver'), await state('Quitar')], [',', ',']);
  await answerWindow('Aceptar');
  await until(() => waiting.length);
  assert.deepEqual([await state('Ver'), await state('Quitar')], [',', 'true,true']);
  await answer(200);
  await page.getByText('Detalle').waitFor({ state: 'detached' });
  await until(async () => (await state('Ver')) === ',');

  // Antes de la ventana y después de cerrarla, trabaja.
  await button('Borrar').click();
  await until(() => waiting.length);
  assert.equal(await state('Borrar'), 'true,true');
  await answer(200);
  await page.getByText('¿Borrar?').waitFor();
  assert.equal(await state('Borrar'), ',');
  await answerWindow('Aceptar');
  await until(() => waiting.length);
  assert.equal(await state('Borrar'), 'true,true');
  await answer(200);
  await until(async () => (await state('Borrar')) === ',');

  // Lo que ya estaba en marcha no abrió la ventana: sigue ocupado.
  await button('Otra').click();
  await until(() => waiting.length);
  await button('Ver').click();
  await page.getByText('Detalle').waitFor();
  assert.deepEqual([await state('Ver'), await state('Otra')], [',', 'true,true']);
  await answer(200);
});

test('`signal`: salir de la pantalla o cerrar la ventana cancela la petición, sin avisar de un error', async () => {
  const lenta = "{ template: '<h1>Lenta</h1>', actions: { load: ({ signal }) => http.get('/lento', { signal }) } }";
  await open(`
    '/': { template: '<h1>Inicio</h1><button type="button" data-dynamic-action="abrir">Abrir</button>', actions: { abrir: () => modal(${lenta}) } },
    '/lenta': ${lenta}`);
  await go('/lenta');
  await until(() => calls.length === 1);
  await go('/');
  await until(() => calls[0].cancelled);
  await button('Abrir').click();
  await until(() => calls.length === 2);
  await page.getByRole('dialog').waitFor();
  await page.keyboard.press('Escape');
  await until(() => calls[1].cancelled);
  await button('Abrir').waitFor();
  assert.deepEqual([await read('problems'), await page.getByRole('alert').getByText(/./).count()], [[], 0]);
});

test('una acción que falla avisa al usuario, sin contarle el detalle; también `load`', async () => {
  await open(`
    '/': { template: '<h1>Inicio</h1><button type="button" data-dynamic-action="romper">Romper</button>', actions: { romper: async () => { null.detalle; } } },
    '/pedidos': { template: '<h1>Pedidos</h1>', actions: { load: () => http.get('/pedidos') } }`);
  await button('Romper').click();
  await toast('Algo salió mal. Inténtalo de nuevo.').waitFor();
  assert.match((await read('problems'))[0], /^La acción "romper" falló: .*detalle/);
  await go('/pedidos');
  await answer(404, { message: 'No hay pedidos.' });
  await toast('No hay pedidos.').waitFor();
});

test('el aviso de un fallo se cierra solo cuando la misma acción termina bien', async () => {
  await open(`'/': {
    template: '<button type="button" data-dynamic-action="guardar">Guardar</button> <button type="button" data-dynamic-action="otra">Otra</button>',
    actions: { guardar: () => http.post('/guardar', {}), otra: async () => {} },
  }`);
  await button('Guardar').click();
  await answer(500);
  await toast('El servidor no está disponible. Inténtalo más tarde.').waitFor();
  await button('Otra').click();
  await until(async () => (await busy('Otra')) === ',');
  assert.equal(await page.locator('.ux-toast').count(), 1);
  await button('Guardar').click();
  await answer(200);
  await page.locator('.ux-toast').waitFor({ state: 'detached' });
});

test('`onError` sustituye ese aviso, y `false` lo quita; el visor sin `createApp` tampoco avisa', async () => {
  const romper = `{ template: '<h1>Inicio</h1><button type="button" data-dynamic-action="romper" data-id="7">Romper</button>', actions: { romper() { throw new Error('x'); } } }`;
  await open(`'/': ${romper}`, { config: "onError: (error, { action, params, go }) => { window.log.push([error.message, action, params.id]); go('/ayuda'); }," });
  await button('Romper').click();
  await until(async () => (await read('log')).length);
  assert.deepEqual(await read('log'), [['x', 'romper', '7']]);
  assert.equal(new URL(page.url()).pathname, '/ayuda');

  const silent = async () => {
    await button('Romper').click();
    await until(async () => (await read('problems')).length === 1);
    await new Promise((resolve) => setTimeout(resolve, 200));
    assert.equal(await page.locator('.ux-toast').count(), 0);
  };
  await open(`'/': ${romper}`, { config: 'onError: false,' });
  await silent();
  source = `window.problems = []; const viewer = document.createElement('ux-driven-viewer'); viewer.screen = ${romper};
    viewer.addEventListener('errorOccurred', (event) => window.problems.push(event.detail)); document.body.append(viewer);`;
  await page.goto(url);
  await silent();
});

test('`validate`: una regla entre campos y datos, que se ve al tocar el campo y se repasa si cambian los datos', async () => {
  await open(
    `'/': {
      data: { presupuesto: 100 },
      fields: { monto: { label: 'Monto', required: true }, fin: { label: 'Fin' }, inicio: { label: 'Inicio' } },
      template: ({ fields }) => html\`\${fields.monto}\${fields.inicio}\${fields.fin}<button type="submit">Enviar</button><button type="button" data-dynamic-action="ampliar">Ampliar</button>\`,
      validate: ({ values, data, cuenta }) => ({
        monto: Number(values.monto) > data.presupuesto + cuenta.extra && 'Supera tu presupuesto',
        fin: values.fin < values.inicio && 'Va antes del inicio',
      }),
      actions: { submit: ({ values }) => window.log.push(values.monto), ampliar: ({ data }) => { data.presupuesto = 200; cuenta.extra = 50; } },
    }`,
    { before: 'const cuenta = store({ extra: 0 });', config: 'stores: { cuenta },' },
  );
  await field('Inicio').fill('5');
  assert.equal(await page.getByText('Va antes del inicio').count(), 0, 'no antes de tocar el campo');
  await field('Monto').fill('240');
  const message = page.getByText('Supera tu presupuesto');
  await message.waitFor();
  assert.equal(await field('Monto').getAttribute('aria-describedby'), await message.getAttribute('id'));
  await button('Enviar').click();
  await page.getByText('Va antes del inicio').waitFor();
  assert.deepEqual(await read('log'), []);
  await field('Inicio').fill('');
  await until(async () => (await page.getByText('Va antes del inicio').count()) === 0); // cambia con el otro campo
  await button('Ampliar').click();
  await until(async () => (await message.count()) === 0);
  await button('Enviar').click();
  await until(async () => (await read('log')).length === 1);
  assert.deepEqual(await read('log'), ['240']);
});

test('`validate`: el ejemplo de docs/javascript.md, con un campo opcional vacío, y un error que no es de un campo', async () => {
  await open(`'/': {
    data: { presupuesto: 100 },
    fields: { monto: { label: 'Monto', inputType: 'number' }, inicio: { label: 'Inicio', inputType: 'date' }, fin: { label: 'Fin', inputType: 'date' } },
    template: ({ fields }) => html\`\${fields.monto}\${fields.inicio}\${fields.fin}<button type="submit">Enviar</button>\`,
    validate: ({ values, data }) => ({
      monto: values.monto > data.presupuesto && 'Supera tu presupuesto',
      fin: values.fin && values.fin < values.inicio && 'Va antes del inicio',
      total: !values.monto && 'Escribe un monto',
    }),
    actions: { submit: ({ values }) => window.log.push(values.monto) },
  }`);
  await page.getByLabel('Inicio').fill('2030-05-02');
  await button('Enviar').click();
  await toast('Escribe un monto').waitFor();
  await page.getByLabel('Monto').fill('90');
  await button('Enviar').click(); // sin fecha de fin
  await until(async () => (await read('log')).length === 1);
  await page.getByLabel('Fin').fill('2030-05-01');
  await page.getByLabel('Monto').fill('101');
  await button('Enviar').click();
  await page.getByText('Va antes del inicio').waitFor();
  await page.getByText('Supera tu presupuesto').waitFor();
  assert.deepEqual(await read('log'), [90]);
});

test('volver a pintar, navegar o cerrar una ventana al enviar no deja avisos del navegador', async () => {
  // Lo comprueba `afterEach`: "Form submission canceled because the form is not connected".
  const formulario = (submit) => `{ data: { n: 0 }, fields: { a: { label: 'Dato' } }, template: ({ fields, n }) => html\`<h1>\${n}</h1>\${fields.a}<button data-dynamic-action="submit_form">Enviar</button><button data-dynamic-action="ir">Ir</button>\`, actions: { submit: ${submit}, ir: ${submit} } }`;
  await open(`'/': ${formulario('({ data, go }) => { data.n++; go("/dos"); }')}, '/dos': { template: '<h1>Dos</h1><button type="button" data-dynamic-action="abrir">Abrir</button>', actions: { abrir: async () => window.log.push(await modal(${formulario('({ close }) => close("hecho")')})) } }`);
  const second = page.getByRole('heading', { name: 'Dos' });
  for (const run of [() => button('Enviar').click(), () => button('Ir').click(), () => field('Dato').press('Enter')]) {
    await run();
    await second.waitFor();
    await button('Abrir').click();
    await page.getByRole('dialog').waitFor();
    await run();
    await page.getByRole('dialog').waitFor({ state: 'detached' });
    await go('/');
    await field('Dato').waitFor();
  }
  assert.deepEqual(await read('log'), ['hecho', 'hecho', 'hecho']);
});

/** Una barra que se vuelve blanca y un botón para volver arriba. */
const BARRA = `{
  data: { bajando: false, lejos: false },
  styles: '.barra { position: sticky; top: 0; } .barra.blanca { background: white; } .arriba { position: fixed; bottom: 0; }',
  template: ({ bajando, lejos }) => html\`<header class="barra \${bajando && 'blanca'}">Barra</header><main style="height: 4000px"><a href="/dos">Dos</a></main>\${lejos && html\`<button type="button" class="arriba" @click="subir">Volver arriba</button>\`}\`,
  actions: {
    scroll({ data }, y) { window.log.push(y); data.bajando = y > 50; data.lejos = y > 400; },
    subir: () => window.scrollTo({ top: 0 }),
  },
}`;
const scrollTo = (top) => page.evaluate((y) => window.scrollTo(0, y), top);

test('`scroll`: la barra cambia al bajar y ya está bien al recargar a media página; al salir se deja de escuchar', async () => {
  await open(`'/': ${BARRA}, '/dos': { template: '<h1>Dos</h1><p style="height: 4000px"></p>' }`);
  const bar = page.locator('header');
  await until(async () => (await read('log')).length === 1);
  assert.deepEqual([await read('log'), await bar.getAttribute('class')], [[0], 'barra']);
  await scrollTo(900);
  await button('Volver arriba').waitFor();
  assert.match(await bar.getAttribute('class'), /blanca/);
  assert.equal(await bar.evaluate((el) => el.getBoundingClientRect().top), 0);

  await page.waitForFunction(() => history.state?.scroll === 900);
  await page.reload();
  await button('Volver arriba').waitFor();
  assert.equal(await page.evaluate(() => window.scrollY), 900);
  assert.equal((await read('log')).at(-1), 900);

  await button('Volver arriba').click();
  await button('Volver arriba').waitFor({ state: 'detached' });
  assert.equal(await bar.getAttribute('class'), 'barra');
  await go('/dos');
  await page.getByRole('heading', { name: 'Dos' }).waitFor();
  await page.waitForFunction(() => history.state?.scroll === 0); // la app ya la colocó arriba
  const before = (await read('log')).length;
  await scrollTo(700);
  await page.waitForFunction(() => history.state?.scroll === 700);
  assert.equal((await read('log')).length, before);
  assert.deepEqual(await read('problems'), []);
});

test('`scroll` en visores sueltos: cada uno el suyo, y en una ventana no', async () => {
  await open(`'/': { template: '<h1>Inicio</h1>' }`, { before: `window.barra = ${BARRA};` });
  await page.evaluate(async () => {
    document.querySelector('#app').remove();
    for (const id of ['uno', 'dos']) {
      const viewer = Object.assign(document.createElement('ux-driven-viewer'), { id, showBackToTop: false });
      viewer.screen = { ...window.barra };
      document.body.append(viewer);
    }
    void UXDriven.modal({ template: '<p>Dentro</p>', actions: { scroll: () => window.log.push('ventana') } });
  });
  await page.getByText('Dentro').waitFor();
  await scrollTo(600);
  for (const id of ['uno', 'dos']) await page.locator(`#${id} .blanca`).waitFor();
  assert.deepEqual((await read('log')).filter((y) => y !== 0), [600, 600]);
  assert.equal(await page.getByText('Volver arriba').count(), 2);
});
