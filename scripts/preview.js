/**
 * Sirve `dist/app` como en producción, en http://localhost:4300 (otro puerto: PORT=5000).
 * Antes hay que compilarla: `npm run build:app`.
 */
const { loadConfig } = require('./lib/config');
const { startPreview } = require('./lib/preview');
const { apiOrDemo } = require('./mock-api');

(async () => {
  const config = await loadConfig(undefined, { proxy: { '/api': apiOrDemo } });
  const { url } = await startPreview({ ...config, port: process.env.PORT ? config.port : undefined });
  console.log(`Vista previa en ${url}`);
})().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
