import { CLOSE, Child, Markup, Piece, SIZES, Size, block, classes, drawing, oneOf, piece, warnOnce } from './base';

declare const UXDriven: { html(strings: TemplateStringsArray, ...values: unknown[]): Markup; t(key: string): string };

export interface DialogProps {
  /** Sale de tus datos: `open: data.isEditing`. Cerrada, lo de dentro no está en la página. */
  open?: boolean;
  title: string;
  children?: Child;
  /** Abajo, siempre a la vista: sus botones. */
  footer?: Child;
  /** Por defecto `medium`. */
  size?: Size;
  /** Lo que se ejecuta al cerrarla con la X, con Escape o pulsando fuera. Es quien cambia el dato: `stopEditing({ data }) { data.isEditing = false; }`. */
  closeAction?: string;
  /** Con `false`, solo la cierran tus botones. */
  closable?: boolean;
  class?: string;
}

const CSS_TEXT = `
.ux-ui.ux-ui-dialog {
  --p: 24px; width: calc(100% - 32px); max-width: 560px; height: fit-content; max-height: calc(100vh - 64px); max-height: calc(100dvh - 64px); margin: auto; padding: 0; overflow: hidden; text-align: start; overflow-wrap: break-word;
  font: 400 1rem/1.5 var(--u-font); color: var(--u-text); background: var(--u-bg); border: 1px solid var(--u-line); border-radius: calc(var(--u-radius) * 1.4);
  box-shadow: 0 24px 64px -16px rgb(15 23 42 / 0.4); outline: 0;
}
.ux-ui.ux-ui-dialog.ux-ui-small { max-width: 400px; }
.ux-ui.ux-ui-dialog.ux-ui-large { max-width: 800px; }
.ux-ui.ux-ui-dialog[open] { display: flex; animation: ux-ui-rise 160ms ease-out; }
.ux-ui.ux-ui-dialog::backdrop { background: rgb(12 15 20 / 0.48); animation: ux-ui-appear 160ms ease-out; }
@keyframes ux-ui-appear { from { opacity: 0; } }
@keyframes ux-ui-rise { from { opacity: 0; transform: translateY(8px); } }
.ux-ui-dialog > .ux-ui-sheet { display: flex; flex: 1; flex-direction: column; min-width: 0; }
.ux-ui-dialog > .ux-ui-sheet > .ux-ui-head { display: flex; align-items: flex-start; gap: 16px; padding: 20px var(--p) 12px; }
.ux-ui-dialog > .ux-ui-sheet > .ux-ui-head > .ux-ui-title { flex: 1; min-width: 0; margin: 0; padding: 0; font: 600 1.25rem/1.35 var(--u-font); letter-spacing: -0.01em; color: inherit; }
.ux-ui-dialog > .ux-ui-sheet > .ux-ui-head > .ux-ui-close {
  display: grid; place-items: center; flex: none; width: 36px; height: 36px; margin-block: -5px; margin-inline: 0 -8px; padding: 0; font-size: 1rem;
  color: var(--u-muted); background: transparent; border: 0; border-radius: calc(var(--u-radius) * 0.7); cursor: pointer; transition: background-color 140ms ease-out;
}
.ux-ui-dialog > .ux-ui-sheet > .ux-ui-head > .ux-ui-close:hover { color: var(--u-text); background: rgb(128 136 150 / 0.14); }
.ux-ui-dialog > .ux-ui-sheet > .ux-ui-body { flex: 1; min-height: 0; padding: 4px var(--p) var(--p); overflow: auto; overscroll-behavior: contain; }
.ux-ui-dialog > .ux-ui-sheet > .ux-ui-body > p { margin-block: 0; }
.ux-ui-dialog > .ux-ui-sheet > .ux-ui-footer { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; padding: 16px var(--p); border-top: 1px solid var(--u-line); }
@media (pointer: coarse) { .ux-ui-dialog > .ux-ui-sheet > .ux-ui-head > .ux-ui-close { width: 44px; height: 44px; margin-block: -9px; } }
@media (max-width: 479.98px) {
  .ux-ui.ux-ui-dialog { --p: 16px; width: 100%; max-width: none; max-height: calc(100vh - 32px); max-height: calc(100dvh - 32px); margin: auto 0 0; border-width: 1px 0 0; border-end-start-radius: 0; border-end-end-radius: 0; }
  .ux-ui.ux-ui-dialog.ux-ui-small, .ux-ui.ux-ui-dialog.ux-ui-large { max-width: none; }
  .ux-ui.ux-ui-dialog[open] { animation-name: ux-ui-sheet; }
  .ux-ui-dialog > .ux-ui-sheet { padding-bottom: env(safe-area-inset-bottom); }
  .ux-ui-dialog > .ux-ui-sheet > .ux-ui-footer > .ux-ui-button { flex: 1 1 auto; }
}
@keyframes ux-ui-sheet { from { transform: translateY(32px); opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .ux-ui.ux-ui-dialog::backdrop { animation: none; } .ux-ui-dialog .ux-ui-close.ux-ui-close { transition: none; } }
@media (scripting: none) { .ux-ui.ux-ui-dialog[data-open="true"] { display: flex; position: static; } }
@media (forced-colors: active) { .ux-ui.ux-ui-dialog { border-color: CanvasText; } }
`;

