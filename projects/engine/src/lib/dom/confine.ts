import { warnOnce } from '../util/warn-once';

/** Los atributos con los que un elemento actúa sobre otro, que buscan por su `id` en toda la página. */
const REFERENCES: Array<[selector: string, attribute: string, others: string[]]> = [
  ['label[for]', 'for', []],
  ['[popovertarget], [popovertargetaction]', 'popovertarget', ['popovertargetaction']],
  ['[command], [commandfor]', 'commandfor', ['command']],
];

/**
 * Lo que un HTML ya saneado no puede hacer fuera de él. Se quita antes de
 * ponerlo en la página, para que no haya un momento en que sí pueda:
 * - enviar un formulario a una dirección que `isTrusted` no admite;
 * - pulsar, abrir o cerrar un elemento de la página que no está en ese HTML.
 *
 * `place` es donde se va a poner.
 */
export function confine(html: DocumentFragment, place: Node = document, isTrusted: (url: string) => boolean = () => false): void {
  const parts = [html];
  // `querySelectorAll` no mira dentro de un `<template>`. La lista crece al recorrerla: puede haber uno dentro de otro.
  for (const part of parts) part.querySelectorAll('template').forEach(({ content }) => parts.push(content));

  for (const name of ['action', 'formaction']) {
    for (const element of all(parts, `[${name}]`)) if (!isTrusted(element.getAttribute(name)!)) element.removeAttribute(name);
  }

  let ids: Set<string> | undefined;
  const root = place.getRootNode() as Partial<Document>;
  for (const [selector, attribute, others] of REFERENCES) {
    for (const element of all(parts, selector)) {
      const id = element.getAttribute(attribute) ?? '';
      ids ??= new Set(all(parts, '[id]').map((target) => target.id));
      // Con el `id` repetido, el navegador elige el primero de la página: podría ser el de fuera.
      const first = root.getElementById?.(id);
      if (ids.has(id) && (!first || first.closest('app-dynamic-viewer'))) continue;
      [attribute, ...others].forEach((name) => element.removeAttribute(name));
      if (globalThis.UX_DEV !== false) warnOnce(`[UXDriven] Por seguridad se quitó ${attribute}="${id}": solo puede ser el id de un elemento de su sección. Ver docs/security.md.`);
    }
  }
}

const all = (parts: DocumentFragment[], selector: string): Element[] => parts.flatMap((part) => [...part.querySelectorAll(selector)]);
