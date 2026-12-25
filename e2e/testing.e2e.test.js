/** Pruebas e2e de `renderScreen` en un navegador real, con las pantallas de la plantilla. */
const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { launchBrowser } = require('../scripts/browser');
const { startPreview } = require('../scripts/lib/preview');
const { ROOT, createProject } = require('./project');

const PAGE = `<!doctype html><html lang="es"><meta charset="utf-8"><title>Pruebas</title><link rel="icon" href="data:,">
<script src="/widget.js"></script>
<script type="importmap">{ "imports": { "testing": "/node_modules/@uxdriven/runtime/testing.mjs" } }</script>
<script type="module">
  Object.assign(window, await import('testing')); // antes que los archivos de la app
  const [contacto, comprar, carrito, entrar, tienda] = await Promise.all(['screens/contacto', 'screens/comprar', 'screens/carrito', 'screens/entrar', 'stores/carrito'].map((name) => import('/app/' + name + '.js')));
  window.app = { contacto, comprar, carrito, entrar, tienda: tienda.carrito };
</script></html>`;
let project, server, browser, page, errors;

before(async () => {
  project = await createProject();
  fs.writeFileSync(path.join(project.folder, 'index.html'), PAGE);
  fs.copyFileSync(path.join(ROOT, 'dist/elements/ux-driven-viewer.js'), path.join(project.folder, 'widget.js'));
  server = await startPreview({ out: project.folder, port: 0 });
  browser = await launchBrowser();
});
after(async () => {
  await browser?.close();
  await server?.close();
  project?.remove();
});
beforeEach(async () => {
  page = await browser.newPage();
  errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(server.url);
  await page.waitForFunction(() => window.app);
});
afterEach(async () => {
  await page.close();
  assert.deepEqual(errors, []);
});

test('formulario: lo inválido no se envía; con todo escrito, sí', async () => {
  const result = await page.evaluate(async () => {
    const pantalla = await renderScreen(app.contacto);
    await pantalla.click('submit');
    const invalid = { visited: [...pantalla.visited], errors: pantalla.errors.length };
    await pantalla.fill({ nombre: 'Ana', correo: 'ana@ejemplo.com', mensaje: 'Hola', adjunto: new File(['a'], 'a.png', { type: 'image/png' }) });
    await pantalla.click('submit');
    const status = pantalla.element.querySelector('[role=status]').textContent;
    await waitFor(() => pantalla.visited.length > 0);
    return { invalid, status, visited: pantalla.visited, text: pantalla.element.textContent };
  });
  assert.deepEqual(result.invalid.visited, []);
  assert.ok(result.invalid.errors > 0);
  assert.equal(result.status, 'Enviando…');
  assert.deepEqual(result.visited, ['/gracias']);
  assert.match(result.text, /a\.png/);
});

test('un store, botones de cada fila, respuestas del usuario, y reset', async () => {
  const result = await page.evaluate(async () => {
    app.tienda.agregar({ id: '1', nombre: 'Café', precio: 120 });
    app.tienda.agregar({ id: '2', nombre: 'Taza', precio: 90 });
    const { confirms } = mockDialogs({ confirm: true });
    const pantalla = await renderScreen(app.carrito, { stores: { carrito: app.tienda } });
    await pantalla.click('quitar', ['2']);
    const text = await waitFor(() => !pantalla.element.textContent.includes('Taza') && pantalla.element.textContent);
    const wrong = await pantalla.click('no-existe').catch((error) => error.message);
    reset();
    return { text, wrong, asked: confirms[0].text, left: document.querySelectorAll('ux-driven-viewer').length, total: app.tienda.total };
  });
  assert.match(result.text, /Total: \$120/);
  assert.equal(result.asked, '¿Quitar Taza del carrito?');
  assert.match(result.wrong, /"no-existe".*Hay: quitar, comprar/);
  assert.deepEqual([result.left, result.total], [0, 0]);
});

