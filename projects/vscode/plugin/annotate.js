/**
 * Los tipos que uno tendría que escribir en un comentario (docs/types.md),
 * puestos solos: devuelve qué insertar y dónde, sin tocar el archivo.
 */
const path = require('path');

const SCREEN_EXPORTS = ['template', 'components', 'validate', 'fields', 'actions'];
const toImport = (from, file) => {
  const relative = path.posix.relative(path.posix.dirname(from), file);
  return `typeof import('${relative.startsWith('.') ? relative : `./${relative}`}')`;
};

function exported(ts, source) {
  const found = new Map();
  for (const statement of source.statements) {
    if (!statement.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)) continue;
    if (ts.isFunctionDeclaration(statement) && statement.name) found.set(statement.name.text, { statement, value: statement });
    if (!ts.isVariableStatement(statement)) continue;
    // Con varias en el mismo `const` no hay dónde poner el comentario de cada una.
    const only = statement.declarationList.declarations.length === 1;
    for (const { name, initializer } of statement.declarationList.declarations) {
      if (ts.isIdentifier(name)) found.set(name.text, { statement, value: initializer, only });
    }
  }
  return found;
}

/** Los `stores` que recibe una plantilla: lo que exportan los archivos de `stores/`, junto a `screens/`. */
function storesOf(file, files) {
  const app = /^(.*)\/screens\//.exec(file)?.[1];
  const stores = app ? files.filter((name) => name.startsWith(`${app}/stores/`) && /\.m?[jt]s$/.test(name)) : [];
  return stores.length ? stores.map((name) => toImport(file, name)).join(' & ') : '{}';
}

/** `controllers/x.js` es de `screens/x.js`. Sin esa pantalla, un contexto general. */
function controllerContext(file, files) {
  const match = /^(.*)\/controllers\/(.*)\.m?js$/.exec(file);
  if (!match) return null;
  const screen = [`${match[1]}/screens/${match[2]}.js`, `${match[1]}/screens/${match[2]}.mjs`].find((name) => files.includes(name));
  return screen ? `UXDriven.ContextOf<${toImport(file, screen)}>` : 'UXDriven.ActionContext';
}

/** @returns {{ at: number, text: string }[]} en orden */
function annotations(ts, source, files) {
  const file = source.fileName;
  if (!/\.m?js$/.test(file) || source.isDeclarationFile) return [];
  const names = exported(ts, source);
  const inserts = [];
  const add = (statement, text) => {
    if (!ts.getJSDocTags(statement).length && !statement.jsDoc?.some((doc) => doc.tags?.length)) inserts.push({ at: statement.getStart(source), text });
  };

  const context = controllerContext(file, files);
  if (context) {
    for (const { statement, value, only = true } of names.values()) {
      if (!only || !value?.parameters?.length) continue;
      add(statement, ts.isFunctionDeclaration(value) ? `/** @param {${context}} context */ ` : `/** @type {(context: ${context}, ...args: any[]) => any} */ `);
    }
    return inserts.sort((a, b) => a.at - b.at);
  }

  // Una pantalla es lo que tiene `template` o `components`.
  if (!names.has('template') && !names.has('components')) return [];
  const data = names.has('data') ? 'typeof data' : '{}';
  const fields = names.has('fields') ? 'typeof fields' : '{}';
  const stores = storesOf(file, files);
  const isFunction = (value) => value && (ts.isArrowFunction(value) || ts.isFunctionExpression(value));
  for (const name of SCREEN_EXPORTS) {
    const { statement, value, only } = names.get(name) ?? {};
    if (!value) continue;
    const scope = `<${data}, ${stores}, ${fields}>`;
    const type = { template: `UXDriven.Template${scope}`, components: `UXDriven.Components${scope}`, validate: `UXDriven.Validate${scope}` }[name];
    if (ts.isFunctionDeclaration(value)) {
      if (type && value.parameters.length) add(statement, `/** @param {Parameters<${type}>[0]} scope */ `);
    } else if (!only) continue;
    else if (type && isFunction(value)) add(statement, `/** @type {${type}} */ `);
    else if (name === 'components' && ts.isArrayLiteralExpression(value)) add(statement, '/** @type {UXDriven.UIComponent[]} */ ');
    else if (name === 'fields' && ts.isObjectLiteralExpression(value)) add(statement, '/** @satisfies {UXDriven.Fields} */ ');
    else if (name === 'fields' && isFunction(value)) add(statement, `/** @satisfies {UXDriven.FieldsFunction<${data}, ${stores}>} */ `);
    else if (name === 'actions' && ts.isObjectLiteralExpression(value)) add(statement, `/** @type {UXDriven.Actions<${data}, ${fields}>} */ `);
  }
  return inserts.sort((a, b) => a.at - b.at);
}

module.exports = { annotations, exported };
