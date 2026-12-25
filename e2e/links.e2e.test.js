/**
 * Pruebas e2e de los enlaces: qué hace la app con cada uno, qué ven los demás scripts de la página,
 * las anclas, el scroll y el foco. Ver "Navegar" en docs/apps.md.
 */
const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { launchBrowser } = require('../scripts/browser');

const WIDGET = process.env.WIDGET || path.resolve(__dirname, '../dist/elements/ux-driven-viewer.js');

/** Una página con menú fuera de la app. `127.0.0.1` es otro sitio: la app está en `localhost`. `/api/*` tarda `delay` ms. */
const PAGE = `<!doctype html><html lang="es"><meta charset="utf-8"><link rel="icon" href="data:,">
<style>body { margin: 0 } section { height: 1200px } h1, h2 { margin: 0 }</style>
<nav><a id="salto" href="#contenido">Saltar</a> <a id="m-inicio" href="/">Inicio</a> <a id="m-faq" href="/#faq">Preguntas</a> <a id="m-otra" href="/otra">Otra</a></nav>
<div id="app"></div><script src="/widget.js"></script>
<script>
  // Como un script de analítica: no sabe nada de la app.
  window.seen = [];
  document.addEventListener('click', (event) => event.target.closest('a') && seen.push('captura'), true);
  document.addEventListener('click', (event) => event.target.closest('a') && seen.push('burbuja'));

  const later = (value) => new Promise((done) => setTimeout(done, window.delay ?? 0, value));
  window.opened = [];
  const inicio = {
    id: 'inicio',
    data: { filas: [] },
    fields: { nombre: { label: 'Nombre' } },
    template: ({ filas, fields }) => UXDriven.html\`
      <h1>Inicio</h1>\${fields.nombre}
      <a id="a-faq" href="#faq">FAQ</a> <a id="a-faq2" href="/#faq">FAQ2</a> <a id="a-arriba" href="#">Arriba</a> <a id="a-inicio" href="/">Inicio</a>
      <a id="a-contacto" href="#contacto">Contacto</a> <a id="a-otra" href="/otra">Otra</a> <a id="a-otra-ancla" href="/otra#final">Final de otra</a>
      <a id="a-fuera" href="http://127.0.0.1:PORT/x">Fuera</a> <a id="a-pestana" href="http://127.0.0.1:PORT/x" target="_blank">Pestaña</a>
      <a id="a-correo" href="mailto:a@b.co">Correo</a> <a id="a-tel" href="tel:123">Tel</a> <a id="a-bajar" href="/otra" download>Bajar</a>
      <div id="contenido"><button type="button" id="primero">Primero</button></div>
      <div>\${filas.map((fila) => UXDriven.html\`<p style="height: 100px">\${fila}</p>\`)}</div>
      <section id="uno">Uno</section><section id="faq"><h2>Preguntas</h2><button type="button" id="en-faq">Una</button></section>
      <section id="contacto"><h2>Contacto</h2></section>\`,
    actions: { load: async ({ data }) => { opened.push('inicio'); data.filas = await later(['a', 'b', 'c', 'd', 'e']); } },
  };
  const otra = {
    id: 'otra',
    data: { listo: false },
    template: ({ listo }) => UXDriven.html\`<h1>Otra</h1>\${listo && UXDriven.html\`<section>Relleno</section><section id="final"><h2>Final</h2><a id="a-faq3" href="/#faq">Volver</a></section>\`}\`,
    actions: { load: async ({ data }) => { opened.push('otra'); data.listo = await later(true); } },
  };
  window.start = (options) => {
    window.app = UXDriven.createApp({ routes: { '/': inicio, '/otra': otra }, ...options });
  };
  window.setup?.();
</script></html>`;

let site, url, browser, context, page, errors;

