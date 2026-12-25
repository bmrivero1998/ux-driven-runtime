import { CHEVRON, COLORS, Color, Icon, Markup, Piece, SIZES, SOFT_BACKGROUND, Size, VARIANTS, Variant, block, classes, drawing, newId, oneOf, piece, warnOnce } from './base';
import { BUTTON_CSS, ButtonProps, dataOf, isSubmit } from './button';

declare const UXDriven: { html(strings: TemplateStringsArray, ...values: unknown[]): Markup };

export interface MenuAction {
  text: string;
  /** Uno de `@uxdriven/ui/icons`. En un JSON, su nombre. */
  icon?: Icon | string;
  /** La acción que ejecuta. */
  action?: string;
  /** Lo que recibe la acción en `params`: `{ id: 7 }`. */
  params?: ButtonProps['params'];
  /** A dónde lleva: entonces es un enlace. */
  href?: string;
  /** En rojo: borra o no se puede deshacer. */
  danger?: boolean;
  disabled?: boolean;
}
/** Una opción, una línea que separa, o el título de las que siguen. */
export type MenuItem = MenuAction | { divider: true } | { heading: string };

export interface MenuProps {
  /** Lo que dice el botón. Sin él hacen falta `icon` y `label`. */
  text?: string;
  icon?: Icon | string;
  /** Su nombre para quien no lo ve, si solo lleva un icono. */
  label?: string;
  /** Por defecto `neutral`. */
  color?: Color;
  /** Por defecto `outline`. */
  variant?: Variant;
  /** Por defecto `medium`. */
  size?: Size;
  /** Con qué lado del botón se alinea la lista. Por defecto `start`. */
  align?: 'start' | 'end';
  items: Array<MenuItem | false | null | undefined>;
  class?: string;
}

const CSS_TEXT = /* @__PURE__ */ (() => `
.ux-ui.ux-ui-menu { display: inline-flex; max-width: 100%; vertical-align: middle; }
.ux-ui-menu > .ux-ui-button > .ux-ui-arrow { width: 1em; height: 1em; margin-inline-end: -4px; }
.ux-ui-menu > :is(.ux-ui-outline, .ux-ui-ghost)[aria-expanded="true"] { --b: ${SOFT_BACKGROUND}; }
.ux-ui-menu > .ux-ui-list {
  position: fixed; inset: auto; z-index: 1100; display: none; min-width: 176px; max-width: min(320px, calc(100vw - 16px)); margin: 0; padding: 4px; overflow: auto; overscroll-behavior: contain;
  font: 400 0.9375rem/1.4 var(--u-font); text-align: start; color: var(--u-text); background: var(--u-bg); border: 1px solid var(--u-line); border-radius: var(--u-radius);
  box-shadow: 0 1px 2px rgb(15 23 42 / 0.06), 0 12px 32px -8px rgb(15 23 42 / 0.24); outline: 0;
}
.ux-ui-menu > .ux-ui-list.ux-ui-open { display: block; animation: ux-ui-appear 120ms ease-out; }
@keyframes ux-ui-appear { from { opacity: 0; } }
.ux-ui-menu .ux-ui-item {
  display: flex; align-items: center; gap: 10px; width: 100%; min-height: 36px; margin: 0; padding: 6px 10px; font: inherit; text-align: start; text-decoration: none; overflow-wrap: break-word;
  color: inherit; background: transparent; border: 0; border-radius: calc(var(--u-radius) * 0.6); box-shadow: none; cursor: pointer; -webkit-tap-highlight-color: transparent;
}
.ux-ui-menu .ux-ui-item > .ux-ui-icon { color: var(--u-muted); }
.ux-ui-menu .ux-ui-item:is(:hover, :focus) { color: inherit; background: rgb(128 136 150 / 0.14); outline: 0; }
.ux-ui-menu .ux-ui-item:focus-visible { outline: 2px solid var(--t, currentColor); outline-offset: -2px; }
.ux-ui-menu .ux-ui-item.ux-ui-danger, .ux-ui-menu .ux-ui-item.ux-ui-danger > .ux-ui-icon { color: var(--t); }
.ux-ui-menu .ux-ui-item[aria-disabled] { color: var(--u-muted); cursor: not-allowed; opacity: 0.6; }
.ux-ui-menu .ux-ui-heading { padding: 8px 10px 4px; font-size: 0.8125rem; font-weight: 500; color: var(--u-muted); }
.ux-ui-menu .ux-ui-divider { height: 1px; margin: 4px 0; background: var(--u-line); border: 0; }
@media (pointer: coarse) { .ux-ui-menu .ux-ui-item { min-height: 44px; } }
@media (prefers-reduced-motion: reduce) { .ux-ui-menu > .ux-ui-list.ux-ui-open { animation: none; } }
@media (scripting: none) { .ux-ui.ux-ui-menu { flex-direction: column; } .ux-ui-menu > .ux-ui-list { position: static; display: block; } }
@media (forced-colors: active) {
  .ux-ui-menu .ux-ui-item:focus { color: HighlightText; background: Highlight; forced-color-adjust: none; }
  .ux-ui-menu .ux-ui-item[aria-disabled] { color: GrayText; opacity: 1; }
  .ux-ui-menu .ux-ui-divider { background: CanvasText; }
}
`)();

