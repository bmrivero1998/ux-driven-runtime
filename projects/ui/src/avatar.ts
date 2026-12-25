import { Markup, Piece, SIZES, Size, block, classes, oneOf, pair, piece } from './base';

declare const UXDriven: { html(strings: TemplateStringsArray, ...values: unknown[]): Markup; t(key: string): string };

const SHAPES = ['circle', 'square'] as const;
const STATUSES = ['online', 'busy', 'offline'] as const;

export interface AvatarProps {
  /** De quién es. De aquí salen sus iniciales y su color. */
  name: string;
  /** Su foto. Si falta o no carga, se ven sus iniciales. */
  src?: string;
  /** Por defecto `medium`. */
  size?: Size;
  /** Por defecto `circle`. */
  shape?: (typeof SHAPES)[number];
  /** Se ve como un punto, y también se lee. */
  status?: (typeof STATUSES)[number];
  class?: string;
}

/** Fondo y texto, en claro y en oscuro. Todos pasan de 4,5 de contraste. */
const TONES = [
  ['#dbe6fd', '#1e40af', '#1e2f57', '#b6cbfb'],
  ['#d3efec', '#115e59', '#153a38', '#8fd9d0'],
  ['#dcefd9', '#235c2a', '#1f3a22', '#a6d8a5'],
  ['#f8e8c6', '#7a4606', '#44310f', '#edc67c'],
  ['#fbe1d6', '#8f3511', '#4a2718', '#f3b79b'],
  ['#fbdfe6', '#9b1c42', '#4b1f2e', '#f5b0c2'],
  ['#e8e1fb', '#5b2da8', '#33265a', '#ccbaf7'],
  ['#e2e6ec', '#3b4656', '#2c333d', '#c3ccd8'],
];

const CSS_TEXT = /* @__PURE__ */ (() => `
.ux-ui.ux-ui-avatar { --z: 40px; position: relative; display: inline-flex; flex: none; width: var(--z); height: var(--z); margin: 0; vertical-align: middle; border-radius: 50%; }
.ux-ui.ux-ui-avatar.ux-ui-square { border-radius: calc(var(--u-radius) * 0.8); }
.ux-ui.ux-ui-avatar.ux-ui-small { --z: 32px; }
.ux-ui.ux-ui-avatar.ux-ui-large { --z: 56px; }
.ux-ui-avatar > .ux-ui-initials {
  display: grid; place-items: center; width: 100%; height: 100%; font: 600 calc(var(--z) * 0.375)/1 var(--u-font); letter-spacing: 0.01em; color: var(--tone); background: var(--ground); border-radius: inherit; user-select: none;
}
.ux-ui-avatar > img { position: absolute; inset: 0; width: 100%; height: 100%; max-width: none; margin: 0; object-fit: cover; border-radius: inherit; }
.ux-ui-avatar.ux-ui-loaded > .ux-ui-initials { visibility: hidden; }
.ux-ui-avatar.ux-ui-failed > img { display: none; }
.ux-ui-avatar > .ux-ui-status { position: absolute; inset-block-end: 0; inset-inline-end: 0; width: 25%; height: 25%; min-width: 10px; min-height: 10px; background: #1f9254; border-radius: 50%; box-shadow: 0 0 0 2px var(--u-bg); }
.ux-ui-avatar.ux-ui-square > .ux-ui-status { inset-block-end: -3px; inset-inline-end: -3px; }
.ux-ui-avatar > .ux-ui-busy { display: grid; place-items: center; background: #c9332c; }
.ux-ui-avatar > .ux-ui-busy::before { content: ""; width: 56%; height: 2px; background: #fff; border-radius: 1px; }
.ux-ui-avatar > .ux-ui-offline { background: var(--u-bg); border: 2px solid var(--u-control); }
${TONES.map(([ground, tone, darkGround, darkTone], i) => `.ux-ui-tone-${i} { --ground: ${pair(ground, darkGround)}; --tone: ${pair(tone, darkTone)}; }`).join('\n')}
@media (forced-colors: active) { .ux-ui-avatar > .ux-ui-initials { border: 1px solid CanvasText; } .ux-ui-avatar > .ux-ui-status { forced-color-adjust: none; } }
`)();

const behaviour: Piece = (root, { signal }) => {
  const image = root.querySelector('img')!;
  const paint = () => {
    const isLoaded = image.complete && image.naturalWidth > 0;
    root.classList.toggle('ux-ui-loaded', isLoaded);
    root.classList.toggle('ux-ui-failed', image.complete && !isLoaded);
  };
  for (const type of ['load', 'error']) image.addEventListener(type, paint, { signal });
  paint();
  return { update: paint };
};

/** La primera letra del primer nombre y del último. */
function initialsOf(name: string): string {
  const words = name.split(/[\s.,_-]+/).filter((word) => /[\p{L}\p{N}]/u.test(word));
  return [words[0], words.length > 1 ? words.at(-1) : ''].map((word) => [...(word ?? '')][0] ?? '').join('').toLocaleUpperCase();
}
const toneOf = (name: string): number => [...name.trim().toLowerCase()].reduce((sum, letter) => (sum * 31 + letter.codePointAt(0)!) >>> 0, 7) % TONES.length;

/** Una persona: `Avatar({ name: 'Ana López', src: '/ana.jpg', status: 'online' })`. */
export const Avatar = /* @__PURE__ */ block<AvatarProps>('ui-avatar', {
  props: { name: { type: 'string', required: true }, src: 'string', size: /* @__PURE__ */ oneOf(SIZES, 'medium'), shape: /* @__PURE__ */ oneOf(SHAPES, 'circle'), status: /* @__PURE__ */ oneOf(STATUSES) },
  css: [CSS_TEXT],
  template({ name, src, size, shape, status, class: own }) {
    const { html, t } = UXDriven;
    const who = String(name ?? '');
    return html`<span class="${classes(own, 'avatar', 'inline', size, shape, `tone-${toneOf(who)}`)}" role="img" aria-label="${status ? `${who}, ${t(`ux.${status}`)}` : who}" data-piece="${src ? piece('ux-ui-avatar', behaviour) : undefined}" data-src="${src || undefined}"><span class="ux-ui-initials" aria-hidden="true">${initialsOf(who)}</span>${src && html`<img src="${src}" alt="">`}${status && html`<span class="ux-ui-status ux-ui-${status}"></span>`}</span>`;
  },
});
