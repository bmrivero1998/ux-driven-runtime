/**
 * Escribe cada pantalla pública ya pintada en su HTML: se ve antes de que llegue el JavaScript, y `createApp` sigue con
 * esos mismos nodos. Las pantallas las pinta la propia app en otro proceso de Node, con sus datos iniciales.
 * Guía: docs/tools.md
 */
const { fork } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');
const { injectHead, rewriteTags } = require('./html');
const { finishTags, insideOf, problemIn } = require('./html-text');
const { isFile } = require('./http');

const TIMEOUT = 10000;
/** En Node no hay `location`: se usa este origen y luego se quita. */
const ORIGIN = 'http://prerender.invalid';

const escapeText = (text) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
const inScript = (value) => JSON.stringify(value).replaceAll('<', '\\u003c').replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029');

/**
 * Va justo detrás de la pantalla. Si la URL es de otra (el servidor responde index.html a todo), la quita antes de que se
 * vea. Si no, hasta que arranque la app: ningún formulario se envía solo, y se vuelve a donde estaba la página.
 */
const guard = (url) =>
  `<script>{const e=document.currentScript.previousElementSibling,u=${inScript(url)};let p;try{p=decodeURIComponent(location.pathname).replace(/\\/+$/,'')}catch{}` +
  `if(u!==null&&p!==u){e.remove();for(const a of document.querySelectorAll('a[aria-current="page"]'))a.removeAttribute('aria-current')}` +
  `else{e.addEventListener('submit',v=>v.preventDefault());` +
  `for(const t of['wheel','touchmove','keydown','mousedown'])addEventListener(t,()=>e.setAttribute('data-ux-moved',''),{once:true,passive:true});` +
  `const y=history.state&&history.state.scroll;if(y>0)scrollTo({top:y,behavior:'instant'})}}</script>`;