before(async () => {
  site = http.createServer((req, res) => {
    const isWidget = req.url === '/widget.js';
    res.setHeader('Content-Type', `text/${isWidget ? 'javascript' : 'html'}; charset=utf-8`);
    const isOutside = req.headers.host.startsWith('127.0.0.1');
    res.end(isWidget ? fs.readFileSync(WIDGET) : isOutside ? '<!doctype html><h1>Fuera</h1>' : PAGE.replaceAll('PORT', site.address().port));
  });
  await new Promise((resolve) => site.listen(0, '127.0.0.1', resolve));
  url = `http://localhost:${site.address().port}`;
  browser = await launchBrowser();
});
after(async () => {
  await browser?.close();
  site.closeAllConnections();
  await new Promise((resolve) => site.close(resolve));
});
beforeEach(() => newPage());
afterEach(async () => {
  await context.close();
  assert.deepEqual(errors, []);
});

async function newPage(options, from = browser) {
  await context?.close();
  context = await from.newContext(options);
  context.setDefaultTimeout(5000);
  page = await context.newPage();
  errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
}

/** Abre la app. `delay`: lo que tarda `load`; `css`: estilos de la página; `options`: las de `createApp`. */
async function open(route = '/', { delay = 0, css = '', options = {} } = {}) {
  await page.addInitScript(
    ([ms, styles, config]) => {
      window.delay = ms;
      window.setup = () => {
        document.head.append(Object.assign(document.createElement('style'), { textContent: styles }));
        window.start(config);
      };
    },
    [delay, css, options],
  );
  await page.goto(url + route);
  await page.locator('#app h1').waitFor();
}

const here = () => page.evaluate(() => location.pathname + location.hash);
const top = (selector) => page.locator(selector).evaluate((element) => Math.round(element.getBoundingClientRect().top));
const scrollY = () => page.evaluate(() => Math.round(window.scrollY));
/** Espera a que un elemento quede a esa altura y no se mueva de ahí. */
async function settles(selector, expected = 0) {
  await page.waitForFunction(([name, at]) => Math.abs(document.querySelector(name)?.getBoundingClientRect().top - at) < 2, [selector, expected]);
  await page.waitForTimeout(150);
  assert.ok(Math.abs((await top(selector)) - expected) < 2, `${selector} a ${await top(selector)}, no a ${expected}`);
}
const heading = (name) => page.getByRole('heading', { level: 1, name, exact: true }).waitFor();

test('los clics en un enlace llegan a los demás scripts, que además pueden anularlos', async () => {
  await open();
  await page.locator('#a-otra').evaluate((link) => {
    link.addEventListener('click', () => window.seen.push('enlace'));
    window.addEventListener('click', () => window.seen.push('window'), { once: true });
  });
  await page.click('#a-otra');
  await heading('Otra');
  assert.deepEqual(await page.evaluate(() => window.seen), ['captura', 'enlace', 'burbuja', 'window']);

  await page.goBack();
  await heading('Inicio');
  await page.locator('#a-otra').evaluate((link) => link.addEventListener('click', (event) => event.preventDefault()));
  await page.click('#a-otra');
  await page.waitForTimeout(100);
  assert.equal(await here(), '/');

  // También dentro de una ventana.
  await page.evaluate(() => {
    window.seen = [];
    void UXDriven.modal({ template: '<h2>Ventana</h2><a id="v-otra" href="/otra">Otra</a>' });
  });
  await page.click('#v-otra');
  await heading('Otra');
  assert.equal(await page.locator('dialog').count(), 0);
  assert.deepEqual(await page.evaluate(() => window.seen), ['captura', 'burbuja']);
});

