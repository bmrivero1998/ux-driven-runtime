/**
 * Ejecuta los specs (`projects/<proyecto>/**\/*.spec.ts`) con Jasmine en un Chromium real.
 *   node scripts/test.js [core|engine|runtime ...]    por defecto, todos en paralelo
 *   node scripts/test.js engine --filter "máscara"    solo las pruebas cuyo nombre contiene el texto
 *   SEED=1234 node scripts/test.js                    repite un orden de ejecución
 *   MINI_RXJS=1 node scripts/test.js                  con la versión de RxJS que lleva el widget
 * PW_CHROMIUM_PATH indica un Chromium instalado en otra ruta.
 */
const fs = require('fs');
const http = require('http');
const path = require('path');
const esbuild = require('esbuild');
const { launchBrowser } = require('./browser');
const miniRxjs = require('./mini-rxjs');

const root = path.join(__dirname, '..');
const args = process.argv.slice(2);
const filterAt = args.indexOf('--filter');
const filter = filterAt >= 0 ? args.splice(filterAt, 2)[1] : '';
const projects = args.length ? args : ['core', 'engine', 'runtime'];
const seed = process.env.SEED || String(Math.floor(Math.random() * 100000));
const TIMEOUT_MS = 120000;

// Prepara Jasmine antes de zone.js/testing, que envuelve sus funciones globales.
const BOOT = `
  window.jasmine = jasmineRequire.core(jasmineRequire);
  Object.assign(window, jasmineRequire.interface(jasmine, jasmine.getEnv()));`;
const RUN = `
  const env = jasmine.getEnv();
  const filter = new URLSearchParams(location.search).get('filter');
  env.configure({ random: true, seed: ${JSON.stringify(seed)}, specFilter: (spec) => spec.getFullName().includes(filter) });
  const failures = [];
  const count = { passed: 0, failed: 0, pending: 0, excluded: 0 };
  const collect = (result) => result.failedExpectations.forEach((f) => failures.push({ name: result.fullName || 'afterAll', message: f.message, stack: f.stack }));
  env.addReporter({
    specDone(result) { count[result.status]++; collect(result); },
    suiteDone: collect,
    jasmineDone(result) { collect(result); window.__result = { status: result.overallStatus, count, failures }; },
  });
  env.execute();`;

async function bundle(project) {
  const files = fs
    .readdirSync(path.join(root, 'projects', project), { recursive: true })
    .filter((file) => file.endsWith('.spec.ts'))
    .sort();
  if (files.length === 0) throw new Error(`No hay specs en projects/${project}.`);
  const result = await esbuild.build({
    stdin: {
      contents: ["import 'zone.js';", "import 'zone.js/testing';", ...files.map((f) => `import './${f.replaceAll('\\', '/')}';`)].join('\n'),
      resolveDir: path.join(root, 'projects', project),
    },
    tsconfig: path.join(root, 'tsconfig.json'),
    bundle: true,
    write: false,
    format: 'iife',
    target: 'es2022',
    charset: 'utf8',
    sourcemap: 'inline',
    // Los specs solo se importan para que se registren; `sideEffects: false` los descartaría.
    ignoreAnnotations: true,
    ...(process.env.MINI_RXJS ? { alias: miniRxjs.alias, plugins: [miniRxjs.explainMissing] } : {}),
  });
  return result.outputFiles[0].text;
}

async function run(browser, project) {
  const scripts = {
    '/jasmine.js': fs.readFileSync(require.resolve('jasmine-core/lib/jasmine-core/jasmine.js')),
    '/boot.js': BOOT,
    '/specs.js': await bundle(project),
    '/run.js': RUN,
  };
  const html = `<!doctype html><meta charset="utf-8"><body>${Object.keys(scripts).map((src) => `<script src="${src}"></script>`).join('')}`;
  const server = http.createServer((req, res) => {
    const { pathname } = new URL(req.url, 'http://localhost');
    if (pathname === '/') return res.setHeader('Content-Type', 'text/html'), res.end(html);
    if (scripts[pathname]) return res.setHeader('Content-Type', 'text/javascript; charset=utf-8'), res.end(scripts[pathname]);
    res.writeHead(404).end();
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

  const page = await browser.newPage();
  try {
    const crashes = [];
    page.on('pageerror', (error) => crashes.push(error.stack || error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/?filter=${encodeURIComponent(filter)}`);
    await page.waitForFunction(() => window.__result, null, { timeout: TIMEOUT_MS }).catch(() => {
      throw new Error(`${project}: las pruebas no terminaron.\n${crashes.join('\n')}`);
    });
    return { project, ...(await page.evaluate(() => window.__result)) };
  } finally {
    await page.close();
    server.close();
  }
}

(async () => {
  const browser = await launchBrowser();
  try {
    const results = await Promise.all(projects.map((project) => run(browser, project)));
    for (const { project, count, failures } of results) {
      for (const failure of failures) {
        const where = (failure.stack || '').split('\n').filter((line) => line.includes('specs.js')).slice(0, 4).join('\n');
        console.error(`\n✗ [${project}] ${failure.name}\n  ${failure.message}\n${where}`);
      }
      const skipped = count.pending ? `, ${count.pending} omitidas` : '';
      console.log(`${project}: ${count.passed} correctas, ${count.failed} fallidas${skipped}`);
    }
    const ok = results.every(({ status }) => status === 'passed') || (filter && results.every(({ failures }) => !failures.length));
    if (!ok) {
      console.error(`\nPara repetir este orden: SEED=${seed}`);
      process.exitCode = 1;
    }
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