/** La página no se mueve detrás, ni cambia de ancho al quedarse sin barra. Cuenta cuántas hay abiertas. */
let shown = 0;
let release = () => {};
function holdPage(change: 1 | -1): void {
  shown += change;
  if (shown === 0) return release();
  if (shown !== 1 || change < 0) return;
  const { style, clientWidth } = document.documentElement;
  const before = [style.overflow, style.paddingInlineEnd];
  const bar = innerWidth - clientWidth;
  style.overflow = 'hidden';
  if (bar > 0) style.paddingInlineEnd = `${bar}px`;
  release = () => ([style.overflow, style.paddingInlineEnd] = before);
}

const behaviour: Piece = (element, { options, send, signal }) => {
  const dialog = element as HTMLDialogElement;
  let { open, closable } = options;
  let opener: Element | null = null;
  let isShown = false;

  const show = () => {
    opener = document.activeElement;
    dialog.showModal();
    holdPage(1);
    isShown = true;
    // El primer campo; si no hay, la ventana. No la X, que es lo primero que hay.
    for (const field of [...dialog.querySelectorAll<HTMLElement>('[autofocus], .ux-ui-body :is(input, select, textarea)'), dialog]) {
      field.focus();
      if (field === document.activeElement) break;
    }
  };
  const hide = () => {
    if (!isShown) return;
    isShown = false;
    if (dialog.open) dialog.close();
    holdPage(-1);
    if (document.activeElement === document.body) (opener as HTMLElement | null)?.focus?.({ preventScroll: true });
  };
  const paint = () => (open === 'true' ? isShown || show() : hide());
  /** Quien la cierra es el dato: aquí solo se pide. */
  const ask = () => {
    if (closable !== 'true') return;
    if (dialog.hasAttribute('data-dynamic-change')) return send(false);
    warnOnce('Un Dialog que se puede cerrar necesita "closeAction", la acción que pone su dato en false; o "closable: false".');
    hide();
  };

  // Esto también llega de lo que hay dentro: un campo de archivo avisa con su propio `cancel`.
  dialog.addEventListener('cancel', (event) => {
    if (event.target !== dialog) return;
    event.preventDefault();
    ask();
  }, { signal });
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && closable !== 'true' && (event.target as Element).closest('dialog') === dialog) event.preventDefault();
  }, { signal });
  // Al insistir con Escape, el navegador la cierra sin preguntar: el dato aún dice que está abierta.
  dialog.addEventListener('close', ({ target }) => {
    if (target !== dialog || !isShown) return;
    dialog.showModal();
    ask();
  }, { signal });
  // Empezar y acabar fuera: seleccionar texto arrastrando no la cierra.
  let isOutside = false;
  dialog.addEventListener('pointerdown', ({ target }) => (isOutside = target === dialog), { signal });
  dialog.addEventListener('click', ({ target }) => {
    if (isOutside && target === dialog) ask();
    if ((target as Element).closest('[data-dismiss]')?.closest('dialog') === dialog) ask();
  }, { signal });
  paint();

  return {
    update(next) {
      ({ open, closable } = next);
      paint();
    },
    destroy: hide,
  };
};

/** Una ventana sobre la página, que tus datos abren y cierran: `Dialog({ open: isEditing, title: 'Editar', closeAction: 'stopEditing' })`. */
export const Dialog = /* @__PURE__ */ block<DialogProps>('ui-dialog', {
  props: { open: 'boolean', title: { type: 'string', required: true }, footer: 'content', size: /* @__PURE__ */ oneOf(SIZES, 'medium'), closeAction: 'string', closable: 'boolean' },
  css: [CSS_TEXT],
  template({ open, title, children, footer, size, closeAction, closable = true, class: own }) {
    const { html, t } = UXDriven;
    const buttons = (footer ?? []) as Child[];
    return html`<dialog class="${classes(own, 'dialog', size)}" tabindex="-1" aria-label="${title}" data-piece="${piece('ux-ui-dialog', behaviour)}" data-open="${String(!!open)}" data-closable="${String(!!closable)}" data-dynamic-change="${closeAction || undefined}">${open && html`<div class="ux-ui-sheet">
      <div class="ux-ui-head"><h2 class="ux-ui-title">${title}</h2>${closable && html`<button type="button" class="ux-ui-close" aria-label="${t('ux.close')}" data-dismiss="">${drawing(CLOSE)}</button>`}</div>
      <div class="ux-ui-body ux-container">${children}</div>
      ${buttons.length > 0 && html`<div class="ux-ui-footer">${buttons}</div>`}
    </div>`}</dialog>`;
  },
});
