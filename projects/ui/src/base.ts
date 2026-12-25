/** Lo que comparten todos los bloques: cómo se crean, sus colores y su CSS. Para añadir uno, copia `tag.ts`. */

/** HTML hecho con `html`. */
export interface Markup {
  type: 'html';
  html: string;
}

/** El global que publica el script del framework: este paquete no lo importa. */
declare const UXDriven: {
  component(name: string, definition: object): (props?: object, ...children: unknown[]) => Block;
  html(strings: TemplateStringsArray, ...values: unknown[]): Markup;
  piece(name: string, make: Piece): void;
};

export interface PieceTools {
  options: Record<string, string>;
  send(value?: unknown): void;
  signal: AbortSignal;
}
export type Piece = (element: HTMLElement, tools: PieceTools) => void | { update?(options: Record<string, string>): void; destroy?(): void };

export const COLORS = ['primary', 'neutral', 'success', 'warning', 'danger', 'info'] as const;
export const SIZES = ['small', 'medium', 'large'] as const;
export const VARIANTS = ['solid', 'soft', 'outline', 'ghost'] as const;
export type Color = (typeof COLORS)[number];
export type Size = (typeof SIZES)[number];
export type Variant = (typeof VARIANTS)[number];

/** Uno de `@uxdriven/ui/icons`, o uno tuyo: su nombre y lo que va dentro de `<svg viewBox="0 0 24 24">`. */
export interface Icon {
  name: string;
  body: string;
}

/** Lo que devuelve un bloque: va en `components`, en `children` o en un hueco de `html`. */
export interface Block {
  type: `ui-${string}`;
  children?: any[];
  [option: string]: unknown;
}
/** Lo que cabe dentro de un bloque: otros componentes, textos y `condición && …`. */
export type Child = object | string | number | boolean | null | undefined | Child[];

export interface Factory<P extends object> {
  (props?: P, ...children: Child[]): Block;
  type: string;
  definition: { template: (props: any) => any };
}

type PropSpec = string | { type: string; required?: boolean; default?: unknown; values?: readonly string[] };
interface Definition<P extends object> {
  props: Record<string, PropSpec>;
  /** `BASE` va siempre. Lo que comparten varios bloques llega una sola vez a la página. */
  css: string[];
  field?: boolean;
  template: (props: P & { children: unknown[] }) => unknown;
}

/** El tema, para la página que se pinta al compilar: ahí no hay `document` donde ponerlo. */
export const themed = { css: '' };

/** Un bloque. No registra nada: desde código funciona sin más, y un JSON necesita `UXDriven.use`. */
export function block<P extends object>(type: `ui-${string}`, { css, props, ...rest }: Definition<P>): Factory<P> {
  const definition = {
    ...rest,
    json: false,
    props: { class: 'string', ...props },
    get css() {
      return [BASE, ...css, ...(typeof document === 'undefined' && themed.css ? [themed.css] : [])];
    },
  };
  const make = (props?: P, ...children: Child[]) => UXDriven.component(type, definition)(props, ...children);
  return Object.assign(make, { type, definition });
}

export const oneOf = (values: readonly string[], initial?: string): PropSpec => ({ type: 'string', values, default: initial });

/** `ux-ui ux-ui-button ux-ui-primary`, más las del usuario. */
export const classes = (own: unknown, ...names: Array<string | false | undefined>): string =>
  ['ux-ui', ...names.filter(Boolean).map((name) => `ux-ui-${name}`), own].filter(Boolean).join(' ');

const raw = (text: string): Markup => UXDriven.html(Object.assign([text], { raw: [text] }));

const pieces = new Set<string>();
/** Lo que un bloque hace en la página. Se registra al usarlo: importarlo no hace nada. */
export function piece(name: string, make: Piece): string {
  if (!pieces.has(name)) UXDriven.piece(name, make);
  pieces.add(name);
  return name;
}

