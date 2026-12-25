import { Alert, Button, Card, Switch, Tag } from '@uxdriven/ui';
import { CheckIcon, CopyIcon, PackageIcon, TruckIcon } from '@uxdriven/ui/icons';
import { BLOCKS, codeOf, controlsOf, preview, propsOf } from './blocks.js';
import { look, lookActions, topBar } from './look.js';

const { html } = UXDriven;

const LABELS = {
  text: 'Texto', icon: 'Icono', iconPosition: 'Lado del icono', color: 'Color', variant: 'Variante', size: 'Tamaño', block: 'Todo el ancho', disabled: 'Desactivado', loading: 'Ocupado',
  title: 'Título', subtitle: 'Subtítulo', padding: 'Espacio interior', image: 'Con imagen', footer: 'Con botones', kind: 'Tipo', closable: 'Se puede cerrar', label: 'Etiqueta', help: 'Ayuda',
  align: 'Lado de la lista', multiple: 'Varias abiertas', value: 'Valor', showValue: 'Con porcentaje', name: 'Nombre', shape: 'Forma', status: 'Estado', src: 'Con foto',
};

export const id = 'muestra';
export const title = 'UXDriven UI';
export const data = { language: 'js', copied: '', isOpen: false };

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
const control = (block, option, { options, toggle, number, value }) => {
  const field = { name: `${block}_${option}`, label: LABELS[option], value };
  if (options) return { type: 'select', ...field, options: options.map((item) => ({ value: item, label: item || 'ninguno' })) };
  if (toggle) return Switch({ ...field, size: 'small' });
  return { type: 'input', ...field, ...(number ? { inputType: 'number' } : {}) };
};

const sample = (block, { values, language, copied, isOpen }) => {
  const props = propsOf(block, values);
  return html`
  <section class="block" id="${block.name.toLowerCase()}" aria-labelledby="${block.name}-titulo" data-key="${block.name}">
    <header><h2 id="${block.name}-titulo">${block.name}</h2><p>${block.about}</p></header>
    <div class="bench">
      <div class="stage"><div class="object object-${block.name.toLowerCase()}">${preview(block, props, isOpen)}</div></div>
      <div class="options" role="group" aria-label="Opciones de ${block.name}">${UXDriven.column(...controlsOf(block).map(([name, option]) => control(block.name, name, option)))}</div>
      ${code(block.name, codeOf(block, props, language), copied)}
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

export const template = (scope) => html`
  ${topBar('/')}
  <header class="intro">
    <div class="words">
      <h1>Bloques listos para tu pantalla</h1>
      <p>Impórtalos, dales tus datos y ya está. Cambia el color, las esquinas o el modo aquí arriba y la página entera cambia contigo.</p>
      ${code('tema', themeCode(look), scope.copied)}
    </div>
    ${order()}
  </header>
  <div class="language">
    <nav aria-label="Bloques">${BLOCKS.map(({ name }) => html`<a href="#${name.toLowerCase()}">${name}</a>`)}</nav>
    <div class="line" role="group" aria-label="Lenguaje del código">
      ${[['js', 'En un archivo'], ['json', 'Desde un servidor']].map(([value, name]) => Button({ text: name, size: 'small', variant: scope.language === value ? 'soft' : 'ghost', color: 'neutral', action: 'speak', params: { value } }))}
    </div>
  </div>
  ${BLOCKS.map((block) => sample(block, scope))}`;

export const actions = {
  ...lookActions,
  speak({ data, params }) { data.language = params.value; },
  async copy({ data, element, params }) {
    await navigator.clipboard.writeText(element.closest('.code').querySelector('code').textContent);
    data.copied = params.name;
  },
  showDialog({ data }) { data.isOpen = true; },
  hideDialog({ data }) { data.isOpen = false; },
  nothing() {},
  submit() {},
};
