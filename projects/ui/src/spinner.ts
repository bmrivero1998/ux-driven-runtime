import { COLORS, Color, Markup, PALETTE_CSS, SIZES, SPIN_CSS, Size, UNSEEN, block, classes, oneOf, ring } from './base';

declare const UXDriven: { html(strings: TemplateStringsArray, ...values: unknown[]): Markup; t(key: string): string };

export interface SpinnerProps {
  /** Lo que se lee a quien no lo ve. Por defecto «Cargando». */
  label?: string;
  /** Por defecto `medium`. */
  size?: Size;
  /** Por defecto `primary`. */
  color?: Color;
  class?: string;
}

const CSS_TEXT = /* @__PURE__ */ (() => `
.ux-ui.ux-ui-spinner { position: relative; display: inline-flex; flex: none; vertical-align: middle; color: var(--t); }
.ux-ui.ux-ui-spinner::before { content: ""; width: 24px; height: 24px; ${ring('currentColor', '2.5px')} }
.ux-ui.ux-ui-spinner.ux-ui-small::before { width: 16px; height: 16px; border-width: 2px; }
.ux-ui.ux-ui-spinner.ux-ui-large::before { width: 40px; height: 40px; border-width: 3px; }
.ux-ui-spinner > span { ${UNSEEN} }
@media (forced-colors: active) { .ux-ui.ux-ui-spinner { color: CanvasText; forced-color-adjust: none; } }
`)();

/** Algo está en marcha: `loading && Spinner({ label: 'Buscando pedidos' })`. */
export const Spinner = /* @__PURE__ */ block<SpinnerProps>('ui-spinner', {
  props: { label: 'string', size: /* @__PURE__ */ oneOf(SIZES, 'medium'), color: /* @__PURE__ */ oneOf(COLORS, 'primary') },
  css: [PALETTE_CSS, SPIN_CSS, CSS_TEXT],
  template: ({ label, size, color, class: own }) => UXDriven.html`<span class="${classes(own, 'spinner', 'inline', color, size)}" role="status"><span>${label || UXDriven.t('ux.loading')}</span></span>`,
});
