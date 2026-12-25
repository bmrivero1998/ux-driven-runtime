import { Injector, Provider, Type, inject } from '../di/injector';

/**
 * El cambio de una entrada, tal como llega a `ngOnChanges`. `firstChange` solo
 * es `true` en la primera llamada: una entrada que se asigna por primera vez
 * más adelante ya cuenta como un cambio.
 */
export class SimpleChange<T = any> {
  constructor(
    public previousValue: T,
    public currentValue: T,
    public firstChange: boolean,
  ) {}

  isFirstChange(): boolean {
    return this.firstChange;
  }
}

export interface SimpleChanges {
  [input: string]: SimpleChange;
}

export interface OnChanges {
  ngOnChanges(changes: SimpleChanges): void;
}
export interface OnInit {
  ngOnInit(): void;
}
export interface AfterViewInit {
  ngAfterViewInit(): void;
}
export interface OnDestroy {
  ngOnDestroy(): void;
}

/** La parte visual de un componente. Sustituye a la plantilla. */
export interface View {
  /** Se llama una vez, al crear el componente: construye la estructura fija dentro de `host`. */
  createView(host: HTMLElement): void;
  /** Se llama en cada actualización: lleva el estado del componente al DOM. */
  updateView(): void;
}

export interface ComponentDef<T> {
  /** Etiqueta del elemento anfitrión. */
  selector: string;
  /** Entradas. `transform` convierte lo recibido (por ejemplo, el texto de un atributo). */
  inputs?: { [K in keyof T]?: true | { transform: (value: unknown) => T[K] } };
  /** Salidas (campos `EventEmitter`). */
  outputs?: ReadonlyArray<keyof T & string>;
  /** Servicios con una instancia propia por componente. */
  providers?: Provider[];
  /** CSS que se agrega una sola vez al documento. No está aislado: usa el `selector` para acotarlo. */
  styles?: string;
}

export interface ComponentType<T> extends Type<T> {
  readonly component: ComponentDef<T>;
}

/** El elemento anfitrión, para inyectarlo en el componente. */
export class ElementRef<T extends Element = HTMLElement> {
  constructor(public nativeElement: T) {}
}

/** Permite a un componente pedir que se actualice su vista cuando cambia su estado por su cuenta. */
export abstract class ChangeDetectorRef {
  abstract markForCheck(): void;
  abstract detectChanges(): void;
}

const insertedStyles = new Set<string>();

function insertStyles(def: ComponentDef<any>): void {
  if (!def.styles || insertedStyles.has(def.selector)) return;
  insertedStyles.add(def.selector);
  const style = document.createElement('style');
  style.setAttribute('data-ux-driven-viewer', def.selector);
  style.textContent = def.styles;
  document.head.appendChild(style);
}

type Hooks = Partial<OnChanges & OnInit & AfterViewInit & OnDestroy & View>;

/**
 * Un componente vivo. Orden en cada actualización:
 * `ngOnChanges` -> `ngOnInit` (solo la primera) -> `updateView` -> `ngAfterViewInit` (solo la primera).
 */
export class ComponentRef<T> implements ChangeDetectorRef {
  readonly instance: T;
  readonly injector: Injector;

  private readonly def: ComponentDef<T>;
  private readonly received = new Map<string, unknown>();
  /** Lo que recibió `ngOnChanges` la última vez; `null` si aún no se ha llamado. */
  private delivered: Map<string, unknown> | null = null;
  private pendingChanges: SimpleChanges | null = null;
  private initialized = false;
  private updating = false;
  private scheduled = false;
  private destroyed = false;

  constructor(type: ComponentType<T>, readonly element: HTMLElement, parent: Injector, private readonly ownsElement: boolean) {
    this.def = type.component;
    this.injector = new Injector(
      [
        { provide: ElementRef, useValue: new ElementRef(element) },
        { provide: ChangeDetectorRef, useValue: this },
        ...(this.def.providers ?? []),
      ],
      parent,
    );
    insertStyles(this.def);
    this.instance = this.injector.instantiate(type);
    element.textContent = '';
    this.hooks.createView?.(element);
  }

  private get hooks(): Hooks {
    return this.instance as Hooks;
  }

  /** Asigna una entrada. Se informa a `ngOnChanges` en la siguiente actualización. Devuelve si cambió. */
  setInput(name: string, value: unknown): boolean {
    const input = this.def.inputs?.[name as keyof T];
    if (!input) throw new Error(`<${this.def.selector}> no tiene la entrada "${name}".`);

    if (this.received.has(name) && Object.is(this.received.get(name), value)) return false;
    this.received.set(name, value);

    const next = input === true ? value : input.transform(value);
    this.pendingChanges ??= {};
    this.pendingChanges[name] = new SimpleChange(this.delivered?.get(name), next, this.delivered === null);
    (this.instance as Record<string, unknown>)[name] = next;
    return true;
  }

  detectChanges(): void {
    if (this.destroyed) return;
    if (this.updating) {
      // Alguien pidió actualizar desde dentro de una actualización: se repite al terminar.
      this.markForCheck();
      return;
    }

    this.updating = true;
    try {
      const changes = this.pendingChanges;
      this.pendingChanges = null;
      if (changes) {
        this.delivered ??= new Map();
        for (const name of Object.keys(changes)) this.delivered.set(name, changes[name].currentValue);
        this.hooks.ngOnChanges?.(changes);
      }

      const first = !this.initialized;
      this.initialized = true;
      if (first) this.hooks.ngOnInit?.();
      this.hooks.updateView?.();
      if (first) this.hooks.ngAfterViewInit?.();
    } finally {
      this.updating = false;
    }
  }

  /** Actualiza la vista en cuanto termine el código en curso. Varias llamadas seguidas cuentan como una. */
  markForCheck(): void {
    if (this.scheduled || this.destroyed) return;
    this.scheduled = true;
    queueMicrotask(() => {
      this.scheduled = false;
      this.detectChanges();
    });
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    try {
      this.hooks.ngOnDestroy?.();
    } finally {
      if (this.ownsElement) this.element.remove();
    }
  }
}

/** Crea componentes. Si no se indica un elemento, se crea uno con la etiqueta del `selector`. */
export class ComponentFactory {
  private readonly defaultInjector = inject(Injector);

  create<T>(type: ComponentType<T>, options: { injector?: Injector; element?: HTMLElement } = {}): ComponentRef<T> {
    const element = options.element ?? document.createElement(type.component.selector);
    return new ComponentRef(type, element, options.injector ?? this.defaultInjector, !options.element);
  }
}
