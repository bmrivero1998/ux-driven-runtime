import * as ui from '@uxdriven/ui';
import * as icons from '@uxdriven/ui/icons';

const COLORS = ['primary', 'neutral', 'success', 'warning', 'danger', 'info'];
const SIZES = ['small', 'medium', 'large'];
const VARIANTS = ['solid', 'soft', 'outline', 'ghost'];
const ICONS = { cart: 'CartIcon', check: 'CheckIcon', 'arrow-right': 'ArrowRightIcon', edit: 'EditIcon', delete: 'DeleteIcon', package: 'PackageIcon', bell: 'BellIcon', ellipsis: 'EllipsisIcon', copy: 'CopyIcon', truck: 'TruckIcon' };

/** Una opción de la muestra: qué se puede elegir, con qué empieza y qué valor no hace falta escribir en el código. */
const text = (value) => ({ value });
const choice = (options, initial, value = initial) => ({ options, initial, value });
const toggle = (value = false, initial = false) => ({ toggle: true, initial, value });
const number = (value, max) => ({ number: true, max, value });
const icon = (value = '') => ({ options: ['', ...Object.keys(ICONS)], initial: '', value, icon: true });

/** Lo que no es un valor: un bloque dentro de otro, un icono, y un dato de la pantalla. */
class Call { constructor(name, props) { Object.assign(this, { name, props }); } }
class Drawing { constructor(name) { this.name = name; } }
class Datum { constructor(name) { this.name = name; } }
const call = (name, props) => new Call(name, props);
const draw = (name) => new Drawing(name);

const address = 'Av. México 32, Coyoacán. Deja el paquete en la entrada.';

