/**
 * La extensión de VS Code: `npm run build:vscode` deja dist/uxdriven-<versión>.vsix.
 * Con `--folder`, solo la carpeta dist/vscode, sin empaquetar (es lo que usan las pruebas).
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const esbuild = require('esbuild');

const root = path.join(__dirname, '..');
const from = path.join(root, 'projects/vscode');
const out = path.join(root, 'dist/vscode');

function buildFolder() {
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  for (const name of ['package.json', 'README.md', 'snippets.json', 'syntaxes']) fs.cpSync(path.join(from, name), path.join(out, name), { recursive: true });
  fs.copyFileSync(path.join(root, 'LICENSE'), path.join(out, 'LICENSE'));
  const { version, dependencies } = require(path.join(from, 'package.json'));
  // VS Code busca los plugins de TypeScript en el node_modules de la extensión.
  const [name] = Object.keys(dependencies);
  const plugin = path.join(out, 'node_modules', name);
  esbuild.buildSync({ entryPoints: [path.join(from, 'plugin/index.js')], outfile: path.join(plugin, 'index.js'), bundle: true, minify: true, platform: 'node', format: 'cjs', target: 'node18', mainFields: ['module', 'main'], legalComments: 'inline' });
  fs.writeFileSync(path.join(plugin, 'package.json'), `${JSON.stringify({ name, version, main: 'index.js', license: 'MIT' }, null, 2)}\n`);
  return { version, folder: out, name };
}

module.exports = { buildFolder };

if (require.main === module) {
  const { version } = buildFolder();
  if (!process.argv.includes('--folder')) {
    const file = path.join(root, `dist/uxdriven-${version}.vsix`);
    execFileSync('npx', ['--yes', '@vscode/vsce@4', 'package', '--out', file], { cwd: out, stdio: 'inherit' });
  }
}
