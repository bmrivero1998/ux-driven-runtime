import { COLORS, Color, Markup, PALETTE_CSS, SIZES, Size, block, classes, oneOf } from './base';

declare const UXDriven: { html(strings: TemplateStringsArray, ...values: unknown[]): Markup; i18n: { locale: string } };

export interface ProgressProps {
  /** Cuánto va. Sin él, no se sabe cuánto falta. */
  value?: number;
  /** Por defecto 100. */
  max?: number;
  /** De qué es. */
  label: string;
  /** Escribe también el porcentaje. */
  showValue?: boolean;
  /** Por defecto `primary`. */
  color?: Color;
  /** Por defecto `medium`. */
  size?: Size;
  class?: string;
}

const FILL = 'background: var(--c); border: 0; border-radius: 99px;';
const CSS_TEXT = /* @__PURE__ */ (() => `
.ux-ui.ux-ui-progress { display: block; min-width: 0; margin: 0; font: 500 0.9375rem/1.4 var(--u-font); color: var(--u-text); text-align: start; }
.ux-ui-progress > .ux-ui-head { display: flex; justify-content: space-between; gap: 16px; margin-bottom: 8px; }
.ux-ui-progress .ux-ui-value { flex: none; font-weight: 400; font-variant-numeric: tabular-nums; color: var(--u-muted); }
.ux-ui-progress > progress {
  -webkit-appearance: none; appearance: none; display: block; width: 100%; height: 8px; margin: 0; padding: 0; overflow: hidden; color: var(--c); background: var(--u-line); border: 0; border-radius: 99px;
}
.ux-ui-progress.ux-ui-small > progress { height: 4px; }
.ux-ui-progress.ux-ui-large > progress { height: 12px; }
.ux-ui-progress > progress::-webkit-progress-bar { background: transparent; }
.ux-ui-progress > progress::-webkit-progress-value { ${FILL} transition: inline-size 160ms ease-out; }
.ux-ui-progress > progress::-moz-progress-bar { ${FILL} }
.ux-ui-progress > progress:indeterminate { background: linear-gradient(var(--c), var(--c)) 0 0 / 40% 100% no-repeat var(--u-line); animation: ux-ui-slide 1400ms ease-in-out infinite alternate; }
.ux-ui-progress > progress:indeterminate::-moz-progress-bar { background: transparent; }
@keyframes ux-ui-slide { from { background-position: 0 0; } to { background-position: 100% 0; } }
@media (prefers-reduced-motion: reduce) {
  .ux-ui-progress > progress::-webkit-progress-value { transition: none; }
  .ux-ui-progress > progress:indeterminate { background: var(--c); opacity: 0.4; animation: none; }
}
@media (forced-colors: active) {
  .ux-ui-progress > progress { border: 1px solid CanvasText; }
  .ux-ui-progress > progress::-webkit-progress-value { background: Highlight; forced-color-adjust: none; }
  .ux-ui-progress > progress::-moz-progress-bar { background: Highlight; forced-color-adjust: none; }
}
`)();

/** Cuánto va de algo que se conoce, o que está en marcha: `Progress({ label: 'Subiendo fotos', value: 40, showValue: true })`. */
export const Progress = /* @__PURE__ */ block<ProgressProps>('ui-progress', {
  props: { value: 'number', max: { type: 'number', default: 100 }, label: { type: 'string', required: true }, showValue: 'boolean', color: /* @__PURE__ */ oneOf(COLORS, 'primary'), size: /* @__PURE__ */ oneOf(SIZES, 'medium') },
  css: [PALETTE_CSS, CSS_TEXT],
  template({ value, max, label, showValue, color, size, class: own }) {
    const { html, i18n } = UXDriven;
    const total = Number(max) > 0 ? Number(max) : 100;
    const isKnown = value !== undefined && value !== null && (value as unknown) !== '' && Number.isFinite(Number(value));
    const now = isKnown ? Math.min(Math.max(Number(value), 0), total) : undefined;
    // El lector de pantalla ya dice el porcentaje.
    const percent = showValue && isKnown && html`<span class="ux-ui-value" aria-hidden="true">${new Intl.NumberFormat(i18n.locale || undefined, { style: 'percent' }).format(now! / total)}</span>`;
    return html`<label class="${classes(own, 'progress', color, size)}"><span class="ux-ui-head"><span>${label}</span>${percent}</span><progress value="${now}" max="${total}"></progress></label>`;
  },
});