let count = 0;
export const newId = (): string => `ux-ui-${++count}`;

/** Un atributo cuyo nombre no es fijo. */
export function attribute(name: string, value: unknown): Markup {
  const strings = [`${name}="`, '"'];
  return UXDriven.html(Object.assign(strings, { raw: strings }), String(value));
}

export const drawing = (icon: Icon): Markup =>
  UXDriven.html`<svg class="ux-ui-icon" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${raw(icon.body)}</svg>`;

const warned = new Set<string>();
export function warnOnce(message: string): void {
  if (warned.has(message)) return;
  warned.add(message);
  console.warn(`[@uxdriven/ui] ${message}`);
}

// --- Colores ---

/** En Node no se sabe con qué navegador se verá: se escribe para uno actual, y el del usuario lo corrige al arrancar. */
const supports = (color: string): boolean => !globalThis.CSS?.supports || CSS.supports('color', color);

/** Sin `light-dark()` (Chrome 122, Firefox 119, Safari 17.4 y anteriores), `--u-l` y `--u-d` hacen de interruptor: ver `theme`. */
export const hasLightDark = /* @__PURE__ */ supports('light-dark(red, red)');
const hasMix = /* @__PURE__ */ supports('color-mix(in srgb, red, red)');

/** Un color para el modo claro y otro para el oscuro. */
export const pair = (light: string, dark: string): string => (hasLightDark ? `light-dark(${light}, ${dark})` : `var(--u-l, ${light}) var(--u-d, ${dark})`);
/** `amount` % de un color y el resto de otro. `without`: lo que se usa en Chrome 110 y anteriores. */
export const mix = (color: string, amount: number, other = 'transparent', without = 'rgb(128 128 128 / 0.16)'): string =>
  hasMix ? `color-mix(in srgb, ${color} ${amount}%, ${other})` : without;

/** El fondo de una tarjeta. Los textos de color se eligen para leerse sobre él y sobre `SOFT`. */
export const SURFACE = ['#ffffff', '#1a1d22'] as const;
/** Cuánto color lleva un fondo suave: normal, con el ratón encima y pulsado. En claro y en oscuro. */
export const SOFT = [[10, 16, 20], [16, 22, 26]] as const;

const soft = (state: 0 | 1 | 2): string => pair(mix('var(--c)', SOFT[0][state]), mix('var(--c)', SOFT[1][state]));

/** De cada color: fondo, texto encima, hacia dónde va al pulsarlo, y cuánto se mezcla con negro o blanco para usarlo como texto. */
const PALETTE: Record<Color, [background: string, on: string, shade: string, light: number, dark: number]> = {
  primary: ['#2f5bea', '#fff', '#000', 88, 58],
  neutral: ['#2b3038', '#fff', '#000', 90, 20],
  success: ['#187a48', '#fff', '#000', 84, 58],
  warning: ['#f2b233', '#221800', '#fff', 46, 92],
  danger: ['#c9332c', '#fff', '#000', 88, 58],
  info: ['#0b7391', '#fff', '#000', 86, 58],
};

function colorRule(color: Color): string {
  const [background, on, shade, light, dark] = PALETTE[color];
  const isNeutral = color === 'neutral';
  const own = `var(--ux-ui-${color}, ${isNeutral ? pair(background, '#e4e7ec') : background})`;
  const text = isNeutral ? pair('#3d444e', '#d6dbe2') : pair(mix(own, light, '#000', 'var(--u-text)'), mix(own, dark, '#fff', 'var(--u-text)'));
  return `.ux-ui-${color} { --c: ${own}; --on: var(--ux-ui-on-${color}, ${isNeutral ? pair(on, '#16181c') : on}); --s: var(--ux-ui-${color}-shade, ${shade}); --t: var(--ux-ui-${color}-text, ${text}); }`;
}

// --- CSS ---

