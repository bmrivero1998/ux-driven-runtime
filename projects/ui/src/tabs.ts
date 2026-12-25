import { Child, Icon, Markup, PALETTE_CSS, Piece, SOFT_BACKGROUND, block, classes, drawing, newId, oneOf, piece } from './base';

declare const UXDriven: { html(strings: TemplateStringsArray, ...values: unknown[]): Markup };

const VARIANTS = ['line', 'soft'] as const;

export interface TabItem {
  title: string;
  /** Un nombre fijo. Hace falta si las pestañas cambian de orden, se añaden o se quitan. */
  id?: string;
  /** Uno de `@uxdriven/ui/icons`. En un JSON, su nombre. */
  icon?: Icon | string;
  children?: Child;
  disabled?: boolean;
  /** Un número o un texto corto, junto al título. */
  badge?: string | number;
}
export interface TabsProps {
  /** De qué son, para quien no las ve. */
  label?: string;
  items: Array<TabItem | false | null | undefined>;
  /** La abierta: su `id`, o su posición desde 0. Al cambiarla en los datos, se abre esa. */
  value?: string | number;
  /** Recibe en `value` la que se abre: su `id` o, si no tiene, su posición. */
  action?: string;
  /** Por defecto `line`. */
  variant?: (typeof VARIANTS)[number];
  class?: string;
}

const CSS_TEXT = /* @__PURE__ */ (() => `
.ux-ui.ux-ui-tabs { display: block; min-width: 0; font: 400 1rem/1.5 var(--u-font); color: var(--u-text); text-align: start; }
.ux-ui-tabs > .ux-ui-tablist {
  display: flex; gap: 4px; margin: 0; padding: 0; overflow-x: auto; overscroll-behavior-x: contain; scrollbar-width: none; border-bottom: 1px solid var(--u-line);
}
.ux-ui-tabs > .ux-ui-tablist::-webkit-scrollbar { display: none; }
.ux-ui-tabs > .ux-ui-tablist > .ux-ui-tab {
  position: relative; display: inline-flex; flex: none; align-items: center; gap: 8px; min-height: 44px; margin: 0; padding: 8px 12px;
  font: 500 0.9375rem/1.3 var(--u-font); white-space: nowrap; color: var(--u-muted); background: transparent; border: 0; border-radius: calc(var(--u-radius) * 0.7); box-shadow: none;
  cursor: pointer; -webkit-tap-highlight-color: transparent; transition: color 140ms ease-out, background-color 140ms ease-out;
}
.ux-ui-tabs > .ux-ui-tablist > .ux-ui-tab:hover, .ux-ui-tabs > .ux-ui-tablist > .ux-ui-tab[aria-selected="true"] { color: var(--u-text); }
.ux-ui-tabs > .ux-ui-tablist > .ux-ui-tab:disabled { color: var(--u-muted); opacity: 0.48; cursor: not-allowed; }
.ux-ui-tabs > .ux-ui-tablist > .ux-ui-tab:focus-visible { outline: 2px solid var(--t); outline-offset: -2px; }
.ux-ui-tabs .ux-ui-badge { min-width: 1.75em; padding: 2px 6px; font-size: 0.75rem; line-height: 1.25; text-align: center; font-variant-numeric: tabular-nums; color: var(--u-text); background: var(--u-line); border-radius: 99px; }
.ux-ui-tabs.ux-ui-line > .ux-ui-tablist { gap: 20px; }
.ux-ui-tabs.ux-ui-line > .ux-ui-tablist > .ux-ui-tab { padding-inline: 4px; }
.ux-ui-tabs.ux-ui-line > .ux-ui-tablist > .ux-ui-tab::after { content: ""; position: absolute; inset: auto 0 0; height: 2px; background: transparent; border-radius: 2px 2px 0 0; }
.ux-ui-tabs.ux-ui-line > .ux-ui-tablist > .ux-ui-tab[aria-selected="true"]::after { background: var(--t); }
.ux-ui-tabs.ux-ui-soft > .ux-ui-tablist { border-bottom: 0; }
.ux-ui-tabs.ux-ui-soft > .ux-ui-tablist > .ux-ui-tab { min-height: 36px; }
.ux-ui-tabs.ux-ui-soft > .ux-ui-tablist > .ux-ui-tab[aria-selected="true"] { color: var(--t); background: ${SOFT_BACKGROUND}; }
.ux-ui-tabs > .ux-ui-panel { min-width: 0; margin: 0; padding: 0; border-radius: calc(var(--u-radius) * 0.7); }
.ux-ui-tabs > .ux-ui-panel:focus-visible { outline: 2px solid var(--t); outline-offset: 2px; }
.ux-ui-tabs > .ux-ui-panel > .ux-container { padding-top: 20px; }
@media (pointer: coarse) { .ux-ui-tabs.ux-ui-soft > .ux-ui-tablist > .ux-ui-tab { min-height: 44px; } }
@media (prefers-reduced-motion: reduce) { .ux-ui-tabs > .ux-ui-tablist > .ux-ui-tab.ux-ui-tab { transition: none; } }
@media (scripting: none) { .ux-ui-tabs > .ux-ui-panel[hidden] { display: block; content-visibility: visible; } }
@media (forced-colors: active) {
  .ux-ui-tabs > .ux-ui-tablist > .ux-ui-tab[aria-selected="true"] { color: HighlightText; background: Highlight; forced-color-adjust: none; }
  .ux-ui-tabs > .ux-ui-tablist > .ux-ui-tab:disabled { color: GrayText; opacity: 1; }
}
`)();