test('lo que no es de la app lo hace el navegador', async () => {
  await open();
  /** Lo que ve un script después de la app, y así no se sale de la página. */
  const prevented = (selector, init) =>
    page.evaluate(
      ([name, options]) => {
        let result;
        window.addEventListener('click', (event) => { result = event.defaultPrevented; event.preventDefault(); }, { once: true });
        document.querySelector(name).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...options }));
        return result;
      },
      [selector, init],
    );
  for (const selector of ['#a-fuera', '#a-pestana', '#a-correo', '#a-tel', '#a-bajar']) assert.equal(await prevented(selector), false, selector);
  for (const key of ['ctrlKey', 'metaKey', 'shiftKey', 'altKey']) assert.equal(await prevented('#a-otra', { [key]: true }), false, key);
  assert.equal(await here(), '/');
  assert.equal(await prevented('#a-otra'), true);
  await heading('Otra');
  await page.goBack();
  await heading('Inicio');

  // Sin `route`: con las peticiones interceptadas, una pestaña nueva de Firefox se queda en blanco.
  const waitForTab = () => context.waitForEvent('page');
  let [tab] = await Promise.all([waitForTab(), page.click('#a-pestana')]);
  await tab.waitForURL('**/x');
  assert.equal(await tab.evaluate(() => window.opener), null);
  [tab] = await Promise.all([waitForTab(), page.click('#a-otra', { modifiers: ['ControlOrMeta'] })]);
  await tab.waitForURL('**/otra');
  assert.equal(await here(), '/');
  [tab] = await Promise.all([waitForTab(), page.click('#a-otra', { button: 'middle' })]);
  await tab.waitForURL('**/otra');
  await page.click('#a-fuera');
  await heading('Fuera');
});

test('los enlaces de otro visor de la página y los de una ventana sin app', async () => {
  await open();
  await page.evaluate(() => {
    const menu = document.createElement('ux-driven-viewer');
    menu.screen = { id: 'menu', template: '<a id="z-otra" href="/otra">Otra</a> <a id="z-faq" href="/#faq">FAQ</a> <a id="z-fuera" href="http://127.0.0.1:' + location.port + '/">Fuera</a>' };
    document.querySelector('nav').append(menu);
  });
  await page.click('#z-faq');
  await settles('#faq');
  await page.click('#z-otra');
  await heading('Otra');
  await page.click('#z-fuera');
  await heading('Fuera');

  await newPage();
  await page.goto(url);
  await page.evaluate(() => {
    window.same = true;
    void UXDriven.modal({ template: '<h2>Ventana</h2><a id="v-otra" href="/otra">Otra</a> <a id="v-fin" href="#fin">Fin</a><div style="height: 3000px"></div><p id="fin">Fin</p>' });
  });
  await page.click('#v-fin');
  await page.waitForFunction(() => document.querySelector('#fin').getBoundingClientRect().bottom <= innerHeight);
  assert.equal(await here(), '/');
  await page.locator('#v-otra').evaluate((link) => link.click());
  await page.waitForURL('**/otra');
  assert.equal(await page.evaluate(() => window.same), undefined);
});

test('un ancla de la misma pantalla no la vuelve a abrir, y Atrás y Adelante recuerdan el sitio', async () => {
  await open();
  await page.getByLabel('Nombre').fill('Ana');
  await page.evaluate(() => { window.input = document.querySelector('#app input'); window.scrollTo(0, 40); });
  // Con el ratón, y no con `page.click`, que en Firefox antes mueve la página.
  const link = await page.locator('#a-faq').boundingBox();
  await page.mouse.click(link.x + link.width / 2, link.y + link.height / 2);
  await settles('#faq');
  assert.equal(await here(), '/#faq');
  await page.evaluate(() => window.scrollBy(0, 300));
  await page.waitForTimeout(150);
  const moved = await scrollY();
  await page.evaluate(() => document.querySelector('#a-contacto').click());
  await settles('#contacto');
  await page.goBack();
  await page.waitForFunction((y) => Math.abs(window.scrollY - y) < 2, moved);
  assert.equal(await here(), '/#faq');
  await page.goBack();
  await page.waitForFunction(() => window.scrollY === 40);
  assert.equal(await here(), '/');
  await page.goForward();
  await page.waitForFunction((y) => Math.abs(window.scrollY - y) < 2, moved);

  // El de la propia pantalla sube, y tampoco pierde lo escrito.
  await page.evaluate(() => document.querySelector('#a-inicio').click());
  await page.waitForFunction(() => window.scrollY === 0);
  assert.equal(await here(), '/');
  await page.evaluate(() => window.app.go('/#faq'));
  await settles('#faq');
  await page.evaluate(() => window.app.go('#contacto', { replace: true }));
  await settles('#contacto');
  assert.deepEqual(await page.evaluate(() => [window.opened, window.input === document.querySelector('#app input'), window.input.value]), [['inicio'], true, 'Ana']);
});

