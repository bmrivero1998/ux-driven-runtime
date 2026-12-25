/**
 * Pruebas e2e del bundle compilado (dist/elements/ux-driven-viewer.js) en Chromium real.
 * Runner: node:test + la librería `playwright` (sin @playwright/test, sin trazas).
 */
const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { launchBrowser } = require('../scripts/browser');
const { createE2eServer } = require('./server');

const SCHEMAS = path.resolve(__dirname, '..', 'examples', 'schemas');
const schema = (name) => JSON.parse(fs.readFileSync(path.join(SCHEMAS, `${name}.json`), 'utf8'));
const TIMEOUT = 10000;

let server, browser, baseUrl, context, page;

before(async () => {
  assert.ok(fs.existsSync(path.resolve(__dirname, '..', 'dist', 'elements', 'ux-driven-viewer.js')), 'Falta dist/elements/ux-driven-viewer.js: ejecuta `npm run build`.');
  server = createE2eServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  browser = await launchBrowser();
});
after(async () => {
  await browser?.close();
  await new Promise((resolve) => server?.close(resolve));
});
beforeEach(async () => {
  context = await browser.newContext();
  context.setDefaultTimeout(TIMEOUT);
  page = await context.newPage();
});
afterEach(async () => {
  await context.close();
});

/** Abre el host y espera a que el custom element esté definido. */
async function open(query = '') {
  await page.goto(`${baseUrl}/${query}`);
  await page.evaluate(() => customElements.whenDefined('ux-driven-viewer'));
}
/** Asigna `localSchema` y devuelve cuando el widget emitió `ready` por esa carga. */
async function load(sections) {
  const before = await countEvents('ready');
  await page.evaluate((s) => { document.getElementById('viewer').localSchema = s; }, sections);
  await waitEvents('ready', before + 1);
}
const events = (name) => page.evaluate((n) => window.__events.filter((e) => e.name === n), name);
const countEvents = async (name) => (await events(name)).length;
async function waitEvents(name, count) {
  await page.waitForFunction(([n, c]) => window.__events.filter((e) => e.name === n).length >= c, [name, count]);
}
const viewer = () => page.locator('ux-driven-viewer');

test('carga inicial: renderiza el esquema y emite ready', async () => {
  await open();
  assert.equal(await countEvents('ready'), 0);
  await load(schema('landing'));
  await viewer().locator('#hero_title').waitFor();
  assert.equal(await viewer().locator('#hero_title').textContent(), 'Landing de ejemplo');
  assert.equal(await viewer().locator('#footer_year').textContent(), '2026');
  const ready = await events('ready');
  assert.equal(ready.length, 1);
  assert.equal(ready[0].detail, true);
  const updated = await events('contentUpdated');
  assert.equal(updated[0].detail.mode, 'initial');
  assert.deepEqual(await events('errorOccurred'), []);
});

test('carga por api-url desde el servidor', async () => {
  await open('?api=/schemas/landing.json');
  await viewer().locator('#hero_title').waitFor();
  await waitEvents('ready', 1);
  assert.equal(await viewer().locator('#hero_title').textContent(), 'Landing de ejemplo');
});

test('stepper: valida al avanzar, permite volver y envía', async () => {
  await open();
  await load(schema('pasos'));
  const next = viewer().getByRole('button', { name: 'Siguiente' });
  const back = viewer().getByRole('button', { name: 'Atrás' });

  // Paso 1: no avanza con campos vacíos y muestra errores.
  assert.equal(await back.isVisible(), false, 'en el primer paso no hay Atrás');
  const initialSteps = (await events('stepChanged')).length;
  await next.click();
  await viewer().getByText('Escribe tu nombre').waitFor();
  await viewer().getByText('Escribe tu correo').waitFor();
  assert.equal((await events('stepChanged')).length, initialSteps);

  // Correo inválido sigue bloqueando.
  await viewer().locator('#nombre').fill('Ana');
  await viewer().locator('#correo').fill('no-es-correo');
  await next.click();
  await viewer().getByText('Correo inválido').waitFor();
  assert.equal((await events('stepChanged')).length, initialSteps);

  await viewer().locator('#correo').press('ControlOrMeta+a'); // en Firefox, `fill` no borra lo que ya hay en un correo
  await page.keyboard.type('ana@correo.com');
  await next.click();
  await waitEvents('stepChanged', initialSteps + 1);
  let step = (await events('stepChanged')).at(-1).detail;
  assert.equal(step.stepId, 'plan');
  assert.equal(step.index, 1);
  assert.equal(step.total, 3);
  assert.equal(step.direction, 'next');

  // Paso 2: exige plan.
  await next.click();
  await viewer().locator("[data-error-for='plan']").getByText('Elige un plan').waitFor();
  assert.equal((await events('stepChanged')).length, initialSteps + 1);

  // Volver conserva lo escrito.
  await back.click();
  await waitEvents('stepChanged', initialSteps + 2);
  step = (await events('stepChanged')).at(-1).detail;
  assert.equal(step.stepId, 'datos');
  assert.equal(step.direction, 'previous');
  assert.equal(await viewer().locator('#nombre').inputValue(), 'Ana');

  await next.click();
  await waitEvents('stepChanged', initialSteps + 3);
  await viewer().locator('#plan').selectOption('pro');
  await next.click();
  await waitEvents('stepChanged', initialSteps + 4);
  assert.equal((await events('stepChanged')).at(-1).detail.stepId, 'confirmar');

  // Último paso: exige aceptar términos y no envía antes.
  const submit = viewer().getByRole('button', { name: 'Enviar' });
  await submit.click();
  await viewer().getByText('Debes aceptar los términos').waitFor();
  assert.equal((await events('formSubmit')).length, 0);

  await viewer().locator('#acepta').check();
  await submit.click();
  await waitEvents('formSubmit', 1);
  const sent = (await events('formSubmit'))[0].detail;
  assert.deepEqual(sent.registro, { nombre: 'Ana', correo: 'ana@correo.com', plan: 'pro', acepta: true });
});

