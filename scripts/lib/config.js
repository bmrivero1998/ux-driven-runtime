/**
 * Configuración de las herramientas (`npm start`, `build`, `preview`).
 * Orden: valores por defecto, `ux.config.mjs` (o `.js`) junto a package.json, variables de entorno y opciones del comando.
 * Guía: docs/tools.md
 */
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const esbuild = require('esbuild');
const { BuildError, toProblem } = require('./bundle');

const DEFAULTS = {
  app: 'app',
  out: 'dist/app',
  port: 4200,
  // Solo este equipo. Con HOST=0.0.0.0 se ve desde la red.
  host: '127.0.0.1',
  base: '',
  sourcemap: false,
  // Escribe en el HTML las pantallas ya pintadas.
  prerender: true,
  proxy: { '/api': 'http://localhost:3001' },
};

/** `carpeta/` -> `/carpeta`; la raíz es ''. */
function normalizeBase(base) {
  const clean = String(base ?? '').replace(/^\/+|\/+$/g, '');
  if (!/^[\w.~/-]*$/.test(clean)) throw new Error(`"base" debe ser una carpeta del sitio, como "/mi-app". Se recibió "${base}".`);
  return clean && `/${clean}`;
}

function normalizePort(port) {
  const number = Number(port);
  if (!Number.isInteger(number) || number < 0 || number > 65535) throw new Error(`"${port}" no es un puerto válido.`);
  return number;
}

async function importConfig(file) {
  try {
    return (await import(pathToFileURL(file).href)).default ?? {};
  } catch (error) {
    // Node no dice en qué línea hay un error de sintaxis; esbuild sí, también en los archivos que importa.
    const options = { absWorkingDir: path.dirname(file), entryPoints: [file], bundle: true, packages: 'external', platform: 'node', format: 'esm', write: false, logLevel: 'silent', tsconfigRaw: {} };
    const errors = await esbuild.build(options).then(() => [], (failure) => failure.errors ?? []);
    if (errors.length > 0) throw new BuildError(errors.map(toProblem));
    throw new Error(`${path.basename(file)}: ${error.message}`, { cause: error });
  }
}

async function loadConfig(folder = process.cwd(), { defaults, flags } = {}) {
  const file = ['ux.config.mjs', 'ux.config.js'].map((name) => path.join(folder, name)).find((name) => fs.existsSync(name));
  const own = file ? await importConfig(file) : {};
  const unknown = Object.keys(own).filter((name) => !(name in DEFAULTS));
  if (unknown.length > 0) {
    throw new Error(`${path.basename(file)}: no existe la opción ${unknown.join(', ')}. Las opciones son: ${Object.keys(DEFAULTS).join(', ')}.`);
  }
  for (const [route, target] of Object.entries(own.proxy ?? {})) {
    if (!route.startsWith('/')) throw new Error(`proxy: "${route}" debe empezar por "/".`);
    if (typeof target !== 'function' && !/^https?:\/\/[^/]/.test(target)) {
      throw new Error(`proxy: el valor de "${route}" debe ser una función o una URL completa, como "http://localhost:3001". Se recibió "${target}".`);
    }
  }
  const { PORT, HOST, BASE } = process.env;
  const config = { ...DEFAULTS, ...defaults, ...own, ...(PORT ? { port: PORT } : {}), ...(HOST ? { host: HOST } : {}), ...(BASE === undefined ? {} : { base: BASE }), ...flags };
  return {
    ...config,
    app: path.resolve(folder, config.app),
    out: path.resolve(folder, config.out),
    port: normalizePort(config.port),
    base: normalizeBase(config.base),
  };
}

module.exports = { loadConfig, normalizeBase };