/** Lo que tiene dentro algo que recibe el foco ya se alcanza con el tabulador. */
const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary, [tabindex="0"]';

const behaviour: Piece = (root, { options, send, signal }) => {
  const list = root.firstElementChild as HTMLElement;
  const tabs = () => [...list.children] as HTMLButtonElement[];
  const panels = () => [...root.children].slice(1) as HTMLElement[];
  const keyOf = (tab?: HTMLElement) => tab?.dataset['tab'];
  let { value } = options;
  let current = value;

  const paint = () => {
    const all = tabs();
    if (!all.some((tab) => keyOf(tab) === current)) current = value;
    all.forEach((tab, i) => {
      const panel = panels()[i];
      const isOn = keyOf(tab) === current;
      tab.setAttribute('aria-selected', String(isOn));
      tab.tabIndex = isOn ? 0 : -1;
      panel.id ||= newId();
      tab.setAttribute('aria-controls', panel.id);
      if (!isOn) return panel.setAttribute('hidden', 'until-found');
      panel.removeAttribute('hidden');
      if (panel.querySelector(FOCUSABLE)) panel.removeAttribute('tabindex');
      else panel.tabIndex = 0;
      // Solo se mueve la lista: la página se queda donde está.
      const [box, edge] = [tab.getBoundingClientRect(), list.getBoundingClientRect()];
      if (box.left < edge.left) list.scrollLeft -= edge.left - box.left + 24;
      else if (box.right > edge.right) list.scrollLeft += box.right - edge.right + 24;
    });
  };
  const select = (tab?: HTMLElement) => {
    const key = keyOf(tab);
    if (key === undefined || key === current) return;
    current = key;
    paint();
    if (root.hasAttribute('data-dynamic-change')) send(tab!.dataset['index'] === key ? Number(key) : key);
  };

  list.addEventListener('click', ({ target }) => select((target as Element).closest<HTMLElement>('.ux-ui-tab') ?? undefined), { signal });
  list.addEventListener('keydown', (event) => {
    const all = tabs().filter((tab) => !tab.disabled);
    const at = all.indexOf(event.target as HTMLButtonElement);
    const forward = getComputedStyle(list).direction === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
    const to = { Home: 0, End: all.length - 1, ArrowLeft: at - 1, ArrowRight: at - 1, [forward]: at + 1 }[event.key];
    if (at < 0 || to === undefined || event.ctrlKey || event.altKey || event.metaKey) return;
    event.preventDefault();
    const next = all[(to + all.length) % all.length];
    select(next);
    next.focus({ preventScroll: true });
  }, { signal });
  // Un campo mal en una pestaña cerrada, o buscar en la página.
  root.addEventListener('beforematch', ({ target }) => select(tabs()[panels().findIndex((panel) => panel.contains(target as Node))]), { signal });
  paint();

  return {
    update(next) {
      if (next['value'] !== value) current = next['value'];
      value = next['value'];
      paint();
    },
  };
};

/** Varias partes en el mismo sitio, una a la vista: `Tabs({ label: 'Pedidos', items: [{ title: 'Abiertos', children: [...] }] })`. */
export const Tabs = /* @__PURE__ */ block<TabsProps>('ui-tabs', {
  props: { label: 'string', items: { type: 'items', required: true }, value: 'any', action: 'string', variant: /* @__PURE__ */ oneOf(VARIANTS, 'line') },
  css: [PALETTE_CSS, CSS_TEXT],
  template({ label, items, value, action, variant, class: own }) {
    const { html } = UXDriven;
    const all = ((items ?? []) as TabItem[]).map((item, i) => ({ ...item, key: String(item.id ?? i) }));
    const open = all.find(({ key, id }) => id !== undefined && key === String(value)) ?? all[value === '' || value === null ? -1 : Number(value)] ?? all.find(({ disabled }) => !disabled) ?? all[0];
    return html`<div class="${classes(own, 'tabs', 'primary', variant)}" data-piece="${piece('ux-ui-tabs', behaviour)}" data-value="${open?.key}" data-tabs="${all.map(({ key }) => key).join(' ')}" data-dynamic-change="${action || undefined}">
      <div class="ux-ui-tablist" role="tablist" aria-label="${label || undefined}">${all.map(
        (item, i) => html`<button type="button" class="ux-ui-tab" role="tab" data-key="tab-${item.key}" data-tab="${item.key}" data-index="${i}" aria-selected="${item === open ? 'true' : 'false'}" tabindex="${item === open ? 0 : -1}" disabled="${!!item.disabled}">${item.icon && drawing(item.icon as Icon)}<span>${item.title}</span>${(item.badge || item.badge === 0) && html`<span class="ux-ui-badge">${item.badge}</span>`}</button>`,
      )}</div>
      ${all.map((item) => html`<div class="ux-ui-panel" role="tabpanel" data-key="panel-${item.key}" aria-label="${item.title}" hidden="${item === open ? undefined : 'until-found'}"><div class="ux-container">${item.children}</div></div>`)}
    </div>`;
  },
});
