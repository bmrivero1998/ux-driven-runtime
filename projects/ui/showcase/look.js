import { Button, theme } from '@uxdriven/ui';
import { MonitorIcon, MoonIcon, SunIcon } from '@uxdriven/ui/icons';

const { html, store } = UXDriven;

/** El tema elegido, que es el mismo en las dos pantallas. */
export const look = store({ primary: '#2f5bea', radius: 10, dark: 'auto' });

const PRIMARIES = [['Azul', '#2f5bea'], ['Verde', '#0f766e'], ['Ciruela', '#86325c'], ['Naranja', '#e8590c'], ['Amarillo', '#facc15'], ['Grafito', '#30363f']];
const MODES = [[false, 'Claro', SunIcon], [true, 'Oscuro', MoonIcon], ['auto', 'Como el sistema', MonitorIcon]];

export function applyLook() {
  const { primary, radius, dark } = look;
  theme({ primary, radius, dark });
  document.documentElement.style.colorScheme = dark === 'auto' ? 'light dark' : dark ? 'dark' : 'light';
}

export const topBar = (page) => html`
  <div class="top">
    <nav class="pages" aria-label="Páginas">
      <strong class="name">UXDriven UI</strong>
      ${[['/', 'Bloques'], ['/pedidos', 'Un ejemplo']].map(([href, name]) => html`<a href="${href}" aria-current="${page === href ? 'page' : undefined}">${name}</a>`)}
    </nav>
    <div class="theme" role="group" aria-label="Tema">
      <div class="swatches" role="group" aria-label="Color principal">
        ${PRIMARIES.map(([name, color]) => html`<button type="button" class="swatch" aria-label="${name}" title="${name}" aria-pressed="${look.primary === color}" style="--swatch: ${color}" @click="paint(${color})"></button>`)}
        <label class="picker" title="Otro color"><span class="hidden">Otro color</span><input type="color" value="${look.primary}" @input="pick"></label>
      </div>
      <label class="radius">Esquinas <input type="range" min="0" max="20" value="${look.radius}" @input="round"><output>${look.radius}</output></label>
      <div class="modes" role="group" aria-label="Modo">
        ${MODES.map(([mode, name, icon]) => html`<span class="mode">${Button({ icon, label: name, size: 'small', variant: mode === look.dark ? 'soft' : 'ghost', color: 'neutral', action: 'shade', params: { mode } })}</span>`)}
      </div>
    </div>
  </div>`;

const change = (changes) => {
  Object.assign(look, changes);
  applyLook();
};
export const lookActions = {
  paint: (_, color) => change({ primary: color }),
  pick: ({ value }) => change({ primary: value }),
  round: ({ value }) => change({ radius: Number(value) }),
  shade: ({ params }) => change({ dark: params.mode === 'auto' ? 'auto' : params.mode === 'true' }),
};
