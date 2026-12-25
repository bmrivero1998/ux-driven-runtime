import { Child, Icon, Markup, PALETTE_CSS, SOFT_BACKGROUND, block, classes, drawing, mix, oneOf } from './base';

interface Api {
  html(strings: TemplateStringsArray, ...values: unknown[]): Markup;
  t(key: string): string;
  action(name: string, handler: (context: { element?: HTMLElement }) => void): void;
}
declare const UXDriven: Api;

const KINDS = ['success', 'warning', 'danger', 'info'] as const;
type Kind = (typeof KINDS)[number];

export interface AlertProps {
  /** Por defecto `info`. `warning` y `danger` se leen enseguida; los demás, cuando el lector termine. */
  kind?: Kind;
  title?: string;
  text?: string;
  /** Otro en lugar del de su `kind`; `false` lo quita. */
  icon?: Icon | string | false;
  /** Con un botón que la cierra. */
  closable?: boolean;
  /** Con `closable`, la acción que la cierra: `cerrar({ data }) { data.error = ''; }`. Sin ella, se oculta sola. */
  action?: string;
  children?: Child;
  class?: string;
}

/** De Lucide, como los de `@uxdriven/ui/icons`: circle-check, triangle-alert, circle-alert, info y x. */
export const ALERT_ICONS: Record<Kind | 'close', string> = {
  success: '<circle cx="12" cy="12" r="10"/><path d="m16 9-5.5 5.5L8 12"/>',
  warning: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  danger: '<circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
  close: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
};

/** Sin "close" en el nombre: esa palabra cierra la ventana en la que esté. */
const HIDE = 'ui-hide-alert';
const hide = ({ element }: { element?: HTMLElement }): void => {
  const alert = element?.closest<HTMLElement>('.ux-ui-alert');
  if (alert) alert.hidden = true;
};

/** Con otro texto es otro aviso: se ve aunque se cerrara el anterior. */
const keyOf = (text: string): string => [...text].reduce((key, letter) => (key * 31 + letter.codePointAt(0)!) | 0, 7).toString(36);

const buildCss = (): string => `
.ux-ui.ux-ui-alert {
  display: flex; align-items: flex-start; gap: 12px; margin: 0; padding: 12px 16px; text-align: start; overflow-wrap: anywhere;
  font: 400 0.9375rem/1.5 var(--u-font); color: var(--u-text); background: ${SOFT_BACKGROUND};
  border: 1px solid ${mix('var(--t)', 24, 'transparent', 'currentColor')}; border-radius: var(--u-radius);
}
.ux-ui.ux-ui-alert[hidden] { display: none; }
.ux-ui-alert > .ux-ui-icon { margin-top: 0.125em; color: var(--t); }
.ux-ui-alert > .ux-ui-body { flex: 1; min-width: 0; }
.ux-ui-alert .ux-ui-title, .ux-ui-alert .ux-ui-text { margin: 0; }
.ux-ui-alert .ux-ui-title { font-weight: 600; }
.ux-ui-alert .ux-ui-more { margin-top: 12px; gap: 12px; }
.ux-ui-alert > .ux-ui-close {
  display: grid; place-items: center; flex: none; width: 32px; height: 32px; margin-block: -4px; margin-inline: 0 -8px; padding: 0; font-size: 0.9375rem;
  color: var(--t); background: transparent; border: 0; border-radius: calc(var(--u-radius) * 0.7); cursor: pointer; transition: background-color 140ms ease-out;
}
.ux-ui-alert > .ux-ui-close:hover { background: ${SOFT_BACKGROUND}; }
@media (pointer: coarse) { .ux-ui-alert > .ux-ui-close { width: 44px; height: 44px; margin-block: -10px; } }
`;
const CSS_TEXT = /* @__PURE__ */ buildCss();

/** Un aviso dentro de la pantalla: `Alert({ kind: 'success', text: 'Pedido guardado' })`. */
export const Alert = /* @__PURE__ */ block<AlertProps>('ui-alert', {
  props: { kind: /* @__PURE__ */ oneOf(KINDS, 'info'), title: 'string', text: 'string', icon: 'icon', closable: 'boolean', action: 'string' },
  css: [PALETTE_CSS, CSS_TEXT],
  template({ kind = 'info', title, text, icon, closable, action, children, class: own }) {
    const { html, t } = UXDriven;
    if (closable && !action) UXDriven.action(HIDE, hide);
    const picture = icon === false ? null : ((icon as Icon | undefined) ?? { name: kind, body: ALERT_ICONS[kind] });
    return html`<div class="${classes(own, 'alert', kind)}" role="${kind === 'warning' || kind === 'danger' ? 'alert' : 'status'}" data-key="${closable ? keyOf(`${kind}|${title}|${text}`) : undefined}">
      ${picture && drawing(picture)}
      <div class="ux-ui-body">
        ${title && html`<p class="ux-ui-title">${title}</p>`}
        ${text && html`<p class="ux-ui-text">${text}</p>`}
        ${children.length > 0 && html`<div class="ux-container ${(title || text) && 'ux-ui-more'}">${children}</div>`}
      </div>
      ${closable && html`<button type="button" class="ux-ui-close" aria-label="${t('ux.close')}" data-dynamic-action="${action || HIDE}">${drawing({ name: 'x', body: ALERT_ICONS.close })}</button>`}
    </div>`;
  },
});
