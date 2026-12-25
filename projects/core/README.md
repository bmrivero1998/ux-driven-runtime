# @ux-driven-viewer/core

El núcleo de [`<ux-driven-viewer>`](../../README.md): lo que el motor necesita de un framework, sin depender de uno. Ocupa unos 19 kB minificado; su única dependencia es `rxjs`.

| Pieza | Qué ofrece |
|---|---|
| Inyección | `Injector`, `inject()`, `InjectionToken`. Una clase sin registrar es un singleton. |
| Componentes | Entradas, salidas y ciclo de vida (`ngOnChanges`, `ngOnInit`, `ngAfterViewInit`, `ngOnDestroy`). |
| Custom elements | `createCustomElement(Componente, injector)`. |
| Formularios | `FormControl`, `FormGroup`, `FormBuilder`, `Validators`, con el comportamiento de Reactive Forms de Angular. |
| HTTP | `HttpClient` con avance de subida, cancelación e interceptores. |

## Un componente

No hay plantillas ni compilador: `createView` construye el DOM una vez y `updateView` lo pone al día.

```ts
import { ComponentDef, EventEmitter, Injector, ROOT_PROVIDERS, View, createCustomElement } from '@ux-driven-viewer/core';

class SaludoComponent implements View {
  static readonly component: ComponentDef<SaludoComponent> = {
    selector: 'mi-saludo',
    inputs: { nombre: true },
    outputs: ['saludado'],
  };

  nombre = '';
  saludado = new EventEmitter<string>();
  private button!: HTMLButtonElement;

  createView(host: HTMLElement): void {
    this.button = document.createElement('button');
    this.button.addEventListener('click', () => this.saludado.emit(this.nombre));
    host.appendChild(this.button);
  }

  updateView(): void {
    this.button.textContent = `Saludar a ${this.nombre}`;
  }
}

customElements.define('mi-saludo', createCustomElement(SaludoComponent, new Injector(ROOT_PROVIDERS)));
```

```html
<mi-saludo nombre="Ana"></mi-saludo>
```

La vista se actualiza sola cuando cambia una entrada. Si el componente cambia su estado por su cuenta (un temporizador, una respuesta), lo avisa con `inject(ChangeDetectorRef).markForCheck()`: no hay detección automática, y por eso no se paga por ella.

## Licencia

MIT