/** Lo que se separa del botón, y del borde de la pantalla. */
const GAP = 4;
const EDGE = 8;

const plain = (text: string | null): string => (text ?? '').trim().normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

const behaviour: Piece = (root, { options, signal }) => {
  const [trigger, list] = [...root.children] as HTMLElement[];
  let { align } = options;
  /** Lo que se escucha solo mientras está abierta. */
  let open: AbortController | undefined;
  let typed = '';
  let typing: ReturnType<typeof setTimeout> | undefined;
  const items = () => [...list.querySelectorAll<HTMLElement>('.ux-ui-item')];
  const hasPopover = 'popover' in list;
  list.id = newId();
  if (hasPopover) list.popover = 'manual'; // por encima de todo, sin que nada la recorte
  trigger.setAttribute('aria-controls', list.id);

  const place = () => {
    const at = trigger.getBoundingClientRect();
    const { clientWidth, clientHeight } = document.documentElement;
    list.style.maxHeight = '';
    const { width, height } = list.getBoundingClientRect();
    const [above, below] = [at.top - GAP - EDGE, clientHeight - at.bottom - GAP - EDGE];
    const isUp = height > below && above > below;
    const room = Math.max(isUp ? above : below, 96);
    if (height > room) list.style.maxHeight = `${room}px`;
    const isRight = (align === 'end') !== (getComputedStyle(root).direction === 'rtl');
    const x = Math.max(EDGE, Math.min(isRight ? at.right - width : at.left, clientWidth - width - EDGE));
    const y = isUp ? at.top - GAP - Math.min(height, room) : at.bottom + GAP;
    list.style.left = `${x}px`;
    list.style.top = `${y}px`;
    // Sin popover, un `transform` de la página la mueve: se corrige lo que se haya ido.
    const { left, top } = list.getBoundingClientRect();
    if (left !== x) list.style.left = `${2 * x - left}px`;
    if (top !== y) list.style.top = `${2 * y - top}px`;
  };
  const hide = () => {
    if (!open) return;
    open.abort();
    open = undefined;
    const hadFocus = list.contains(document.activeElement);
    list.classList.remove('ux-ui-open');
    if (hasPopover && list.matches(':popover-open')) list.hidePopover();
    trigger.setAttribute('aria-expanded', 'false');
    if (hadFocus || document.activeElement === document.body) trigger.focus({ preventScroll: true });
  };
  const show = (first?: 0 | -1) => {
    if (!open) {
      open = new AbortController();
      const listening = { capture: true, signal: open.signal };
      list.classList.add('ux-ui-open');
      if (hasPopover) list.showPopover();
      trigger.setAttribute('aria-expanded', 'true');
      place();
      document.addEventListener('pointerdown', ({ target }) => root.contains(target as Node) || hide(), listening);
      window.addEventListener('resize', place, listening);
      document.addEventListener('scroll', ({ target }) => target === list || place(), { ...listening, passive: true });
    }
    // Con el ratón no se marca ninguna: el foco va a la lista.
    (first === undefined ? list : (items().at(first) ?? list)).focus({ preventScroll: true });
  };

  trigger.addEventListener('click', (event) => (open ? hide() : show(event.detail === 0 ? 0 : undefined)), { signal });
  list.addEventListener('click', (event) => {
    const item = (event.target as Element).closest('.ux-ui-item');
    if (item?.hasAttribute('aria-disabled')) event.preventDefault();
    else if (item) hide(); // antes que su acción: lo que ella abra devuelve el foco al botón
  }, { signal });
  root.addEventListener('focusout', ({ relatedTarget }) => open && relatedTarget && !root.contains(relatedTarget as Node) && hide(), { signal });
  root.addEventListener('keydown', (event) => {
    const { key } = event;
    const all = items();
    const at = all.indexOf(document.activeElement as HTMLElement);
    if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
    if (key === 'ArrowDown') show(0);
    else if (key === 'ArrowUp') show(-1);
    else if (!open) return;
    else if (key === 'Tab') return hide(); // y el navegador sigue desde el botón
    else if (key === 'Escape') event.stopPropagation(); // no cierra la ventana en la que esté
    else if (key.length > 1 || (key === ' ' && !typed)) {
      if (key !== 'Home' && key !== 'End') return;
    }
    event.preventDefault();
    if (key === 'Escape') hide();
    else if (key === 'ArrowDown') at >= 0 && all[(at + 1) % all.length].focus();
    else if (key === 'ArrowUp') at >= 0 && all.at(at - 1)!.focus();
    else if (key === 'Home' || key === 'End') all.at(key === 'Home' ? 0 : -1)?.focus();
    else {
      // Escribir salta a la opción que empieza así; repetir una letra, a la siguiente.
      clearTimeout(typing);
      typing = setTimeout(() => (typed = ''), 600);
      typed += plain(key) || ' ';
      const isRepeated = [...typed].every((letter) => letter === typed[0]);
      const from = Math.max(at, 0) + (isRepeated && at >= 0 ? 1 : 0);
      const found = [...all.slice(from), ...all.slice(0, from)].find((item) => plain(item.textContent).startsWith(isRepeated ? typed[0] : typed));
      found?.focus();
    }
  }, { signal });

  return {
    update(next) {
      align = next['align'];
      if (open) place();
    },
    destroy: () => open?.abort(),
  };
};

