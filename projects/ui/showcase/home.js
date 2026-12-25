import { Alert, Button, Card, Switch, Tag, theme } from '@uxdriven/ui';
import { CheckIcon, CopyIcon, MonitorIcon, MoonIcon, PackageIcon, SunIcon, TruckIcon } from '@uxdriven/ui/icons';
import { BLOCKS, chosen, codeOf, preview } from './blocks.js';

const { html } = UXDriven;

const PRIMARIES = [['Azul', '#2f5bea'], ['Verde', '#0f766e'], ['Ciruela', '#86325c'], ['Naranja', '#e8590c'], ['Amarillo', '#facc15'], ['Grafito', '#30363f']];
const LABELS = { text: 'Texto', icon: 'Icono', iconPosition: 'Lado del icono', color: 'Color', variant: 'Variante', size: 'Tamaño', block: 'Todo el ancho', disabled: 'Desactivado', loading: 'Ocupado', title: 'Título', subtitle: 'Subtítulo', padding: 'Espacio interior', image: 'Con imagen', footer: 'Con botones', kind: 'Tipo', closable: 'Se puede cerrar', label: 'Etiqueta', help: 'Ayuda' };

export const id = 'muestra';
export const title = 'UXDriven UI';
export const data = { primary: '#2f5bea', radius: 10, dark: 'auto', language: 'js', copied: '' };

const themeCode = ({ primary, radius, dark }) => {
  const changes = [primary !== '#2f5bea' && `primary: '${primary}'`, radius !== 10 && `radius: ${radius}`, `dark: ${dark === 'auto' ? "'auto'" : dark}`].filter(Boolean);
  return `import { theme } from '@uxdriven/ui';\n\ntheme({ ${changes.join(', ')} });`;
};

const code = (name, source, copied) => html`
  <div class="code">
    <pre tabindex="0" role="region" aria-label="Código de ${name}"><code>${source}</code></pre>
    ${Button({ icon: copied === name ? CheckIcon : CopyIcon, label: copied === name ? 'Copiado' : `Copiar el código de ${name}`, size: 'small', variant: 'ghost', color: 'neutral', action: 'copy', params: { name }, class: 'copy' })}
  </div>`;

/** Los controles también son del framework: textos, listas y su propio Switch. */
const control = (block, option, { options, value }) => {
  const field = { name: `${block}_${option}`, label: LABELS[option], value };
  if (options) return { type: 'select', ...field, options: options.map((item) => ({ value: item, label: item || 'ninguno' })) };
  return typeof value === 'boolean' ? Switch({ ...field, size: 'small' }) : { type: 'input', ...field };
};

const sample = (block, values, language, copied) => {
  const now = chosen(block, values);
  const all = [...Object.entries(block.options), ...Object.entries(block.extras ?? {}).map(([name, value]) => [name, { value }])];
  return html`
  <section class="block" aria-labelledby="${block.name}-titulo" data-key="${block.name}">
    <header><h2 id="${block.name}-titulo">${block.name}</h2><p>${block.about}</p></header>
    <div class="bench">
      <div class="stage"><div class="object object-${block.name.toLowerCase()}">${preview(block, now)}</div></div>
      <div class="options" role="group" aria-label="Opciones de ${block.name}">${UXDriven.column(...all.map(([name, option]) => control(block.name, name, option)))}</div>
      ${code(block.name, codeOf(block, now, language), copied)}
    </div>
  </section>`;
};

const order = () => Card({
  title: 'Pedido 1042',
  subtitle: 'Llega el jueves a Coyoacán',
  children: [
    html`<div class="line">${Tag({ text: 'En camino', color: 'info', icon: TruckIcon })}${Tag({ text: 'Pagado', color: 'success' })}</div>`,
    html`<dl><div><dt>Café de Oaxaca, 2 bolsas</dt><dd>$360</dd></div><div><dt>Filtros de papel</dt><dd>$85</dd></div><div class="total"><dt>Total</dt><dd>$445</dd></div></dl>`,
    Alert({ kind: 'warning', text: 'Tiene que recibirlo una persona adulta.' }),
    Switch({ name: 'order_notify', label: 'Avisarme cuando esté cerca', value: true }),
  ],
  footer: [Button({ text: 'Seguir el envío', icon: PackageIcon, action: 'nothing' }), Button({ text: 'Cambiar la fecha', variant: 'outline', color: 'neutral', action: 'nothing' })],
});

const MODES = [[false, 'Claro', SunIcon], [true, 'Oscuro', MoonIcon], ['auto', 'Como el sistema', MonitorIcon]];

export const template = ({ primary, radius, dark, language, copied, values }) => html`
  <div class="top">
    <strong class="name">UXDriven UI</strong>
    <div class="theme" role="group" aria-label="Tema">
      <div class="swatches" role="group" aria-label="Color principal">
        ${PRIMARIES.map(([name, color]) => html`<button type="button" class="swatch" aria-label="${name}" title="${name}" aria-pressed="${primary === color}" style="--swatch: ${color}" @click="paint(${color})"></button>`)}
        <label class="picker" title="Otro color"><span class="hidden">Otro color</span><input type="color" value="${primary}" @input="pick"></label>
      </div>
      <label class="radius">Esquinas <input type="range" min="0" max="20" value="${radius}" @input="round"><output>${radius}</output></label>
      <div class="modes" role="group" aria-label="Modo">
        ${MODES.map(([mode, name, icon]) => html`<span class="mode ${mode === dark && 'is-on'}">${Button({ icon, label: name, size: 'small', variant: mode === dark ? 'soft' : 'ghost', color: 'neutral', action: 'shade', params: { mode } })}</span>`)}
      </div>
    </div>
  </div>
  <header class="intro">
    <div class="words">
      <h1>Cinco bloques, listos para tu pantalla</h1>
      <p>Impórtalos, dales tus datos y ya está. Cambia el color, las esquinas o el modo aquí arriba y la página entera cambia contigo.</p>
      ${code('tema', themeCode({ primary, radius, dark }), copied)}
    </div>
    ${order()}
  </header>
  <div class="language" role="group" aria-label="Lenguaje del código">
    <p>Prueba las opciones de cada uno y copia el código.</p>
    <div class="line">
      ${[['js', 'En un archivo'], ['json', 'Desde un servidor']].map(([value, name]) => Button({ text: name, size: 'small', variant: language === value ? 'soft' : 'ghost', color: 'neutral', action: 'speak', params: { value } }))}
    </div>
  </div>
  ${BLOCKS.map((block) => sample(block, values, language, copied))}`;

const apply = (data) => {
  theme({ primary: data.primary, radius: data.radius, dark: data.dark });
  document.documentElement.style.colorScheme = data.dark === 'auto' ? 'light dark' : data.dark ? 'dark' : 'light';
};

export const actions = {
  load({ data }) { apply(data); },
  paint({ data }, color) { data.primary = color; apply(data); },
  pick({ data, value }) { data.primary = value; apply(data); },
  round({ data, value }) { data.radius = Number(value); apply(data); },
  shade({ data, params }) { data.dark = params.mode === 'auto' ? 'auto' : params.mode === 'true'; apply(data); },
  speak({ data, params }) { data.language = params.value; },
  async copy({ data, element, params }) {
    await navigator.clipboard.writeText(element.closest('.code').querySelector('code').textContent);
    data.copied = params.name;
  },
  nothing() {},
  submit() {},
};
