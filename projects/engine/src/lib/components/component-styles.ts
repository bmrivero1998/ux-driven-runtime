/**
 * Aspecto mínimo de los componentes, para que se vean bien sin framework CSS.
 *
 * Todo va con `:where()`, que no suma especificidad: cualquier regla de la
 * página, de Bootstrap o del `cssComponent` de la sección gana sin `!important`.
 */
export const COMPONENT_STYLES = `
:where(.ux-container) { display: flex; flex-direction: column; align-items: stretch; gap: 16px; }
:where(.ux-row) { flex-direction: row; flex-wrap: wrap; align-items: flex-start; }
:where(.ux-row > .ux-field, .ux-row > .ux-container) { flex: 1 1 200px; min-width: 0; }
:where(.ux-container > .ux-button) { align-self: flex-start; }
:where(.ux-text) { margin: 0; }
:where(.ux-label) { display: block; margin-bottom: 4px; font-weight: 500; }
:where(.ux-required, .ux-field-error) { color: #b02a37; }
:where(.ux-input) {
  display: block; box-sizing: border-box; width: 100%; padding: 8px 12px; font: inherit; color: inherit;
  background-color: transparent; border: 1px solid #868e96; border-radius: 6px;
}
:where(.ux-input[aria-invalid="true"]) { border-color: #b02a37; }
:where(.ux-check-input) { margin: 0 8px 0 0; }
:where(.ux-help, .ux-field-error) { display: block; margin-top: 4px; font-size: 0.875em; }
:where(.ux-help) { opacity: 0.75; }
:where(.ux-field-error:empty) { display: none; }
:where(.ux-button) {
  padding: 8px 16px; font: inherit; color: inherit; background-color: transparent;
  border: 1px solid #868e96; border-radius: 6px; cursor: pointer;
}
:where(.ux-button-primary) { color: #fff; background-color: #0b5ed7; border-color: #0b5ed7; }
:where(.ux-button:disabled) { opacity: 0.6; cursor: not-allowed; }
`;
