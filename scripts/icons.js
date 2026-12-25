/**
 * Los iconos de `@uxdriven/ui/icons`, que son los de Lucide.
 *   node scripts/icons.js <carpeta de lucide-static>    actualiza la lista guardada, projects/ui/icons/lucide.txt
 * De esa lista sale el módulo al compilar (`iconModules`): quien usa el paquete no instala Lucide.
 *
 * Cada línea de la lista es un dibujo: sus nombres separados por comas, un tabulador y lo que va dentro del <svg>.
 */
const fs = require('fs');
const path = require('path');

const FOLDER = path.join(__dirname, '../projects/ui/icons');
const LIST = path.join(FOLDER, 'lucide.txt');
const LICENSE = path.join(FOLDER, 'LICENSE-lucide.txt');

/** Nombres más fáciles de recordar. `delete` es en Lucide la tecla de borrar: aquí esa es `backspace`. */
const FRIENDLY = { cart: 'shopping-cart', close: 'x', edit: 'pencil', delete: 'trash-2', backspace: 'delete' };

const nameInCode = (name) => `${name.replace(/(?:^|-)(\w)/g, (_, letter) => letter.toUpperCase())}Icon`;

/** Copia de Lucide solo el dibujo: ni el <svg>, que es igual en todos, ni espacios. */
function vendor(source) {
  const names = new Map();
  for (const file of fs.readdirSync(path.join(source, 'icons')).filter((name) => name.endsWith('.svg')).sort()) {
    const body = fs.readFileSync(path.join(source, 'icons', file), 'utf8')
      .replace(/<!--.*?-->/gs, '')
      .replace(/^\s*<svg[^>]*>|<\/svg>\s*$/g, '')
      .replace(/\s+/g, ' ')
      .replace(/ ?(\/?>) ?/g, '$1')
      .trim();
    if (!/^(<(path|circle|rect|line|ellipse|polyline|polygon)( [\w-]+="[\w .,#%-]*")+\/>)+$/.test(body)) throw new Error(`${file} tiene algo que no se esperaba: ${body}`);
    names.set(body, [...(names.get(body) ?? []), file.slice(0, -4)]);
  }
  fs.mkdirSync(FOLDER, { recursive: true });
  fs.writeFileSync(LIST, [...names].map(([body, own]) => `${own.join(',')}\t${body}\n`).join(''));
  const { version } = JSON.parse(fs.readFileSync(path.join(source, 'package.json'), 'utf8'));
  fs.writeFileSync(LICENSE, `Los iconos son de Lucide ${version} (https://lucide.dev), con esta licencia:\n\n${fs.readFileSync(path.join(source, 'LICENSE'), 'utf8').trim()}\n`);
  console.log(`${names.size} dibujos de Lucide ${version}, en ${path.relative(process.cwd(), LIST)}`);
}

/** El dibujo de cada nombre, también los de `FRIENDLY`. */
function readIcons() {
  const bodies = new Map(fs.readFileSync(LIST, 'utf8').trim().split('\n').flatMap((line) => {
    const [names, body] = line.split('\t');
    return names.split(',').map((name) => [name, body]);
  }));
  const friendly = Object.entries(FRIENDLY).map(([name, real]) => {
    if (!bodies.has(real)) throw new Error(`Lucide no tiene "${real}".`);
    return [name, bodies.get(real)];
  });
  for (const [name, body] of friendly) bodies.set(name, body);
  return bodies;
}

/** El código y los tipos de `icons.js`. Solo datos: el que no se importa no llega a la página. */
function iconModules() {
  const byBody = new Map();
  const exported = new Map();
  for (const [name, body] of [...readIcons()].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const key = nameInCode(name);
    // `arrow-down-0-1` y `arrow-down-01` son el mismo en código, y el mismo dibujo.
    if (exported.has(key) && exported.get(key).body !== body) throw new Error(`Dos dibujos distintos se llaman ${key}.`);
    if (exported.has(key)) continue;
    exported.set(key, { name, body });
    byBody.set(body, [...(byBody.get(body) ?? []), key]);
  }
  const shared = new Map([...byBody].filter(([, keys]) => keys.length > 1).map(([body], i) => [body, `_${i}`]));
  const note = '/*! Iconos de Lucide (https://lucide.dev), licencia ISC: ver LICENCIAS-DE-TERCEROS.txt */\n';
  const text = (body) => `'${body}'`;
  const js =
    note +
    [...shared].map(([body, name]) => `const ${name} = ${text(body)};\n`).join('') +
    [...exported].map(([key, { name, body }]) => `export const ${key} = { name: '${name}', body: ${shared.get(body) ?? text(body)} };\n`).join('');
  const types = `import type { Icon } from './base';\n${[...exported.keys()].map((key) => `export declare const ${key}: Icon;\n`).join('')}`;
  return { js, types };
}

module.exports = { FRIENDLY, LICENSE, iconModules, nameInCode, readIcons };

if (require.main === module) {
  if (!process.argv[2]) throw new Error('Falta la carpeta de lucide-static: node scripts/icons.js node_modules/lucide-static');
  vendor(path.resolve(process.argv[2]));
}