test('un ancla al abrir la página, y de otra pantalla, espera al contenido que llega tarde', async () => {
  await open('/#faq', { delay: 400 });
  await page.getByText('e', { exact: true }).waitFor();
  await settles('#faq');
  await page.click('#en-faq'); // está a la vista

  await page.evaluate(() => window.app.go('/otra#final'));
  await heading('Otra');
  await page.locator('#final').waitFor({ state: 'attached' });
  await page.waitForTimeout(150);
  assert.ok(await page.locator('#final h2').evaluate((title) => title.getBoundingClientRect().bottom <= innerHeight));
  await page.click('#a-faq3');
  await heading('Inicio');
  await page.getByText('e', { exact: true }).waitFor();
  await settles('#faq');
  assert.equal(await here(), '/#faq');

  // `go` a la misma dirección, sin ancla, sí la vuelve a abrir.
  await page.evaluate(() => { window.opened = []; window.app.go('/'); });
  await page.waitForFunction(() => window.opened.length === 1 && window.scrollY === 0);
});

test('quitar el ancla de la URL con `history` nada más abrir no recarga la página', async () => {
  await open('/#faq');
  await settles('#faq');
  await page.evaluate(() => { window.sigue = true; history.replaceState(history.state, '', location.pathname); });
  // Algo cambia de tamaño, como al llegar una imagen.
  await page.evaluate(() => { document.querySelector('#contenido').style.height = '300px'; });
  await page.waitForTimeout(500);
  assert.deepEqual([await here(), await page.evaluate(() => window.sigue)], ['/', true]);
});

test('en una carpeta del sitio, con `base`', async () => {
  await open('/carpeta/', { options: { base: '/carpeta' } });
  await page.getByLabel('Nombre').fill('Ana');
  await page.click('#a-faq2'); // href="/#faq"
  await settles('#faq');
  assert.equal(await here(), '/carpeta/#faq');
  assert.equal(await page.getByLabel('Nombre').inputValue(), 'Ana');
  await page.evaluate(() => document.querySelector('#a-otra-ancla').click());
  await heading('Otra');
  assert.equal(await here(), '/carpeta/otra#final');
});

test('si el usuario se mueve mientras llega el contenido, no se le lleva de vuelta', async () => {
  await open('/#faq', { delay: 500 });
  await settles('#faq');
  await page.mouse.wheel(0, -900);
  await page.waitForTimeout(100);
  await page.getByText('e', { exact: true }).waitFor();
  await page.waitForTimeout(150);
  assert.ok(Math.abs(await top('#faq')) > 300);
});

test('Atrás devuelve la posición aunque el contenido tarde, y sin animación', async () => {
  await open('/otra', { delay: 300, css: 'html { scroll-behavior: smooth }' });
  await page.locator('#final').waitFor();
  await page.evaluate(() => window.scrollTo({ top: 1000, behavior: 'instant' }));
  await page.waitForTimeout(200);
  await page.evaluate(() => window.app.go('/'));
  await heading('Inicio');
  await page.waitForFunction(() => window.scrollY === 0);
  await page.goBack();
  await heading('Otra');
  await page.waitForFunction(() => window.scrollY === 1000);
  await page.reload();
  await heading('Otra');
  await page.waitForFunction(() => window.scrollY === 1000);
});

/**
 * Una app con datos que llegan por encima de lo que se veía. `steps`: cuándo llega cada parte, en ms; `fails`: `load` falla al
 * final; `extra`: cuánto tarda otro visor de la página, encima de la app.
 */
