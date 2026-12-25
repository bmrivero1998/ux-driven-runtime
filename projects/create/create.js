#!/usr/bin/env node
/**
 * `npm create @uxdriven@latest mi-app`: copia una plantilla. No instala nada, no usa la red y no toca git.
 * `templates/comun` va en todas; `templates/tienda/app` es la carpeta `app/` del repositorio.
 */
const fs = require('fs');
const path = require('path');
const { parseArgs } = require('util');
const { version } = require('./package.json');

const TEMPLATES = path.join(__dirname, 'templates');
const NAMES = ['minima', 'tienda'];
const HELP = `Uso: npm create @uxdriven@latest <carpeta> [-- --template <plantilla>]

La carpeta tiene que ser nueva o estar vacía. Con "." se usa la actual.

Plantillas
  minima    Una sola pantalla: una lista y un formulario. Por defecto.
  tienda    Varias pantallas, carrito, formularios, sesión y una API de demostración.

Opciones
  --template, -t <plantilla>
  --help, -h
  --version, -v`;

function parse(args) {
  // `npm create @uxdriven@latest mi-app --template=tienda`: npm se queda con la opción y no la pasa.
  if (process.env.npm_config_template) throw new Error('Faltan dos guiones antes de las opciones: npm create @uxdriven@latest mi-app -- --template tienda');
  const options = { template: { type: 'string', short: 't' }, help: { type: 'boolean', short: 'h' }, version: { type: 'boolean', short: 'v' } };
  // pnpm, yarn y bun pasan también el `--` que npm necesita. Con `strict`, los mensajes de error saldrían en inglés.
  const { values, positionals } = parseArgs({ args: args.filter((arg) => arg !== '--'), options, strict: false, allowPositionals: true });
  const { help, version: asked, template = 'minima', ...unknown } = values;
  if (help || asked) return { help, asked };
  if (Object.keys(unknown).length > 0) throw new Error(`No existe la opción "${Object.keys(unknown)[0]}".\n\n${HELP}`);
  if (positionals.length > 1) throw new Error(`Sobra "${positionals.slice(1).join(' ')}". Si el nombre lleva espacios, ponlo entre comillas.`);
  if (!NAMES.includes(template)) throw new Error(`No existe la plantilla "${template}". Son: ${NAMES.join(' y ')}.`);
  return { template, folder: positionals[0]?.trim() };
}

async function ask() {
  if (!process.stdin.isTTY) throw new Error(`Falta el nombre de la carpeta.\n\n${HELP}`);
  const terminal = require('readline/promises').createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await terminal.question('Nombre de la carpeta (mi-app): ')).trim() || 'mi-app';
  } catch {
    throw new Error('\nCancelado.'); // Ctrl+C
  } finally {
    terminal.close();
  }
}

/** Con qué se ejecutó. */
const manager = /^(npm|pnpm|yarn|bun)\//.exec(process.env.npm_config_user_agent ?? '')?.[1] ?? 'npm';

/** El `name` de package.json: "Mi Peña" -> "mi-pena". */
const packageName = (folder) =>
  path.basename(folder).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 214);

function check(target) {
  const name = path.basename(target);
  if (/[<>:"|?*\u0000-\u001f]/.test(name)) throw new Error(`"${name}" tiene caracteres que no valen en todos los sistemas: < > : " | ? *`);
  if (!packageName(target)) throw new Error(`"${name || target}" no sirve como nombre: tiene que llevar alguna letra o número.`);
  const found = fs.statSync(target, { throwIfNoEntry: false });
  if (found && !found.isDirectory()) throw new Error(`${target} ya existe y no es una carpeta.`);
  if (found && fs.readdirSync(target).some((entry) => entry !== '.git')) throw new Error(`${target} no está vacía. Elige otra carpeta o vacíala.`);
}

async function create(target, template) {
  fs.mkdirSync(target, { recursive: true });
  // `cpSync` cierra Node en Windows si la ruta tiene acentos.
  for (const name of ['comun', template]) await fs.promises.cp(path.join(TEMPLATES, name), target, { recursive: true });
  // npm no incluye los .gitignore en los paquetes.
  fs.renameSync(path.join(target, 'gitignore'), path.join(target, '.gitignore'));
  const file = path.join(target, 'package.json');
  const manifest = { ...JSON.parse(fs.readFileSync(file, 'utf8')), name: packageName(target) };
  fs.writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`);
  // pnpm termina con error si no se decide qué hacer con los scripts de instalación.
  if (manager === 'pnpm') fs.writeFileSync(path.join(target, 'pnpm-workspace.yaml'), '# esbuild funciona sin su script de instalación.\nallowBuilds:\n  esbuild: false\n');
}

(async () => {
  const { help, asked, template, folder } = parse(process.argv.slice(2));
  if (help) return console.log(HELP);
  if (asked) return console.log(version);
  const target = path.resolve(folder || (await ask()));
  check(target);
  await create(target, template);

  const relative = path.relative(process.cwd(), target);
  const steps = [relative && `cd ${/\s/.test(relative) ? `"${relative}"` : relative}`, `${manager} install`, `${manager} start`];
  console.log(`Listo: ${target}\n\nAhora:\n${steps.filter(Boolean).map((step) => `  ${step}`).join('\n')}`);
})().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
