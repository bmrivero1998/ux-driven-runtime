/**
 * Aspecto mínimo de los componentes, para que se vean bien sin framework CSS.
 *
 * Todo va con `:where()`, que no suma especificidad: cualquier regla de la
 * página, de Bootstrap o del `cssComponent` de la sección gana sin `!important`.
 */
export const COMPONENT_STYLES = `
:where(.ux-container) { display: flex; flex-direction: column; align-items: stretch; gap: 16px; }
:where(.ux-content > .ux-field:not(.ux-check, :last-child)) { margin-bottom: 16px; }
:where(.ux-content > .ux-check:not(:last-child)) { padding-bottom: 16px; }
:where(.ux-row) { flex-direction: row; flex-wrap: wrap; align-items: flex-start; }
:where(.ux-row > .ux-field, .ux-row > .ux-container) { flex: 1 1 200px; min-width: 0; }
:where(.ux-container > :is(button, .ux-link, .ux-image)) { align-self: flex-start; }
:where(ul.ux-container, ol.ux-container) { margin: 0; padding-inline-start: 1.5em; }
:where(ul.ux-row, ol.ux-row) { padding: 0; list-style: none; }
:where(li.ux-container:not(.ux-row)) { display: list-item; }
:where(li.ux-container:not(.ux-row) > * + *) { margin-top: 8px; }
:where(.ux-image) { max-width: 100%; height: auto; }
:where(.ux-text) { margin: 0; }
:where(.ux-label) { display: block; margin-bottom: 4px; font-weight: 500; }
:where(.ux-required, .ux-field-error) { color: #b02a37; color: light-dark(#b02a37, #ff8a94); }
:where(.ux-input) {
  display: block; box-sizing: border-box; width: 100%; padding: 8px 12px; font: inherit; color: inherit;
  background-color: transparent; border: 1px solid #868e96; border-radius: 6px;
}
:where(.ux-input[aria-invalid="true"]) { border-color: #b02a37; border-color: light-dark(#b02a37, #ff8a94); }
:where(.ux-check-input) { margin: 0; margin-inline-end: 8px; }
:where(.ux-help, .ux-field-error) { display: block; margin-top: 4px; font-size: 0.875em; }
:where(.ux-help) { color: color-mix(in srgb, currentColor 75%, transparent); }
:where(.ux-field-error:empty) { display: none; }
:where(.ux-options) { display: flex; flex-direction: column; gap: 8px; }
:where(.ux-options.ux-row) { flex-direction: row; gap: 8px 20px; }
:where(.ux-progress:not([hidden])) { display: block; box-sizing: border-box; width: 100%; margin-top: 8px; accent-color: #0b5ed7; }
:where(.ux-files) { display: flex; flex-wrap: wrap; align-items: center; row-gap: 4px; }
:where(.ux-files > ul) { margin: 0; padding: 0; list-style: none; overflow-wrap: anywhere; }
:where(.ux-files > ul:not(:empty)) { margin-inline-end: 12px; }
:where(.ux-files:has(li, button:not([hidden]))) { margin-top: 8px; }
:where(.ux-steps-nav) { display: flex; flex-wrap: wrap; gap: 8px 24px; margin: 0; padding: 0; list-style: none; }
:where(.ux-steps-nav > li) { display: flex; align-items: center; gap: 8px; }
:where(.ux-steps-nav > li[data-step-state="active"]) { font-weight: 600; }
:where(.ux-steps-nav > li[data-step-state="completed"]) { cursor: pointer; }
:where(.ux-steps-nav .step-index) {
  display: inline-flex; align-items: center; justify-content: center; box-sizing: border-box;
  width: 28px; height: 28px; border: 1px solid #868e96; border-radius: 50%;
}
:where(.ux-steps-nav > li:not([data-step-state="pending"]) .step-index) { color: #fff; background-color: #0b5ed7; border-color: #0b5ed7; }
:where(.ux-step:focus) { outline: none; }
:where(.ux-table-scroll) { max-width: 100%; overflow-x: auto; }
:where(.ux-table) { width: 100%; border-collapse: collapse; }
:where(.ux-table caption) { padding: 8px 0; text-align: start; font-weight: 600; }
:where(.ux-table :is(th, td)) { padding: 8px 12px; text-align: start; vertical-align: middle; border-bottom: 1px solid #ced4da; }
:where(.ux-table tbody th) { font-weight: inherit; }
:where(.ux-table .ux-center) { text-align: center; }
:where(.ux-table .ux-right) { text-align: end; }
:where(.ux-table .ux-nowrap) { white-space: nowrap; }
:where(.ux-table .ux-empty) { padding: 24px 12px; text-align: center; }
:where(.ux-button) {
  padding: 8px 16px; font: inherit; color: inherit; background-color: transparent;
  border: 1px solid #868e96; border-radius: 6px; cursor: pointer;
}
:where(a.ux-button) { display: inline-block; text-decoration: none; }
:where(.ux-button.btn-sm) { padding: 4px 10px; font-size: 0.875em; }
:where(.ux-button-primary) { color: #fff; background-color: #0b5ed7; border-color: #0b5ed7; }
:where(.ux-button:disabled) { opacity: 0.6; cursor: not-allowed; }
:where(app-dynamic-viewer [aria-busy="true"][aria-disabled="true"]) { opacity: 0.6; cursor: progress; }
`;
