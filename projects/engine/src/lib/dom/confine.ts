/**
 * Lo que un HTML ya saneado no puede hacer fuera de él. Se quita antes de
 * ponerlo en la página, para que no haya un momento en que sí pueda enviar un
 * formulario a una dirección que `isTrusted` no admite.
 */
export function confine(html: DocumentFragment, isTrusted: (url: string) => boolean = () => false): void {
  const parts = [html];
  // `querySelectorAll` no mira dentro de un `<template>`. La lista crece al recorrerla: puede haber uno dentro de otro.
  for (const part of parts) part.querySelectorAll('template').forEach(({ content }) => parts.push(content));

  for (const name of ['action', 'formaction']) {
    for (const element of all(parts, `[${name}]`)) if (!isTrusted(element.getAttribute(name)!)) element.removeAttribute(name);
  }
}

const all = (parts: DocumentFragment[], selector: string): Element[] => parts.flatMap((part) => [...part.querySelectorAll(selector)]);
