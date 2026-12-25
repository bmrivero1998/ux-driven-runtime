import { COLORS, Color, SOFT, SURFACE, hasLightDark, pair, themed, warnOnce } from './base';

export interface Theme extends Partial<Record<Color, string>> {
  /** Cuánto se redondean las esquinas: píxeles, o una medida de CSS. Por defecto 10. */
  radius?: number | string;
  /** La letra. Por defecto, la del sistema. */
  font?: string;
  /** `true`, `false` o `'auto'`, lo que prefiera el sistema de cada persona. Por defecto, el `color-scheme` de tu página. */
  dark?: boolean | 'auto';
}

type Rgb = [number, number, number];
const ID = 'ux-ui-theme';
const WHITE: Rgb = [255, 255, 255];
const BLACK: Rgb = [0, 0, 0];
/** Un poco más de 4,5: el fondo de tu página puede no ser blanco del todo. */
const READABLE = 4.6;

const current: Theme = {};

/**
 * Cambia el aspecto de todos los bloques. Se puede volver a llamar: lo que no nombres sigue igual, y `undefined` lo devuelve
 * a como venía. Elige solo el texto de cada color para que se lea, sea cual sea.
 *
 *     theme({ primary: '#7c3aed', radius: 12, dark: 'auto' });
 */
export function theme(changes: Theme): void {
  Object.assign(current, changes);
  const css = cssOf(current);
  if (typeof document === 'undefined') {
    themed.css = css;
    return;
  }
  let style = document.getElementById(ID);
  if (!style) {
    style = document.createElement('style');
    style.id = ID;
    document.head.append(style);
  }
  style.textContent = css;
}

function cssOf({ radius, font, dark, ...colors }: Theme): string {
  const values: string[] = [];
  const texts: string[] = [];
  const set = (name: string, value: string | number, to = values) => to.push(`--ux-ui-${name}: ${String(value).replace(/[;{}<]/g, '')};`);
  for (const color of COLORS) {
    const value = colors[color];
    if (!value) continue;
    const rgb = parse(value);
    if (!rgb) {
      // Al compilar solo se entienden los hexadecimales; los demás los resuelve el navegador.
      if (typeof document !== 'undefined') warnOnce(`theme: "${value}" no es un color, y "${color}" se queda como estaba.`);
      continue;
    }
    const isLight = contrast(rgb, WHITE) < READABLE;
    set(color, hex(rgb));
    set(`on-${color}`, isLight ? '#000' : '#fff');
    set(`${color}-shade`, isLight ? '#fff' : '#000');
    set(`${color}-text`, pair(textOn(rgb, 0), textOn(rgb, 1)), texts);
  }
  if (radius !== undefined) set('radius', typeof radius === 'number' ? `${radius}px` : radius);
  if (font) set('font', font);
  if (dark !== undefined) set('scheme', dark === 'auto' ? 'light dark' : dark ? 'dark' : 'light');
  // Los textos van en cada bloque: sin `light-dark()`, su par solo vale donde están los interruptores.
  const root = `:root { ${values.join(' ')} }${texts.length ? `\n:root .ux-ui { ${texts.join(' ')} }` : ''}`;
  if (hasLightDark || !dark) return root;
  const rule = ':root .ux-ui { --u-l: ; --u-d: initial; }';
  return `${root}\n${dark === 'auto' ? `@media (prefers-color-scheme: dark) { ${rule} }` : rule}`;
}

/** Ese color, más oscuro (o más claro, en el modo oscuro) hasta que se lea sobre una tarjeta y sobre su propio fondo suave. */
function textOn(color: Rgb, mode: 0 | 1): string {
  const surface = parse(SURFACE[mode])!;
  const backgrounds = [surface, blend(color, surface, SOFT[mode][2] / 100)];
  for (let own = 1; ; own -= 0.04) {
    const text = blend(color, mode ? WHITE : BLACK, Math.max(own, 0));
    if (own <= 0 || backgrounds.every((background) => contrast(text, background) >= READABLE)) return hex(text);
  }
}

const hex = (color: Rgb): string => `#${color.map((part) => Math.round(part).toString(16).padStart(2, '0')).join('')}`;
const blend = (color: Rgb, other: Rgb, amount: number): Rgb => color.map((part, i) => part * amount + other[i] * (1 - amount)) as Rgb;

function luminance(color: Rgb): number {
  const [r, g, b] = color.map((part) => (part <= 10.31475 ? part / 3294.6 : ((part / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: Rgb, b: Rgb): number {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}

/** Cualquier color de CSS. Si es transparente, como se ve sobre blanco. */
function parse(value: string): Rgb | undefined {
  const [, short] = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(value.trim()) ?? [];
  if (short) return (short.length === 3 ? [...short].map((digit) => digit + digit) : short.match(/../g)!).map((part) => parseInt(part, 16)) as Rgb;
  if (typeof document === 'undefined' || !CSS.supports('color', value)) return undefined;
  const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  if (!canvas) return undefined;
  for (const color of ['#fff', value]) {
    canvas.fillStyle = color;
    canvas.fillRect(0, 0, 1, 1);
  }
  return [...canvas.getImageData(0, 0, 1, 1).data.slice(0, 3)] as Rgb;
}
