import { COLORS, Color, Icon, Markup, PALETTE_CSS, PRESS_CSS, SIZES, SPIN_CSS, Size, VARIANTS, VARIANTS_CSS, Variant, attribute, block, classes, drawing, oneOf, ring, warnOnce } from './base';

declare const UXDriven: { html(strings: TemplateStringsArray, ...values: unknown[]): Markup };

export interface ButtonProps {
  /** Lo que dice. Sin él hacen falta `icon` y `label`. */
  text?: string;
  /** Uno de `@uxdriven/ui/icons`. En un JSON, su nombre: `"cart"`. */
  icon?: Icon | string;
  /** Por defecto `start`, delante del texto. */
  iconPosition?: 'start' | 'end';
  /** Su nombre para quien no lo ve, si solo lleva un icono. */
  label?: string;
  /** Por defecto `primary`. */
  color?: Color;
  /** Por defecto `solid`. */
  variant?: Variant;
  /** Por defecto `medium`. */
  size?: Size;
  /** Ocupa todo el ancho. */
  block?: boolean;
  /** Apagado. */
  disabled?: boolean;
  /** Ocupado, con su indicador. Mientras corre su acción `async` ya se ve así. */
  loading?: boolean;
  /** La acción que ejecuta. Sin ella, valida y envía el formulario. */
  action?: string;
  /** Lo que recibe la acción en `params`: `{ id: 7 }`. */
  params?: Record<string, string | number | boolean>;
  /** A dónde lleva: entonces es un enlace. */
  href?: string;
  class?: string;
}

const CSS_TEXT = /* @__PURE__ */ (() => `
:where(.ux-ui-button) { position: relative; }
.ux-ui.ux-ui-button {
  display: inline-flex; align-items: center; justify-content: center; gap: 8px; max-width: 100%;
  min-height: 40px; margin: 0; padding: 8px 16px; font: 500 0.9375rem/1.3 var(--u-font); text-align: center; text-decoration: none; overflow-wrap: break-word;
  color: var(--f); background: var(--b); border: 1px solid var(--l); border-radius: var(--u-radius); box-shadow: none; opacity: 1;
  cursor: pointer; user-select: none; -webkit-tap-highlight-color: transparent;
  transition: background-color 140ms ease-out, border-color 140ms ease-out;
}
.ux-ui.ux-ui-button.ux-ui-small { min-height: 32px; padding: 4px 12px; gap: 6px; font-size: 0.8125rem; border-radius: calc(var(--u-radius) * 0.8); }
.ux-ui.ux-ui-button.ux-ui-large { min-height: 48px; padding: 12px 24px; font-size: 1rem; }
.ux-ui.ux-ui-button.ux-ui-block { display: flex; align-self: stretch; width: 100%; }
.ux-ui.ux-ui-button.ux-ui-square { width: 40px; padding: 0; }
.ux-ui.ux-ui-button.ux-ui-square.ux-ui-small { width: 32px; }
.ux-ui.ux-ui-button.ux-ui-square.ux-ui-large { width: 48px; }
@media (pointer: coarse) { .ux-ui.ux-ui-button { min-height: 44px; min-width: 44px; } }
.ux-ui.ux-ui-button:is(:disabled, [aria-disabled="true"]) { cursor: not-allowed; }
.ux-ui.ux-ui-button:is(:disabled, [aria-disabled="true"]):not([aria-busy="true"]) { opacity: 0.48; }
.ux-ui.ux-ui-button[aria-busy="true"] { color: transparent; cursor: progress; }
.ux-ui.ux-ui-button[aria-busy="true"]::after {
  content: ""; position: absolute; inset: 0; width: 1.2em; height: 1.2em; margin: auto;
  ${ring('var(--f)')}
}
@media (forced-colors: active) {
  .ux-ui.ux-ui-button:is(:disabled, [aria-disabled="true"]) { color: GrayText; border-color: GrayText; opacity: 1; }
  .ux-ui.ux-ui-button[aria-busy="true"]::after { display: none; }
}
`)();

export const BUTTON_CSS = [PALETTE_CSS, VARIANTS_CSS, PRESS_CSS, SPIN_CSS, CSS_TEXT];

/** `{ idDeCliente: 7 }` como `data-id-de-cliente="7"`: es lo que la acción recibe en `params`. */
export const dataOf = (params: ButtonProps['params']): Markup[] =>
  Object.entries(params ?? {})
    .filter(([key]) => /^[a-zA-Z][\w-]*$/.test(key))
    .map(([key, value]) => attribute(`data-${key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`, value));

/** Las acciones que envían el formulario. */
export const isSubmit = (action: string): boolean => /((^|[^a-z])s|S)ubmit(?![a-z])/.test(action);

/** Un botón, o un enlace con su aspecto: `Button({ text: 'Pagar', icon: CartIcon, action: 'pay', params: { id: 7 } })`. */
export const Button = /* @__PURE__ */ block<ButtonProps>('ui-button', {
  props: {
    text: 'string',
    icon: 'icon',
    iconPosition: /* @__PURE__ */ oneOf(['start', 'end'], 'start'),
    label: 'string',
    color: /* @__PURE__ */ oneOf(COLORS, 'primary'),
    variant: /* @__PURE__ */ oneOf(VARIANTS, 'solid'),
    size: /* @__PURE__ */ oneOf(SIZES, 'medium'),
    block: 'boolean',
    disabled: 'boolean',
    loading: 'boolean',
    action: 'string',
    params: 'object',
    href: 'string',
  },
  css: BUTTON_CSS,
  template({ text, icon, iconPosition, label, color, variant, size, block: isBlock, disabled, loading, action, params, href, class: own }) {
    const { html } = UXDriven;
    if (!text && !label) warnOnce(icon ? `Un Button que solo lleva un icono ("${(icon as Icon).name}") necesita "label": su nombre para quien no lo ve.` : 'Un Button necesita "text", o "icon" y "label".');
    const isOff = !!disabled || !!loading;
    const picture = icon && drawing(icon as Icon);
    const words = text || (picture ? '' : label);
    const content = html`${iconPosition === 'start' && picture}${words && html`<span>${words}</span>`}${iconPosition === 'end' && picture}`;
    const name = classes(own, 'button', 'press', 'inline', color, variant, size, isBlock && 'block', !words && 'square');
    const data = dataOf(params);
    const busy = loading ? 'true' : undefined;
    if (href !== undefined && href !== null) {
      // Un enlace sin `href` no lleva a ningún sitio ni recibe el foco.
      return html`<a class="${name}" href="${(!isOff && href) || undefined}" role="${isOff ? 'link' : undefined}" aria-disabled="${isOff ? 'true' : undefined}" aria-busy="${busy}" aria-label="${label || undefined}" data-dynamic-action="${(!isOff && action) || undefined}" ${data}>${content}</a>`;
    }
    const submits = !action || isSubmit(action);
    // Ocupado no se desactiva: perdería el foco. Sin `data-dynamic-action`, pulsarlo no hace nada.
    return html`<button type="${submits ? 'submit' : 'button'}" class="${name}" disabled="${!!disabled}" aria-disabled="${loading ? 'true' : undefined}" aria-busy="${busy}" aria-label="${label || undefined}" data-dynamic-action="${loading && !submits ? undefined : action || 'submit_form'}" ${data}>${content}</button>`;
  },
});
