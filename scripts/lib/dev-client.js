/**
 * Lo añade el servidor de desarrollo a cada página: la recarga al guardar y, con
 * `?overlay`, muestra los errores en ella. No forma parte del widget ni de lo publicado.
 *
 * De dónde salen los errores:
 *   - el servidor, que revisa los archivos al guardar (sintaxis, imports)
 *   - el navegador: errores y promesas sin capturar, archivos que no cargan
 *   - el motor: su evento `errorOccurred` y lo que él escribe en la consola
 */
(() => {
  const params = new URL(document.currentScript.src).searchParams;
  /** Del servidor. Si hay, son la causa de los demás y se muestran solos. */
  let problems = [];
  /** De la página: `{ title, text, file, line, column, code }`. */
  let entries = [];
  let closePanel = () => {};

  new EventSource(`/__reload?v=${params.get('v')}`).addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    if (message.reload) return location.reload();
    problems = message.problems;
    if (params.has('overlay')) paint();
  });
  if (!params.has('overlay')) return;

  // --- Qué se muestra ---------------------------------------------------------

  const WIDGET = /\/ux-driven-viewer[^/]*\.js/;
  /**
   * El `code` de los avisos de `errorOccurred` que son para quien usa la app, o que ya tienen su propia
   * pantalla (docs/errors.md). No son errores de programación. En la consola salen como `info`, que aquí no se mira.
   */
  const FOR_THE_USER = ['form-invalid', 'form-pending', 'load-failed'];
  /** Avisos del motor sobre código mal escrito, que van siempre en español. Los demás (guardado, librerías externas...) se quedan en la consola. */
  const ABOUT_THE_CODE = /^(\[app\]|\[html\]|\[i18n\] Falta|\[UXWidget\] La pantalla|SYNC_SVC|DynamicViewer |"session\.(mode|storage|key)"|"save\.storage")/;
  const PREFIX = /^(\[app\]|\[UXWidget\]( Error:)?|DynamicViewer \([^)]*\):|\[[\w-]+\])\s*/;

  function report(message, error, place) {
    const text = String(message || 'Error sin mensaje').replace(PREFIX, '').replace(PREFIX, '');
    if (error?.name === 'AbortError' || error?.name === 'HttpErrorResponse') return;
    if (error?.name === 'HttpError' && error.kind === 'aborted') return; // la canceló la propia app
    // El mismo error llega por varios caminos: se queda con el texto más completo.
    let entry = entries.find(
      (other) => (other.text.includes(text) || text.includes(other.text)) && !(error?.stack && other.stack && error.stack !== other.stack),
    );
    // Uno que se repite sin parar no vuelve a pintar el panel: no se podría leer ni cerrar.
    if (entry && entry.text.length >= text.length && (entry.stack || !error?.stack)) return;
    if (!entry) entries.push((entry = {}));
    if (!(entry.text?.length >= text.length)) entry.text = text;
    entry.stack ??= error?.stack;
    if (error?.name && error.name !== 'Error') entry.title = error.name;
    paint();
    if (!entry.file) {
      locate(error, text, place).then((found) => {
        if (!found || entry.file) return;
        Object.assign(entry, found);
        paint();
      });
    }
  }

  const isError = (value) => value instanceof Error || value instanceof DOMException;

  window.addEventListener(
    'error',
    (event) => {
      const element = event.target;
      if (element instanceof HTMLScriptElement || element.rel === 'stylesheet') {
        report(`No se pudo cargar ${element.src || element.href}`);
      } else if (event.message && (event.error || event.filename) && !/ResizeObserver loop/.test(event.message)) {
        if (/^\w+-extension:/.test(event.filename)) return;
        report(isError(event.error) ? event.error.message : event.message, event.error, event);
      }
    },
    true,
  );
  window.addEventListener('unhandledrejection', ({ reason }) => report(isError(reason) ? reason.message : `Promesa rechazada: ${describe(reason)}`, reason));
  // No burbujea, pero en captura sí pasa por aquí.
  window.addEventListener('errorOccurred', (event) => typeof event.detail === 'string' && !FOR_THE_USER.includes(event.code) && report(event.detail), true);

  for (const level of ['error', 'warn']) {
    const original = console[level];
    console[level] = (...args) => {
      original.apply(console, args);
      // Solo lo que escribe el motor: la consola de la app es de quien la programa.
      const caller = new Error().stack.split('\n').filter((line) => /:\d+/.test(line))[1] ?? '';
      if (!WIDGET.test(caller)) return;
      const error = args.find(isError);
      const text = args.filter((arg) => typeof arg === 'string').join(' ');
      if (level === 'warn' && !ABOUT_THE_CODE.test(text)) return;
      report(error ? `${text} ${error.message}`.trim() : text, error);
    };
  }

  function describe(value) {
    try {
      return typeof value === 'object' ? JSON.stringify(value) : String(value);
    } catch {
      return String(value);
    }
  }

  // --- En qué línea -----------------------------------------------------------

  const isOwn = (url) => url.origin === location.origin && !WIDGET.test(url.pathname) && !url.pathname.startsWith('/__dev');
  const fileName = (url) => (/\.\w+$/.test(url.pathname) ? decodeURIComponent(url.pathname.slice(1)) : 'index.html');

  async function locate(error, text, place) {
    const source = (url) => fetch(url).then((response) => (response.ok ? response.text() : ''));
    const at = async (address, line, column) => {
      const url = new URL(address);
      if (!isOwn(url) || !line) return null;
      return { file: fileName(url), line, column, code: (await source(url.href)).split('\n')[line - 1] };
    };
    for (const [, address, line, column] of String(error?.stack ?? '').matchAll(/(https?:\/\/[^\s()]+?):(\d+):(\d+)/g)) {
      const found = await at(address, Number(line), Number(column));
      if (found) return found;
    }
    if (place?.filename) return at(place.filename, place.lineno, place.colno);

    // Un `{{ dato }}` o una constante mal escritos no tienen línea: se buscan en los archivos cargados.
    const literal = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const template = /^"\{\{ (.+?) \}\}"/s.exec(text)?.[1];
    const constant = /exporta ([\w$]+).*, que no se usa/.exec(text)?.[1];
    const event = /^((?:@|on)[\w.:-]+=)"(.+?)" /s.exec(text);
    const action = /la acción de @\w+="(.+?)"/.exec(text)?.[1];
    let wanted;
    if (template) wanted = new RegExp(`\\{\\{\\s*${literal(template)}\\s*\\}\\}|data-text=["']\\s*${literal(template)}`);
    else if (constant) wanted = new RegExp(`export\\s.*\\b${literal(constant)}\\b`);
    else if (event) wanted = new RegExp(`${literal(event[1])}["']?${literal(event[2])}`, 'i');
    else if (action) wanted = new RegExp(`(@click|@input|@change|data-dynamic-action)=["']?${literal(action)}["'(\\s>]`);
    if (!wanted) return null;
    const scripts = performance.getEntriesByType('resource').map(({ name }) => new URL(name)).filter((url) => isOwn(url) && /\.m?js$/.test(url.pathname));
    for (const url of [...scripts, new URL(location.href)]) {
      const code = await source(url.href);
      const match = wanted.exec(code);
      if (!match) continue;
      const line = code.slice(0, match.index).split('\n').length;
      return { file: fileName(url), line, column: match.index - code.lastIndexOf('\n', match.index - 1), code: code.split('\n')[line - 1] };
    }
    return null;
  }

  // --- El panel ---------------------------------------------------------------

  // `!important` en `:host` gana a cualquier regla de la página.
  const STYLES = `
    :host { all: initial !important; position: fixed !important; inset: auto 0 0 0 !important; z-index: 2147483647 !important;
      display: block !important; width: auto !important; max-width: none !important; height: auto !important; }
    section { box-sizing: border-box; max-height: 70vh; overflow: auto; padding: 12px 16px 16px; border-top: 4px solid #ff6b6b;
      background: #1b1d23; color: #f3f4f6; font: 14px/1.5 system-ui, sans-serif; box-shadow: 0 -8px 32px #0006; }
    header { display: flex; gap: 12px; align-items: center; justify-content: space-between; }
    h2 { margin: 0; font-size: 15px; color: #ff9b9b; }
    button { flex: none; padding: 6px 12px; border: 1px solid #6b7280; border-radius: 6px; background: none; color: inherit; font: inherit; cursor: pointer; }
    button:focus-visible, a:focus-visible { outline: 2px solid #8ecbff; outline-offset: 2px; }
    article { margin-top: 12px; padding-top: 12px; border-top: 1px solid #374151; }
    p { margin: 0 0 4px; white-space: pre-wrap; overflow-wrap: anywhere; }
    a { color: #8ecbff; font-family: ui-monospace, monospace; font-size: 13px; overflow-wrap: anywhere; }
    pre { margin: 8px 0 0; padding: 8px 12px; overflow-x: auto; border-radius: 6px; background: #0b0c10; font: 13px/1.5 ui-monospace, monospace; tab-size: 2; }
    footer { margin-top: 12px; color: #b6bcc8; font-size: 13px; }`;

  /** Los textos van siempre con `textContent`: un mensaje nunca se interpreta como HTML. */
  function create(tag, text, ...children) {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    element.append(...children);
    return element;
  }

  function article({ title, text, file, line, column, code }) {
    const element = create('article', '', create('p', title ? `${title}: ${text}` : text));
    if (file) {
      const link = create('a', `${file}:${line}${column ? `:${column}` : ''}`);
      link.href = `/${encodeURI(file)}`;
      link.target = '_blank';
      element.append(link);
    }
    if (code?.trim()) {
      const indent = /^\s*/.exec(code)[0].length;
      const pointer = column > indent ? `\n${' '.repeat(column - 1 - indent)}^` : '';
      element.append(create('pre', code.slice(indent, indent + 400) + (column - indent < 400 ? pointer : '')));
    }
    return element;
  }

  function paint() {
    closePanel();
    const shown = problems.length > 0 ? problems : entries;
    if (shown.length === 0) return;
    const host = document.createElement('ux-dev-errors');
    const root = host.attachShadow({ mode: 'open' });
    const sheet = new CSSStyleSheet(); // así funciona también con una CSP estricta
    sheet.replaceSync(STYLES);
    root.adoptedStyleSheets = [sheet];

    const close = create('button', 'Cerrar (Esc)');
    close.type = 'button';
    close.addEventListener('click', dismiss);
    const panel = create(
      'section',
      '',
      create('header', '', create('h2', shown.length === 1 ? '1 error' : `${shown.length} errores`), close),
      ...shown.slice(0, 10).map(article),
      create('footer', 'Corrige el archivo y guarda: esto desaparece solo. Solo se ve en desarrollo.'),
    );
    panel.setAttribute('role', 'alert');
    root.append(panel);
    // Fuera de <body>, que la app puede sustituir. Con una ventana abierta, dentro de ella: fuera no se podría pulsar.
    parent().append(host);
    // En la capa superior, por encima de todo lo demás.
    host.popover = 'manual';
    host.showPopover?.();
    window.addEventListener('keydown', onKey, true);
    closePanel = () => {
      window.removeEventListener('keydown', onKey, true);
      host.remove();
      closePanel = () => {};
    };
  }

  const parent = () => [...document.querySelectorAll('dialog:modal')].at(-1) ?? document.documentElement;
  // Se abrió o se cerró una ventana: el panel pasa a la que quede encima.
  new MutationObserver(() => {
    const host = document.querySelector('ux-dev-errors');
    if (host ? host.parentElement !== parent() : problems.length + entries.length > 0) paint();
  }).observe(document.documentElement, { subtree: true, attributeFilter: ['open'] });

  function onKey(event) {
    if (event.key !== 'Escape') return;
    event.stopImmediatePropagation();
    event.preventDefault();
    dismiss();
  }

  /** Se vuelve a abrir si aparece otro error. */
  function dismiss() {
    entries = [];
    problems = [];
    closePanel();
  }
})();
