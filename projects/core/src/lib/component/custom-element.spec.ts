import {
  ChangeDetectorRef,
  ComponentDef,
  EventEmitter,
  Injector,
  SimpleChanges,
  View,
  booleanAttribute,
  createCustomElement,
  inject,
} from '@ux-driven-viewer/core';

let log: string[] = [];
let last: CounterComponent;

class CounterComponent implements View {
  static readonly component: ComponentDef<CounterComponent> = {
    selector: 'test-counter-inner',
    inputs: { label: true, startAt: true, bold: { transform: booleanAttribute } },
    outputs: ['ready'],
  };

  label = 'sin nombre';
  startAt = 0;
  bold = false;
  ready = new EventEmitter<string>();
  readonly changeDetector = inject(ChangeDetectorRef);
  private text!: Text;

  createView(host: HTMLElement): void {
    this.text = host.appendChild(document.createTextNode(''));
  }
  updateView(): void {
    log.push('view');
    this.text.data = `${this.label}:${this.startAt}`;
  }
  ngOnChanges(changes: SimpleChanges): void {
    log.push(`changes(${Object.entries(changes).map(([k, c]) => `${k}:${c.previousValue}>${c.currentValue}${c.firstChange ? '!' : ''}`)})`);
  }
  ngOnInit(): void {
    log.push('init');
    last = this;
    this.ready.emit(this.label);
  }
  ngAfterViewInit(): void {
    log.push('afterView');
  }
  ngOnDestroy(): void {
    log.push('destroy');
  }
}

const TAG = 'test-counter';
const nextTurn = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

describe('createCustomElement', () => {
  let element: any;
  let early: any;

  beforeAll(() => {
    // Creado y configurado antes de registrar la etiqueta.
    early = document.createElement(TAG);
    early.startAt = 7;
    customElements.define(TAG, createCustomElement(CounterComponent, new Injector()));
  });
  beforeEach(() => {
    log = [];
    element = document.createElement(TAG);
  });
  afterEach(async () => {
    element.remove();
    await nextTurn(20);
  });

  it('recoge las propiedades asignadas antes de registrar la etiqueta', () => {
    element = early;
    document.body.appendChild(element);
    expect(element.textContent).toBe('sin nombre:7');
    expect(Object.keys(element)).not.toContain('startAt');
  });

  it('crea el componente al conectarse, en orden y sin perder los eventos de arranque', () => {
    const received: string[] = [];
    element.addEventListener('ready', (event: CustomEvent) => received.push(event.detail));
    element.setAttribute('label', 'a');
    expect(log).toEqual([]);

    document.body.appendChild(element);
    expect(log).toEqual(['changes(label:undefined>a!)', 'init', 'view', 'afterView']);
    expect(received).toEqual(['a']);
  });

  it('un valor emitido con `code` lo lleva también en su evento, y solo ese', () => {
    const received: unknown[] = [];
    element.addEventListener('ready', (event: CustomEvent & { code?: string }) => received.push([event.detail, event.code]));
    document.body.appendChild(element);
    const { ready } = last;
    ready.emitWithCode('b', 'especial');
    ready.emit('c');
    expect(received).toEqual([['sin nombre', undefined], ['b', 'especial'], ['c', undefined]]);
  });

  it('aplica cada cambio en el acto e ignora los que no cambian nada', () => {
    element.label = 'a';
    document.body.appendChild(element);
    log = [];

    element.label = 'c';
    expect(element.textContent).toBe('c:0');
    // Primera vez que se asigna, pero no es el primer ngOnChanges: no lleva "!".
    element.setAttribute('start-at', '3');
    expect(element.textContent).toBe('c:3');
    expect(log).toEqual(['changes(label:a>c)', 'view', 'changes(startAt:undefined>3)', 'view']);

    log = [];
    element.label = 'c';
    expect(log).toEqual([]);
  });

  it('convierte los atributos con transform', () => {
    element.setAttribute('bold', '');
    document.body.appendChild(element);
    expect(element.bold).toBeTrue();
  });

  it('mover el elemento conserva el componente; quitarlo lo destruye, y volver a ponerlo crea otro', async () => {
    element.label = 'a';
    document.body.appendChild(element);
    log = [];

    const box = document.body.appendChild(document.createElement('div'));
    box.appendChild(element);
    await nextTurn(20);
    expect(log).toEqual([]);

    box.remove();
    await nextTurn(20);
    expect(log).toEqual(['destroy']);

    log = [];
    document.body.appendChild(element);
    expect(log[1]).toBe('init');
    expect(element.textContent).toBe('a:0');
  });
});
