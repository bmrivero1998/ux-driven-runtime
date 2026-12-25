/**
 * Servidor de desarrollo con recarga automática, en http://localhost:4200
 *   npm start             tu app (carpeta `app/`)
 *   npm run playground    ejemplos y visor de eventos, para desarrollar el motor
 * Las peticiones a /api van a tu API en http://localhost:3001 o, si ahí no hay nada, a la de
 * demostración (`mock-api.js`). Se cambia en `ux.config.mjs`. Otro puerto: `npm start -- --port 5000`.
 *
 * El servidor está en `lib/dev-server.js`. Aquí solo se compila el widget desde su código TypeScript.
 */
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');
const { languageOptions, widgetOptions } = require('./build');
const { run } = require('./lib/cli');
const { loadConfig } = require('./lib/config');
const { startDevServer } = require('./lib/dev-server');
const { findFile, sendFile } = require('./lib/http');
const { apiOrDemo } = require('./mock-api');

const root = path.join(__dirname, '..');
const isPlayground = process.argv[2] === 'playground';
const widget = path.join(root, 'dist/.dev', isPlayground ? 'playground.js' : 'ux-driven-viewer.js');

/** Escribe el widget de una vez (para que nadie lea medio archivo) y solo si cambió. */
const save = {
  name: 'guardar',
  setup: (build) =>
    build.onEnd(({ outputFiles }) => {
      const code = outputFiles?.[0]?.contents;
      if (!code || (fs.existsSync(widget) && fs.readFileSync(widget).equals(code))) return;
      const draft = `${widget}.${process.pid}`;
      fs.mkdirSync(path.dirname(widget), { recursive: true });
      fs.writeFileSync(draft, code);
      fs.renameSync(draft, widget);
    }),
};

(async () => {
  const context = await esbuild.context({
    ...widgetOptions,
    ...(isPlayground ? { entryPoints: [path.join(root, 'projects/playground/src/main.ts')] } : {}),
    sourcemap: 'inline',
    write: false,
    logLevel: 'warning',
    plugins: [...widgetOptions.plugins, save],
  });
  await esbuild.build({ ...languageOptions, outdir: path.dirname(widget), logLevel: 'warning' });
  await context.rebuild();
  await context.watch();

  const defaults = { proxy: { '/api': apiOrDemo } };
  if (!isPlayground) return run(['dev', ...process.argv.slice(3)], { widget, defaults });

  const config = await loadConfig(undefined, { defaults });
  const example = (req, res) => sendFile(res, findFile(path.join(root, 'examples'), req.url));
  const { url } = await startDevServer({
    ...config,
    app: path.join(root, 'projects/playground/src'),
    widget,
    widgetUrl: '/main.js',
    proxy: { ...config.proxy, '/schemas': example, '/screens': example },
    overlay: false, // los ejemplos con errores están hechos a propósito
  });
  console.log(`Playground en ${url}`);
})().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
