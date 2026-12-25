/**
 * Pruebas e2e de avisos y ventanas: `UXDriven.toast`, `confirm` y `modal`.
 * Unas en la página host sin app y otras en la app de `dist/app`.
 */
const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { browserName, launchBrowser } = require('../scripts/browser');
const { createE2eServer } = require('./server');
const { serveApp } = require('../scripts/lib/http');

const APP = path.resolve(__dirname, '..', 'dist', 'app');
/** Una pantalla que la app no declara: para probar `modal(() => import(...))`. */
const DETAIL = `
  export const title = 'Editar {{ cliente.nombre }}';
  export const data = { cliente: { nombre: '' }, avisos: 0 };
  export const styles = 'p { color: rgb(1, 2, 3); }';
  export const fields = { ciudad: { label: 'Ciudad', required: true } };
  export const template = \`<p class="texto">Avisos: {{ avisos }}</p>{{ fields.ciudad }}
    <button type="submit">Guardar</button> <button type="button" data-dynamic-action="close">Cancelar</button>
    <button type="button" data-dynamic-action="avisar">Avisar</button>
    <button type="button" data-dynamic-action="irse">Irse</button> <a href="/contacto">Ir a contacto</a>\`;
  export const actions = {
    avisar: ({ data }) => { data.avisos++; },
    irse: ({ go }) => go('/contacto'),
    submit: ({ values, close }) => close(values.ciudad),
  };`;

let hostServer, appServer, browser, hostUrl, appUrl, context, page, errors;