test('updateSections: dynamic conserva lo escrito, static recarga', async () => {
  await open();
  await load(schema('secciones'));
  const input = viewer().locator('#nombre');
  await input.fill('texto del usuario');

  // Cambio en otra sección dynamic: patched y el input sigue igual.
  await page.evaluate(() => {
    document.getElementById('viewer').updateSections([
      { id_DocumentHTMLCSS: 'novedades', renderType: 'dynamic', htmlComponent: '<div id="nov">Novedad nueva</div>' },
    ]);
  });
  await viewer().locator('#nov').waitFor();
  const patched = (await events('contentUpdated')).at(-1).detail;
  assert.equal(patched.mode, 'patched');
  assert.deepEqual(patched.changedIds, ['novedades']);
  assert.equal(await input.inputValue(), 'texto del usuario');
  assert.equal(await countEvents('ready'), 1, 'dynamic no debe recargar la pantalla');

  // Cambio en una static: reloaded y se pierde lo escrito.
  await page.evaluate(() => {
    document.getElementById('viewer').updateSections([
      { id_DocumentHTMLCSS: 'pie', renderType: 'static', htmlComponent: '<footer id="pie2">Pie nuevo</footer>' },
    ]);
  });
  await viewer().locator('#pie2').waitFor();
  await waitEvents('ready', 2);
  assert.equal((await events('contentUpdated')).at(-1).detail.mode, 'reloaded');
  assert.equal(await viewer().locator('#nombre').inputValue(), '');
});

test('subida de archivos: progreso y resultado correcto', async () => {
  await open();
  await load(schema('archivos'));
  await viewer().locator('#contrato').setInputFiles({
    name: 'contrato.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(300 * 1024, 1),
  });
  await waitEvents('fileUploadChanged', 1);
  await page.waitForFunction(() => window.__events.some((e) => e.name === 'fileUploadChanged' && e.detail.status === 'done'));
  const evs = await events('fileUploadChanged');
  const statuses = evs.map((e) => e.detail.status);
  assert.equal(statuses[0], 'uploading');
  assert.equal(statuses.at(-1), 'done');
  const progress = evs.map((e) => e.detail.progress).filter((p) => typeof p === 'number');
  assert.ok(progress.length > 0 && progress.at(-1) >= progress[0], 'el progreso no retrocede');
  assert.equal(evs.at(-1).detail.controlName, 'contrato');
  assert.equal(evs.at(-1).detail.result.name, 'contrato.pdf');
  assert.equal(await viewer().locator('#avance_contrato').getAttribute('value'), '100');
  assert.match(await viewer().locator('#lista_contrato').textContent(), /contrato\.pdf/);
});

for (const [name, label] of [['fallo.pdf', '500'], ['grande.pdf', '413']]) {
  test(`subida de archivos: ${name} produce error (${label})`, async () => {
    await open();
    await load(schema('archivos'));
    await viewer().locator('#contrato').setInputFiles({
      name, mimeType: 'application/pdf', buffer: Buffer.alloc(1024, 1),
    });
    await page.waitForFunction(() => window.__events.some((e) => e.name === 'fileUploadChanged' && e.detail.status === 'error'));
    const err = (await events('fileUploadChanged')).find((e) => e.detail.status === 'error').detail;
    assert.equal(err.controlName, 'contrato');
    assert.ok(err.error, 'incluye el motivo del error');
    assert.ok(!(await events('fileUploadChanged')).some((e) => e.detail.status === 'done'));
  });
}