async function openLate({ steps = [300], fails = false, extra = 0, url: path = '/' } = {}) {
  await page.addInitScript((config) => {
    window.setup = () => {
      const { html, createApp } = UXDriven;
      const wait = (ms) => new Promise((done) => setTimeout(done, ms));
      if (config.extra) {
        const other = document.createElement('ux-driven-viewer');
        document.querySelector('#app').before(other);
        other.screen = {
          data: { listo: false },
          template: ({ listo }) => html`<div>${listo && html`<div style="height: 250px">Otro visor</div>`}</div>`,
          actions: { load: async ({ data }) => { await wait(config.extra); data.listo = true; } },
        };
      }
      window.app = createApp({
        onError: false,
        routes: {
          '/': {
            data: { partes: [], fin: false },
            template: ({ partes, fin }) => html`<h1>Inicio</h1><div>${partes.map((n) => html`<div style="height: 241px">Parte ${n}</div>`)}</div>
              <section>Medio</section><section id="visto">Visto</section><section></section>${fin && html`<p id="fin">Fin</p>`}`,
            actions: {
              load: async ({ data }) => {
                for (const ms of config.steps) { await wait(ms); data.partes.push(ms); }
                data.fin = true;
                if (config.fails) throw new Error('sin datos');
              },
            },
          },
          '/otra': { template: '<h1>Otra</h1>' },
        },
      });
    };
  }, { steps, fails, extra });
  await page.goto(url + path);
  await heading('Inicio');
}
/** Se va con esa posición guardada, y vuelve. */
async function leaveAndReturn() {
  await page.locator('#fin').waitFor();
  await page.evaluate(() => window.scrollTo(0, 1408));
  await page.waitForTimeout(200);
  await page.evaluate(() => window.app.go('/otra'));
  await heading('Otra');
  await page.goBack();
  await heading('Inicio');
}
const finished = async (extra) => {
  await page.locator('#fin').waitFor({ state: 'attached' });
  if (extra) await page.getByText('Otro visor').waitFor({ state: 'attached' });
  await page.waitForTimeout(200);
};
const at = async (expected, when) => assert.ok(Math.abs((await scrollY()) - expected) < 2, `${when}: ${await scrollY()}, no ${expected}`);

test('Atrás, Adelante y recargar: los datos que llegan por encima no mueven la posición', async () => {
  for (const options of [{}, { steps: [150, 150, 200] }, { steps: [100, 150], fails: true }, { steps: [100], extra: 500 }]) {
    const name = JSON.stringify(options);
    await newPage();
    await openLate(options);
    if (options.extra) await finished(true);
    await leaveAndReturn();
    await page.waitForFunction(() => window.scrollY > 1000);
    await finished(options.extra);
    await at(1408, `${name}, atrás`);
    await page.goForward();
    await heading('Otra');
    await page.goBack();
    await heading('Inicio');
    await finished(options.extra);
    await at(1408, `${name}, adelante y atrás`);
    for (let i = 0; i < 2; i++) {
      await page.reload();
      await heading('Inicio');
      await finished(options.extra);
      await at(1408, `${name}, recargar`);
    }
    assert.equal(await page.evaluate(() => document.documentElement.getAttribute('style')), null);
  }
});

test('mientras llegan los datos, quien se mueve o se va manda: no se le devuelve a la posición guardada', async () => {
  const moves = {
    rueda: () => page.mouse.wheel(0, 200),
    // Con la barra de desplazamiento o un programa de ayuda no hay más señal que el propio scroll.
    barra: () => page.evaluate(() => window.scrollBy(0, 200)),
    teclado: () => page.keyboard.press('PageDown'),
  };
  for (const [name, move] of Object.entries(moves)) {
    await newPage();
    await openLate({ steps: [600] });
    await leaveAndReturn();
    await page.waitForFunction(() => Math.abs(window.scrollY - 1408) < 2);
    await page.waitForTimeout(100);
    await move();
    await page.waitForFunction(() => window.scrollY > 1500);
    await finished();
    assert.ok((await scrollY()) > 1500, `${name}: ${await scrollY()}`);
  }

  await newPage();
  await openLate({ steps: [400] });
  await leaveAndReturn();
  await page.waitForFunction(() => Math.abs(window.scrollY - 1408) < 2);
  await page.evaluate(() => window.app.go('/otra'));
  await heading('Otra');
  await page.waitForTimeout(500);
  assert.equal(await scrollY(), 0);
  await page.goBack();
  await heading('Inicio');
  await finished();
  await at(1408, 'al volver otra vez');
});