const listen = (server) =>
  new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${server.address().port}`)));

before(async () => {
  assert.ok(fs.existsSync(path.join(APP, 'index.html')), 'Falta dist/app: ejecuta `npm run build`.');
  hostServer = createE2eServer();
  appServer = http.createServer((req, res) => {
    if (req.url === '/detalle.js') return res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' }).end(DETAIL);
    serveApp(APP, req, res);
  });
  hostUrl = await listen(hostServer);
  appUrl = await listen(appServer);
  browser = await launchBrowser();
});
after(async () => {
  await browser?.close();
  for (const server of [hostServer, appServer]) await new Promise((resolve) => server?.close(resolve));
});
beforeEach(async () => {
  context = await browser.newContext();
  context.setDefaultTimeout(5000);
  page = await context.newPage();
  errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
});
afterEach(async () => {
  await context.close();
  assert.deepEqual(errors, []);
});

const dialogs = () => page.locator('dialog');
const heading = (name) => page.getByRole('heading', { level: 1, name }).waitFor();
const pathname = () => new URL(page.url()).pathname;
const button = (name) => page.getByRole('button', { name, exact: true });
const focused = () => page.evaluate(() => document.activeElement.textContent.trim() || document.activeElement.tagName);
/** Lo que se ve en el centro de un elemento: comprueba que nada lo tapa. */
const isOnTop = (locator) =>
  locator.evaluate((el) => {
    const box = el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
  });

/** La página host, sin app, con un botón "Abrir" que ejecuta `run` y guarda lo que devuelve. */
async function openHost(run, arg) {
  await page.goto(hostUrl);
  await page.evaluate(
    ([code, value]) => {
      window.result = 'esperando';
      const opener = document.createElement('button');
      opener.textContent = 'Abrir';
      opener.onclick = async () => { window.result = (await new Function('arg', `return (${code})(arg)`)(value)) ?? 'nada'; };
      document.body.append(opener);
    },
    [String(run), arg],
  );
}
/** Una app cuya pantalla abre `/detalle.js` en una ventana. */
async function openApp() {
  const start = () => {
    const clientes = (window.clientes = UXDriven.store({ total: 1 }));
    const boton = (accion) => `<button type="button" data-dynamic-action="${accion}">${accion}</button>`;
    window.results = [];
    window.app = UXDriven.createApp({
      title: 'App',
      stores: { clientes, usuario: UXDriven.store({ nombre: 'Ana' }) },
      routes: {
        '/': {
          title: 'Inicio',
          template: `<h1>Clientes {{ clientes.total }}</h1>${boton('editar')} ${boton('preguntar')}`,
          actions: {
            async editar({ go }) {
              const ciudad = await UXDriven.modal(() => import('/detalle.js'), { data: { cliente: { nombre: 'Ana' } } });
              window.results.push(ciudad);
              if (!ciudad) go('/');
            },
            async preguntar({ go }) {
              window.results.push(await UXDriven.confirm('¿Seguro?'));
              go('/');
            },
          },
        },
        '/contacto': { template: '<h1>Contacto</h1>' },
        '/lenta': () => new Promise((resolve) => setTimeout(resolve, 300, { template: '<h1>Lenta</h1>' })),
        '/otra': () => new Promise((resolve) => setTimeout(resolve, 80, { template: '<h1>Otra</h1>' })), // tarda en descargarse
      },
    });
  };
  await context.route('**/immutable/index-*.js', (route) => route.fulfill({ contentType: 'text/javascript', body: `(${start})()` }));
  await page.goto(appUrl);
  await heading('Clientes 1');
}

test('confirm: con el teclado, Enter acepta, Esc cancela y el foco vuelve al botón', async () => {
  await openHost(() => UXDriven.confirm('¿Seguir <b>ya</b>?', { title: 'Un <i>título</i>', accept: 'Sí', cancel: 'No' }));
  await button('Abrir').focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('alertdialog', { name: 'Un <i>título</i>' });
  await dialog.getByText('¿Seguir <b>ya</b>?').waitFor();
  assert.equal(await dialog.locator('b, i').count(), 0, 'el texto no es HTML');
  assert.equal(await focused(), 'Sí');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.result === true);
  assert.equal(await dialogs().count(), 0);
  assert.equal(await focused(), 'Abrir');

  await page.keyboard.press('Space');
  await dialog.waitFor();
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.result === false);
  assert.equal(await dialogs().count(), 0);
  assert.equal(await focused(), 'Abrir');
});

test('confirm: el foco no sale de la ventana, y si es peligroso empieza en Cancelar', async () => {
  await openHost(() => UXDriven.confirm('¿Borrar todo?', { accept: 'Borrar', danger: true }));
  await button('Abrir').click();
  await page.getByRole('alertdialog', { name: '¿Borrar todo?' }).waitFor();
  assert.equal(await focused(), 'Cancelar');
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press('Tab');
    assert.notEqual(await focused(), 'Abrir');
  }
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.result === false);
});

test('confirm: pulsar fuera cancela, pero no arrastrar desde dentro; cancel: false deja un solo botón', async () => {
  await openHost((options) => UXDriven.confirm('Tu sesión terminó', options), { cancel: false });
  await button('Abrir').click();
  assert.deepEqual(await dialogs().getByRole('button').allTextContents(), ['Aceptar']);
  const box = await page.getByText('Tu sesión terminó').boundingBox();
  await page.mouse.move(box.x + 5, box.y + 5);
  await page.mouse.down();
  await page.mouse.move(5, 5);
  await page.mouse.up();
  assert.equal(await dialogs().count(), 1);
  await page.mouse.click(5, 5);
  await page.waitForFunction(() => window.result === false);
  assert.equal(await dialogs().count(), 0);
});

test('modal sin app: datos, formulario, repintado, resultado, y no se mezcla con la pantalla de debajo', async () => {
  await openHost((detail) => UXDriven.modal(import(`data:text/javascript,${encodeURIComponent(detail)}`), { data: { cliente: { nombre: 'Ana' } } }), DETAIL);
  // La pantalla de debajo usa el mismo id, el mismo campo y las mismas clases.
  await page.evaluate(() => {
    document.getElementById('viewer').screen = { fields: { ciudad: { label: 'Ciudad de debajo' } }, template: '<p class="debajo">Debajo</p>{{ fields.ciudad }}' };
  });
  await page.getByText('Debajo', { exact: true }).waitFor();
  await button('Abrir').click();
  const dialog = page.getByRole('dialog', { name: 'Editar Ana' });
  await dialog.waitFor();
  assert.equal(await dialog.locator('.texto').evaluate((el) => getComputedStyle(el).color), 'rgb(1, 2, 3)');
  assert.notEqual(await page.locator('.debajo').evaluate((el) => getComputedStyle(el).color), 'rgb(1, 2, 3)');

  const city = dialog.getByLabel('Ciudad');
  assert.equal(await city.evaluate((el) => el === document.activeElement), true, 'el foco empieza en el primer campo');
  await page.keyboard.press('Enter'); // vacío: no se envía
  assert.equal(await dialogs().count(), 1);
  await page.keyboard.type('Quito');
  await dialog.getByRole('button', { name: 'Avisar' }).press('Enter');
  await dialog.getByText('Avisos: 1').waitFor();
  assert.equal(await focused(), 'Avisar');
  assert.equal(await city.inputValue(), 'Quito');
  assert.equal(await page.getByLabel('Ciudad de debajo').inputValue(), '');
  await city.press('Enter');
  await page.waitForFunction(() => window.result === 'Quito');
  assert.equal(await dialogs().count(), 0);
  assert.equal(await focused(), 'Abrir');

  // Cada vez que se abre empieza de cero. Un botón `close` la cierra sin escribir nada.
  await button('Abrir').click();
  await dialog.getByText('Avisos: 0').waitFor();
  assert.equal(await city.inputValue(), '');
  await dialog.getByRole('button', { name: 'Cancelar' }).click();
  await page.waitForFunction(() => window.result === 'nada');
});

test('modal: editar con valores iniciales y devolver los cambios, como en docs/dialogs.md', async () => {
  await openHost(() => {
    const cliente = UXDriven.store({ nombre: 'Ana' });
    return UXDriven.modal({
      title: 'Editar a {{ cliente.nombre }}',
      data: { cliente: {} },
      fields: { nombre: { label: 'Nombre', required: true } },
      template: ({ cliente, fields }) => UXDriven.html`${{ ...fields.nombre, value: cliente.nombre }} <button type="submit">Guardar</button>`,
      actions: { submit: ({ values, close }) => close(values) },
    }, { data: { cliente } }).then((values) => `${values.nombre}, antes ${cliente.nombre}`);
  });
  await button('Abrir').click();
  const name = page.getByRole('dialog', { name: 'Editar a Ana' }).getByLabel('Nombre');
  assert.equal(await name.inputValue(), 'Ana');
  await name.fill('Eva');
  await name.press('Enter');
  await page.waitForFunction(() => window.result === 'Eva, antes Ana');
});

test('modal: varias apiladas se cierran de una en una con Esc, y cada foco vuelve a su sitio', async () => {
  await openHost(() =>
    UXDriven.modal({
      title: 'Primera',
      template: '<button type="button" data-dynamic-action="otra">Otra</button>',
      actions: { otra: ({ data }) => UXDriven.modal({ template: '<h2>Segunda</h2>' }).then(() => { data.cerrada = true; }) },
    }),
  );
  await button('Abrir').click();
  await button('Otra').click();
  await page.getByRole('dialog', { name: 'Segunda' }).waitFor();
  assert.equal(await dialogs().count(), 2);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.querySelectorAll('dialog').length === 1);
  assert.equal(await focused(), 'Otra');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.result === 'nada');
  assert.equal(await dialogs().count(), 0);
  assert.equal(await focused(), 'Abrir');
});

test('modal: si el archivo falla se rechaza, no deja restos y se puede abrir otra', async () => {
  await openHost(() => UXDriven.modal(() => Promise.reject(new Error('sin red'))).catch((error) => error.message));
  await button('Abrir').click();
  await page.waitForFunction(() => window.result === 'sin red');
  assert.equal(await dialogs().count(), 0);
  assert.match(await page.evaluate(() => UXDriven.modal('./detalle.js').catch((error) => error.message)), /archivo de pantalla/);
  await page.evaluate(() => { UXDriven.modal({ title: 'Otra', template: 'Hola' }); });
  await page.getByRole('dialog', { name: 'Otra' }).waitFor();
});

test('modal: un doble clic mientras se descarga abre una sola, y load la puede cerrar', async () => {
  await openHost(() => UXDriven.modal(() => new Promise((resolve) => setTimeout(resolve, 100, { title: 'Una', template: 'Hola' }))));
  await button('Abrir').dblclick();
  await page.getByRole('dialog', { name: 'Una' }).waitFor();
  assert.equal(await dialogs().count(), 1);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.querySelectorAll('dialog').length === 0);
  assert.equal(await page.evaluate(() => UXDriven.modal({ template: 'Hola', actions: { load: ({ close }) => close(7) } })), 7);
  assert.equal(await dialogs().count(), 0);
});

test('en una app: el modal ve los stores, y su go cierra la ventana y cambia de pantalla', async () => {
  await openApp();
  await button('editar').click();
  await page.getByRole('dialog', { name: 'Editar Ana' }).waitFor();
  assert.equal(await page.title(), 'Inicio · App', 'la ventana no cambia el título de la pestaña');

  // Se actualiza la pantalla de debajo: el botón es el mismo, y el foco vuelve a él.
  await button('Avisar').focus();
  await page.evaluate(() => { document.querySelector('[data-dynamic-action="editar"]').viejo = true; window.clientes.total = 2; });
  await page.getByRole('heading', { name: 'Clientes 2', includeHidden: true }).waitFor();
  assert.equal(await focused(), 'Avisar');
  await page.getByLabel('Ciudad').fill('Quito');
  await button('Guardar').click();
  await page.waitForFunction(() => window.results.length === 1);
  assert.deepEqual(await page.evaluate(() => window.results), ['Quito']);
  assert.deepEqual(await page.evaluate(() => [document.activeElement.textContent, !!document.activeElement.viejo]), ['editar', true]);

  await button('editar').click();
  await button('Irse').click();
  await heading('Contacto');
  assert.equal(await dialogs().count(), 0);
  assert.equal(pathname(), '/contacto');
});

test('en una app: el modal se actualiza con los stores y al cerrarse deja de observar', async () => {
  await openApp();
  await page.evaluate(() => {
    window.paints = 0;
    UXDriven.modal({
      title: 'Total {{ clientes.total }}',
      template: ({ clientes, usuario, route }) => { window.paints++; return `${usuario.nombre} ve ${clientes.total} en ${route.path}`; },
    });
  });
  await page.getByRole('dialog', { name: 'Total 1' }).getByText('Ana ve 1 en /').waitFor();
  await page.evaluate(() => { window.clientes.total = 5; });
  await page.getByRole('dialog', { name: 'Total 5' }).getByText('Ana ve 5 en /').waitFor();
  await page.getByRole('heading', { level: 2, name: 'Total 5' }).waitFor();
  await dialogs().getByRole('button', { name: 'Cerrar' }).click();
  await page.waitForTimeout(50);
  await page.evaluate(() => { window.clientes.total = 6; });
  await heading('Clientes 6');
  assert.equal(await page.evaluate(() => window.paints), 2);
});

test('en una app: un enlace, el botón Atrás y go cierran las ventanas, y quien las abrió ya no navega', async () => {
  await openApp();
  await page.evaluate(() => window.app.go('/otra'));
  await heading('Otra');
  await page.evaluate(() => window.app.go('/'));
  await heading('Clientes 1');

  await button('editar').click();
  await page.getByRole('link', { name: 'Ir a contacto' }).click();
  await heading('Contacto');
  assert.equal(await dialogs().count(), 0);

  await page.goBack();
  await heading('Clientes 1');
  await button('preguntar').click();
  await page.getByRole('alertdialog').waitFor();
  await page.goBack();
  await heading('Otra');
  await page.waitForFunction(() => window.results.length === 2);
  await page.waitForTimeout(50);
  // Las dos acciones llaman a go('/') al terminar: no deben llevarse al usuario.
  assert.equal(pathname(), '/otra');
  assert.deepEqual(await page.evaluate(() => window.results.map(String)), ['undefined', 'false']);
  assert.equal(await dialogs().count(), 0);
});

test('un doble clic o Enter mantenido abren la ventana, pero no la contestan', async () => {
  await openHost(() => UXDriven.confirm('¿Seguir?'));
  await button('Abrir').dblclick(); // el segundo clic cae fuera de la ventana
  await page.waitForTimeout(50);
  assert.equal(await dialogs().count(), 1);
  assert.equal(await focused(), 'Aceptar');

  // Con el botón que la abre justo debajo del que acepta.
  const box = await button('Aceptar').boundingBox();
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.result === false);
  await button('Abrir').evaluate((el, { x, y }) => { el.style.cssText = `position: fixed; left: ${x}px; top: ${y}px`; }, box);
  await page.mouse.dblclick(box.x + 10, box.y + 10);
  await page.waitForTimeout(50);
  assert.equal(await dialogs().count(), 1);
  await button('Aceptar').click();
  await page.waitForFunction(() => window.result === true);

  await page.evaluate(() => { window.result = 'esperando'; });
  await button('Abrir').focus();
  for (let i = 0; i < 4; i++) await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  assert.equal(await page.evaluate(() => window.result), 'esperando');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.result === true);
});

test('modal: el foco salta los campos ocultos, y sin title la nombra el encabezado aunque llegue después', async () => {
  await openHost(() =>
    UXDriven.modal({
      data: { nombre: '' },
      template: ({ nombre }) => UXDriven.html`<h2>${nombre}</h2><div style="display: none"><input></div><input disabled><input id="visible">`,
      actions: {
        async load({ data }) {
          await new Promise((resolve) => setTimeout(resolve, 80));
          data.nombre = 'Ficha de Ana';
        },
      },
    }),
  );
  await button('Abrir').click();
  await page.getByRole('dialog', { name: 'Ficha de Ana' }).waitFor();
  assert.equal(await page.evaluate(() => document.activeElement.id), 'visible');
});

test('modal: una acción de UXDriven.action con nombre de cierre decide qué devuelve', async () => {
  await openHost(() => {
    UXDriven.action('cancel_order', ({ close }) => close('pedido cancelado'));
    return UXDriven.modal({ title: 'Pedido', template: '<button type="button" data-dynamic-action="cancel_order">Cancelar pedido</button>' });
  });
  await button('Abrir').click();
  await button('Cancelar pedido').click();
  await page.waitForFunction(() => window.result === 'pedido cancelado');
});

test('modal sobre uno del JSON: su botón close cierra solo el de encima', async () => {
  await openHost(() => {
    UXDriven.action('detalle', () => UXDriven.modal({ title: 'Detalle', template: '<button type="button" data-dynamic-action="close">Volver</button>' }));
    const viewer = document.getElementById('viewer');
    viewer.modalSchema = null;
    viewer.modalSchema = [{ id_DocumentHTMLCSS: 'aviso', renderType: 'dynamic', htmlComponent: '<button type="button" data-dynamic-action="detalle">Detalle</button>' }];
  });
  await button('Abrir').click();
  await button('Detalle').click();
  await button('Volver').click();
  await dialogs().waitFor({ state: 'detached' });
  assert.equal(await page.locator('app-modal-frame').count(), 1);
});

test('en una app: cancelar una descarga lenta no impide que la pantalla nueva abra su ventana', async () => {
  await openApp();
  const results = await page.evaluate(async () => {
    let answer = 'esperando';
    UXDriven.modal(() => new Promise((resolve) => setTimeout(resolve, 3000, { template: 'Lento' }))).then((value) => { answer = value; });
    window.app.go('/contacto');
    await new Promise((resolve) => setTimeout(resolve, 100));
    UXDriven.modal({ title: 'Bienvenida', template: 'Hola' });
    return String(answer);
  });
  assert.equal(results, 'undefined');
  await page.getByRole('dialog', { name: 'Bienvenida' }).waitFor();
});

test('en una app: con pantallas que tardan, no queda una ventana de la anterior ni manda quien la abrió', async () => {
  await openApp();
  // Dos navegaciones seguidas: la acción espera a la última, aunque la primera termine antes.
  await button('preguntar').click();
  await page.evaluate(() => {
    window.app.go('/otra');
    window.app.go('/lenta');
  });
  await heading('Lenta');
  await page.waitForTimeout(50);
  assert.equal(pathname(), '/lenta');

  // Mientras se descarga la siguiente todavía se puede usar la actual, y abrir una ventana.
  await page.evaluate(() => {
    window.app.go('/otra');
    UXDriven.confirm('¿Sigues ahí?').then((answer) => window.results.push(answer));
  });
  await page.getByRole('alertdialog').waitFor();
  await heading('Otra');
  await dialogs().waitFor({ state: 'detached' });
  await page.waitForFunction(() => window.results.length === 2);
  assert.deepEqual(await page.evaluate(() => window.results), [false, false]);
});

test('toast: se anuncia según su tipo, no quita el foco, se cierra y no deja restos', async () => {
  await openHost(() => {
    UXDriven.toast('Guardado <b>', { type: 'success', duration: 400 });
    UXDriven.toast('No se pudo', { type: 'error' });
  });
  await button('Abrir').click();
  await page.getByRole('status').getByText('Guardado <b>').waitFor();
  await page.getByRole('alert').getByText('No se pudo').waitFor();
  assert.equal(await focused(), 'Abrir');
  await page.getByText('Guardado <b>').waitFor({ state: 'detached' });
  assert.equal(await page.getByText('No se pudo').count(), 1, 'un error no se va solo');

  // Con el teclado: del aviso se vuelve a donde se estaba.
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Cerrar');
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('.ux-toasts').count(), 0);
  assert.equal(await focused(), 'Abrir');
});

test('toast: con el ratón o el foco encima no se va; su botón ejecuta la acción', async () => {
  await openHost(() => UXDriven.toast('Borrado', { duration: 1200, action: { text: 'Deshacer', run: () => { window.undone = true; } } }));
  await button('Abrir').click();
  const toast = page.locator('.ux-toast');
  await toast.hover();
  await page.waitForTimeout(1600);
  assert.equal(await toast.count(), 1);
  await button('Deshacer').focus();
  await page.mouse.move(1, 1);
  await page.waitForTimeout(1600);
  assert.equal(await toast.count(), 1);
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => window.undone), true);
  assert.equal(await toast.count(), 0);
  assert.equal(await focused(), 'Abrir');

  await button('Abrir').click();
  await toast.hover();
  await page.mouse.move(1, 1);
  await toast.waitFor({ state: 'detached' });
});

/** Toca con el dedo. En Firefox, Playwright no puede: se imitan los eventos que manda el navegador. */
const tap = (locator) =>
  browserName !== 'firefox'
    ? locator.tap()
    : locator.evaluate((element) => {
        const path = [];
        for (let current = element; current; current = current.parentElement) path.push(current);
        const fire = (type, targets = [element]) => targets.forEach((to) => to.dispatchEvent(new PointerEvent(type, { bubbles: targets.length === 1, pointerType: 'touch' })));
        fire('pointerenter', path);
        fire('pointerdown');
        fire('pointerup');
        fire('pointerleave', path);
        element.click();
      });

test('toast: en una pantalla táctil, tocar uno no lo deja para siempre', async () => {
  const phone = await browser.newContext({ hasTouch: true, isMobile: browserName !== 'firefox', viewport: { width: 380, height: 640 } });
  page = await phone.newPage();
  await openHost(() => UXDriven.toast('Guardado', { duration: 500 }));
  await tap(button('Abrir'));
  await tap(page.getByText('Guardado'));
  await page.locator('.ux-toast').waitFor({ state: 'detached', timeout: 3000 });
  await phone.close();
});

test('toast: si se cierra una ventana de la página, su aviso sigue a la vista', async () => {
  await openHost(() => {
    const dialog = document.body.appendChild(document.createElement('dialog'));
    dialog.innerHTML = '<form method="dialog"><button>Listo</button></form>';
    dialog.showModal();
    UXDriven.toast('Guardado', { duration: 0 });
  });
  await button('Abrir').click();
  const toast = page.locator('.ux-toast');
  await toast.waitFor();
  await button('Listo').click();
  await page.waitForTimeout(50);
  assert.equal(await isOnTop(toast), true);
});

test('toast: como mucho tres, y uno repetido sustituye al anterior', async () => {
  await openHost(() => {});
  await page.evaluate(() => ['uno', 'dos', 'dos', 'tres', 'cuatro'].forEach((text) => UXDriven.toast(text)));
  await page.getByText('cuatro').waitFor();
  assert.deepEqual(await page.locator('.ux-toast-text').allTextContents(), ['dos', 'tres', 'cuatro']);
});

test('toast con una ventana abierta: se ve encima, se puede pulsar y sigue ahí al cerrarla', async () => {
  await openHost(() => UXDriven.modal({ title: 'Alta', template: '<div style="height: 3000px">Largo</div>' }));
  await page.evaluate(() => UXDriven.toast('Antes', { duration: 0 }));
  const before = page.locator('.ux-toast', { hasText: 'Antes' });
  await before.waitFor();
  await button('Abrir').click();
  const dialog = page.getByRole('dialog', { name: 'Alta' });
  await dialog.waitFor();
  await page.evaluate(() => UXDriven.toast('Durante', { type: 'error' }));
  const during = page.getByRole('alert').getByText('Durante');
  await during.waitFor();
  assert.equal(await isOnTop(before), true);
  assert.equal(await isOnTop(during), true);

  await before.getByRole('button', { name: 'Cerrar' }).click(); // falla si está inerte
  await before.waitFor({ state: 'detached' });
  assert.equal(await dialogs().count(), 1);
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached' });
  assert.equal(await isOnTop(during), true);
  await page.locator('.ux-toast').getByRole('button', { name: 'Cerrar' }).click();
  assert.equal(await page.locator('.ux-toasts').count(), 0);
});

test('a 380 px nada se sale de la pantalla, y con movimiento reducido no hay animaciones', async (t) => {
  const calm = await launchBrowser({ reducedMotion: true });
  t.after(() => calm.close());
  page = await calm.newPage({ reducedMotion: 'reduce', viewport: { width: 380, height: 640 } });
  page.on('pageerror', (error) => errors.push(error.message));
  const long = 'Unapalabramuylargaquenocabeenunalinea'.repeat(4);
  await openHost((text) => UXDriven.confirm(text, { title: text, accept: 'Entendido, continuar', cancel: 'Volver a la página anterior' }), long);
  await button('Abrir').click();
  await page.evaluate((text) => UXDriven.toast(text, { action: { text: 'Deshacer', run() {} } }), long);
  await page.locator('.ux-toast').waitFor();
  const boxes = await page.locator('dialog, dialog button, .ux-toast').evaluateAll((all) =>
    all.map((el) => [el.getBoundingClientRect().left >= 0 && el.getBoundingClientRect().right <= 380, getComputedStyle(el).animationName]),
  );
  boxes.forEach((box) => assert.deepEqual(box, [true, 'none']));
  assert.equal(await dialogs().evaluate((el) => el.scrollWidth <= el.clientWidth), true);
  // Un ancho propio, como el de docs/dialogs.md, también se queda dentro.
  await page.addStyleTag({ content: '.ux-dialog { width: 900px; }' });
  assert.equal(await dialogs().evaluate((el) => el.getBoundingClientRect().width), 348);
});

test('la plantilla: avisa al agregar, pregunta antes de quitar, y el foco no se pierde', async () => {
  await page.goto(`${appUrl}/producto/1`);
  await button('Agregar al carrito').press('Enter');
  await page.getByRole('status').getByText('Café está en el carrito').waitFor();
  assert.equal(await page.getByRole('status').filter({ hasText: 'Llevas' }).count(), 0, 'no se anuncia dos veces');
  await page.goto(`${appUrl}/producto/2`);
  await button('Agregar al carrito').press('Enter');
  await page.getByRole('link', { name: 'Carrito (2)' }).click();

  await button('Quitar Taza').press('Enter');
  await page.getByRole('alertdialog', { name: '¿Quitar Taza del carrito?' }).waitFor();
  assert.equal(await focused(), 'Cancelar');
  await page.keyboard.press('Enter');
  await dialogs().waitFor({ state: 'detached' });
  assert.equal(await page.evaluate(() => document.activeElement.ariaLabel), 'Quitar Taza');

  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await button('Quitar Taza').waitFor({ state: 'detached' });
  // El botón ya no existe: el foco queda en el que hay en su lugar y, sin ninguno, en la pantalla.
  assert.equal(await page.evaluate(() => document.activeElement.ariaLabel), 'Quitar Café');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await page.getByText('Está vacío').waitFor();
  assert.equal(await page.evaluate(() => document.activeElement.tagName), 'UX-DRIVEN-VIEWER');
});