test('autocompletado: sugerencias desde sourceUrl', async () => {
  await open();
  const requests = [];
  page.on('request', (r) => { if (r.url().includes('/api/ciudades')) requests.push(r.url()); });
  await load(schema('autocompletado'));
  const input = viewer().locator('#ciudad');
  await input.click();
  await input.pressSequentially('c', { delay: 20 });
  await page.waitForTimeout(500);
  assert.equal(requests.length, 0, 'con menos de minChars no consulta');
  await input.pressSequentially('or', { delay: 20 });
  const options = () => page.evaluate(() => [...document.querySelectorAll('#datalist-ciudad option')].map((o) => o.value));
  await page.waitForFunction(() => document.querySelectorAll('#datalist-ciudad option').length > 0);
  assert.deepEqual(await options(), ['Córdoba', 'Corrientes']);
  assert.ok(requests.some((u) => /[?&]q=cor/.test(u)));

  // Otra búsqueda reemplaza las sugerencias.
  await input.fill('');
  await input.pressSequentially('san', { delay: 20 });
  await page.waitForFunction(() => [...document.querySelectorAll('#datalist-ciudad option')].some((o) => o.value === 'Salta' || o.value === 'San Juan'));
  const second = await options();
  assert.ok(second.includes('San Juan') && !second.includes('Córdoba'));
});

test('error 404: página sin botón Reintentar y errorOccurred', async () => {
  await open('?api=/fixtures/not-found');
  await viewer().getByText('No encontramos este contenido').waitFor();
  assert.equal(await viewer().getByRole('button', { name: 'Reintentar' }).count(), 0);
  assert.match(await viewer().locator('.ux-error').textContent(), /404/);
  await waitEvents('errorOccurred', 1);
  assert.match(String((await events('errorOccurred'))[0].detail), /404/);
});

test('error 503: página con Reintentar que recupera el contenido', async () => {
  const key = `k${Date.now()}${Math.random()}`;
  await open(`?api=${encodeURIComponent(`/fixtures/flaky?fails=2&key=${key}`)}`);
  await viewer().getByText('Servicio no disponible').waitFor();
  assert.match(await viewer().locator('.ux-error').textContent(), /503/);
  const retry = viewer().getByRole('button', { name: 'Reintentar' });

  // Segundo intento: sigue fallando y la página reaparece.
  await retry.click();
  await waitEvents('errorOccurred', 2);
  await viewer().getByText('Servicio no disponible').waitFor();

  // Tercer intento: el servidor ya responde.
  await viewer().getByRole('button', { name: 'Reintentar' }).click();
  await viewer().locator('#ok').waitFor();
  assert.equal(await viewer().locator('#ok').textContent(), 'Contenido recuperado');
  assert.equal(await viewer().locator('.ux-error').count(), 0);
});

test('aislamiento CSS: el host entra, el widget no sale', async () => {
  await open();
  await load([
    {
      id_DocumentHTMLCSS: 'aislada', renderType: 'static',
      htmlComponent: '<h2 id="in-h2">Dentro</h2><p id="in-p">Texto</p><h1 id="in-h1">Titulo</h1>',
      cssComponent: 'p { color: rgb(0, 128, 0); } h2 { font-size: 40px; } body { background: rgb(1, 2, 3); }',
    },
    { id_DocumentHTMLCSS: 'otra', renderType: 'static', htmlComponent: '<p id="other-p">Otra sección</p>' },
  ]);
  await viewer().locator('#in-p').waitFor();
  const style = (sel, prop) => page.evaluate(([s, p]) => getComputedStyle(document.querySelector(s))[p], [sel, prop]);

  // Hacia dentro: la regla del host `h1 { color: red }` aplica (no hay Shadow DOM).
  assert.equal(await style('#in-h1', 'color'), 'rgb(255, 0, 0)');
  // Hacia fuera: el CSS de la sección no toca al host ni a otras secciones.
  assert.equal(await style('#in-p', 'color'), 'rgb(0, 128, 0)');
  assert.equal(await style('#host-probe', 'color'), 'rgb(0, 0, 255)');
  assert.notEqual(await style('#other-p', 'color'), 'rgb(0, 128, 0)');
  assert.notEqual(await style('#host-h1', 'fontSize'), '40px');
  assert.notEqual(await style('body', 'backgroundColor'), 'rgb(1, 2, 3)');
});

test('modal: se abre al asignar modalSchema por primera vez y se cierra', async () => {
  await open();
  await load([{ id_DocumentHTMLCSS: 'fondo', renderType: 'static', htmlComponent: '<p>Fondo</p>' }]);
  const opened = await page.evaluate(() => {
    const el = document.getElementById('viewer');
    el.modalSchema = [{ id_DocumentHTMLCSS: 'aviso', renderType: 'dynamic', components: [{ type: 'text', id: 'aviso', text: 'Hola' }] }];
    // Síncrono: el host puede leer el DOM en la línea siguiente.
    const frame = document.querySelector('app-modal-frame');
    return { text: frame?.querySelector('#aviso')?.textContent, position: frame && getComputedStyle(frame).position };
  });
  assert.deepEqual(opened, { text: 'Hola', position: 'fixed' });
  await page.locator('app-modal-frame .btn-close').click();
  assert.equal(await page.locator('app-modal-frame').count(), 0);
});