/** `fixed` es lo que lleva siempre; `extras`, lo que se pone o se quita entero. */
export const BLOCKS = [
  {
    name: 'Button',
    about: 'Ejecuta una acción, envía el formulario o, con href, lleva a otra página.',
    options: { text: text('Pagar'), icon: icon('cart'), iconPosition: choice(['start', 'end'], 'start'), color: choice(COLORS, 'primary'), variant: choice(VARIANTS, 'solid'), size: choice(SIZES, 'medium'), block: toggle(), disabled: toggle(), loading: toggle() },
    fixed: { action: 'pay' },
  },
  {
    name: 'Menu',
    about: 'Un botón con más acciones, sin llenar la pantalla de botones.',
    options: { text: text('Acciones'), icon: icon(), color: choice(COLORS, 'neutral'), variant: choice(VARIANTS, 'outline'), size: choice(SIZES, 'medium'), align: choice(['start', 'end'], 'start') },
    fixed: {
      items: [
        { text: 'Editar', icon: draw('edit'), action: 'edit', params: { id: 7 } },
        { text: 'Duplicar', icon: draw('copy'), action: 'copyOrder', params: { id: 7 } },
        { divider: true },
        { text: 'Borrar', icon: draw('delete'), danger: true, action: 'remove', params: { id: 7 } },
      ],
    },
  },
  {
    name: 'Card',
    about: 'Agrupa lo que va junto, con su título y sus botones.',
    options: { title: text('Café de Oaxaca'), subtitle: text('Tueste medio, 340 g'), padding: choice(['none', 'small', 'medium', 'large'], 'medium') },
    extras: {
      image: { src: '/coffee.svg', alt: 'Una taza de café' },
      children: ['Notas de cacao y naranja. Molido para tu cafetera el mismo día que sale.'],
      footer: [call('Button', { text: 'Añadir', icon: draw('cart'), action: 'add' }), call('Button', { text: 'Ver más', variant: 'ghost', color: 'neutral', action: 'more' })],
    },
    always: ['children'],
  },
  {
    name: 'Tabs',
    about: 'Varias partes en el mismo sitio, con una a la vista.',
    options: { variant: choice(['line', 'soft'], 'line') },
    fixed: {
      label: 'Pedido',
      items: [
        { title: 'Productos', badge: 2, children: ['Café de Oaxaca, 2 bolsas. Filtros de papel, 1 caja.'] },
        { title: 'Envío', icon: draw('truck'), children: [address] },
        { title: 'Pago', children: ['Pagado con tarjeta terminada en 4242.'] },
      ],
    },
  },
  {
    name: 'Accordion',
    about: 'Partes que se abren cuando hacen falta.',
    options: { multiple: toggle() },
    fixed: {
      items: [
        { title: '¿Cuánto tarda en llegar?', open: true, children: ['Dos días en la ciudad y hasta cinco en el resto del país.'] },
        { title: '¿Puedo cambiar la molienda?', children: ['Sí, mientras el pedido no haya salido del almacén.'] },
        { title: '¿Hacen factura?', children: ['Llega a tu correo en cuanto se cobra el pedido.'] },
      ],
    },
  },
  {
    name: 'Dialog',
    about: 'Una ventana sobre la página, que tus datos abren y cierran.',
    options: { title: text('Cambiar la dirección'), size: choice(SIZES, 'medium'), closable: toggle(true, true) },
    fixed: {
      open: new Datum('isEditing'),
      closeAction: 'stopEditing',
      children: [{ type: 'input', name: 'address', label: 'Dirección', value: 'Av. México 32, Coyoacán' }],
      footer: [call('Button', { text: 'Cancelar', variant: 'ghost', color: 'neutral', action: 'stopEditing' }), call('Button', { text: 'Guardar', action: 'saveAddress' })],
    },
    opens: 'Abrir la ventana',
  },
  {
    name: 'Alert',
    about: 'Cuenta en la propia pantalla lo que acaba de pasar.',
    options: { kind: choice(['success', 'warning', 'danger', 'info'], 'info', 'success'), title: text('Pedido guardado'), text: text('Te avisaremos cuando salga del almacén.'), closable: toggle(true) },
  },
  {
    name: 'Progress',
    about: 'Cuánto va de algo. Sin valor, que está en marcha.',
    options: { label: text('Subiendo fotos'), value: number(40, 100), color: choice(COLORS, 'primary'), size: choice(SIZES, 'medium'), showValue: toggle(true) },
  },
  {
    name: 'Tag',
    about: 'Un estado o una categoría, de un vistazo.',
    options: { text: text('Enviado'), icon: icon('package'), color: choice(COLORS, 'neutral', 'success'), variant: choice(VARIANTS, 'soft'), size: choice(SIZES, 'medium') },
  },
  {
    name: 'Avatar',
    about: 'Una persona: su foto o, si falta, sus iniciales con un color que siempre es el suyo.',
    options: { name: text('Lucía Peña'), size: choice(SIZES, 'medium', 'large'), shape: choice(['circle', 'square'], 'circle'), status: choice(['', 'online', 'busy', 'offline'], '', 'online') },
    extras: { src: '/lucia.svg' },
    off: ['src'],
  },
  {
    name: 'Spinner',
    about: 'Algo está en marcha y no se sabe cuánto falta.',
    options: { label: text('Buscando pedidos'), color: choice(COLORS, 'primary'), size: choice(SIZES, 'medium') },
  },
  {
    name: 'Switch',
    about: 'Un campo de formulario que se enciende y se apaga.',
    options: { label: text('Avisarme cuando salga'), help: text('Un solo correo por pedido.'), size: choice(SIZES, 'medium'), disabled: toggle() },
    fixed: { name: 'notify', value: true },
  },
];

const isOptional = ({ always = [] }, extra) => !always.includes(extra);

/** Los controles de un bloque: sus opciones, y sí o no para cada extra. */
export const controlsOf = (block) => [
  ...Object.entries(block.options),
  ...Object.keys(block.extras ?? {}).filter((extra) => isOptional(block, extra)).map((extra) => [extra, toggle(!block.off?.includes(extra))]),
];

