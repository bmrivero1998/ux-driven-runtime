import { Markup, PALETTE_CSS, SIZES, Size, block, classes, oneOf } from './base';

declare const UXDriven: { html(strings: TemplateStringsArray, ...values: unknown[]): Markup };

export interface SwitchProps {
  /** Su nombre en `values`: `true` o `false`. */
  name: string;
  /** Lo que enciende. */
  label?: string;
  /** Una explicación, debajo. */
  help?: string;
  /** Encendido al empezar. */
  value?: boolean;
  /** No se puede cambiar. */
  disabled?: boolean;
  /** Por defecto `medium`. */
  size?: Size;
  /** Tiene que estar encendido para enviar. */
  required?: boolean;
  /** Mensajes propios: `{ required: 'Acepta las condiciones' }`. */
  messages?: { required?: string };
  /** Se ve solo si se cumple: `"envio === true"`. */
  showIf?: string;
  /** Lo contrario de `showIf`. */
  hideIf?: string;
  class?: string;
}

// Sin `:has()` (Firefox 120 y anteriores), el texto queda encima del interruptor.
const CSS_TEXT = `
.ux-ui.ux-ui-switch {
  --w: 44px; --h: 24px; position: relative; display: block; flex: none; appearance: none; -webkit-appearance: none; width: var(--w); height: var(--h); margin: 0; padding: 0;
  background: var(--u-control); border: 1px solid transparent; border-radius: 99px; cursor: pointer; transition: background-color 140ms ease-out;
}
.ux-ui.ux-ui-switch.ux-ui-small { --w: 36px; --h: 20px; }
.ux-ui.ux-ui-switch.ux-ui-large { --w: 56px; --h: 32px; }
.ux-ui.ux-ui-switch::before {
  content: ""; position: absolute; inset-block: 2px; inset-inline-start: 2px; aspect-ratio: 1; background: #fff; border-radius: 50%;
  box-shadow: 0 1px 2px rgb(15 23 42 / 0.24); transition: inset-inline-start 140ms ease-out;
}
.ux-ui.ux-ui-switch::after { content: ""; position: absolute; inset: calc((var(--h) - 46px) / 2) -4px; }
.ux-ui.ux-ui-switch:checked { background: var(--c); }
.ux-ui.ux-ui-switch:checked::before { inset-inline-start: calc(100% - var(--h) + 4px); background: var(--on); }
.ux-ui.ux-ui-switch:disabled { cursor: not-allowed; opacity: 0.48; }
.ux-ui.ux-ui-switch[aria-invalid="true"] { outline: 2px solid #c9332c; outline-offset: 2px; }
.ux-field:has(> .ux-ui-switch) { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; column-gap: 12px; }
.ux-field:has(> .ux-ui-switch) > * { grid-column: 2; }
.ux-field:has(> .ux-ui-switch) > .ux-ui-switch { grid-area: 1 / 1; }
.ux-field:has(> .ux-ui-switch) > .ux-label { grid-row: 1; margin: 0; cursor: pointer; }
.ux-field:has(> .ux-ui-switch:disabled) > .ux-label { cursor: not-allowed; }
.ux-field:has(> .ux-ui-switch) > .ux-help { margin-top: 0; }
@media (forced-colors: active) {
  .ux-ui.ux-ui-switch { border-color: ButtonText; background: ButtonFace; }
  .ux-ui.ux-ui-switch::before { background: ButtonText; forced-color-adjust: none; }
  .ux-ui.ux-ui-switch:checked { background: Highlight; forced-color-adjust: none; }
  .ux-ui.ux-ui-switch:checked::before { background: HighlightText; }
}
`;

/** Un campo que se enciende y se apaga: `Switch({ name: 'avisos', label: 'Recibir avisos', value: true })`. */
export const Switch = /* @__PURE__ */ block<SwitchProps>('ui-switch', {
  field: true,
  props: { value: 'boolean', disabled: 'boolean', size: /* @__PURE__ */ oneOf(SIZES, 'medium') },
  css: [PALETTE_CSS, CSS_TEXT],
  template: ({ size, disabled }) => UXDriven.html`<input type="checkbox" role="switch" class="${classes('', 'switch', 'primary', size)}" disabled="${!!disabled}">`,
});
