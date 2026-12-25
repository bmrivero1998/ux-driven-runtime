import { Subscription } from 'rxjs';
import { Injector } from '../di/injector';
import { ComponentFactory, ComponentRef, ComponentType } from './component';
import { EventEmitter } from './event-emitter';

/** Margen antes de destruir: mover el elemento de sitio lo desconecta y lo vuelve a conectar. */
const DESTROY_DELAY = 10;

const toAttribute = (name: string) => name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);

/**
 * Convierte un componente en un custom element:
 * - cada entrada es una propiedad (`apiUrl`) y un atributo (`api-url`);
 * - cada salida se despacha como `CustomEvent`, con el valor en `detail` (y su `code`, si tiene).
 */
export function createCustomElement<T extends object>(type: ComponentType<T>, injector: Injector): CustomElementConstructor {
  const inputs = Object.keys(type.component.inputs ?? {});
  const outputs = type.component.outputs ?? [];
  const byAttribute = new Map(inputs.map((name) => [toAttribute(name), name]));

  class ComponentElement extends HTMLElement {
    static readonly observedAttributes = [...byAttribute.keys()];

    /** Última asignación de cada entrada: sirve para crear el componente, también al reconectar. */
    readonly #values = new Map<string, unknown>();
    #ref: ComponentRef<T> | null = null;
    #events: Subscription | null = null;
    #destroyTimer: ReturnType<typeof setTimeout> | null = null;

    attributeChangedCallback(attribute: string, _previous: string | null, value: string | null): void {
      this.setInput(byAttribute.get(attribute)!, value);
    }

    connectedCallback(): void {
      // Escrito ya pintado en el HTML por la compilación: no se toca hasta que arranque la app.
      if (this.hasAttribute('data-ux-prerender')) return;
      this.#adoptEarlyProperties();

      if (this.#destroyTimer !== null) {
        clearTimeout(this.#destroyTimer);
        this.#destroyTimer = null;
      }
      if (this.#ref) {
        this.#listen(this.#ref);
        return;
      }

      const ref = injector.get(ComponentFactory).create(type, { injector, element: this });
      this.#ref = ref;
      this.#values.forEach((value, name) => ref.setInput(name, value));
      // Antes de la primera actualización, para no perder los eventos de arranque (`ready`).
      this.#listen(ref);
      ref.detectChanges();
    }

    disconnectedCallback(): void {
      this.#events?.unsubscribe();
      this.#events = null;
      if (!this.#ref || this.#destroyTimer !== null) return;

      this.#destroyTimer = setTimeout(() => {
        this.#destroyTimer = null;
        this.#ref?.destroy();
        this.#ref = null;
      }, DESTROY_DELAY);
    }

    getInput(name: string): unknown {
      return this.#ref ? (this.#ref.instance as Record<string, unknown>)[name] : this.#values.get(name);
    }

    setInput(name: string, value: unknown): void {
      this.#values.set(name, value);
      // En el acto: quien asigna una propiedad puede leer el resultado en la línea siguiente.
      if (this.#ref?.setInput(name, value)) this.#ref.detectChanges();
    }

    /** Propiedades asignadas antes de que el elemento estuviera registrado: taparían a las del prototipo. */
    #adoptEarlyProperties(): void {
      for (const name of inputs) {
        if (!Object.prototype.hasOwnProperty.call(this, name)) continue;
        const own = this as unknown as Record<string, unknown>;
        const value = own[name];
        delete own[name];
        this.setInput(name, value);
      }
    }

    #listen(ref: ComponentRef<T>): void {
      this.#events?.unsubscribe();
      const events = new Subscription();
      for (const name of outputs) {
        const emitter = ref.instance[name] as EventEmitter<unknown>;
        events.add(
          emitter.subscribe((detail) => {
            const event = new CustomEvent(name, { detail });
            this.dispatchEvent(emitter.code ? Object.assign(event, { code: emitter.code }) : event);
          }),
        );
      }
      this.#events = events;
    }
  }

  for (const name of inputs) {
    Object.defineProperty(ComponentElement.prototype, name, {
      get(this: ComponentElement) {
        return this.getInput(name);
      },
      set(this: ComponentElement, value: unknown) {
        this.setInput(name, value);
      },
      configurable: true,
      enumerable: true,
    });
  }

  return ComponentElement;
}