/** Todo lo que lleva el bloque con lo elegido, en el orden en que se escribe. Aún sin pintar, lo que trae. */
export function propsOf(block, values) {
  const props = {};
  const { name, value, open, ...rest } = block.fixed ?? {};
  for (const [key, first] of Object.entries({ name, open })) if (first !== undefined) props[key] = first;
  for (const [option, control] of controlsOf(block)) {
    const key = `${block.name}_${option}`;
    let chosen = values[key] === '' && !(key in values) ? control.value : values[key];
    if (option in (block.extras ?? {})) {
      if (chosen) props[option] = block.extras[option];
      continue;
    }
    if (control.number) chosen = chosen === '' ? undefined : Number(chosen);
    if (chosen === undefined || chosen === (control.initial ?? '')) continue;
    props[option] = control.icon ? draw(chosen) : chosen;
  }
  if (value !== undefined) props.value = value;
  for (const extra of block.always ?? []) props[extra] = block.extras[extra];
  // Los botones, lo último.
  const { footer, ...others } = { ...props, ...rest };
  return footer ? { ...others, footer } : others;
}

const isPlain = (value) => value?.constructor === Object;

/** En la página: los bloques de verdad, con acciones que no hacen nada. */
function live(value) {
  if (value instanceof Call) return ui[value.name](live(value.props));
  if (value instanceof Drawing) return icons[ICONS[value.name]];
  if (Array.isArray(value)) return value.map(live);
  if (!isPlain(value)) return value;
  return Object.fromEntries(Object.entries(value).map(([name, item]) => [name, name === 'action' ? 'nothing' : live(item)]));
}

export function preview(block, props, isOpen) {
  const { html } = UXDriven;
  if (!block.opens) return ui[block.name](live(props));
  const { children: [{ type, ...field }], footer: buttons, ...rest } = props;
  const footer = buttons.map(({ props: button }) => ui.Button({ ...button, action: 'hideDialog' }));
  return html`${ui.Button({ text: block.opens, variant: 'outline', color: 'neutral', action: 'showDialog' })}
    ${ui.Dialog({ ...rest, open: isOpen, closeAction: 'hideDialog', footer }, UXDriven.input(field.name, field))}`;
}

// --- El código para copiar ---

const quote = (value) => `'${value.replace(/[\\']/g, '\\$&')}'`;
const indent = (code) => code.replaceAll('\n', '\n  ');

/** Como lo escribiría una persona: en una línea si cabe. `used` anota lo que hay que importar. */
function write(value, used, room = 72) {
  if (typeof value === 'string') return quote(value);
  if (value instanceof Datum) return value.name;
  if (value instanceof Drawing) return used.icons.add(ICONS[value.name]) && ICONS[value.name];
  if (value instanceof Call) return used.blocks.add(value.name) && `${value.name}(${write(value.props, used, room)})`;
  if (Array.isArray(value)) {
    if (value.length === 1 && typeof value[0] === 'string') return quote(value[0]);
    const items = value.map((item) => write(item, used, room + 24));
    const line = `[${items.join(', ')}]`;
    return line.length <= 40 ? line : `[\n${items.map((item) => `  ${indent(item)},`).join('\n')}\n]`;
  }
  if (!isPlain(value)) return String(value);
  const entries = Object.entries(value).map(([name, item]) => `${name}: ${write(item, used, room)}`);
  const line = `{ ${entries.join(', ')} }`;
  return line.length <= room && !line.includes('\n') ? line : `{\n${entries.map((entry) => `  ${indent(entry)},`).join('\n')}\n}`;
}

const toJson = (value, name) => {
  if (value instanceof Datum) return `{{ ${value.name} }}`;
  if (value instanceof Drawing) return value.name;
  if (value instanceof Call) return { type: `ui-${value.name.toLowerCase()}`, ...toJson(value.props) };
  if (Array.isArray(value)) return value.map((item) => (name === 'children' && typeof item === 'string' ? { type: 'text', text: item } : toJson(item)));
  return isPlain(value) ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, toJson(item, key)])) : value;
};

export function codeOf(block, props, language) {
  const whole = call(block.name, props);
  if (language === 'json') return JSON.stringify(toJson(whole), null, 2);
  const used = { blocks: new Set(), icons: new Set() };
  const code = write(whole, used, 64);
  const names = (set) => [...set].sort().join(', ');
  return [`import { ${names(used.blocks)} } from '@uxdriven/ui';`, used.icons.size > 0 && `import { ${names(used.icons)} } from '@uxdriven/ui/icons';`, '', code].filter((line) => line !== false).join('\n');
}
