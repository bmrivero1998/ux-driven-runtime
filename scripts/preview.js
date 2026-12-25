/**
 * Sirve `dist/app` como en producción, en http://localhost:4300 (otro puerto: `npm run preview -- --port 5000`).
 * Antes hay que compilarla: `npm run build:app`.
 */
const { run } = require('./lib/cli');
const { apiOrDemo } = require('./mock-api');

run(['preview', ...process.argv.slice(2)], { defaults: { proxy: { '/api': apiOrDemo } } });
