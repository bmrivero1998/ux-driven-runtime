/** Los enlaces `<a href>`: cuáles atiende el framework y cómo se va a un ancla. */

/** Un enlace a una dirección de este sitio, pulsado para abrirlo en esta pestaña. */
export interface LocalLink {
  link: HTMLElement;
  /** Lo que dice su `href`. */
  href: string;
  url: URL;
}

/**
 * El enlace de un clic, o `null` si es cosa del navegador: otro sitio, `mailto:`,
 * una descarga, otra pestaña (`target`, Ctrl, Mayús...) o un clic que ya atendió otro.
 */
export function localLink(event: MouseEvent): LocalLink | null {
  const link = (event.target as Element | null)?.closest?.<HTMLElement>('a[href]');
  if (!link || event.defaultPrevented || event.button !== 0) return null;
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return null;
  if (link.hasAttribute('download') || !/^(_self)?$/i.test(link.getAttribute('target') ?? '')) return null;
  const href = link.getAttribute('href')!.trim();
  try {
    const url = new URL(href, href.startsWith('#') ? location.href : document.baseURI);
    // `blob:` tiene el origen de la página.
    return url.origin === location.origin && url.protocol === location.protocol ? { link, href, url } : null;
  } catch {
    return null;
  }
}

let routed = false;
/** ¿Los sigue el router de la página? Entonces una sección no hace nada con ellos. */
export const hasLinkRouter = (): boolean => routed;

/** `follow` recibe los enlaces de toda la página. En `window` y al final: antes los ve cualquier otro script, que puede anularlos. */
export function routeLinks(follow: (link: LocalLink, event: MouseEvent) => void): void {
  routed = true;
  window.addEventListener('click', (event) => {
    const found = localLink(event);
    if (found) follow(found, event);
  });
}

/** El elemento de un ancla (`#preguntas`). `#` y `#top` son la propia página, salvo que haya algo con ese id. */
export function findAnchor(hash: string): Element | null {
  const id = hash.replace(/^#/, '');
  let decoded = id;
  try {
    decoded = decodeURIComponent(id);
  } catch {
    // un `%` suelto
  }
  return document.getElementById(id) ?? document.getElementById(decoded) ?? (/^(top)?$/i.test(id) ? document.documentElement : null);
}

/** Desplazamiento suave, salvo para quien pidió menos movimiento en su sistema. */
export const smoothScroll = (): ScrollBehavior => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth');

/** Va a un elemento sin cambiar la URL. `offset`: lo que se deja libre arriba. */
export function scrollToAnchor(target: Element, offset = 0): void {
  const behavior = smoothScroll();
  if (target === document.documentElement) return window.scrollTo({ top: 0, behavior });
  if (offset === 0) target.scrollIntoView({ behavior, block: 'start' });
  else window.scrollTo({ top: target.getBoundingClientRect().top + window.scrollY - offset, behavior });
  moveFocus(target as HTMLElement);
}

/** El siguiente Tab sigue desde aquí. Es lo que hace el navegador con un ancla. */
function moveFocus(target: HTMLElement): void {
  target.focus?.({ preventScroll: true });
  if (document.activeElement === target || target.hasAttribute('tabindex')) return;
  // Un título o una sección no admiten el foco: se les da un instante, y basta para que el navegador recuerde el sitio.
  target.setAttribute('tabindex', '-1');
  target.focus?.({ preventScroll: true });
  target.removeAttribute('tabindex');
}