/** Ejecuta la app y recoge lo que va diciendo. Nunca falla: devuelve lo que haya. */
async function runApp(job, outputs, base) {
  const folder = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ux-prerender-')));
  try {
    fs.writeFileSync(path.join(folder, 'package.json'), '{"type":"module"}');
    const names = [...outputs.keys()];
    const place = (name) => pathToFileURL(path.join(folder, path.basename(name))).href;
    for (const name of names) {
      let code = String(outputs.get(name)).replace(/(new URL\((["'`])(?:(?!\2).)*\2,)location\.origin\)/g, `$1"${ORIGIN}")`);
      for (const other of names) for (const quote of ['"', "'", '`']) code = code.replaceAll(`${quote}${base}/${other}${quote}`, `"${place(other)}"`);
      fs.writeFileSync(path.join(folder, path.basename(name)), code);
    }
    const entries = job.entries.map((url) => place(url));
    const found = { routes: [] };
    await new Promise((resolve) => {
      const child = fork(path.join(__dirname, 'prerender-child.js'), [], { execArgv: [], stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });
      const timer = setTimeout(() => {
        found.problem ??= `la app no terminó de ejecutarse en ${TIMEOUT / 1000} segundos`;
        child.kill('SIGKILL');
      }, TIMEOUT);
      child.on('message', ({ app, route, problem, done }) => {
        if (app) found.app = app;
        if (route) found.routes.push(route);
        if (problem) found.problem = problem;
        found.done ||= done;
      });
      const end = (error) => {
        clearTimeout(timer);
        if (!found.done) found.problem ??= `la app se cerró antes de terminar${error?.message ? ` (${error.message})` : ''}`;
        resolve();
      };
      child.on('error', end);
      child.on('exit', () => end());
      child.send({ ...job, entries }, () => undefined);
    });
    // Una ruta de esta carpeta en el HTML no serviría a nadie.
    for (const route of found.routes) if (JSON.stringify(route).includes(pathToFileURL(folder).href)) Object.assign(route, { problem: 'usa import.meta.url con una ruta que no es fija' });
    return found;
  } finally {
    await fs.promises.rm(folder, { recursive: true, force: true }).catch(() => undefined);
  }
}

/** El archivo de una ruta: `/a/b` es `a/b.html`. `null` si no puede tener uno. */
function fileOf(route) {
  const parts = route.split('/').filter(Boolean);
  if (parts.length === 0) return 'index.html';
  return parts.some((part) => part.startsWith('.') || /[\x00-\x1f\\:*?"<>|%#]/.test(part)) ? null : `${parts.join('/')}.html`;
}

/**
 * @param {object} options
 * @param {string} options.html       index.html, ya compilado
 * @param {string[]} options.entries  las URL de sus módulos
 * @param {Map} options.outputs       su código, por el nombre de cada archivo
 * @param {string} options.base
 * @param {string} options.renderer   archivo prerender.mjs, que está junto al widget
 * @param {string[]} options.taken    los archivos que ya se publican
 * @returns las páginas, por su nombre, y los avisos
 */
async function prerender({ html, entries, outputs, base, renderer, taken }) {
  const pages = new Map();
  const warnings = [];
  const skip = (reason, route) => {
    warnings.push(`${route ? `La pantalla "${route}" no se escribe` : 'Las pantallas no se escriben'} en el HTML: ${reason}. Funciona igual, y se ve cuando carga el JavaScript.`);
    return { pages, warnings };
  };
  if (entries.length === 0 || ![...outputs.values()].some((code) => /\bcreateApp\b/.test(String(code)))) return { pages, warnings };
  if (/http-equiv=["']?content-security-policy/i.test(html)) return skip('la página tiene una Content-Security-Policy en un <meta>');
  if (!isFile(renderer)) return skip(`falta ${renderer}`);

  const texts = new Set();
  let language = '';
  rewriteTags(html, ({ name, attributes }) => {
    if (name === 'html') language = attributes.lang ?? '';
    if (attributes['data-text']) texts.add(attributes['data-text'].trim());
  });
  const { app, routes, problem } = await runApp({ renderer: pathToFileURL(renderer).href, entries, language, texts: [...texts] }, outputs, base);
  if (!app) return problem ? skip(problem) : { pages, warnings };
  const place = insideOf(html, app.root);
  if (!place) return skip(`"root" es "${app.root}", y no se encuentra en index.html un elemento así que lo pueda contener`);
  if (/<script/i.test(html.slice(place.start, place.end))) return skip(`el elemento "${app.root}" tiene scripts dentro`);

  const root = app.base === undefined ? base : `/${app.base.replace(/^\/+|\/+$/g, '')}`.replace(/^\/$/, '');
  const patterns = app.paths.filter((route) => route.startsWith('/')).map((route) => route.split('/').filter(Boolean));
  /** Un enlace a una pantalla, con la carpeta del sitio: sin la app no hay quien se la ponga. */
  const hrefOf = (href) => {
    if (!root || !/^\/(?!\/)/.test(href) || href === root || href.startsWith(`${root}/`)) return href;
    const parts = href.split(/[?#]/)[0].split('/').filter(Boolean);
    return patterns.some((route) => route.length === parts.length && route.every((part, i) => part[0] === ':' || part === parts[i])) ? root + href : href;
  };
  // Con rutas ya se adelanta: ver `preloadRoute` en build-app.js. Una sola pantalla esperaría a que se ejecute index.js.
  const only = app.hasRoutes ? undefined : [...outputs.values()].map((code) => /\bscreen:\(\)=>import\(["']([^"']+)["']\)/.exec(String(code))?.[1]).find(Boolean);
  const used = new Set(taken.map((name) => name.toLowerCase()));
  used.delete('index.html');

  for (const route of routes) {
    const label = route.path || '/';
    const file = fileOf(route.path);
    const reason =
      route.problem ??
      (route.fields.some(({ isConditional }) => isConditional) ? 'tiene campos con showIf o hideIf, que se preparan en el navegador' : problemIn(route.html)) ??
      (/<\/style/i.test(route.css) ? 'su CSS contiene </style' : undefined) ??
      (!file ? 'su ruta no puede ser el nombre de un archivo' : used.has(file.toLowerCase()) || (file === 'index.html' && pages.has(file)) || (/^index\.html$/i.test(file) && label !== '/') ? `ya hay un archivo ${file}` : undefined);
    if (reason) {
      skip(reason, label);
      continue;
    }
    used.add(file.toLowerCase());
    pages.set(file, pageOf(route));
  }
  if (problem) skip(problem);
  return { pages, warnings };

  function pageOf(route) {
    const url = root + (route.path ? `/${route.path.split('/').filter(Boolean).join('/')}` : '').replace(/\/$/, '');
    // Como los pinta el visor: createView en ux-driven-viewer.component.ts y dynamic-viewer.component.ts.
    const css = route.css ? `<style id="dynamic-style-viewer-${escapeText(route.id).replaceAll('"', '&quot;')}">${route.css}</style>` : '';
    const painted =
      `<ux-driven-viewer data-ux-prerender="${route.path.replaceAll('&', '&amp;').replaceAll('"', '&quot;')}" tabindex="-1" style="outline: none;"><style>${route.baseCss}</style>` +
      `<div style="display: grid; grid-template-columns: repeat(12, 1fr); gap: ${app.gridGap}px; width: 100%;">` +
      `<app-dynamic-viewer class="${route.scopeClass.replaceAll('&', '&amp;').replaceAll('"', '&quot;')}" style="grid-column: span 12;"><div>${css}${finishTags(route.html, route.fields, hrefOf)}</div></app-dynamic-viewer></div></ux-driven-viewer>`;

    const outside = (part) => finishPage(part, url || '/');
    let page = `${outside(html.slice(0, place.start))}${painted}${guard(app.hasRoutes ? url : null)}${outside(html.slice(place.end))}`.replaceAll(ORIGIN, '');
    if (route.title) {
      let done = false;
      page = rewriteTags(page, ({ name }) => (name === 'title' && !done ? ((done = true), { content: escapeText(route.title) }) : null));
      if (!done) page = injectHead(page, `<title>${escapeText(route.title)}</title>`);
    }
    return page;
  }

  /** Lo que `createApp` cambia fuera de la app: el idioma, el enlace a esta pantalla, los `data-text` y las hojas de estilo. */
  function finishPage(part, url) {
    const isHere = (href) => href.replace(/\?.*$/, '').replace(/(?!^)\/+$/, '') === url;
    const links = app.stylesheets.map((href) => `<link rel="stylesheet" href="${String(href).replaceAll('&', '&amp;').replaceAll('"', '&quot;')}">`).join('') + (only ? `<link rel="modulepreload" href="${only}">` : '');
    return rewriteTags(part, ({ name, attributes }) => {
      if (name === 'html' && app.locale) return { attributes: { lang: app.locale, dir: isRightToLeft(app.locale) ? 'rtl' : 'ltr' } };
      if (name !== 'a' || !attributes.href) return null;
      const href = hrefOf(attributes.href);
      return { attributes: { ...(href === attributes.href ? {} : { href }), 'aria-current': isHere(href) ? 'page' : null } };
    })
      .replace(/(<([a-z][\w-]*)\b[^<>]*\sdata-text=(?:"([^"]*)"|'([^']*)')[^<>]*>)[^<]*(?=<\/\2\s*>)/gi, (found, tag, _, double, single) => {
        const text = app.texts[(double ?? single).trim()];
        return text === undefined ? found : tag + escapeText(text);
      })
      .replace(/<\/head\s*>/i, (tag) => links + tag);
  }
}

const isRightToLeft = (locale) => ['Arab', 'Hebr', 'Thaa', 'Syrc', 'Nkoo', 'Adlm', 'Rohg'].includes(new Intl.Locale(locale).maximize().script ?? '');

module.exports = { prerender };
