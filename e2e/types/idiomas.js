/** Una app en dos idiomas, anotada como dicen docs/types.md y docs/i18n.md. */
import ux from '/ux-driven-viewer.en.js';
import uxDelPaquete from '@uxdriven/runtime/en';

/** @type {UXDriven.Messages} */
export const en = { ux, correo: 'Email', productos: { one: '{n} product', other: '{n} products' }, 'ux.accept': uxDelPaquete.accept.trim() };

UXDriven.createApp({ i18n: { locale: 'auto', messages: { es: { correo: 'Correo' }, en: () => ({ default: en }) }, fallback: 'es' }, routes: {} });
UXDriven.i18n.locale = 'en';
UXDriven.t('productos', { n: 3 }).trim();

export const data = { enviado: false };

/** @satisfies {UXDriven.FieldsFunction<typeof data>} */
export const fields = ({ t, enviado }) => ({ correo: { label: t('correo'), alwaysDisabled: enviado } });

/** @type {UXDriven.Template<typeof data, {}, typeof fields>} */
export const template = ({ t, fields }) => UXDriven.html`${t('correo')} ${fields.correo}`;

/** @type {UXDriven.Actions<typeof data, typeof fields>} */
export const actions = { submit: ({ values }) => values.correo };

/** @param {UXDriven.ContextOf<typeof import('./idiomas.js')>} context */
export const submit = ({ values, data }) => (data.enviado = values.correo !== '');

// @ts-expect-error un plural necesita `other`
UXDriven.createApp({ i18n: { messages: { es: { productos: { one: 7 } } } }, routes: {} });
// @ts-expect-error `labl` no existe
export const mal = /** @satisfies {UXDriven.FieldsFunction} */ (({ t }) => ({ correo: { labl: t('correo') } }));
// @ts-expect-error el campo no existe
export const mal2 = /** @type {UXDriven.Template<{}, {}, typeof fields>} */ (({ fields }) => fields.corro);
