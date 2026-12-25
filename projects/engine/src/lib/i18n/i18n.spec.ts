import { Observer } from '../reactive/reactive';
import { screen, screenTitle } from '../authoring/screen';
import { html } from '../authoring/authoring';
import { expandComponents } from '../components/expand-components';
import { HttpError } from '../http/http';
import en from './en';
import { es } from './es';
import { I18nConfig, Messages, createT, i18n, localize, t, text } from './i18n';

const wait = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

describe('i18n', () => {
  const page = document.documentElement;
  const original = { lang: page.lang, dir: page.dir };
  let warn: jasmine.Spy;

  const configure = (config: I18nConfig) => i18n.configure({ locale: 'es', ...config });
  beforeEach(() => (warn = spyOn(console, 'warn')));
  afterEach(async () => {
    await i18n.configure({ locale: 'es' });
    localStorage.removeItem('idioma-prueba');
    Object.assign(page, original);
  });

  it('busca la clave tal cual o por grupos, pone los parámetros y elige el plural', async () => {
    await configure({ messages: { es: { 'a.b': 'junto', a: { b: 'grupo', c: 'Hola {nombre}, {otro}' }, n: { one: '{n} caja', other: '{n} cajas' } } } });
    expect([t('a.b'), t('a.c', { nombre: 'Ana' })]).toEqual(['junto', 'Hola Ana, {otro}']);
    expect([0, 1, 2].map((n) => t('n', { n }))).toEqual(['0 cajas', '1 caja', '2 cajas']);
  });

  it('una clave que falta se muestra y se avisa una sola vez; un grupo no es un texto', async () => {
    await configure({ messages: { es: { menu: { inicio: 'Inicio' } } } });
    expect([t('nada'), t('nada'), t('menu'), t('constructor')]).toEqual(['nada', 'nada', 'menu', 'constructor']);
    expect(warn.calls.allArgs().filter(([message]) => message.includes('"nada"')).length).toBe(1);
  });

  it('busca en el idioma, en el idioma sin país y en `fallback`', async () => {
    await configure({ locale: 'es-MX', fallback: 'en', messages: { 'es-MX': { a: 'mx' }, es: { a: 'es', b: 'es' }, en: { a: 'en', b: 'en', c: 'en' } } });
    expect([t('a'), t('b'), t('c')]).toEqual(['mx', 'es', 'en']);
    expect(warn).not.toHaveBeenCalled();
  });

  it('los textos del framework: los de la app ganan, y a otro idioma sin ellos se le avisa una vez', async () => {
    await configure({ messages: { es: { 'ux.accept': 'Vale' }, en: { ux: en, 'ux.close': 'Dismiss' }, fr: { a: 'a' } } });
    expect([text('accept'), text('cancel')]).toEqual(['Vale', 'Cancelar']);
    i18n.locale = 'en';
    expect([text('accept'), text('close'), new HttpError({ kind: 'network' }).message]).toEqual(['OK', 'Dismiss', en.http.network]);
    expect(warn).not.toHaveBeenCalled();
    i18n.locale = 'fr';
    expect([text('accept'), text('cancel')]).toEqual(['Aceptar', 'Cancelar']);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('el inglés tiene los mismos parámetros que el español en cada texto', () => {
    const params = (value: unknown): unknown =>
      typeof value === 'string' ? (value.match(/\{\w+\}/g) ?? []).sort() : Object.fromEntries(Object.entries(value as object).map(([key, inner]) => [key, params(inner)]));
    expect(params(en)).toEqual(params(es));
  });

  it('un idioma se descarga al usarlo: `locale` cambia al tenerlo, y cuenta el último que se pidió', async () => {
    const load = jasmine.createSpy('load').and.callFake(() => wait(20).then(() => ({ default: { hola: 'Hello' } })));
    await configure({ messages: { es: { hola: 'Hola' }, en: load } });
    expect(load).not.toHaveBeenCalled();
    i18n.locale = 'en';
    expect([i18n.locale, t('hola')]).toEqual(['es', 'Hola']);
    await wait(40);
    expect([i18n.locale, t('hola'), page.lang]).toEqual(['en', 'Hello', 'en']);
    i18n.locale = 'es';
    i18n.locale = 'en';
    expect([i18n.locale, load.calls.count()]).toEqual(['en', 1]);
  });

  it('si la descarga falla, sigue el que había; al empezar, el de `fallback`', async () => {
    const error = spyOn(console, 'error');
    const messages = { es: { hola: 'Hola' }, en: () => Promise.reject(new Error('sin red')) };
    await configure({ messages });
    i18n.locale = 'en';
    await wait();
    expect(i18n.locale).toBe('es');
    expect(error).toHaveBeenCalledWith('[i18n] No se pudieron cargar los textos de "en".', jasmine.any(Error));
    await configure({ locale: 'en', fallback: 'es', messages });
    expect([i18n.locale, t('hola')]).toEqual(['es', 'Hola']);
  });

  it('si la descarga falla al empezar y no hay `fallback`, usa los textos que ya tenga', async () => {
    spyOn(console, 'error');
    await configure({ locale: 'en', messages: { fr: () => ({}), es: { hola: 'Hola' }, en: () => Promise.reject(new Error('sin red')) } });
    expect([i18n.locale, t('hola')]).toEqual(['es', 'Hola']);
  });

  it('al configurar otra vez, se ven los textos de antes hasta que llegan los nuevos', async () => {
    await configure({ messages: { es: { hola: 'Hola' } } });
    let send!: (messages: Messages) => void;
    const lazy = () => new Promise<Messages>((resolve) => (send = resolve));
    const ready = i18n.configure({ locale: 'en', messages: { en: lazy } });
    expect([t('hola'), i18n.locale]).toEqual(['Hola', 'es']);
    send({ hola: 'Hello' });
    await ready;
    expect([t('hola'), i18n.locale, warn.calls.count()]).toEqual(['Hello', 'en', 0]);
  });

  it('al configurar otra vez, cuenta lo último: ni una descarga anterior ni una elección que falla lo estropean', async () => {
    spyOn(console, 'error');
    await configure({ messages: { es: { hola: 'Hola' } } });
    const late = (text: string, ms: number) => () => wait(ms).then(() => ({ hola: text }));
    void i18n.configure({ locale: 'fr', messages: { fr: late('Bonjour', 30) } });
    const ready = i18n.configure({ locale: 'en', messages: { en: late('Hello', 10), it: () => Promise.reject(new Error('sin red')) } });
    i18n.locale = 'it';
    await ready;
    await wait(40);
    expect([t('hola'), i18n.locale]).toEqual(['Hello', 'en']);
  });

  it('al configurar otra vez, si no se pueden descargar, siguen los textos de antes', async () => {
    spyOn(console, 'error');
    await configure({ messages: { es: { hola: 'Hola' } } });
    let online = false;
    const en = () => (online ? Promise.resolve({ hola: 'Hello' }) : Promise.reject(new Error('sin red')));
    await i18n.configure({ locale: 'en', messages: { en } });
    expect([t('hola'), i18n.locale, warn.calls.count()]).toEqual(['Hola', 'es', 0]);
    online = true;
    i18n.locale = 'en';
    await wait();
    expect([t('hola'), i18n.locale]).toEqual(['Hello', 'en']);
  });

  it('`auto` usa el primero del navegador que tenga la app', async () => {
    spyOnProperty(navigator, 'languages').and.returnValue(['fr-FR', 'en-GB', 'es']);
    await configure({ locale: 'auto', messages: { es: {}, en: { a: 'x' } } });
    expect(i18n.locale).toBe('en-GB');
    await configure({ locale: 'auto', messages: { de: {}, it: {} }, fallback: 'it' });
    expect(i18n.locale).toBe('it');
  });

  it('`remember` guarda lo que elige el usuario; algo guardado que ya no vale se ignora', async () => {
    const config = { remember: 'idioma-prueba', messages: { es: {}, en: {} } };
    await configure(config);
    expect(localStorage.getItem('idioma-prueba')).toBeNull();
    i18n.locale = 'en';
    await configure(config);
    expect(i18n.locale).toBe('en');
    for (const broken of ['fr', 'en-@', '__proto__']) {
      localStorage.setItem('idioma-prueba', broken);
      await configure(config);
      expect(i18n.locale).toBe('es');
    }
  });

  it('pone `lang` y `dir` en la página, y rechaza lo que no es un idioma', async () => {
    await configure({ messages: { es: {}, ar: {}, 'az-Arab': {} } });
    for (const [locale, dir] of [['ar', 'rtl'], ['es', 'ltr'], ['az-Arab', 'rtl'], ['es-MX', 'ltr']]) {
      i18n.locale = locale;
      expect([page.lang, page.dir]).toEqual([locale, dir]);
    }
    expect(() => (i18n.locale = 'es_MX')).toThrowError(/"es_MX" no es un idioma/);
  });

  it('quien usa `t` se entera del cambio, también si son otros textos del mismo idioma', async () => {
    await configure({ messages: { es: { hola: 'Hola' }, en: { hola: 'Hello' } } });
    const seen: string[] = [];
    const read = () => observer.track(() => void seen.push(t('hola')));
    const observer = new Observer(read);
    read();
    i18n.locale = 'en';
    await wait();
    await configure({ locale: 'en', messages: { en: { hola: 'Hi' } } });
    await wait();
    observer.stop();
    expect(seen).toEqual(['Hola', 'Hello', 'Hi']);
  });

  it('`localize` actualiza lo que está fuera de las pantallas', async () => {
    await configure({ messages: { es: {}, en: { ux: en } } });
    const button = document.body.appendChild(localize(document.createElement('button'), 'accept'));
    localize(button, 'close', 'uxLabel');
    i18n.locale = 'en';
    expect([button.textContent, button.getAttribute('aria-label')]).toEqual(['OK', 'Close']);
    button.remove();
  });

  describe('en las pantallas', () => {
    beforeEach(() => configure({ messages: { es: { titulo: 'Mi <b>', menu: { ver: 'Ver' }, nombre: 'Nombre' } } }));
    const htmlOf = (section: ReturnType<typeof screen>) => expandComponents(section).htmlComponent;

    it('`{{ t.clave }}` en la plantilla y en el título, y `t()` en funciones y campos; siempre escapado', () => {
      expect(htmlOf(screen({ template: '<p>{{ t.titulo }}{{ t.menu.ver }}</p>' }))).toContain('<p>Mi &lt;b&gt;Ver</p>');
      expect(screenTitle({ title: '{{ t.menu.ver }}', template: '' }, {})).toBe('Ver');
      const module = {
        data: { n: 1 },
        fields: ({ t: translate, n }: any) => ({ nombre: { label: `${translate('nombre')} ${n}` } }),
        template: ({ t: translate, fields }: any) => html`<h1>${translate('titulo')}</h1>${fields.nombre}`,
      };
      expect(htmlOf(screen(module))).toContain('<h1>Mi &lt;b&gt;</h1>');
      expect(htmlOf(screen(module))).toContain('Nombre 1');
    });

    it('un dato de la pantalla que se llame `t` sigue siendo ese dato', () => {
      const onError = jasmine.createSpy('onError');
      expect(htmlOf(screen({ template: '{{ t.nombre }}' }, { t: { nombre: 'dato' } }, onError))).toContain('dato');
      expect(onError).not.toHaveBeenCalled();
    });

    it('en un servidor, cada petición pasa su propio `t`', () => {
      const messages = { es: { hola: 'Hola' }, en: { hola: 'Hello' } };
      const render = (locale: string) => htmlOf(screen({ template: '{{ t.hola }}' }, { t: createT({ locale, messages }) }));
      expect([render('en-US'), render('es')].map((result) => result?.includes('Hello'))).toEqual([true, false]);
      expect(t('nombre')).toBe('Nombre');
    });
  });
});