test('una pantalla descrita con components', async () => {
  const result = await page.evaluate(async () => {
    const pantalla = await renderScreen({
      data: { nombre: '' },
      components: [{ type: 'text', text: 'Hola {{ nombre }}' }, { type: 'input', name: 'nombre', required: true }, { type: 'button', text: 'Borrar', action: 'borrar' }, { type: 'button', text: 'Enviar' }],
      actions: { submit({ data, values }) { data.nombre = values.nombre; }, borrar({ data }) { data.nombre = 'nadie'; } },
    });
    await pantalla.fill({ nombre: 'Ana' });
    await pantalla.click('submit');
    const text = pantalla.element.querySelector('p').textContent;
    await pantalla.click('borrar');
    return [text, pantalla.element.querySelector('p').textContent, pantalla.errors];
  });
  assert.deepEqual(result, ['Hola Ana', 'Hola nadie', []]);
});

test('radios, un campo que depende de otro y lo que devuelve la ventana', async () => {
  const result = await page.evaluate(async () => {
    const pantalla = await renderScreen(app.comprar, { stores: { carrito: app.tienda } });
    const hidden = await pantalla.fill({ direccion: 'Calle 1' }).catch((error) => error.message);
    await pantalla.fill({ envio: 'A domicilio', direccion: 'Calle 1' });
    const next = [...pantalla.element.querySelectorAll('button')].find((button) => button.textContent.includes('Siguiente'));
    next.click();
    const option = await pantalla.fill({ pago: 'Trueque' }).catch((error) => error.message);
    await pantalla.fill({ pago: 'Efectivo' });
    await pantalla.click('submit');
    return { hidden, option, closedWith: await waitFor(() => pantalla.closedWith.length > 0 && pantalla.closedWith) };
  });
  assert.match(result.hidden, /oculto/);
  assert.match(result.option, /no tiene la opción "Trueque"/);
  assert.deepEqual(result.closedWith, [{ envio: 'A domicilio', direccion: 'Calle 1', pago: 'Efectivo' }]);
});

test('botones escritos en HTML sin `type`, y valores que el campo no admite', async () => {
  const result = await page.evaluate(async () => {
    const actions = { sumar: ({ go }) => go('/sumar'), submit: ({ values, close }) => close(values) };
    const fields = { pais: { type: 'select', label: 'País', options: ['México'] }, fecha: { inputType: 'date', label: 'Fecha' }, nota: { label: 'Nota', value: 'x' } };
    const pantalla = await renderScreen({ fields, actions, template: '{{ fields.pais }}{{ fields.fecha }}{{ fields.nota }}<button data-dynamic-action="restar">-</button><button data-dynamic-action="sumar">+</button><button>Enviar</button>' });
    const wrong = [];
    for (const values of [{ pais: 'Narnia' }, { fecha: '2/1/2024' }]) await pantalla.fill(values).catch((error) => wrong.push(error.message));
    await pantalla.fill({ pais: 'México', fecha: '2024-01-02', nota: null });
    await pantalla.click('sumar');
    await pantalla.click('submit');
    return { wrong, visited: pantalla.visited, closedWith: pantalla.closedWith };
  });
  assert.deepEqual(result.wrong, ['"pais" no admite "Narnia".', '"fecha" no admite "2/1/2024".']);
  assert.deepEqual(result.visited, ['/sumar']);
  assert.deepEqual(result.closedWith, [{ pais: 'México', fecha: '2024-01-02', nota: '' }]);
});

test('click elige entre varios botones por sus argumentos, por sus data-* o por el nombre exacto', async () => {
  const result = await page.evaluate(async () => {
    const seen = [];
    const see = ({ action, params }, ...args) => void seen.push([action, params.id ?? null, ...args]);
    const template = '<i @click="ver(1)">1</i><i @click="ver(2)">2</i><button @click="ver" data-id="3">3</button><button>Enviar</button><button @click="submitOrder">Pedir</button>';
    const pantalla = await renderScreen({ template, actions: { ver: see, submit: see, submitOrder: see } });
    await pantalla.click('ver', [2]);
    await pantalla.click('ver', { id: 3 });
    await pantalla.click('ver');
    await pantalla.click('submitOrder');
    return { seen, wrong: await pantalla.click('ver', [9]).catch((error) => error.message) };
  });
  assert.deepEqual(result.seen, [['ver', null, 2], ['ver', '3'], ['ver', null, 1], ['submitOrder', null]]);
  assert.match(result.wrong, /"ver" \[9\]/);
});

