/**
 * Genera los tipos de `UXDriven` y de `<ux-driven-viewer>` para el
 * editor (`dist/runtime/types`), sin depender de los demás paquetes ni de rxjs.
 *
 * Son las declaraciones que escribe TypeScript, con los imports entre proyectos
 * cambiados por rutas relativas. Solo se copia lo que se alcanza desde las entradas.
 */
const fs = require('fs');
const path = require('path');
const ts = require('typescript');

const root = path.join(__dirname, '..');
/** Nombre publicado -> archivo, dentro de `projects/`. */
const ENTRIES = { index: 'runtime/src/types', testing: 'runtime/src/testing', en: 'engine/src/en' };
/** Lo único de rxjs que asoma en los tipos: los cambios de un `FormGroup`. */
const RXJS = `/** Lo mínimo de rxjs que usan estos tipos, para no pedir que se instale. */
export declare class Subscription {
  readonly closed: boolean;
  unsubscribe(): void;
}
export declare class Observable<T> {
  subscribe(next?: (value: T) => void): Subscription;
}
export declare class Subject<T> extends Observable<T> {
  next(value: T): void;
  complete(): void;
}
`;
/** `import ux from '/ux-driven-viewer.en.js'`: es una ruta del navegador, que TypeScript no encuentra. */
const LANGUAGE = `declare module '*/ux-driven-viewer.en.js' {
  const ux: import('./en.js').FrameworkTexts;
  export default ux;
}
`;

function buildTypes(out) {
  const { config } = ts.readConfigFile(path.join(root, 'tsconfig.json'), ts.sys.readFile);
  const { options } = ts.convertCompilerOptionsFromJson(config.compilerOptions, root);
  const projects = path.join(root, 'projects');
  const files = new Map([['rxjs', RXJS]]); // sin extensión -> texto
  const program = ts.createProgram(Object.values(ENTRIES).map((name) => path.join(projects, `${name}.ts`)), {
    ...options,
    noEmit: false,
    declaration: true,
    emitDeclarationOnly: true,
    rootDir: projects,
    outDir: '/',
    types: [],
  });
  const nameOf = (file) => path.relative('/', path.resolve(file)).replaceAll('\\', '/').replace(/\.d\.ts$/, '');
  const { diagnostics } = program.emit(undefined, (file, text) => files.set(nameOf(file), text));
  if (diagnostics.length > 0) throw new Error(ts.formatDiagnostics(diagnostics, { getCanonicalFileName: (f) => f, getCurrentDirectory: () => root, getNewLine: () => '\n' }));

  // Los nombres de paquete que resuelve tsconfig.json: '@.../core' -> 'core/src/public-api'.
  const packages = new Map(Object.entries(config.compilerOptions.paths).map(([name, [file]]) => [name, path.posix.relative('projects', file).replace(/\.ts$/, '')]));
  packages.set('rxjs', 'rxjs');

  const written = new Set();
  const write = (name, published = name) => {
    if (written.has(published)) return;
    written.add(published);
    let text = files.get(name);
    // De atrás hacia delante, para que las posiciones sigan valiendo.
    for (const { fileName: asked, pos } of ts.preProcessFile(text).importedFiles.reverse()) {
      const target = asked.startsWith('.') ? path.posix.join(path.posix.dirname(name), asked) : packages.get(asked);
      if (!files.has(target)) throw new Error(`Los tipos de ${name} dependen de "${asked}", que no se publica.`);
      write(target);
      const relative = path.posix.relative(path.posix.dirname(published), target);
      text = `${text.slice(0, pos)}'${relative.startsWith('.') ? relative : `./${relative}`}.js'${text.slice(pos + asked.length + 2)}`;
    }
    const file = path.join(out, `${published}.d.ts`);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  };
  fs.rmSync(out, { recursive: true, force: true });
  for (const [published, name] of Object.entries(ENTRIES)) write(name, published);
  // El widget es un script, y su paquete también; los tipos son módulos.
  fs.writeFileSync(path.join(out, 'package.json'), '{ "type": "module" }\n');
  fs.writeFileSync(path.join(out, 'language.d.ts'), LANGUAGE);
  const index = path.join(out, 'index.d.ts');
  fs.writeFileSync(index, `/// <reference path="./language.d.ts" />\n${fs.readFileSync(index, 'utf8')}`);
}

module.exports = { buildTypes };
