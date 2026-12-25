import { Child, Markup, block, classes, oneOf } from './base';

declare const UXDriven: { html(strings: TemplateStringsArray, ...values: unknown[]): Markup };

const PADDINGS = ['none', 'small', 'medium', 'large'] as const;

export interface CardProps {
  title?: string;
  subtitle?: string;
  /** Arriba, de lado a lado. `alt` es lo que se lee a quien no la ve: vacío (`''`) si es de adorno. */
  image?: { src: string; alt: string };
  /** Lo que lleva dentro: otros bloques, componentes, textos. */
  children?: Child;
  /** Abajo, separado: sus botones. */
  footer?: Child;
  /** El espacio interior. Por defecto `medium`; `none` lleva el contenido hasta el borde. */
  padding?: (typeof PADDINGS)[number];
  class?: string;
}

const CSS_TEXT = `
.ux-ui.ux-ui-card {
  --p: 24px; --o: calc(var(--u-radius) * 1.4);
  display: flex; flex-direction: column; gap: 16px; min-width: 0; margin: 0; padding: var(--p) 0; text-align: start; overflow-wrap: break-word;
  font: 400 1rem/1.5 var(--u-font); color: var(--u-text); background: var(--u-bg); border: 1px solid var(--u-line); border-radius: var(--o);
  box-shadow: 0 1px 2px rgb(15 23 42 / 0.05), 0 8px 24px -8px rgb(15 23 42 / 0.08);
}
.ux-ui.ux-ui-card.ux-ui-small { --p: 16px; gap: 12px; }
.ux-ui.ux-ui-card.ux-ui-large { --p: 32px; gap: 24px; }
.ux-row > .ux-ui-card { flex: 1 1 240px; }
.ux-ui-card > * { padding-inline: var(--p); }
.ux-ui-card > .ux-ui-media {
  display: block; width: 100%; max-width: none; height: auto; aspect-ratio: 16 / 9; object-fit: cover; margin: calc(var(--p) * -1) 0 4px; padding: 0;
  border-radius: calc(var(--o) - 1px) calc(var(--o) - 1px) 0 0;
}
.ux-ui-card > .ux-ui-media:last-child { margin-bottom: calc(var(--p) * -1); border-radius: calc(var(--o) - 1px); }
.ux-ui-card .ux-ui-title { margin: 0; font: 600 1.125rem/1.35 var(--u-font); letter-spacing: -0.01em; color: inherit; }
.ux-ui-card .ux-ui-subtitle { margin: 2px 0 0; font-size: 0.9375rem; color: var(--u-muted); }
.ux-ui-card > .ux-ui-body > p { margin-block: 0; }
.ux-ui-card.ux-ui-none > .ux-ui-body { padding: 0; }
.ux-ui-card.ux-ui-none > .ux-ui-body:last-child { margin-bottom: calc(var(--p) * -1); }
.ux-ui-card.ux-ui-none > .ux-ui-body:first-child { margin-top: calc(var(--p) * -1); }
.ux-ui-card.ux-ui-none > .ux-ui-media + .ux-ui-body { margin-top: -20px; }
.ux-ui-card > .ux-ui-footer {
  display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 4px 0 calc(var(--p) * -1); padding-block: 16px; border-top: 1px solid var(--u-line);
}
`;

/** Una superficie con su título, su contenido y sus botones. */
export const Card = /* @__PURE__ */ block<CardProps>('ui-card', {
  props: { title: 'string', subtitle: 'string', image: 'object', footer: 'content', padding: /* @__PURE__ */ oneOf(PADDINGS, 'medium') },
  css: [CSS_TEXT],
  template({ title, subtitle, image, children, footer, padding, class: own }) {
    const { html } = UXDriven;
    const buttons = (footer ?? []) as Child[];
    return html`<div class="${classes(own, 'card', padding)}">
      ${image?.src && html`<img class="ux-ui-media" src="${image.src}" alt="${image.alt ?? ''}">`}
      ${(title || subtitle) && html`<div class="ux-ui-head">${title && html`<h3 class="ux-ui-title">${title}</h3>`}${subtitle && html`<p class="ux-ui-subtitle">${subtitle}</p>`}</div>`}
      ${children.length > 0 && html`<div class="ux-ui-body ux-container">${children}</div>`}
      ${buttons.length > 0 && html`<div class="ux-ui-footer">${buttons}</div>`}
    </div>`;
  },
});
