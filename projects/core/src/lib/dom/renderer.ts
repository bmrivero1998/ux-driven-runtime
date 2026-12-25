/**
 * Operaciones sobre el DOM. Los servicios lo piden por inyección para poder simularlo en las pruebas.
 * Lo que ya está como se pide no se vuelve a escribir: movería el cursor y avisaría a quien observa la página.
 */
export class Renderer2 {
  createElement(name: string): any {
    return document.createElement(name);
  }

  createText(value: string): any {
    return document.createTextNode(value);
  }

  appendChild(parent: any, child: any): void {
    parent.appendChild(child);
  }

  insertBefore(parent: any, child: any, reference: any): void {
    parent?.insertBefore(child, reference);
  }

  removeChild(_parent: any, child: any): void {
    child.remove();
  }

  setAttribute(element: any, name: string, value: string): void {
    if (element.getAttribute(name) !== String(value)) element.setAttribute(name, value);
  }

  removeAttribute(element: any, name: string): void {
    element.removeAttribute(name);
  }

  addClass(element: any, name: string): void {
    if (!element.classList.contains(name)) element.classList.add(name);
  }

  removeClass(element: any, name: string): void {
    if (element.classList.contains(name)) element.classList.remove(name);
  }

  /** `name` en camelCase, como en `element.style`. */
  setStyle(element: any, name: string, value: any): void {
    if (element.style[name] !== value) element.style[name] = value;
  }

  removeStyle(element: any, name: string): void {
    if (element.style[name] !== '') element.style[name] = '';
  }

  setProperty(element: any, name: string, value: any): void {
    if (element[name] !== value) element[name] = value;
  }

  /**
   * Escucha un evento y devuelve la función que deja de escucharlo.
   * Si el callback devuelve `false`, se cancela la acción por defecto.
   */
  listen(target: any, eventName: string, callback: (event: any) => boolean | void): () => void {
    const listener = (event: Event) => {
      if (callback(event) === false) event.preventDefault();
    };
    target.addEventListener(eventName, listener);
    return () => target.removeEventListener(eventName, listener);
  }
}

export class RendererFactory2 {
  private readonly renderer = new Renderer2();

  createRenderer(_host?: unknown, _type?: unknown): Renderer2 {
    return this.renderer;
  }
}