test('modal del JSON: con teclado y lector de pantalla', async () => {
  await open();
  await load([{ id_DocumentHTMLCSS: 'fondo', renderType: 'static', components: [{ type: 'button', text: 'Editar', action: 'editar' }] }]);
  await page.evaluate(() => {
    const el = document.getElementById('viewer');
    el.addEventListener('actionTriggered', () => {
      el.modalSchema = [{
        id_DocumentHTMLCSS: 'editar', renderType: 'dynamic', formId: 'f',
        dataBindings: [{ selector: '#modal-title-display', value: 'Editar cliente' }],
        components: [{ type: 'input', name: 'nombre', label: 'Nombre' }, { type: 'radio', name: 'tipo', label: 'Tipo', options: ['a', 'b'] }],
      }];
    });
  });
  const opener = page.getByRole('button', { name: 'Editar' });
  await opener.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Editar cliente' });
  assert.equal(await dialog.getAttribute('aria-modal'), 'true');
  const focused = () => page.evaluate(() => document.activeElement.getAttribute('aria-label') || document.activeElement.name || document.activeElement.tagName);
  assert.equal(await focused(), 'nombre');
  const seen = [];
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press('Tab');
    seen.push(await focused());
  }
  assert.deepEqual(seen, ['editar-tipo', 'Cerrar', 'nombre', 'editar-tipo']);
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Shift+Tab');
  assert.equal(await focused(), 'editar-tipo');

  await page.keyboard.press('Escape');
  assert.equal(await dialog.count(), 0);
  assert.equal(await opener.evaluate((button) => button === document.activeElement), true);

  // Sin campos, el foco va a la ventana: se lee su título.
  await page.evaluate(() => (document.getElementById('viewer').modalSchema = [{ id_DocumentHTMLCSS: 'aviso', renderType: 'dynamic', htmlComponent: '<p>Hola</p>' }]));
  assert.equal(await page.getByRole('dialog').evaluate((one) => one === document.activeElement), true);
});

test('el bundle no toca la página: sin zone.js, y legible aunque el host no declare UTF-8', () => {
  const bundle = fs.readFileSync(path.resolve(__dirname, '..', 'dist', 'elements', 'ux-driven-viewer.js'), 'utf8');
  assert.ok(!bundle.includes('__zone_symbol__'));
  assert.ok(!/[^\x00-\x7f]/.test(bundle), 'El bundle tiene caracteres fuera de ASCII');
});

test('el script de producción no avisa de cómo escribir la plantilla, pero la sanea igual', async () => {
  const results = [];
  for (const name of ['ux-driven-viewer.js', 'ux-driven-viewer.dev.js']) {
    const page = await browser.newPage();
    const warnings = [];
    page.on('console', (message) => message.type() === 'warning' && warnings.push(message.text()));
    await page.setContent('<ux-driven-viewer></ux-driven-viewer>');
    await page.addScriptTag({ path: path.resolve(__dirname, '..', 'dist', 'elements', name) });
    const seen = await page.evaluate(async () => {
      const viewer = document.querySelector('ux-driven-viewer');
      const errors = [];
      viewer.addEventListener('errorOccurred', (event) => errors.push(event.detail));
      viewer.localSchema = [
        { id_DocumentHTMLCSS: 'a', renderType: 'dynamic', htmlComponent: '<b onclick="x()" (click)="x()" v-on:click="x()" :href="x" *ngIf="x" @click="x.y()" @otro="x">uno</b><mi-caja>dos</mi-caja><script>x()<' + '/script>' },
        { id_DocumentHTMLCSS: 'a', renderType: 'dynamic', htmlComponent: 'repetida' },
      ];
      await new Promise((resolve) => setTimeout(resolve, 200));
      let route = '';
      document.body.insertAdjacentHTML('beforeend', '<div id="app"></div>');
      try {
        UXDriven.createApp({ routes: { '/': { screen: { template: 'x' }, requiresAuth: true } } });
      } catch (error) {
        route = error.message;
      }
      return { html: viewer.querySelector('b').parentElement.innerHTML, errors, route };
    });
    results.push({ ...seen, hints: warnings.filter((text) => /^\[(html|UXDriven)\]/.test(text)).length });
    await page.close();
  }
  const [{ hints, ...production }, { hints: devHints, ...dev }] = results;
  assert.deepEqual(production, dev);
  assert.equal(production.html, '<b>uno</b>dos');
  assert.equal(production.errors.length, 1);
  assert.match(production.route, /"requiresAuth" no es una opción/);
  assert.equal(hints, 0);
  assert.ok(devHints >= 7, String(devHints));
});

