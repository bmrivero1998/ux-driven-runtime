import { COLORS, Color, Icon, Markup, PALETTE_CSS, SIZES, Size, VARIANTS, VARIANTS_CSS, Variant, block, classes, drawing, oneOf } from './base';

declare const UXDriven: { html(strings: TemplateStringsArray, ...values: unknown[]): Markup };

export interface TagProps {
  text: string;
  /** Por defecto `neutral`. */
  color?: Color;
  /** Por defecto `soft`. */
  variant?: Variant;
  /** Por defecto `medium`. */
  size?: Size;
  /** Uno de `@uxdriven/ui/icons`. En un JSON, su nombre. */
  icon?: Icon | string;
  class?: string;
}

const CSS_TEXT = `
.ux-ui.ux-ui-tag {
  display: inline-flex; align-items: center; gap: 4px; max-width: 100%; min-height: 24px; padding: 2px 8px;
  font: 500 0.8125rem/1.125rem var(--u-font); overflow-wrap: break-word; color: var(--f); background: var(--b);
  border: 1px solid var(--l); border-radius: calc(var(--u-radius) * 0.6);
}
.ux-ui.ux-ui-tag.ux-ui-small { min-height: 20px; padding: 1px 6px; font-size: 0.75rem; line-height: 1rem; }
.ux-ui.ux-ui-tag.ux-ui-large { min-height: 32px; padding: 4px 12px; gap: 6px; font-size: 0.9375rem; line-height: 1.375rem; }
.ux-ui.ux-ui-tag.ux-ui-ghost { padding-inline: 0; }
.ux-ui.ux-ui-tag .ux-ui-icon { width: 1.1em; height: 1.1em; }
`;

/** Un dato corto que destaca: un estado, una categoría. `Tag({ text: 'Enviado', color: 'success' })`. */
export const Tag = /* @__PURE__ */ block<TagProps>('ui-tag', {
  props: {
    text: { type: 'string', required: true },
    color: /* @__PURE__ */ oneOf(COLORS, 'neutral'),
    variant: /* @__PURE__ */ oneOf(VARIANTS, 'soft'),
    size: /* @__PURE__ */ oneOf(SIZES, 'medium'),
    icon: 'icon',
  },
  css: [PALETTE_CSS, VARIANTS_CSS, CSS_TEXT],
  template: ({ text, color, variant, size, icon, class: own }) =>
    UXDriven.html`<span class="${classes(own, 'tag', 'inline', color, variant, size)}">${icon && drawing(icon as Icon)}<span>${text}</span></span>`,
});
