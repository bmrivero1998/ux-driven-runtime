import { CHEVRON, Child, Icon, Markup, Piece, block, classes, drawing, newId, piece } from './base';

declare const UXDriven: { html(strings: TemplateStringsArray, ...values: unknown[]): Markup };

export interface AccordionItem {
  title: string;
  /** Un nombre fijo. Hace falta si cambian de orden, se añaden o se quitan. */
  id?: string;
  /** Uno de `@uxdriven/ui/icons`. En un JSON, su nombre. */
  icon?: Icon | string;
  children?: Child;
  /** Abierta al empezar. */
  open?: boolean;
  /** No se puede abrir ni cerrar. */
  disabled?: boolean;
}
export interface AccordionProps {
  items: Array<AccordionItem | false | null | undefined>;
  /** Admite varias abiertas a la vez. Por defecto, abrir una cierra la otra. */
  multiple?: boolean;
  class?: string;
}

const CSS_TEXT = `
.ux-ui.ux-ui-accordion {
  display: block; min-width: 0; margin: 0; font: 400 1rem/1.5 var(--u-font); color: var(--u-text); text-align: start; background: var(--u-bg);
  border: 1px solid var(--u-line); border-radius: var(--u-radius); overflow: clip;
}
.ux-ui-accordion > details { margin: 0; padding: 0; border: 0; }
.ux-ui-accordion > details + details { border-top: 1px solid var(--u-line); }
.ux-ui-accordion > details > summary {
  display: flex; align-items: center; gap: 12px; min-height: 48px; margin: 0; padding: 12px 16px; font: 500 1rem/1.4 var(--u-font); color: inherit; list-style: none; cursor: pointer;
  -webkit-tap-highlight-color: transparent; transition: background-color 140ms ease-out;
}
.ux-ui-accordion > details > summary::-webkit-details-marker { display: none; }
.ux-ui-accordion > details > summary > span { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.ux-ui-accordion > details > summary > .ux-ui-icon { color: var(--u-muted); }
.ux-ui-accordion > details > summary > span + .ux-ui-icon { transition: transform 160ms ease-out; }
.ux-ui-accordion > details[open] > summary > span + .ux-ui-icon { transform: rotate(180deg); }
@media (hover: hover) { .ux-ui-accordion > details > summary:not([aria-disabled]):hover { background: rgb(128 136 150 / 0.09); } }
.ux-ui-accordion > details > summary:focus-visible { outline: 2px solid currentColor; outline-offset: -3px; border-radius: var(--u-radius); }
.ux-ui-accordion > details > summary[aria-disabled] { color: var(--u-muted); cursor: not-allowed; opacity: 0.6; }
.ux-ui-accordion > details > .ux-container { padding: 4px 16px 20px; }
@media (prefers-reduced-motion: reduce) { .ux-ui-accordion > details > summary, .ux-ui-accordion > details > summary > span + .ux-ui-icon.ux-ui-icon { transition: none; } }
@media (forced-colors: active) { .ux-ui-accordion > details > summary[aria-disabled] { color: GrayText; opacity: 1; } }
`;

const behaviour: Piece = (root, { options, signal }) => {
  const name = newId();
  let isSingle = options['single'] === 'true';
  const all = () => [...root.children] as HTMLDetailsElement[];
  const closeOthers = (open?: HTMLDetailsElement) => all().forEach((details) => details !== open && details.open && (details.open = false));
  const prepare = () => {
    const open = all().find((details) => details.open);
    if (isSingle) closeOthers(open);
    all().forEach((details) => (isSingle ? details.setAttribute('name', name) : details.removeAttribute('name')));
  };
  // Con `name` lo hace el navegador; sin él (Chrome 119, Firefox 129, Safari 17.1 y anteriores), esto.
  root.addEventListener('toggle', ({ target }) => {
    const details = target as HTMLDetailsElement;
    if (isSingle && details.parentElement === root && details.open) closeOthers(details);
  }, { capture: true, signal });
  root.addEventListener('click', (event) => {
    if ((event.target as Element).closest('summary[aria-disabled]')?.parentElement?.parentElement === root) event.preventDefault();
  }, { signal });
  prepare();
  return {
    update(next) {
      isSingle = next['single'] === 'true';
      prepare();
    },
  };
};

/** Partes que se abren y se cierran: `Accordion({ items: [{ title: 'Envíos', children: 'Llega en dos días.' }] })`. */
export const Accordion = /* @__PURE__ */ block<AccordionProps>('ui-accordion', {
  props: { items: { type: 'items', required: true }, multiple: 'boolean' },
  css: [CSS_TEXT],
  template({ items, multiple, class: own }) {
    const { html } = UXDriven;
    const all = ((items ?? []) as AccordionItem[]).map((item, i) => ({ ...item, key: String(item.id ?? i) }));
    return html`<div class="${classes(own, 'accordion')}" data-piece="${piece('ux-ui-accordion', behaviour)}" data-single="${String(!multiple)}" data-parts="${all.map(({ key }) => key).join(' ')}">${all.map(
      ({ key, title, icon, open, disabled, children }) => html`<details data-key="${key}" open="${!!open}"><summary aria-disabled="${disabled ? 'true' : undefined}" tabindex="${disabled ? -1 : undefined}">${icon && drawing(icon as Icon)}<span>${title}</span>${drawing(CHEVRON)}</summary><div class="ux-container">${children}</div></details>`,
    )}</div>`;
  },
});