const isAction = (item: MenuItem): item is MenuAction => !('divider' in item) && !('heading' in item);

/** Un botón que abre una lista de acciones: `Menu({ icon: EllipsisIcon, label: 'Acciones', items: [{ text: 'Editar', action: 'edit' }] })`. */
export const Menu = /* @__PURE__ */ block<MenuProps>('ui-menu', {
  props: {
    text: 'string',
    icon: 'icon',
    label: 'string',
    color: /* @__PURE__ */ oneOf(COLORS, 'neutral'),
    variant: /* @__PURE__ */ oneOf(VARIANTS, 'outline'),
    size: /* @__PURE__ */ oneOf(SIZES, 'medium'),
    align: /* @__PURE__ */ oneOf(['start', 'end'], 'start'),
    items: { type: 'items', required: true },
  },
  get css() {
    return [...BUTTON_CSS, CSS_TEXT];
  },
  template({ text, icon, label, color, variant, size, align, items, class: own }) {
    const { html } = UXDriven;
    if (!text && !label) warnOnce('Un Menu necesita "text", o "icon" y "label": su nombre para quien no lo ve.');
    const option = ({ text, icon, action, params, href, danger, disabled }: MenuAction) => {
      const name = `ux-ui-item${danger ? ' ux-ui-danger' : ''}`;
      const content = html`${icon && drawing(icon as Icon)}<span>${text}</span>`;
      const run = (!disabled && action) || undefined;
      const off = disabled ? 'true' : undefined;
      return href
        ? html`<a class="${name}" role="menuitem" tabindex="-1" href="${disabled ? undefined : href}" aria-disabled="${off}" data-dynamic-action="${run}" ${dataOf(params)}>${content}</a>`
        : html`<button type="${run && isSubmit(run) ? 'submit' : 'button'}" class="${name}" role="menuitem" tabindex="-1" aria-disabled="${off}" data-dynamic-action="${run}" ${dataOf(params)}>${content}</button>`;
    };
    // Cada título agrupa las que siguen, hasta otro título o una línea.
    const parts: Array<{ heading?: string; divider?: boolean; actions: MenuAction[] }> = [{ actions: [] }];
    for (const item of (items ?? []) as MenuItem[]) {
      if (isAction(item)) parts.at(-1)!.actions.push(item);
      else parts.push({ ...item, actions: [] } as (typeof parts)[number]);
    }
    const words = text || (icon ? '' : label);
    return html`<div class="${classes(own, 'menu', 'inline')}" data-piece="${piece('ux-ui-menu', behaviour)}" data-align="${align}">
      <button type="button" class="${classes('', 'button', 'press', color, variant, size, !words && 'square')}" aria-haspopup="menu" aria-expanded="false" aria-label="${label || undefined}">${icon && drawing(icon as Icon)}${words && html`<span>${words}</span><svg class="ux-ui-icon ux-ui-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>`}</button>
      <div class="ux-ui-list" role="menu" tabindex="-1" aria-label="${label || text}">${parts.map(({ heading, divider, actions }) => {
        const list = actions.map(option);
        return heading ? html`<div role="group" aria-label="${heading}"><div class="ux-ui-heading" aria-hidden="true">${heading}</div>${list}</div>` : html`${divider && html`<div class="ux-ui-divider" role="separator"></div>`}${list}`;
      })}</div>
    </div>`;
  },
});
