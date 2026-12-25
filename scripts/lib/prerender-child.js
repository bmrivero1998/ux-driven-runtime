/**
 * El proceso donde `prerender.js` ejecuta la app para obtener el HTML de sus pantallas. Va aparte porque es el código
 * de la app: puede fallar, no terminar o dejar algo abierto, y la compilación tiene que seguir.
 */
const { scopeInNode, usedRules } = require('./css-in-node');
const { connectControls } = require('./html-text');

// Lo que falle por detrás (una petición, un temporizador) no impide pintar.
process.on('uncaughtException', () => {});
process.on('unhandledRejection', () => {});

const messageOf = (error) => String(error?.message ?? error).split('\n')[0];

/** `{ renderer, entries, language, texts }` -> `{ app }`, un `{ route }` por cada pantalla y `{ done }`. */
async function run({ renderer, entries, language, texts }) {
  globalThis.UX_DEV = false;
  const ux = await import(renderer);
  ux.useControls(connectControls);
  let failure;
  for (const entry of entries) {
    try {
      await import(entry);
    } catch (error) {
      failure ??= error;
    }
  }
  const [config] = ux.calls;
  if (!config) return failure && process.send({ problem: `index.js necesita el navegador (${messageOf(failure)})` });
  if (ux.calls.length > 1) return process.send({ problem: 'hay más de un createApp' });
  if (ux.languagesOf(config).length > 1) return process.send({ problem: 'la app tiene varios idiomas' });
  if (config.root !== undefined && typeof config.root !== 'string') return process.send({ problem: '"root" no es un selector' });

  const locale = await ux.configure(config, language);
  const routes = ux.routesOf(config);
  process.send({
    app: {
      root: config.root ?? '#app',
      base: config.base,
      hasRoutes: !!config.routes,
      paths: routes.map(({ path }) => path),
      gridGap: Number(config.viewer?.gridGap) || 0,
      stylesheets: config.stylesheets ?? [],
      locale,
      texts: Object.fromEntries(texts.map((path) => [path, ux.pageText(config, path)])),
    },
  });
  for (const { path, target, isPublic } of routes) {
    if (!isPublic) continue;
    try {
      const { css, ...screen } = await ux.renderRoute(config, path, target);
      const { html, styles } = require('./html-text').takeStyles(screen.html);
      const own = [css, styles].filter(Boolean).join('\n');
      process.send({ route: { ...screen, path, html, css: own.trim() && scopeInNode(ux.scopeCss, own, screen.scopeClass), baseCss: usedRules(ux.baseCss, html) } });
    } catch (error) {
      process.send({ route: { path, problem: `su código necesita el navegador (${messageOf(error)})` } });
    }
  }
}

process.once('message', (job) => {
  run(job)
    .catch((error) => process.send({ problem: messageOf(error) }))
    .finally(() => process.send({ done: true }, () => process.exit(0)));
});
