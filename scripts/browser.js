/**
 * El navegador de las pruebas. Por defecto, Chromium.
 *   PW_BROWSER=firefox | webkit   otro, instalado con `npx playwright install firefox`
 *   PW_CHROMIUM_PATH, PW_FIREFOX_PATH, PW_WEBKIT_PATH   uno que ya tengas en otra ruta
 */
const playwright = require('playwright');

const browserName = process.env.PW_BROWSER || 'chromium';

/** `reducedMotion`: como si el sistema pidiera menos movimiento. A un Firefox normal solo se le puede pedir al abrirlo. */
function launchBrowser({ reducedMotion = false } = {}) {
  if (!['chromium', 'firefox', 'webkit'].includes(browserName)) throw new Error(`PW_BROWSER=${browserName}: escribe chromium, firefox o webkit.`);
  const executablePath = process.env[`PW_${browserName.toUpperCase()}_PATH`] || undefined;
  const options = { executablePath };
  if (browserName === 'chromium') options.args = ['--no-sandbox', ...(reducedMotion ? ['--force-prefers-reduced-motion'] : [])];
  // Un Firefox normal, no el de Playwright, solo entiende WebDriver BiDi.
  if (browserName === 'firefox' && executablePath) options.channel = 'moz-firefox';
  if (browserName === 'firefox' && reducedMotion) options.firefoxUserPrefs = { 'ui.prefersReducedMotion': 1 };
  return playwright[browserName].launch(options);
}

module.exports = { browserName, launchBrowser };
