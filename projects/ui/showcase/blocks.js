import { Alert, Button, Card, Switch, Tag } from '@uxdriven/ui';
import * as icons from '@uxdriven/ui/icons';

const COLORS = ['primary', 'neutral', 'success', 'warning', 'danger', 'info'];
const SIZES = ['small', 'medium', 'large'];
const VARIANTS = ['solid', 'soft', 'outline', 'ghost'];
const ICONS = { cart: 'CartIcon', check: 'CheckIcon', 'arrow-right': 'ArrowRightIcon', edit: 'EditIcon', delete: 'DeleteIcon', package: 'PackageIcon', bell: 'BellIcon' };

/** Una opción de la muestra: qué se puede elegir, con qué empieza y qué valor no hace falta escribir en el código. */
const text = (value) => ({ value });
const choice = (options, initial, value = initial) => ({ options, initial, value });
const toggle = (value = false) => ({ toggle: true, initial: false, value });
const icon = (value = '') => ({ options: ['', ...Object.keys(ICONS)], initial: '', value, icon: true });

/** `fixed` es lo que lleva siempre; `code`, cómo se escribe lo que no es una opción. */
export const BLOCKS = [
  {
    name: 'Button',
    make: Button,
    about: 'Ejecuta una acción, envía el formulario o, con href, lleva a otra página.',
    options: { text: text('Pagar'), icon: icon('cart'), iconPosition: choice(['start', 'end'], 'start'), color: choice(COLORS, 'primary'), variant: choice(VARIANTS, 'solid'), size: choice(SIZES, 'medium'), block: toggle(), disabled: toggle(), loading: toggle() },
    fixed: { action: 'pay' },
  },
  {
    name: 'Card',
    make: Card,
    about: 'Agrupa lo que va junto, con su título y sus botones.',
    options: { title: text('Café de Oaxaca'), subtitle: text('Tueste medio, 340 g'), padding: choice(['none', 'small', 'medium', 'large'], 'medium') },
    extras: { image: true, footer: true },
    children: 'Notas de cacao y naranja. Molido para tu cafetera el mismo día que sale.',
  },
  {
    name: 'Tag',
    make: Tag,
    about: 'Un estado o una categoría, de un vistazo.',
    options: { text: text('Enviado'), icon: icon('package'), color: choice(COLORS, 'neutral', 'success'), variant: choice(VARIANTS, 'soft'), size: choice(SIZES, 'medium') },
  },
  {
    name: 'Alert',
    make: Alert,
    about: 'Cuenta en la propia pantalla lo que acaba de pasar.',
    options: { kind: choice(['success', 'warning', 'danger', 'info'], 'info', 'success'), title: text('Pedido guardado'), text: text('Te avisaremos cuando salga del almacén.'), closable: toggle(true) },
  },
  {
    name: 'Switch',
    make: Switch,
    about: 'Un campo de formulario que se enciende y se apaga.',
    options: { label: text('Avisarme cuando salga'), help: text('Un solo correo por pedido.'), size: choice(SIZES, 'medium'), disabled: toggle() },
    fixed: { name: 'notify', value: true },
  },
];

/** Lo elegido en cada opción. Aún sin pintar, lo que trae. */
export function chosen({ name, options, extras = {} }, values) {
  const read = (option, initial) => {
    const value = values[`${name}_${option}`];
    return value === '' && !(`${name}_${option}` in values) ? initial : value;
  };
  return {
    options: Object.fromEntries(Object.entries(options).map(([option, { value }]) => [option, read(option, value)])),
    extras: Object.fromEntries(Object.entries(extras).map(([extra, value]) => [extra, read(extra, value)])),
  };
}

const image = { src: '/coffee.svg', alt: 'Una taza de café' };
const footer = [Button({ text: 'Añadir', icon: icons.CartIcon, action: 'nothing' }), Button({ text: 'Ver más', variant: 'ghost', color: 'neutral', action: 'nothing' })];

export function preview(block, { options, extras }) {
  const given = Object.fromEntries(Object.entries(options).map(([name, value]) => [name, block.options[name].icon ? icons[ICONS[value]] : value]));
  return block.make({
    ...block.fixed,
    ...(block.fixed?.action ? { action: 'nothing' } : {}),
    ...given,
    ...(extras.image ? { image } : {}),
    ...(extras.footer ? { footer } : {}),
    ...(block.children ? { children: block.children } : {}),
  });
}

// --- El código para copiar ---

const quote = (value) => (typeof value === 'string' ? `'${value.replace(/[\\']/g, '\\$&')}'` : String(value));

function call(name, entries) {
  const line = `${name}({ ${entries.map(([key, value]) => `${key}: ${value}`).join(', ')} })`;
  return line.length <= 72 && !line.includes('\n') ? line : `${name}({\n${entries.map(([key, value]) => `  ${key}: ${value.replaceAll('\n', '\n  ')},`).join('\n')}\n})`;
}

export function codeOf(block, { options, extras }, language) {
  const written = Object.entries(options).filter(([name, value]) => value !== (block.options[name].initial ?? ''));
  if (language === 'json') {
    const button = (props) => ({ type: 'ui-button', ...props });
    return JSON.stringify(
      {
        type: `ui-${block.name.toLowerCase()}`,
        ...block.fixed,
        ...Object.fromEntries(written),
        ...(extras.image ? { image } : {}),
        ...(block.children ? { children: [{ type: 'text', text: block.children }] } : {}),
        ...(extras.footer ? { footer: [button({ text: 'Añadir', icon: 'cart', action: 'add' }), button({ text: 'Ver más', variant: 'ghost', color: 'neutral', action: 'more' })] } : {}),
      },
      null,
      2,
    );
  }
  const used = [...new Set([...written.filter(([name]) => block.options[name].icon).map(([, value]) => ICONS[value]), ...(extras.footer ? ['CartIcon'] : [])])];
  const names = [...new Set([...(extras.footer ? ['Button'] : []), block.name])];
  const entries = [
    ...Object.entries(block.fixed ?? {}).filter(([name]) => name === 'name').map(([name, value]) => [name, quote(value)]),
    ...written.map(([name, value]) => [name, block.options[name].icon ? ICONS[value] : quote(value)]),
    ...Object.entries(block.fixed ?? {}).filter(([name]) => name !== 'name').map(([name, value]) => [name, quote(value)]),
    ...(extras.image ? [['image', `{ src: '${image.src}', alt: '${image.alt}' }`]] : []),
    ...(block.children ? [['children', quote(block.children)]] : []),
    ...(extras.footer ? [['footer', "[\n  Button({ text: 'Añadir', icon: CartIcon, action: 'add' }),\n  Button({ text: 'Ver más', variant: 'ghost', color: 'neutral', action: 'more' }),\n]"]] : []),
  ];
  return [`import { ${names.join(', ')} } from '@uxdriven/ui';`, used.length > 0 && `import { ${used.join(', ')} } from '@uxdriven/ui/icons';`, '', call(block.name, entries)].filter((line) => line !== false).join('\n');
}