test('varios formularios: fill y click dicen cuál por su @submit', async () => {
  const result = await page.evaluate(async () => {
    const seen = [];
    const save = ({ action, values }, ...args) => void seen.push([action, values, ...args]);
    const { html } = UXDriven;
    const template = () => html`${[1, 2].map((id) => html`<form data-key="${id}" @submit="save(${id})"><input name="title" value="${id}"><button>Guardar</button></form>`)}<form @submit="add"><input name="title" required><button>Agregar</button></form>`;
    const pantalla = await renderScreen({ template, actions: { save, add: save } });
    await pantalla.click('add');
    await pantalla.fill({ title: 'Dos' }, 'save', [2]);
    await pantalla.fill({ title: 'Tres' }, 'add');
    await pantalla.click('save', [2]);
    await pantalla.click('save', { key: 1 });
    await pantalla.click('add');
    return { seen, errors: pantalla.errors.length, wrong: await pantalla.fill({ nada: 1 }, 'add').catch((error) => error.message) };
  });
  assert.deepEqual(result.seen, [['save', { title: 'Dos' }, 2], ['save', { title: '1' }, 1], ['add', { title: 'Tres' }]]);
  assert.equal(result.errors, 1);
  assert.equal(result.wrong, 'El formulario de "add" no tiene el campo "nada".');
});

test('campos escritos a mano, también un grupo de casillas', async () => {
  const closedWith = await page.evaluate(async () => {
    const box = (value) => `<input type="checkbox" name="extras" value="${value}">`;
    const pantalla = await renderScreen({ template: `<input name="nombre" required>${box('a')}${box('b')}${box('c')}<button>Enviar</button>`, actions: { submit: ({ values, close }) => close(values) } });
    await pantalla.fill({ nombre: 'Ana', extras: ['a', 'b'] });
    await pantalla.fill({ extras: ['b', 'c'] });
    await pantalla.click('submit');
    return pantalla.closedWith;
  });
  assert.deepEqual(closedWith, [{ nombre: 'Ana', extras: ['b', 'c'] }]);
});

test('reset cierra las ventanas y los avisos de verdad', async () => {
  const result = await page.evaluate(async () => {
    const count = () => document.querySelectorAll('dialog, .ux-toast').length;
    UXDriven.toast('Listo');
    const answer = UXDriven.confirm('¿Seguro?');
    const open = await waitFor(() => count() === 2 && count());
    reset();
    return { open, answer: await answer, left: count() };
  });
  assert.deepEqual(result, { open: 2, answer: false, left: 0 });
});

test('una pantalla que habla con la API y con la sesión', async () => {
  const result = await page.evaluate(async () => {
    const { requests } = mockHttp({ 'POST /login': ({ body }) => (body.clave === 'demo' ? { token: 't', user: { nombre: 'Eva' } } : Response.json({ message: 'La clave no es esa.' }, { status: 401 })) });
    UXDriven.session.configure({ login: '/login' });
    const pantalla = await renderScreen(app.entrar);
    await pantalla.fill({ clave: 'mal' });
    await pantalla.click('submit');
    const alert = await waitFor(() => pantalla.element.querySelector('#screen-clave-error').textContent);
    await pantalla.fill({ clave: 'demo' });
    await pantalla.click('submit');
    const user = await waitFor(() => UXDriven.session.user?.nombre);
    reset();
    return { alert, user, requests: requests.length, after: UXDriven.session.user };
  });
  assert.deepEqual(result, { alert: 'La clave no es esa.', user: 'Eva', requests: 2, after: null });
});