test('componentes: un formulario completo sin escribir HTML', async () => {
  await open();
  await load(schema('componentes'));
  assert.deepEqual((await events('errorOccurred')).map((e) => e.detail), []);
  const field = (label) => viewer().getByLabel(label, { exact: true });
  const error = (name) => viewer().locator(`[id="registro-${name}-error"]`).textContent();
  const submit = viewer().getByRole('button', { name: 'Crear cuenta' });

  // Vacío: no se envía, y se ven el mensaje propio y el de por defecto.
  await submit.click();
  assert.equal(await error('correo'), 'Escribe tu correo');
  assert.equal(await error('nombre'), 'Este campo es obligatorio.');
  assert.equal(await countEvents('formSubmit'), 0);

  await viewer().getByLabel('Nombre *').fill('Ana');
  await viewer().getByLabel('Correo *').fill('ana@ejemplo.com');
  await viewer().getByLabel('Contraseña *', { exact: true }).fill('12345678');
  await viewer().getByLabel('Repite la contraseña *').fill('otra');
  assert.equal(await error('clave2'), 'Las contraseñas no coinciden');
  await viewer().getByLabel('Repite la contraseña *').fill('12345678');
  await viewer().getByLabel('Acepto las condiciones *').check();

  // Condición: el campo entero (con su etiqueta) aparece y desaparece.
  const company = viewer().getByLabel('Nombre de la empresa *');
  assert.equal(await viewer().getByText('Nombre de la empresa').isVisible(), false);
  await viewer().getByLabel('Tipo de cuenta *').selectOption('empresa');
  await company.waitFor({ state: 'visible' });
  await company.fill('ACME');

  // Enter en un campo envía, como en cualquier formulario.
  await field('Comentario').fill('Hola');
  await company.press('Enter');
  await waitEvents('formSubmit', 1);
  const [{ detail }] = await events('formSubmit');
  assert.ok(JSON.stringify(detail).includes(JSON.stringify({
    nombre: 'Ana', correo: 'ana@ejemplo.com', clave: '12345678', clave2: '12345678',
    tipo: 'empresa', empresa: 'ACME', comentario: 'Hola', acepta: true,
  })), JSON.stringify(detail));

  await viewer().getByRole('button', { name: 'Ya tengo cuenta' }).click();
  await page.waitForFunction(() => window.__events.some((e) => e.name === 'actionTriggered' && e.detail.action === 'ir_a_login'));
});

test('pantalla en JavaScript: componente, campo, validador y acción propios', async () => {
  await open();
  await page.evaluate(async () => {
    document.getElementById('viewer').localSchema = (await import('/screens/tienda.js')).default;
  });
  await waitEvents('ready', 1);
  assert.deepEqual((await events('errorOccurred')).map((e) => e.detail), []);

  // Componente con plantilla, y su CSS aplicado.
  const cards = viewer().locator('article.producto');
  assert.equal(await cards.count(), 3);
  assert.equal(await cards.first().evaluate((el) => getComputedStyle(el).borderTopStyle), 'solid');
  assert.equal(await viewer().locator('.oferta').count(), 1);

  // La acción registrada cambia otra sección sin tocar lo ya escrito.
  const name = viewer().getByLabel('Nombre *');
  await name.fill('Ana');
  await cards.nth(0).getByRole('button', { name: 'Agregar' }).click();
  await viewer().locator('li', { hasText: 'Café' }).waitFor();
  await cards.nth(1).getByRole('button', { name: 'Agregar' }).click();
  await viewer().locator('li', { hasText: 'Taza' }).waitFor();
  assert.deepEqual(await viewer().locator('li').allTextContents(), ['Café', 'Taza']);
  assert.equal(await name.inputValue(), 'Ana');
  assert.equal(await countEvents('actionTriggered'), 2);

  // Validador propio, con su motivo; el campo propio obligatorio también frena el envío.
  const submit = viewer().getByRole('button', { name: 'Pedir' });
  await viewer().getByLabel('Código postal *').fill('12');
  await submit.click();
  assert.equal(await viewer().locator('[id="entrega-cp-error"]').textContent(), 'El código postal tiene 5 dígitos');
  assert.equal(await viewer().locator('[id="entrega-servicio-error"]').textContent(), 'Elige una opción');
  assert.equal(await countEvents('formSubmit'), 0);

  await viewer().getByLabel('Código postal *').fill('06700');
  await viewer().getByRole('radio', { name: '4' }).check();
  await submit.click();
  await waitEvents('formSubmit', 1);
  const [{ detail }] = await events('formSubmit');
  assert.ok(JSON.stringify(detail).includes('{"nombre":"Ana","cp":"06700","servicio":"4"}'), JSON.stringify(detail));
});