const buildBase = (): string => `
.ux-ui {
  ${hasLightDark ? '' : '--u-d: ;'}
  --u-bg: ${pair(...SURFACE)}; --u-text: ${pair('#1c2026', '#e7e9ed')}; --u-muted: ${pair('#59616d', '#a2abb8')};
  --u-line: ${pair('#e2e5ea', '#30353d')}; --u-control: ${pair('#858d99', '#7a8492')};
  --u-radius: var(--ux-ui-radius, 10px);
  --u-font: var(--ux-ui-font, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif);
  color-scheme: var(--ux-ui-scheme, inherit); box-sizing: border-box;
}
.ux-ui *, .ux-ui::before, .ux-ui::after { box-sizing: border-box; }
.ux-ui.ux-ui:focus-visible, .ux-ui .ux-ui-close:focus-visible { outline: 2px solid var(--t, currentColor); outline-offset: 2px; }
.ux-ui .ux-ui-icon { flex: none; width: 1.25em; height: 1.25em; }
.ux-container:not(.ux-row) > .ux-ui-inline { align-self: flex-start; }
@media (prefers-reduced-motion: reduce) { .ux-ui.ux-ui.ux-ui.ux-ui, .ux-ui.ux-ui.ux-ui.ux-ui::before, .ux-ui.ux-ui.ux-ui.ux-ui::after, .ux-ui .ux-ui-close.ux-ui-close { transition: none; animation: none; } }
`;
const buildPalette = (): string => COLORS.map(colorRule).join('\n');

/** `--f`, `--b` y `--l` son el texto, el fondo y el borde. `:hover` y `:active` solo cuentan en lo que se pulsa. */
const buildVariants = (): string => `
.ux-ui-solid { --f: var(--on); --b: var(--c); --l: transparent; }
.ux-ui-soft { --f: var(--t); --b: ${soft(0)}; --l: transparent; }
.ux-ui-outline { --f: var(--t); --b: transparent; --l: ${mix('var(--t)', 38, 'transparent', 'currentColor')}; }
.ux-ui-ghost { --f: var(--t); --b: transparent; --l: transparent; }
`;
const buildPressed = (): string => {
  const states = (state: 1 | 2, when: string) => `
  .ux-ui-solid.ux-ui-press${when} { --b: ${mix('var(--c)', state === 1 ? 88 : 78, 'var(--s)', 'var(--c)')}; }
  .ux-ui-soft.ux-ui-press${when} { --b: ${soft(state)}; }
  :is(.ux-ui-outline, .ux-ui-ghost).ux-ui-press${when} { --b: ${state === 1 ? soft(0) : soft(1)}; }`;
  return `@media (hover: hover) {${states(1, ':hover')}\n}${states(2, ':active')}`;
};

export const BASE = /* @__PURE__ */ buildBase();
/** `--c`, `--on`, `--s` y `--t` según la clase del color. */
export const PALETTE_CSS = /* @__PURE__ */ buildPalette();
export const VARIANTS_CSS = /* @__PURE__ */ buildVariants();
export const PRESS_CSS = /* @__PURE__ */ buildPressed();
/** El círculo de «ocupado», que comparten Button y Spinner. */
export const SPIN_CSS = '@keyframes ux-ui-spin { to { transform: rotate(1turn); } }';
export const ring = (color: string, width = '2px'): string => `border: ${width} solid ${color}; border-inline-end-color: transparent; border-radius: 50%; animation: ux-ui-spin 700ms linear infinite;`;
/** Solo para quien no ve la pantalla. */
export const UNSEEN = 'position: absolute; width: 1px; height: 1px; margin: 0; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap;';
export const CHEVRON: Icon = { name: 'chevron-down', body: '<path d="m6 9 6 6 6-6"/>' };
export const CLOSE: Icon = { name: 'x', body: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>' };
/** El fondo suave de su color. */
export const SOFT_BACKGROUND = /* @__PURE__ */ soft(0);