test('respeta scroll-padding-top, scrollOffset, el scroll suave del CSS y a quien pide menos movimiento', async (t) => {
  const jumps = () => page.evaluate(async () => {
    window.scrollTo({ top: 0, behavior: 'instant' });
    document.querySelector('#a-faq').click();
    const seen = [];
    for (let i = 0; i < 90; i++) {
      await new Promise(requestAnimationFrame);
      seen.push(Math.round(scrollY));
    }
    return new Set(seen).size;
  });
  await open('/', { css: 'html { scroll-padding-top: 70px }' });
  assert.ok((await jumps()) <= 2, 'sin CSS que lo pida, va directo');
  await settles('#faq', 70);

  await newPage();
  await open('/#faq', { css: '@media (prefers-reduced-motion: no-preference) { html { scroll-behavior: smooth } }', options: { viewer: { scrollOffset: 50 } } });
  await settles('#faq', 50);
  assert.ok((await jumps()) > 4, 'suave');
  await settles('#faq', 50);

  const calm = await launchBrowser({ reducedMotion: true });
  t.after(() => calm.close());
  await newPage({ reducedMotion: 'reduce' }, calm);
  await open('/', { css: '@media (prefers-reduced-motion: no-preference) { html { scroll-behavior: smooth } }' });
  assert.ok((await jumps()) <= 2, 'directo');
});

test('el foco del teclado va con el ancla', async () => {
  const next = async () => {
    await page.keyboard.press('Tab');
    return page.evaluate(() => document.activeElement.id);
  };
  await open();
  await page.focus('#salto');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => location.hash === '#contenido');
  assert.equal(await next(), 'primero');
  await page.click('#a-faq');
  await settles('#faq');
  assert.equal(await next(), 'en-faq');

  await newPage();
  await open('/#faq', { delay: 200 });
  await settles('#faq');
  assert.equal(await next(), 'en-faq');
  await page.evaluate(() => window.app.go('/otra#final'));
  await heading('Otra');
  await page.locator('#final').waitFor({ state: 'attached' });
  await page.waitForTimeout(100);
  assert.equal(await next(), 'a-faq3');
});

test('el destino de un ancla no se rodea entero con la marca del foco, salvo que lo admita por sí mismo', async () => {
  /** Lo que tiene el foco (o lo tuvo hasta que se le quitó `tabindex`), y si se ve su marca. */
  const ring = (selector) => page.locator(selector).evaluate((el) => {
    const { outlineStyle, outlineWidth } = getComputedStyle(el);
    return [el === document.activeElement, outlineStyle !== 'none' && outlineWidth !== '0px'];
  });
  const attributes = (selector) => page.locator(selector).evaluate((el) => [el.getAttribute('tabindex'), el.getAttribute('style')]);
  await open('/', { css: ':focus-visible { outline: 3px solid red } #contacto { color: blue }' });
  await page.evaluate(() => { document.querySelector('#contacto').style.cssText = 'outline: 1px dotted green; margin: 0px'; });
  const before = await attributes('#contacto');
  await page.focus('#m-faq');
  await page.keyboard.press('Enter');
  await settles('#faq');
  assert.deepEqual(await ring('#faq'), [true, false]);
  await page.keyboard.press('Tab');
  assert.deepEqual(await ring('#en-faq'), [true, true]);
  assert.deepEqual(await attributes('#faq'), [null, null], 'sin rastro al salir');

  // Lo que ya tenía el elemento vuelve a estar como estaba.
  await page.focus('#a-contacto');
  await page.keyboard.press('Enter');
  await settles('#contacto', await top('#contacto'));
  assert.deepEqual(await ring('#contacto'), [true, false]);
  await page.focus('#a-faq');
  assert.deepEqual(await attributes('#contacto'), before);

  await page.evaluate(() => document.querySelector('#faq').setAttribute('tabindex', '-1'));
  await page.keyboard.press('Enter');
  await settles('#faq');
  assert.deepEqual(await ring('#faq'), [true, true]);

  // En una ventana, sin tocar la URL.
  await page.evaluate(() => void UXDriven.modal({ template: '<a id="v-ir" href="#v-fin">Ir</a><p id="v-fin">Fin <button type="button" id="v-boton">x</button></p>' }));
  await page.focus('#v-ir');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(100);
  assert.equal((await ring('#v-fin'))[1], false);
  await page.keyboard.press('Tab');
  assert.deepEqual([await ring('#v-boton'), await attributes('#v-fin')], [[true, true], [null, null]]);
});

