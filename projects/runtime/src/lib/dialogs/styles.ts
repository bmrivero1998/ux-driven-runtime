import { COMPONENT_STYLES } from '@ux-driven-viewer/engine';

/**
 * Aspecto de avisos y ventanas. Con `:where()`, como el de los componentes:
 * cualquier regla de la página gana sin `!important`. `Canvas` y `CanvasText`
 * siguen el `color-scheme` de la página y siempre contrastan entre sí.
 */
const STYLES = `
:where(.ux-dialog) {
  box-sizing: border-box; width: min(100vw - 32px, 480px); max-width: none; max-height: calc(100vh - 32px);
  max-height: calc(100dvh - 32px); margin: auto; padding: 0; overflow: auto; overscroll-behavior: contain;
  color: CanvasText; background-color: Canvas; border: 1px solid rgb(128 128 128 / 0.4); border-radius: 12px;
  box-shadow: 0 16px 48px rgb(0 0 0 / 0.3); overflow-wrap: anywhere;
}
:where(.ux-confirm) { max-width: 400px; padding: 24px; }
:where(.ux-dialog)::backdrop { background-color: rgb(0 0 0 / 0.5); }
:where(.ux-dialog-header) {
  position: sticky; top: 0; z-index: 1; display: flex; gap: 16px; align-items: flex-start; padding: 16px 16px 8px 24px;
  background-color: inherit;
}
:where(.ux-dialog-title) { flex: 1; font-size: 1.25em; font-weight: 600; line-height: 1.4; }
:where(.ux-confirm > .ux-dialog-title) { margin-bottom: 8px; }
:where(.ux-dialog-text) { white-space: pre-line; }
:where(.ux-dialog-body) { padding: 0 24px 24px; }
:where(.ux-dialog-actions) { display: flex; flex-wrap: wrap; gap: 8px; justify-content: flex-end; margin-top: 24px; }
:where(.ux-button-danger) { color: #fff; background-color: #b02a37; border-color: #b02a37; }
:where(.ux-close) {
  flex: none; width: 32px; height: 32px; padding: 0; font: inherit; font-size: 20px; line-height: 1; color: inherit;
  background: none; border: 0; border-radius: 6px; cursor: pointer;
}
:where(.ux-close:hover) { background-color: rgb(128 128 128 / 0.25); }
:where(.ux-toasts) {
  position: fixed; inset: auto 0 0; z-index: 10000; box-sizing: border-box; width: min(100%, 440px); height: auto;
  margin: 0 auto; padding: 16px; overflow: visible; background: none; border: 0; pointer-events: none;
}
:where(.ux-toast) {
  display: flex; gap: 8px; align-items: center; margin-top: 8px; padding: 8px 8px 8px 16px; overflow-wrap: anywhere;
  color: #fff; background-color: #1f2933; border: 1px solid rgb(255 255 255 / 0.25); border-radius: 8px;
  box-shadow: 0 4px 16px rgb(0 0 0 / 0.3); pointer-events: auto;
}
:where(.ux-toast-error) { background-color: #9b1c2b; }
:where(.ux-toast-success)::before { content: "\\2713" / ""; color: #7ee2a8; font-weight: 700; }
:where(.ux-toast-text) { flex: 1; min-width: 0; white-space: pre-line; }
:where(.ux-toast-action) {
  padding: 4px 8px; font: inherit; font-weight: 600; color: inherit; background: none; border: 1px solid; border-radius: 6px; cursor: pointer;
}
@media (prefers-reduced-motion: no-preference) {
  @keyframes ux-appear { from { opacity: 0; transform: translateY(8px); } }
  :where(.ux-dialog[open], .ux-toast:not([aria-live])) { animation: ux-appear 0.15s ease-out; }
}
`;

const ID = 'ux-dialog-styles';

/** Un aviso puede salir sin ninguna pantalla abierta: por eso incluye los estilos de los botones. */
export function addStyles(): void {
  if (document.getElementById(ID)) return;
  const style = document.createElement('style');
  style.id = ID;
  style.textContent = COMPONENT_STYLES + STYLES;
  document.head.append(style);
}

/** Un elemento con su clase y su contenido, siempre como texto. */
export function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = ''): HTMLElementTagNameMap[K] {
  const created = document.createElement(tag);
  created.className = className;
  created.textContent = text;
  return created;
}

export function button(className: string, text: string, onClick: () => void): HTMLButtonElement {
  const created = element('button', className, text);
  created.type = 'button';
  created.addEventListener('click', onClick);
  return created;
}

export function closeButton(onClick: () => void): HTMLButtonElement {
  const created = button('ux-close', '\u00d7', onClick);
  created.setAttribute('aria-label', 'Cerrar');
  return created;
}