test('acciones propias: también en un modal, y un fallo se informa', async () => {
  await open();
  await load([{ id_DocumentHTMLCSS: 's', renderType: 'dynamic', components: [{ type: 'button', text: 'Falla', action: 'fallar' }] }]);
  await page.evaluate(() => {
    window.__calls = [];
    UXDriven.action('fallar', async () => { throw new Error('sin red'); });
    UXDriven.action('guardar-nota', ({ values, params, valid, viewer }) => {
      window.__calls.push({ values, params, valid, isViewer: viewer === document.getElementById('viewer') });
    });
  });
  await viewer().getByRole('button', { name: 'Falla' }).click();
  await waitEvents('errorOccurred', 1);
  assert.equal((await events('errorOccurred'))[0].detail, 'La acción "fallar" falló: sin red');

  await page.evaluate(() => {
    const { section, input, button } = UXDriven;
    document.getElementById('viewer').modalSchema = [
      section('m', input('nota', { value: 'Hola' }), button('Guardar', { action: 'guardar-nota', params: { id: 7 } })),
    ];
  });
  await page.getByRole('button', { name: 'Guardar' }).click();
  await page.waitForFunction(() => window.__calls.length === 1);
  assert.deepEqual(await page.evaluate(() => window.__calls[0]), { values: { nota: 'Hola' }, params: { id: '7' }, valid: true, isViewer: true });
});

test('archivo de pantalla: data, styles, template, fields y actions', async () => {
  await open();
  await page.evaluate(() => document.getElementById('viewer').setAttribute('screen', '/screens/contacto.js'));
  await waitEvents('ready', 1);
  assert.deepEqual((await events('errorOccurred')).map((e) => e.detail), []);
  assert.equal(await viewer().locator('h1').textContent(), 'Contacto');
  assert.equal(await viewer().locator('.contacto').evaluate((el) => getComputedStyle(el).maxWidth), '480px');

  // Cambiar un dato actualiza la pantalla, sin perder lo escrito ni el foco.
  await viewer().getByLabel('Correo *').fill('ana@ejemplo.com');
  const like = viewer().getByRole('button', { name: 'Me gusta' });
  await like.focus();
  await page.keyboard.press('Enter');
  await viewer().getByText('Le gusta a 1').waitFor();
  assert.equal(await like.evaluate((el) => el === document.activeElement), true);
  await page.keyboard.press('Enter');
  await viewer().getByText('Le gusta a 2').waitFor();
  assert.equal(await viewer().getByLabel('Correo *').inputValue(), 'ana@ejemplo.com');

  // Envío: primero falta un campo; después, la acción asíncrona pinta antes y después de esperar.
  const send = viewer().getByRole('button', { name: 'Enviar' });
  await send.click();
  assert.equal(await countEvents('formSubmit'), 0);
  await viewer().getByLabel('Mensaje *').fill('Hola');
  await send.click();
  await viewer().getByText('Enviando').waitFor();
  await viewer().getByText('Gracias, ana@ejemplo.com').waitFor();
  assert.equal(await countEvents('formSubmit'), 1);
});

test('archivo de pantalla: cada visor tiene sus datos, y los errores se informan', async () => {
  await open();
  const result = await page.evaluate(async () => {
    const module = await import('/screens/contacto.js');
    const viewer = document.getElementById('viewer');
    const other = document.createElement('ux-driven-viewer');
    document.body.append(other);
    const wait = () => new Promise((resolve) => setTimeout(resolve, 50));
    viewer.screen = module;
    other.screen = { ...module, data: { ...module.data, titulo: '<b>Otro</b>' } };
    await wait();
    viewer.querySelector('[data-dynamic-action="like"]').click();
    await wait();
    const texts = [viewer, other].map((v) => v.querySelector('.likes').textContent + '|' + v.querySelector('h1').textContent);
    other.remove();
    viewer.screen = { template: '<p>{{ nada }}{{ a + b }}</p>' };
    await wait();
    viewer.screen = {};
    await wait();
    viewer.screen = 'https://otro.example.com/x.js';
    return { texts, moduleLikes: module.data.likes };
  });
  assert.deepEqual(result, { texts: ['Le gusta a 1|Contacto', 'Le gusta a 0|<b>Otro</b>'], moduleLikes: 0 });
  await waitEvents('errorOccurred', 4);
  const details = (await events('errorOccurred')).map((e) => e.detail).join('\n');
  for (const part of ['nada', 'a + b', '"template"', 'otro origen']) assert.ok(details.includes(part), details);
});