test('anclas en una ventana: una suya no toca la URL; una de la página la cierra', async () => {
  await open();
  await page.evaluate(() => void UXDriven.modal({ template: '<h2>Ayuda</h2><a id="v-fin" href="#fin">Fin</a> <a id="v-faq" href="/#faq">FAQ</a> <a id="v-nada" href="#">Nada</a><div style="height: 3000px"></div><p id="fin">Fin</p>' }));
  await page.click('#v-nada');
  await page.click('#v-fin');
  await page.waitForFunction(() => document.querySelector('#fin').getBoundingClientRect().bottom <= innerHeight);
  assert.equal(await here(), '/');
  await page.locator('#v-faq').evaluate((link) => link.click());
  await page.locator('dialog').waitFor({ state: 'detached' });
  await settles('#faq');
  assert.deepEqual([await here(), await page.evaluate(() => window.opened)], ['/#faq', ['inicio']]);
});

test('al salir de la pantalla, `signal` quita lo que puso `load`, y `updateSections` ya no añade nada', async () => {
  await open('/otra');
  await page.evaluate(() => {
    window.pressed = 0;
    const section = (id) => UXDriven.section(id, UXDriven.html`<p id="${id}">Sección</p>`);
    const lenta = {
      template: '<h1>Lenta</h1>',
      actions: {
        async load({ viewer, signal, updateSections }) {
          updateSections([section('pronto')]);
          window.painted = !!document.querySelector('#pronto');
          viewer.addEventListener('click', () => window.pressed++, { signal });
          window.finish = () => updateSections([section('tarde')]);
        },
      },
    };
    document.querySelector('#app').replaceChildren();
    window.app = UXDriven.createApp({ routes: { '/otra': lenta, '/fin': { template: '<h1>Fin</h1>' } } });
  });
  await heading('Lenta');
  await page.click('#pronto');
  assert.deepEqual(await page.evaluate(() => [window.painted, window.pressed]), [true, 1]);
  await page.evaluate(() => window.app.go('/fin'));
  await heading('Fin');
  await page.evaluate(() => window.finish());
  await page.waitForTimeout(100);
  await page.click('h1');
  assert.deepEqual([await page.locator('#pronto, #tarde').count(), await page.evaluate(() => window.pressed)], [0, 1]);
});

test('`viewer` en createApp: opciones del visor, y "volver arriba" solo si se pide', async () => {
  await open('/', { css: 'body { min-height: 5000px }' });
  const button = () => page.getByRole('button', { name: 'Volver arriba' });
  await page.evaluate(() => window.scrollTo(0, 2000));
  await page.waitForTimeout(150);
  assert.equal(await button().count(), 0);

  await newPage();
  await open('/', { options: { viewer: { showBackToTop: true, backToTopThreshold: 100, successClass: '', errorClass: 'mal' } } });
  await page.getByLabel('Nombre').fill('Ana');
  await page.keyboard.press('Tab');
  assert.doesNotMatch(await page.getByLabel('Nombre').getAttribute('class'), /is-valid/);
  await page.evaluate(() => window.scrollTo(0, 2000));
  await button().click();
  await page.waitForFunction(() => window.scrollY === 0);
});
