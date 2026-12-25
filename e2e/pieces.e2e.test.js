/**
 * Las piezas (`UXDriven.piece`): código propio en un elemento de la plantilla.
 * Con el bundle compilado, y con los ejemplos de docs/piezas.md tal como están escritos.
 */
const { test, describe, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { launchBrowser } = require('../scripts/browser');
const { buildApp } = require('../scripts/lib/build-app');
const { startDevServer } = require('../scripts/lib/dev-server');
const { startPreview } = require('../scripts/lib/preview');
const { createE2eServer } = require('./server');

const ROOT = path.resolve(__dirname, '..');
const WIDGET = path.join(ROOT, 'dist/elements/ux-driven-viewer.js');
const DEV = path.join(ROOT, 'dist/elements/ux-driven-viewer.dev.js');

let server, browser, context, page, crashes, logs, work;
const closers = [];

before(async () => {
  work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ux-piezas-')));
  server = createE2eServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  browser = await launchBrowser();
});
after(async () => {
  await browser?.close();
  await new Promise((resolve) => server?.close(resolve));
  fs.rmSync(work, { recursive: true, force: true });
});
beforeEach(async () => {
  context = await browser.newContext();
  context.setDefaultTimeout(8000);
  page = await context.newPage();
  crashes = [];
  logs = [];
  page.on('pageerror', (error) => crashes.push(String(error)));
  page.on('console', (message) => ['warning', 'error'].includes(message.type()) && logs.push(message.text()));
});
afterEach(async () => {
  await context.close();
  for (const close of closers.splice(0)) await close();
  assert.deepEqual(crashes, []);
});

const run = (code, arg) => page.evaluate(code, arg);

/** La página host, con una pieza `caja` que anota lo que le pasa en `log`. */
async function host({ dev = false } = {}) {
  if (dev) await page.route('**/widget.js', (route) => route.fulfill({ path: DEV, contentType: 'text/javascript' }));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await run(async () => {
    await customElements.whenDefined('ux-driven-viewer');
    const viewer = document.getElementById('viewer');
    window.html = UXDriven.html;
    window.wait = (ms = 80) => new Promise((resolve) => setTimeout(resolve, ms));
    window.$ = (selector) => viewer.querySelector(selector);
    window.$$ = (selector) => [...viewer.querySelectorAll(selector)];
    window.open_ = async (screen) => {
      const { load } = screen.actions ?? {};
      viewer.screen = { ...screen, actions: { ...screen.actions, load(context) { window.d = context.data; return load?.(context); } } };
      await wait();
    };
    window.log = [];
    window.sends = {};
    UXDriven.piece('caja', (element, { options, send, signal }) => {
      log.push(`+${options.n}${element.isConnected ? '' : ' fuera'}`);
      sends[options.n] = send;
      signal.addEventListener('abort', () => log.push(`x${options.n}`));
      element.append(Object.assign(document.createElement('i'), { textContent: `caja ${options.n}` }));
      element.classList.add('lista');
      element.style.color = 'red';
      element.setAttribute('role', 'img');
      element.dataset.propio = 'sí';
      return () => log.push(`-${options.n}`);
    });
  });
}

describe('en la página', () => {
  beforeEach(() => host());

  test('recibe sus data-*, y send ejecuta su @change con los argumentos de siempre', async () => {
    const result = await run(async () => {
      const got = [];
      let options;
      UXDriven.piece('mapa', (element, tools) => {
        options = tools.options;
        tools.send('al montar');
        got.push('montada');
        element.onclick = () => tools.send({ lat: 1 });
      });
      await open_({
        data: { zoom: 5, elegido: null },
        template: ({ zoom, elegido }) => html`<p>${elegido?.lat}</p><div data-piece="mapa" data-zoom="${zoom}" data-mi-dato="a" @change="elegir(7, 'x')"></div>`,
        actions: { elegir({ data, value, element, action }, ...args) { got.push([action, value, args, element.dataset.piece]); if (value.lat) data.elegido = value; } },
      });
      $('[data-piece]').click();
      await wait();
      return { options, got, text: $('p').textContent, events: __events.filter((e) => e.name === 'actionTriggered').map((e) => [e.detail.action, e.detail.value]) };
    });
    assert.deepEqual(result, {
      options: { zoom: '5', miDato: 'a' },
      got: ['montada', ['elegir', 'al montar', [7, 'x'], 'mapa'], ['elegir', { lat: 1 }, [7, 'x'], 'mapa']],
      text: '1',
      events: [['elegir', 'al montar'], ['elegir', { lat: 1 }]],
    });
  });

  test('lo que hace sobrevive a las actualizaciones; otro data-* la vuelve a montar vacía; al irse se limpia', async () => {
    const result = await run(async () => {
      await open_({
        data: { n: 1, clase: 'a', ver: true, args: 1 },
        template: ({ n, clase, ver, args }) => html`<b>${clase}</b>${ver && html`<div data-piece="caja" class="${clase}" title="${clase}" data-n="${n}" @change="x(${args})"></div>`}`,
        actions: { x: ({ value }) => log.push(value) },
      });
      const box = $('[data-piece]');
      const inside = box.firstChild;
      const look = () => [box.className, box.title, box.style.color, box.getAttribute('role'), box.innerHTML];
      d.clase = 'b';
      d.args = 2;
      await wait();
      const kept = [box.isConnected, box.firstChild === inside, ...look(), log.splice(0)];
      const old = sends[1];
      d.n = 2;
      await wait();
      old('tarde');
      const again = [box === $('[data-piece]'), box.innerHTML, log.splice(0)];
      d.ver = false;
      await wait();
      sends[2]('tarde');
      return { kept, again, gone: log.splice(0) };
    });
    assert.deepEqual(result.kept, [true, true, 'lista b', 'b', 'red', 'img', '<i>caja 1</i>', ['+1']]);
    assert.deepEqual(result.again, [true, '<i>caja 2</i>', ['x1', '-1', '+2']]);
    assert.deepEqual(result.gone, ['x2', '-2']);
  });

  test('los hijos de la plantilla son suyos: se actualizan y no se vacían, aunque la pieza los mueva', async () => {
    const result = await run(async () => {
      UXDriven.piece('orden', (element, { options }) => {
        log.push(options.v);
        const wrap = document.createElement('section');
        wrap.append(...[...element.children].reverse());
        element.append(wrap);
      });
      await open_({
        data: { v: 1, items: ['a', 'b'] },
        template: ({ v, items }) => html`<div data-piece="orden" data-v="${v}">${items.map((i) => html`<input data-key="${i}" name="${i}">`)}</div>`,
      });
      const names = () => $$('[data-piece] input').map((input) => input.name).join('');
      $('[name=a]').value = 'escrito';
      const first = names();
      d.items.push('c');
      await wait();
      const added = names().length;
      d.v = 2;
      await wait();
      return { first, added, again: names(), sections: $$('section').length, value: $('[name=a]').value, log };
    });
    assert.deepEqual(result, { first: 'ba', added: 3, again: 'cba', sections: 1, value: 'escrito', log: ['1', '2'] });
  });

  test('mover una fila no la vuelve a montar', async () => {
    const result = await run(async () => {
      await open_({ data: { ids: [1, 2, 3] }, template: ({ ids }) => html`<ul>${ids.map((id) => html`<li data-key="${id}" data-piece="caja" data-n="${id}"></li>`)}</ul>` });
      log.length = 0;
      d.ids = [3, 1, 2];
      await wait();
      const moved = [log.splice(0), $$('li').map((li) => li.textContent)];
      d.ids = [3, 2];
      await wait();
      return [moved, log];
    });
    assert.deepEqual(result, [[[], ['caja 3', 'caja 1', 'caja 2']], ['x1', '-1']]);
  });

  test('un elemento no pasa de una pieza a otra cosa: no hereda lo que dejó', async () => {
    const result = await run(async () => {
      await open_({ data: { a: true }, template: ({ a }) => (a ? html`<div data-piece="caja" data-n="1"></div>` : html`<div>hola</div>`) });
      d.a = false;
      await wait();
      return [log, $('.ux-content').innerHTML];
    });
    assert.deepEqual(result, [['+1', 'x1', '-1'], '<div>hola</div>']);
  });

  test('registrada después de pintar, y dos veces: vale la última', async () => {
    const result = await run(async () => {
      await open_({ template: '<p data-piece="tarde"></p>' });
      const before = $('p').textContent;
      UXDriven.piece('tarde', (element) => { element.append('uno'); return () => log.push('adiós uno'); });
      const one = $('p').textContent;
      UXDriven.piece('tarde', (element) => element.append('dos'));
      return [before, one, $('p').textContent, log];
    });
    assert.deepEqual(result, ['', 'uno', 'dos', ['adiós uno']]);
  });

  test('con `update` no se vuelve a montar: recibe las opciones nuevas, y data-props como objeto', async () => {
    const result = await run(async () => {
      UXDriven.piece('lista', (element, { options, send, signal }) => {
        const show = ({ n, props }) => log.push([n, props, typeof props]);
        show(options);
        signal.addEventListener('abort', () => log.push('x'));
        element.append(document.createElement('i'));
        return {
          update(next) { this.count = (this.count ?? 0) + 1; show(next); send(`vez ${this.count}`); log.push('fin'); },
          destroy() { log.push(`- ${this.count}`); },
        };
      });
      await open_({
        data: { n: 1, rows: [{ a: '<"&' }], ver: true, otro: 1 },
        template: ({ n, rows, ver, otro }) => html`<b>${otro}</b>${ver && html`<div data-piece="lista" data-n="${n}" data-props="${{ rows }}" @change="x"></div>`}`,
        actions: { x: ({ value }) => log.push(value) },
      });
      const inside = $('i');
      const steps = [log.splice(0)];
      for (const change of [() => (d.n = 2), () => (d.rows = [{ a: '<"&' }]), () => d.rows.push({ b: null }), () => (d.otro = 2), () => (d.ver = false)]) {
        change();
        await wait();
        steps.push(log.splice(0));
        if (d.ver && $('i') !== inside) steps.push('otra');
      }
      return steps;
    });
    const row = { a: '<"&' };
    assert.deepEqual(result, [
      [['1', { rows: [row] }, 'object']],
      [['2', { rows: [row] }, 'object'], 'fin', 'vez 1'],
      [],
      [['2', { rows: [row, { b: null }] }, 'object'], 'fin', 'vez 2'],
      [],
      ['x', '- 2'],
    ]);
  });

  test('solo `destroy`: se vuelve a montar, como con una función', async () => {
    const result = await run(async () => {
      UXDriven.piece('solo', (element, { options }) => (log.push(`+${options.n}`), { destroy: () => log.push(`-${options.n}`) }));
      UXDriven.piece('vacia', () => ({}));
      await open_({ data: { n: 1 }, template: ({ n }) => html`<div data-piece="solo" data-n="${n}"></div><div data-piece="vacia" data-n="${n}"></div>` });
      d.n = 2;
      await wait();
      return log;
    });
    assert.deepEqual(result, ['+1', '-1', '+2']);
  });

  test('si las opciones cambian antes de que termine, `update` recibe las últimas; sin `update`, se monta otra vez', async () => {
    const result = await run(async () => {
      const finish = {};
      const slow = (name, end) => UXDriven.piece(name, async (element, { options: { n }, signal }) => {
        log.push(`${name} +${n}`);
        signal.addEventListener('abort', () => log.push(`${name} x${n}`));
        await new Promise((resolve) => (finish[name] = resolve));
        return end(n);
      });
      slow('con', () => ({ update: ({ n }) => log.push(`con ~${n}`), destroy: () => log.push('con -') }));
      slow('sin', (n) => () => log.push(`sin -${n}`));
      slow('mal', (n) => { if (n === '1') throw new Error('uno'); });
      await open_({ data: { n: 1, ver: true }, template: ({ n, ver }) => ver && html`<div>${['con', 'sin', 'mal'].map((name) => html`<i data-piece="${name}" data-n="${n}"></i>`)}</div>` });
      const steps = [];
      const next = async (change) => (change(), await wait(), steps.push(log.splice(0).sort()));
      const all = () => Object.values(finish).forEach((end) => end());
      await next(() => {});
      await next(() => (d.n = 2));
      await next(() => (d.n = 3));
      await next(all);
      await next(all);
      await next(() => (d.n = 4));
      await next(() => (d.n = 3));
      await next(all);
      await next(() => (d.ver = false));
      return { steps, errors: __events.filter((e) => e.name === 'errorOccurred').map((e) => e.detail) };
    });
    assert.deepEqual(result, {
      steps: [
        ['con +1', 'mal +1', 'sin +1'], [], [],
        ['con ~3', 'mal +3', 'mal x1', 'sin +3', 'sin -1', 'sin x1'], [],
        ['con ~4', 'mal +4', 'mal x3', 'sin +4', 'sin -3', 'sin x3'],
        ['con ~3'], ['mal +3', 'mal x4', 'sin +3', 'sin -4', 'sin x4'],
        ['con -', 'con x1', 'mal x3', 'sin x3'],
      ],
      errors: [],
    });
  });

  test('un fallo en `update`, uno avisado con `fail` y un data-props mal escrito se informan, y la pieza sigue', async () => {
    const result = await run(async () => {
      let late;
      UXDriven.piece('a', (element, { fail }) => ((late = fail), { update({ n }) { if (n === '2') throw new Error('dos'); log.push(n); } }));
      UXDriven.piece('b', () => ({ async update({ n }) { if (n === '2') throw new Error('dos async'); } }));
      UXDriven.piece('c', () => log.push('no'));
      UXDriven.piece('d', () => ({ update: ({ props }) => log.push(props) }));
      await open_({
        data: { n: 1, texto: '[1]', ver: true },
        template: ({ n, texto, ver }) => ver && html`<div><i data-piece="a" data-n="${n}"></i><i data-piece="b" data-n="${n}"></i><i data-piece="c" data-props="{ a: 1 }"></i><i data-piece="d" data-props="${texto}"></i></div>`,
      });
      const errors = () => __events.splice(0).filter((e) => e.name === 'errorOccurred').map((e) => e.detail);
      const steps = [errors()];
      for (const change of [() => (d.n = 2), () => (d.n = 3), () => late(new Error('tarde')), () => (d.texto = '['), () => (d.texto = '[2]'), () => (d.ver = false), () => late(new Error('ya no está'))]) {
        change();
        await wait();
        steps.push(errors());
      }
      return { steps, log };
    });
    const bad = (name, text) => `La pieza "${name}" falló: data-props no es JSON: ${text}. En html, escribe data-props="\${{ … }}".`;
    assert.deepEqual(result.steps, [[bad('c', '{ a: 1 }')], ['La pieza "a" falló: dos', 'La pieza "b" falló: dos async'], [], ['La pieza "a" falló: tarde'], [bad('d', '[')], [], [], []]);
    assert.deepEqual(result.log, ['3', [2]]);
  });

  test('una que falla se informa como una acción, y las demás siguen; async también', async () => {
    const result = await run(async () => {
      let finish;
      UXDriven.piece('mal', () => { throw new Error('sin mapa'); });
      UXDriven.piece('mal-async', async () => { throw new Error('sin red'); });
      UXDriven.piece('lenta', async (element, { signal }) => {
        await new Promise((resolve) => (finish = resolve));
        log.push(`lista ${signal.aborted}`);
        return () => log.push('limpia');
      });
      UXDriven.piece('mal-al-irse', () => () => { throw new Error('no se va'); });
      await open_({
        data: { ver: true, n: 0 },
        template: ({ ver, n }) => html`<button type="button" @click="sumar">${n}</button>${ver && html`<p><i data-piece="mal"></i><i data-piece="mal-async"></i><i data-piece="lenta"></i><i data-piece="mal-al-irse"></i><i data-piece="caja" data-n="1"></i></p>`}`,
        actions: { sumar: ({ data }) => { data.n++; } },
      });
      $('button').click();
      await wait();
      d.ver = false;
      await wait();
      const before = [...log];
      finish();
      await wait();
      return { before, log, n: $('button').textContent, errors: __events.filter((e) => e.name === 'errorOccurred').map((e) => e.detail) };
    });
    assert.deepEqual(result.before, ['+1', 'x1', '-1']);
    assert.deepEqual(result.log, ['+1', 'x1', '-1', 'lista true', 'limpia']);
    assert.equal(result.n, '1');
    assert.deepEqual(result.errors, ['La pieza "mal" falló: sin mapa', 'La pieza "mal-async" falló: sin red', 'La pieza "mal-al-irse" falló: no se va']);
    assert.equal(logs.length, 3);
  });

  test('secciones de un JSON, visores sueltos, y al quitar el visor', async () => {
    const result = await run(async () => {
      const section = (id, n) => ({ id_DocumentHTMLCSS: id, renderType: 'dynamic', htmlComponent: `<div data-piece="caja" data-n="${n}" @change="tocar"></div>` });
      const viewer = document.getElementById('viewer');
      viewer.localSchema = [section('a', 1), section('b', 2)];
      const other = document.createElement('ux-driven-viewer');
      document.body.append(other);
      other.localSchema = [section('c', 3)];
      await wait();
      const mounted = log.splice(0).sort();
      viewer.updateSections([section('b', 4)]);
      await wait();
      const patched = log.splice(0);
      sends[4]({ ok: 1 });
      const events = __events.filter((e) => e.name === 'actionTriggered').map((e) => [e.detail.action, e.detail.value]);
      other.remove();
      await wait(300);
      return { mounted, patched, events, removed: log };
    });
    assert.deepEqual(result, { mounted: ['+1', '+2', '+3'], patched: ['x2', '-2', '+4'], events: [['tocar', { ok: 1 }]], removed: ['x3', '-3'] });
  });

  test('en una ventana se monta con ella ya abierta, una vez, y se limpia al cerrarla', async () => {
    const result = await run(async () => {
      UXDriven.piece('medida', (element, { send }) => {
        log.push(element.clientWidth > 0);
        element.onclick = () => send('elegido');
        return () => log.push('fuera');
      });
      const chosen = UXDriven.modal({ template: '<div data-piece="medida" @change="elegir">x</div>', actions: { elegir: ({ close, value }) => close(value) } });
      await wait(150);
      document.querySelector('dialog [data-piece]').click();
      const value = await chosen;
      await wait(300);
      return [value, log];
    });
    assert.deepEqual(result, ['elegido', [true, 'fuera']]);
  });

  test('en un modal del JSON', async () => {
    const result = await run(async () => {
      UXDriven.piece('mal', () => { throw new Error('nada'); });
      const viewer = document.getElementById('viewer');
      viewer.localSchema = [{ id_DocumentHTMLCSS: 'a', renderType: 'dynamic', htmlComponent: '<p>a</p>' }];
      UXDriven.action('tocar', ({ value }) => log.push(value));
      viewer.modalSchema = [{ id_DocumentHTMLCSS: 'm', renderType: 'dynamic', htmlComponent: '<i data-piece="mal"></i><div data-piece="caja" data-n="1" @change="tocar"></div>' }];
      await wait();
      sends[1]('hola');
      document.querySelector('app-modal-frame .btn-close').click();
      await wait();
      return [log, __events.filter((e) => e.name === 'errorOccurred').map((e) => e.detail)];
    });
    assert.deepEqual(result, [['+1', 'hola', 'x1', '-1'], ['La pieza "mal" falló: nada']]);
  });

  test('el change de un campo de dentro no es el de la pieza, y el suyo propio sí', async () => {
    const result = await run(async () => {
      UXDriven.piece('campo', (element) => element.append(document.createElement('input')));
      UXDriven.piece('fecha', () => undefined);
      await open_({
        template: '<div data-piece="campo" @change="pieza"></div><div data-piece="nadie" @change="nadie"><input id="n"></div><input id="f" data-piece="fecha" @change="fecha">',
        actions: { pieza: () => log.push('pieza'), nadie: () => log.push('nadie'), fecha: ({ value }) => log.push(value) },
      });
      const change = (input, value) => { input.value = value; input.dispatchEvent(new Event('change', { bubbles: true })); };
      change($('[data-piece=campo] input'), 'a');
      change($('#n'), 'b');
      change($('#f'), 'c');
      return log;
    });
    assert.deepEqual(result, ['nadie', 'c']);
  });
});

describe('el foco: lo que hace una pieza manda', () => {
  beforeEach(async () => {
    await host();
    await run(() => {
      document.getElementById('viewer').tabIndex = -1; // como en una app
      window.focused = () => document.activeElement.id || document.activeElement.localName;
      // Como una ventana accesible: toma el foco al abrirse y lo devuelve al cerrarse.
      UXDriven.piece('ventana', (element) => {
        const before = document.activeElement;
        log.push(`antes ${focused()}`);
        element.querySelector('button').focus();
        return () => { before.focus(); log.push(`después ${focused()}`); };
      });
      UXDriven.piece('nada', (element) => void element.append(Object.assign(document.createElement('i'), { textContent: 'x' })));
      window.ventana = (id = 'cerrar') => html`<div data-piece="ventana"><button type="button" id="${id}" @click="cerrar">Cerrar</button></div>`;
      window.actions = { abrir: ({ data }) => void (data.open = true), cerrar: ({ data }) => void (data.open = false) };
    });
  });
  const cases = {
    'en una condición': () => open_({ data: { open: false }, actions, template: ({ open }) => html`<button type="button" id="abrir" @click="abrir">Abrir</button><button type="button" id="otro" @click="x">Otro</button>${open && ventana()}` }),
    // Al pintar se pierde el foco, porque se quita el botón: antes de montar la pieza ya está en otro sitio.
    'dentro de un <form @submit>': () => open_({ data: { open: false }, actions: { ...actions, guardar() {} }, template: ({ open }) => html`<form @submit="guardar"><input id="campo" name="a"><button type="button" id="abrir" @click="abrir">Abrir</button>${open && ventana()}</form>` }),
  };
  for (const [name, open] of Object.entries(cases)) {
    test(name, async () => {
      await run(open);
      await page.click('#abrir');
      await page.locator('#cerrar').waitFor();
      assert.equal(await run(() => focused()), 'cerrar');
      await page.keyboard.press('Enter');
      await page.locator('#cerrar').waitFor({ state: 'detached' });
      assert.deepEqual(await run(() => [focused(), log]), ['abrir', ['antes abrir', 'después abrir']]);
    });
  }

  test('si pintar quita el botón pulsado, el foco ya está en su sitio cuando se monta', async () => {
    await run(() => open_({ data: { open: false }, actions, template: ({ open }) => (open ? ventana() : html`<p><button type="button" id="abrir" @click="abrir">Abrir</button></p>`) }));
    await page.click('#abrir');
    await page.locator('#cerrar').waitFor();
    assert.equal(await run(() => focused()), 'cerrar');
    assert.deepEqual(await run(() => log), ['antes viewer']);
    // Lo que tenía el foco antes ya no está: se queda en el visor, no en ninguna parte.
    await page.click('#cerrar');
    await page.locator('#abrir').waitFor();
    assert.equal(await run(() => focused()), 'viewer');
  });

  test('una que no lo toca: quien escribe conserva el foco y el cursor, aunque su campo se mueva', async () => {
    const result = await run(async () => {
      await open_({ data: { n: 1, first: true }, template: ({ n, first }) => html`${first && html`<p id="p">a</p>`}<label data-key="c" id="l"><input id="campo" name="a" value="hola mundo"></label>${!first && html`<p id="p">a</p>`}<div data-piece="nada" data-n="${n}">${n > 1 && html`<b>${n}</b>`}</div>` });
      $('#campo').focus();
      $('#campo').setSelectionRange(2, 5);
      const got = [];
      for (const change of [{ n: 2 }, { first: false }, { n: 3, first: true }]) {
        Object.assign(d, change);
        await wait();
        got.push([focused(), $('#campo').selectionStart, $('#campo').selectionEnd]);
      }
      return got;
    });
    assert.deepEqual(result, Array(3).fill(['campo', 2, 5]));
  });

  test('un campo dentro de una pieza que se vuelve a montar lo recupera', async () => {
    const result = await run(async () => {
      UXDriven.piece('envuelve', (element) => element.prepend(Object.assign(document.createElement('section'), { textContent: 'x' })));
      UXDriven.piece('mueve', (element) => {
        const wrap = element.appendChild(document.createElement('section'));
        wrap.append(element.querySelector('input'));
      });
      await open_({ data: { n: 1 }, template: ({ n }) => html`<div data-piece="mueve" data-n="${n}"><input id="campo" name="a" value="hola"></div>` });
      $('#campo').focus();
      d.n = 2;
      await wait();
      return focused();
    });
    assert.equal(result, 'campo');
  });

  test('en `update`, y al montarse en otra sección o al quitar la suya', async () => {
    const result = await run(async () => {
      const got = [];
      UXDriven.piece('salta', (element) => ({ update: () => element.firstElementChild.focus() }));
      await open_({ data: { n: 1 }, template: ({ n }) => html`<input id="campo" name="a"><div data-piece="salta" data-n="${n}"><button type="button" id="dentro">x</button></div>` });
      $('#campo').focus();
      d.n = 2;
      await wait();
      got.push(focused());

      let update;
      const section = (id, htmlComponent) => ({ id_DocumentHTMLCSS: id, renderType: 'dynamic', htmlComponent });
      const viewer = document.getElementById('viewer');
      UXDriven.action('poner', ({ updateSections }) => updateSections([section('b', '<div data-piece="ventana"><button type="button" id="cerrar">x</button></div>')]));
      viewer.localSchema = [section('a', '<button type="button" id="abrir" @click="poner">x</button>')];
      await wait();
      $('#abrir').focus();
      $('#abrir').click();
      await wait();
      got.push(focused());
      viewer.localSchema = [section('a', '<button type="button" id="abrir" @click="poner">x</button>')];
      await wait();
      got.push(focused());
      return got;
    });
    assert.deepEqual(result, ['dentro', 'cerrar', 'abrir']);
  });

  test('al abrir una ventana, un modal del JSON u otra pantalla de la app', async () => {
    const result = await run(async () => {
      const got = [];
      const viewer = document.getElementById('viewer');
      await open_({ template: '<button type="button" id="abrir">x</button>' });
      $('#abrir').focus();
      const closed = UXDriven.modal({ actions: { cerrar: ({ close }) => close() }, template: () => html`<input name="a" id="campo">${ventana()}` });
      await wait(150);
      got.push(focused());
      document.querySelector('dialog #cerrar').click();
      await closed;
      await wait();
      got.push(focused());

      const back = document.body.appendChild(Object.assign(document.createElement('button'), { id: 'atras' }));
      UXDriven.piece('vuelve', (element) => {
        element.querySelector('button').focus();
        return () => back.focus();
      });
      viewer.modalSchema = [{ id_DocumentHTMLCSS: 'm', renderType: 'dynamic', htmlComponent: '<input name="a" id="campo"><div data-piece="vuelve"><button type="button" id="cerrar">x</button></div>' }];
      await wait();
      got.push(focused());
      document.querySelector('app-modal-frame .btn-close').click();
      await wait();
      got.push(focused());

      viewer.remove();
      document.body.append(Object.assign(document.createElement('main'), { id: 'app' }));
      const app = UXDriven.createApp({ routes: { '/': { screen: { template: '<p>uno</p>' } }, '/dos': { screen: { actions, template: () => html`<h1>Dos</h1>${ventana()}` } }, '/tres': { screen: { template: '<h1>Tres</h1>' } } } });
      await wait(150);
      for (const path of ['/dos', '/tres']) {
        app.go(path);
        await wait(150);
        got.push(focused());
      }
      return got;
    });
    assert.deepEqual(result, ['cerrar', 'abrir', 'cerrar', 'atras', 'cerrar', 'ux-driven-viewer']);
  });
});

test('durante el desarrollo se avisa de lo que está mal escrito', async () => {
  await host({ dev: true });
  await run(async () => {
    UXDriven.piece('doble', () => undefined);
    UXDriven.piece('doble', () => undefined);
    await open_({ template: '<i data-piece="caja" data-n="1"></i><i data-piece="cja"></i><i data-piece="luego"></i><i data-piece="xilofono"></i>' });
    sends[1](1);
    UXDriven.piece('luego', () => undefined);
  });
  assert.equal(logs.length, 2, logs.join('\n'));
  assert.match(logs[0], /"doble" se registró dos veces/);
  assert.match(logs[1], /"caja" usó "send".*no tiene @change/);
  await page.waitForTimeout(1300);
  assert.equal(logs.length, 4, logs.join('\n'));
  assert.match(logs[2], /data-piece="cja".*¿Quisiste decir "caja"\?/);
  assert.match(logs[3], /data-piece="xilofono"/);
  assert.doesNotMatch(logs[3], /Quisiste/);
});

test('en una pantalla ya pintada queda vacía, y se monta en el mismo elemento', async () => {
  const app = path.join(work, 'pre/app');
  fs.mkdirSync(app, { recursive: true });
  fs.writeFileSync(path.join(app, 'index.html'), '<!doctype html><html lang="es"><head><title>x</title><script src="/ux-driven-viewer.js" defer></script><script type="module" src="/index.js"></script></head><body><main id="app"></main></body></html>');
  fs.writeFileSync(path.join(app, 'index.js'), `
    UXDriven.piece('mapa', (element) => { element.textContent = 'mapa'; });
    UXDriven.createApp({ template: '<h1>Hola</h1><div id="m" data-piece="mapa"></div>' });`);
  const out = path.join(work, 'pre/dist');
  const { warnings } = await buildApp({ app, out, widget: WIDGET, log: () => undefined });
  assert.deepEqual(warnings, []);
  assert.match(fs.readFileSync(path.join(out, 'index.html'), 'utf8'), /<div id="m" data-piece="mapa"><\/div>/);

  let release;
  const held = new Promise((resolve) => (release = resolve));
  await page.route('**/immutable/ux-driven-viewer-*.js', async (route) => (await held, route.continue()));
  const { url, close } = await startPreview({ out, port: 0 });
  closers.push(close);
  await page.goto(url, { waitUntil: 'commit' });
  await page.locator('#m').waitFor({ state: 'attached' });
  await run(() => void (window.first = document.querySelector('#m')));
  release();
  await page.getByText('mapa').waitFor();
  assert.ok(await run(() => window.first === document.querySelector('ux-driven-viewer #m')));
});

describe('los ejemplos de docs/piezas.md', () => {
  const examples = [...fs.readFileSync(path.join(ROOT, 'docs/piezas.md'), 'utf8').matchAll(/```js\n([\s\S]*?)```/g)].map((match) => match[1]);
  const [map, mapScreen, chart, video, signature, hover] = examples;
  let count = 0;

  async function open(files) {
    const app = path.join(work, String(++count));
    fs.cpSync(path.join(ROOT, 'projects/create/templates/minima/app'), app, { recursive: true });
    fs.mkdirSync(path.join(app, 'components'), { recursive: true });
    for (const [name, content] of Object.entries(files)) fs.writeFileSync(path.join(app, name), content);
    const { url, close } = await startDevServer({ app, port: 0, widget: DEV });
    closers.push(close);
    await page.goto(url);
  }

  test('están todos', () => assert.equal(examples.length, 6));

  test('el mapa', async () => {
    // Lo que usa de Leaflet: la prueba no sale a internet.
    await page.addInitScript(() => {
      window.L = { map: (element) => ({ setView(_, zoom) { element.textContent = `zoom ${zoom}`; return this; }, on(type, run) { element.addEventListener(type, () => run({ latlng: { lat: 1, lng: 2 } })); }, remove() { (window.removed ??= []).push(element.textContent); } }) };
    });
    await open({ 'components/mapa.js': map, 'screens/inicio.js': mapScreen });
    await page.getByText('zoom 12').click();
    await page.getByText('Elegiste 1, 2').waitFor();
    await page.getByRole('button', { name: 'Acercar' }).click();
    await page.getByText('zoom 13').waitFor();
    assert.deepEqual(await run(() => window.removed), ['zoom 12']);
    assert.deepEqual(logs, []);
  });

  test('la gráfica que se actualiza', async () => {
    await page.addInitScript(() => {
      window.Chart = class { constructor(element, { data }) { this.data = data; window.log = ['nueva']; this.update(); } update() { window.log.push(this.data.labels.join()); } destroy() { window.log.push('fuera'); } };
    });
    const use = /^\/\/ (html`.*`)$/m.exec(chart)[1];
    await open({
      'components/ventas.js': `const { piece } = UXDriven;\n${chart}`,
      'screens/inicio.js': `import '../components/ventas.js'; const { html } = UXDriven;
        export const data = { meses: ['ene'], series: [{ data: [1] }], ver: true };
        export const template = (data) => html\`<button type="button" @click="sumar">Sumar</button><button type="button" @click="quitar">Quitar</button>\${data.ver && ${use}}\`;
        export const actions = { sumar({ data }) { data.meses.push('feb'); }, quitar({ data }) { data.ver = false; } };`,
    });
    await page.getByRole('button', { name: 'Sumar' }).click();
    await page.getByRole('button', { name: 'Quitar' }).click();
    await page.waitForFunction(() => window.log.includes('fuera'));
    assert.deepEqual(await run(() => window.log), ['nueva', 'ene', 'ene,feb', 'fuera']);
    assert.deepEqual(logs, []);
  });

  test('YouTube y Spotify, y nada de otro sitio', async () => {
    await page.route(/youtube|spotify/, (route) => route.fulfill({ contentType: 'text/html; charset=utf-8', body: 'vídeo' }));
    const uses = [...video.matchAll(/^\/\/ (\$\{.*\})$/gm)].map((match) => match[1]);
    assert.equal(uses.length, 2);
    await open({
      'components/video.js': video,
      'screens/inicio.js': `import { video } from '../components/video.js'; export const template = () => UXDriven.html\`${uses.join('')}\${video('https://malo.example/x', 'x')}\`;`,
    });
    await page.getByText('Algo salió mal').waitFor();
    assert.deepEqual(await page.locator('iframe').evaluateAll((all) => all.map(({ src, title }) => [new URL(src).hostname, title])), [['www.youtube-nocookie.com', 'Big Buck Bunny'], ['open.spotify.com', 'La canción']]);
    assert.match(logs.join('\n'), /Vídeo no permitido: malo\.example/);
  });

  test('la firma', async () => {
    await open({
      'components/firma.js': signature,
      'screens/inicio.js': `import { firma } from '../components/firma.js'; export const data = { imagen: '' };
        export const template = ({ imagen }) => UXDriven.html\`\${firma('firmar')}<p>\${imagen.slice(0, 14)}</p>\`;
        export const actions = { firmar({ data, value }) { data.imagen = value; } };`,
    });
    const box = await page.locator('canvas').boundingBox();
    await page.mouse.move(box.x + 10, box.y + 10);
    await page.mouse.down();
    await page.mouse.move(box.x + 60, box.y + 40, { steps: 4 });
    await page.mouse.up();
    await page.getByText('data:image/png').waitFor();
    assert.ok(await page.locator('canvas').evaluate((canvas) => canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data.some(Boolean)));
    assert.deepEqual(logs, []);
  });

  test('al pasar el ratón', async () => {
    const [row, action] = [...hover.matchAll(/^\/\/ (<li.*|asomar\(.*)$/gm)].map((match) => match[1]);
    await open({
      'components/asomar.js': hover,
      'screens/inicio.js': `import '../components/asomar.js'; const { html } = UXDriven;
        export const data = { visto: null, discos: [{ id: 1, nombre: 'Uno' }, { id: 2, nombre: 'Dos' }] };
        export const template = ({ visto, discos }) => html\`<ul>\${discos.map((disco) => html\`${row}\`)}</ul><p>Visto: \${visto ?? 'nada'}</p>\`;
        export const actions = { ${action} };`,
    });
    await page.getByText('Dos').hover();
    await page.getByText('Visto: 2').waitFor();
    await page.getByText('Visto').hover();
    await page.getByText('Visto: nada').waitFor();
    assert.deepEqual(logs, []);
  });
});