test('radio, archivo, pasos y tabla: un formulario completo con el teclado', async () => {
  await open();
  await page.evaluate(() => UXDriven.action('ver_pedido', ({ params }) => { window.pedido = params; }));
  await load(schema('solicitud'));
  const step = (name) => viewer().getByRole('group', { name });
  const next = viewer().getByRole('button', { name: 'Siguiente' });

  // Cada paso valida lo suyo. Enter avanza, no envía.
  await viewer().getByLabel('Nombre *').press('Enter');
  const motivo = viewer().getByRole('radiogroup', { name: 'Motivo' });
  await motivo.getByText('Este campo es obligatorio.').waitFor();
  assert.equal(await motivo.getAttribute('aria-invalid'), 'true');
  assert.equal(await step('Pruebas').isVisible(), false);

  await viewer().getByLabel('Nombre *').fill('Ana');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Space');
  assert.equal(await motivo.getByLabel('Llegó roto').isChecked(), true);
  await page.keyboard.press('ArrowDown');
  assert.equal(await motivo.getByLabel('No es lo que pedí').isChecked(), true);
  await viewer().getByLabel('Nombre *').press('Enter');
  await step('Pruebas').waitFor();
  assert.equal(await step('Pruebas').evaluate((el) => el === document.activeElement), true);
  assert.equal(await viewer().locator('[aria-current="step"]').textContent(), '2 Pruebas');

  // El archivo se sube, y su valor es la parte de la respuesta que se pidió.
  await next.click();
  await viewer().getByText('Adjunta una foto o la factura').waitFor();
  const input = viewer().locator('input[type="file"]');
  const pick = (name) => input.setInputFiles({ name, mimeType: 'image/png', buffer: Buffer.alloc(200 * 1024, 1) });
  await pick('foto.png');
  await viewer().getByRole('progressbar', { name: 'Subiendo Foto o factura' }).waitFor();
  await page.waitForFunction(() => window.__events.some((e) => e.detail?.status === 'done'));
  await viewer().getByRole('progressbar').waitFor({ state: 'hidden' });
  await viewer().getByText('foto.png (200 KB)').waitFor();
  await viewer().getByRole('button', { name: 'Quitar' }).click();
  assert.equal(await viewer().getByText('foto.png').count(), 0);
  await pick('otra.png');
  await page.waitForFunction(() => window.__events.filter((e) => e.detail?.status === 'done').length === 2);

  await next.click();
  await viewer().getByLabel('Saldo en la tienda').check();
  await viewer().getByRole('button', { name: 'Enviar solicitud' }).click();
  await waitEvents('formSubmit', 1);
  const { foto, ...values } = (await events('formSubmit'))[0].detail.solicitud;
  assert.match(foto, /^\/archivos\//);
  assert.deepEqual(values, { nombre: 'Ana', motivo: 'distinto', metodo: 'saldo' });

  // La tabla: formatos y acciones con los datos de su fila.
  const pedidos = viewer().getByRole('table', { name: 'Tus pedidos' });
  await pedidos.getByRole('row', { name: 'Taza 18 nov 2026 Mérida $1,090.50' }).waitFor();
  await pedidos.getByRole('button', { name: 'Ver Taza' }).click();
  assert.deepEqual(await page.evaluate(() => window.pedido), { id: 'b2' });
});

test('tabla en una pantalla estrecha: se desplaza ella, también con el teclado, y no la página', async () => {
  await page.setViewportSize({ width: 380, height: 700 });
  await open();
  await load(schema('solicitud'));
  assert.equal(await viewer().evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  const region = viewer().getByRole('region', { name: 'Tus pedidos' });
  await region.focus();
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction((el) => el.scrollLeft > 0, await region.elementHandle());
});

test('volver a pintar por un cambio de datos conserva el paso, los radios y la subida en curso', async () => {
  await open();
  await page.evaluate(() => {
    const { html, steps, step, store, button } = UXDriven;
    const reloj = (window.reloj = store({ hora: 1 }));
    window.uploads = [];
    document.getElementById('viewer').screen = {
      data: { reloj },
      template: ({ reloj, fields }) => html`
        <p class="hora">Son las ${reloj.hora}</p>
        ${steps(step('Talla', fields.talla, fields.nota), step('Foto', fields.foto), step('Fin', html`<p>Listo</p>`))}
      `,
      fields: {
        talla: { type: 'radio', label: 'Talla', options: ['S', 'M'], required: true },
        nota: { label: 'Nota', required: true },
        foto: {
          type: 'file',
          label: 'Foto',
          required: true,
          upload: (file, { onProgress, signal }) =>
            new Promise((resolve) => window.uploads.push({ name: file.name, signal, onProgress, finish: () => resolve({ clave: file.name }) })),
        },
      },
      actions: { submit: ({ values }) => { window.sent = values; } },
    };
  });
  const tick = async (hora) => {
    await page.evaluate((value) => { window.reloj.hora = value; }, hora);
    await viewer().getByText(`Son las ${hora}`).waitFor();
  };

  // Radios: la opción elegida, el foco y los errores que ya se veían.
  await viewer().getByRole('button', { name: 'Siguiente' }).click();
  await viewer().getByLabel('M', { exact: true }).check();
  assert.equal(await viewer().getByText('Este campo es obligatorio.').count(), 1);
  await tick(2);
  assert.equal(await viewer().getByLabel('M', { exact: true }).isChecked(), true);
  assert.equal(await viewer().getByLabel('M', { exact: true }).evaluate((el) => el === document.activeElement), true);
  assert.equal(await viewer().getByText('Este campo es obligatorio.').count(), 1);
  await viewer().getByLabel('Nota').fill('ok');
  await viewer().getByRole('button', { name: 'Siguiente' }).click();

  // Subida: sigue su curso en la pantalla nueva, y no se vuelve al primer paso.
  await viewer().locator('input[type="file"]').setInputFiles({ name: 'gato.png', mimeType: 'image/png', buffer: Buffer.alloc(2048) });
  await page.waitForFunction(() => window.uploads.length === 1);
  await page.evaluate(() => window.uploads[0].onProgress(30));
  const changes = await countEvents('stepChanged');
  await tick(3);
  await viewer().getByRole('group', { name: 'Foto' }).waitFor();
  assert.equal(await countEvents('stepChanged'), changes);
  assert.equal(await viewer().getByRole('progressbar').getAttribute('value'), '30');
  await viewer().getByText('gato.png (2 KB)').waitFor();
  assert.equal(await viewer().locator('input[type="file"]').evaluate((el) => el.files[0].name), 'gato.png');
  assert.equal(await page.evaluate(() => window.uploads[0].signal.aborted), false);
  await page.evaluate(() => window.uploads[0].finish());
  await viewer().getByRole('progressbar').waitFor({ state: 'hidden' });
  await tick(4);
  await viewer().getByText('gato.png (2 KB)').waitFor();

  await viewer().getByRole('button', { name: 'Siguiente' }).click();
  await viewer().getByRole('button', { name: 'Enviar' }).click();
  await page.waitForFunction(() => window.sent);
  assert.deepEqual(await page.evaluate(() => window.sent), { talla: 'M', nota: 'ok', foto: { clave: 'gato.png' } });
  assert.deepEqual((await events('errorOccurred')).map((e) => e.detail), []);
});

test('volver a pintar mientras el usuario escribe, elige un archivo o usa una tabla desplazada', async () => {
  await page.setViewportSize({ width: 380, height: 700 });
  await open();
  await page.evaluate(() => {
    const { html, table, store } = UXDriven;
    const datos = (window.datos = store({ n: 0, filas: ['Café', 'Taza', 'Plato'].map((nombre, id) => ({ id, nombre, detalle: 'x'.repeat(60) })) }));
    document.getElementById('viewer').screen = {
      data: { datos },
      template: ({ datos, fields }) => html`
        <p>Van ${datos.n}</p>
        ${datos.n < 100 && [fields.nota, fields.foto]}
        ${table({
          columns: [{ key: 'nombre', label: 'Nombre' }, { key: 'detalle', label: 'Detalle' }],
          rows: datos.filas,
          actions: [{ text: 'Quitar', action: 'quitar' }],
        })}
      `,
      fields: {
        nota: { label: 'Nota' },
        foto: { type: 'file', label: 'Foto', upload: (file, { signal }) => new Promise(() => { window.signal = signal; }) },
      },
      actions: { quitar: ({ data, params }) => { data.datos.filas = data.datos.filas.filter(({ id }) => String(id) !== params.id); } },
    };
  });

  await viewer().getByLabel('Nota').click();
  const timer = await page.evaluate(() => setInterval(() => { window.datos.n++; }, 20));
  await page.keyboard.type('hola mundo', { delay: 25 });
  await page.evaluate((id) => clearInterval(id), timer);
  assert.equal(await viewer().getByLabel('Nota').inputValue(), 'hola mundo');

  const picking = page.waitForEvent('filechooser');
  await viewer().locator('input[type="file"]').click();
  const chooser = await picking;
  await page.evaluate(() => { window.datos.n = 90; });
  await viewer().getByText('Van 90').waitFor();
  await chooser.setFiles({ name: 'tarde.png', mimeType: 'image/png', buffer: Buffer.alloc(2048) });
  await viewer().getByText('tarde.png (2 KB)').waitFor();

  await viewer().getByRole('button', { name: 'Quitar Café' }).click();
  await viewer().getByRole('button', { name: 'Quitar Café' }).waitFor({ state: 'detached' });
  assert.equal(await viewer().getByRole('button', { name: 'Quitar Taza' }).evaluate((el) => el === document.activeElement), true);
  assert.ok((await viewer().locator('.ux-table-scroll').evaluate((el) => el.scrollLeft)) > 0);

  // Sin ningún campo ya en la pantalla, la subida se cancela.
  assert.equal(await page.evaluate(() => window.signal.aborted), false);
  await page.evaluate(() => { window.datos.n = 100; });
  await page.waitForFunction(() => window.signal.aborted);
});
