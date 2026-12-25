/**
 * Los comandos `uxdriven dev | build | preview`. Son los mismos en un proyecto creado con
 * `npm create @uxdriven` y en este repositorio (`npm start`, `build:app`, `preview`).
 * Guía: docs/tools.md
 */
const { parseArgs } = require('util');
const { buildApp } = require('./build-app');
const { loadConfig } = require('./config');
const { startDevServer } = require('./dev-server');
const { startPreview } = require('./preview');

const COMMANDS = {
  dev: {
    flags: ['port', 'host'],
    async run(config) {
      const { url } = await startDevServer(config);
      console.log(`Tu app en ${url}`);
    },
  },
  build: { flags: ['base'], run: (config) => buildApp(config) },
  preview: {
    flags: ['port', 'host'],
    async run(config, flags) {
      // `port` de ux.config.mjs es el de `dev`: los dos pueden estar abiertos a la vez.
      const { url } = await startPreview({ ...config, port: flags.port || process.env.PORT ? config.port : undefined });
      console.log(`Vista previa en ${url}`);
    },
  },
};

const HELP = `Uso: uxdriven <comando> [opciones]

  dev       Sirve la app en http://localhost:4200 y recarga la página al guardar.
  build     Genera la app lista para publicar, en dist/app.
  preview   Sirve lo compilado como en producción, en http://localhost:4300.

Opciones
  --port <número>     Puerto (dev y preview).
  --host <dirección>  Quién puede entrar (dev y preview). Con 0.0.0.0, toda la red.
  --base <carpeta>    Carpeta del sitio donde se publica, como /mi-app (build).
  --help, -h          Esta ayuda.
  --version, -v       La versión.

Lo demás se configura en ux.config.mjs.
Guía: https://github.com/bmrivero1998/ux-driven-runtime/blob/main/docs/tools.md`;

function parse(args) {
  const text = { type: 'string' };
  const options = { port: text, host: text, base: text, help: { type: 'boolean', short: 'h' }, version: { type: 'boolean', short: 'v' } };
  // pnpm, yarn y bun pasan también el `--` que npm necesita. Con `strict`, los mensajes de error saldrían en inglés.
  const { values, positionals } = parseArgs({ args: args.filter((arg) => arg !== '--'), options, strict: false, allowPositionals: true });
  const { help, version, ...flags } = values;
  if (help || version) return { help, version };
  // `npm start --port=5000`: npm se queda con la opción y no la pasa.
  const lost = ['port', 'host', 'base'].find((flag) => process.env[`npm_config_${flag}`]);
  if (lost) throw new Error(`Faltan dos guiones antes de --${lost}: npm start -- --port 5000, npm run build -- --base /mi-app.`);

  const [name, ...extra] = positionals;
  if (!name) throw new Error('Falta el comando: dev, build o preview. Ayuda: uxdriven --help');
  if (!Object.hasOwn(COMMANDS, name)) throw new Error(`No existe el comando "${name}". Son: dev, build y preview.`);
  const allowed = COMMANDS[name].flags;
  for (const [flag, value] of Object.entries(flags)) {
    if (!allowed.includes(flag)) throw new Error(`"${name}" no tiene la opción "${flag}". Tiene: ${allowed.map((other) => `--${other}`).join(', ')}.`);
    if (typeof value !== 'string' || (value === '' && flag !== 'base')) throw new Error(`Falta el valor de --${flag}.`);
  }
  if (extra.length > 0) throw new Error(`Sobra "${extra.join(' ')}". Ayuda: uxdriven --help`);
  return { command: COMMANDS[name], flags };
}

/**
 * @param {string[]} args
 * @param {object} options
 * @param {string} options.widget     archivo ux-driven-viewer.js
 * @param {string} [options.devWidget] el que sirve `dev`: el mismo, con los avisos para quien escribe las pantallas
 * @param {string} [options.version]
 * @param {object} [options.defaults] cambia los valores por defecto de la configuración
 */
async function run(args, { widget, devWidget = widget, version, defaults }) {
  try {
    const { help, version: asked, command, flags } = parse(args);
    if (help) return console.log(HELP);
    if (asked) return console.log(version);
    await command.run({ ...(await loadConfig(process.cwd(), { defaults, flags })), widget: command === COMMANDS.dev ? devWidget : widget }, flags);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}

module.exports = { run };
