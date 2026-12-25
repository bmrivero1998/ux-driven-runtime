/**
 * Lo que el widget usa de RxJS, en pequeño: el script pesa menos y se comporta igual.
 *
 * `scripts/mini-rxjs.js` pone este archivo en lugar de `rxjs`, solo al compilar el widget. Los
 * paquetes `core` y `engine` siguen usando el RxJS de siempre.
 *
 * Solo está lo que hace falta. Si el código empieza a usar algo más, la compilación falla y se
 * añade aquí, con su caso en `mini-rxjs.spec.ts`, que compara los resultados con los de RxJS.
 */

type Task = (() => void) | { unsubscribe(): void };
type Teardown = Task | null | void;

export interface Observer<T> {
  next(value: T): void;
  error(error: any): void;
  complete(): void;
}

/** Lo que se puede convertir en un Observable. También el de otra copia de RxJS. */
export type ObservableInput<T> = Observable<T> | PromiseLike<T> | ArrayLike<T> | Iterable<T>;
export type OperatorFunction<T, R> = (source: Observable<T>) => Observable<R>;

/** La clave con la que se reconocen entre sí las distintas copias de RxJS. */
const INTEROP: symbol | string = (Symbol as any).observable ?? '@@observable';

const isFunction = (value: unknown): value is (...args: any[]) => any => typeof value === 'function';

/** Un error que nadie atiende sale en la consola, sin cortar a los demás suscriptores. */
const report = (error: unknown) => {
  setTimeout(() => {
    throw error;
  });
};

const drop = <T>(list: T[], item: T) => {
  const at = list.indexOf(item);
  if (at >= 0) list.splice(at, 1);
};

const run = (task: Task) => (isFunction(task) ? task() : task.unsubscribe());

export class Subscription {
  closed = false;
  #parents: Subscription[] = [];
  #tasks: Task[] = [];

  constructor(teardown?: () => void) {
    this.add(teardown);
  }

  add(task: Teardown): void {
    if (!task || task === this) return;
    if (this.closed) return run(task);
    if (task instanceof Subscription) {
      if (task.closed || task.#parents.includes(this)) return;
      task.#parents.push(this);
    }
    this.#tasks.push(task);
  }

  remove(task: Task): void {
    drop(this.#tasks, task);
    if (task instanceof Subscription) drop(task.#parents, this);
  }

  unsubscribe(): void {
    if (this.closed) return;
    this.closed = true;
    for (const parent of this.#parents.splice(0)) parent.remove(this);
    const errors: any[] = [];
    // Se ejecutan todas, aunque alguna falle.
    for (const task of this.#tasks.splice(0)) {
      try {
        run(task);
      } catch (error: any) {
        errors.push(...(error?.name === 'UnsubscriptionError' ? error.errors : [error]));
      }
    }
    if (errors.length) throw Object.assign(new Error(`${errors.length} errors occurred during unsubscription:\n${errors.join('\n')}`), { name: 'UnsubscriptionError', errors });
  }
}

export class Subscriber<T> extends Subscription implements Observer<T> {
  #stopped = false;
  readonly #to: Observer<T>;
  readonly #finalize?: () => void;

  constructor(to: Observer<T>, finalize?: () => void) {
    super();
    this.#to = to;
    this.#finalize = finalize;
  }

  next(value: T): void {
    if (!this.#stopped) this.#to.next(value);
  }

  error(error?: any): void {
    this.#end(() => this.#to.error(error));
  }

  complete(): void {
    this.#end(() => this.#to.complete());
  }

  // Primero se avisa y después se limpia.
  #end(notify: () => void) {
    if (this.#stopped) return;
    this.#stopped = true;
    try {
      notify();
    } finally {
      this.unsubscribe();
    }
  }

  override unsubscribe(): void {
    if (this.closed) return;
    this.#stopped = true;
    super.unsubscribe();
    this.#finalize?.();
  }
}

/** Por sus métodos y no por su clase: puede venir de otra copia de RxJS. */
const isSubscriber = (value: any): value is Subscriber<any> => ['next', 'error', 'complete', 'add', 'remove', 'unsubscribe'].every((name) => isFunction(value?.[name]));

/** El suscriptor de fuera: si una de sus funciones falla, no afecta a los demás. */
function consumer<T>(observer: Partial<Observer<T>>): Subscriber<T> {
  const attempt = (action: () => void) => {
    try {
      action();
    } catch (error) {
      report(error);
    }
  };
  return new Subscriber<T>({
    next: (value) => attempt(() => observer.next?.(value)),
    error: (error) =>
      attempt(() => {
        if (!observer.error) throw error;
        observer.error(error);
      }),
    complete: () => attempt(() => observer.complete?.()),
  });
}

type Start<T> = (subscriber: Subscriber<T>) => Teardown;

export class Observable<T> {
  constructor(start?: Start<T>) {
    if (start) this.start = start;
  }

  protected start(_subscriber: Subscriber<T>): Teardown {}

  subscribe(target?: Partial<Observer<T>> | ((value: T) => void) | null, error?: ((error: any) => void) | null, complete?: (() => void) | null): Subscription {
    const subscriber: Subscriber<T> = isSubscriber(target) ? target : consumer<T>(isFunction(target) || !target ? ({ next: target, error, complete } as Partial<Observer<T>>) : target);
    let teardown: Teardown = null;
    try {
      teardown = this.start(subscriber);
    } catch (failure) {
      subscriber.error(failure);
    }
    subscriber.add(teardown);
    return subscriber;
  }

  pipe(): Observable<T>;
  pipe<A>(a: OperatorFunction<T, A>): Observable<A>;
  pipe<A, B>(a: OperatorFunction<T, A>, b: OperatorFunction<A, B>): Observable<B>;
  pipe<A, B, C>(a: OperatorFunction<T, A>, b: OperatorFunction<A, B>, c: OperatorFunction<B, C>): Observable<C>;
  pipe<A, B, C, D>(a: OperatorFunction<T, A>, b: OperatorFunction<A, B>, c: OperatorFunction<B, C>, d: OperatorFunction<C, D>): Observable<D>;
  pipe(...operators: OperatorFunction<any, any>[]): Observable<any> {
    return operators.reduce((source, operator) => operator(source), this as Observable<any>);
  }

  /** Lo piden los operadores de otra copia de RxJS para trabajar con este Observable. */
  lift(operator: { call(subscriber: any, source: any): Teardown }): Observable<any> {
    return new Observable((subscriber) => operator.call(subscriber, this));
  }

  [INTEROP]() {
    return this;
  }
}

export class Subject<T> extends Observable<T> implements Observer<T> {
  readonly observers: Observer<T>[] = [];
  /** Cómo terminó; se repite a quien llega tarde. */
  protected ended?: (observer: Observer<T>) => void;

  get observed(): boolean {
    return this.observers.length > 0;
  }

  next(value: T): void {
    if (!this.ended) for (const observer of [...this.observers]) observer.next(value);
  }

  error(error: any): void {
    this.end((observer) => observer.error(error));
  }

  complete(): void {
    this.end((observer) => observer.complete());
  }

  asObservable(): Observable<T> {
    return new Observable((subscriber) => this.subscribe(subscriber));
  }

  protected override start(subscriber: Subscriber<T>): Teardown {
    this.ended?.(subscriber);
    return this.join(subscriber);
  }

  protected join(subscriber: Subscriber<T>): Teardown {
    if (this.ended) return;
    this.observers.push(subscriber);
    return () => drop(this.observers, subscriber);
  }

  private end(notify: (observer: Observer<T>) => void) {
    if (this.ended) return;
    this.ended = notify;
    while (this.observers.length) notify(this.observers.shift()!);
  }
}

export class BehaviorSubject<T> extends Subject<T> {
  constructor(private current: T) {
    super();
  }

  get value(): T {
    return this.current;
  }

  getValue(): T {
    return this.current;
  }

  override next(value: T): void {
    super.next((this.current = value));
  }

  protected override start(subscriber: Subscriber<T>): Teardown {
    const leave = super.start(subscriber);
    if (leave) subscriber.next(this.current);
    return leave;
  }
}

export class ReplaySubject<T> extends Subject<T> {
  private readonly past: T[] = [];

  constructor(private readonly size = Infinity) {
    super();
  }

  override next(value: T): void {
    if (!this.ended && this.past.push(value) > this.size) this.past.shift();
    super.next(value);
  }

  protected override start(subscriber: Subscriber<T>): Teardown {
    const leave = this.join(subscriber);
    for (const value of [...this.past]) subscriber.next(value);
    this.ended?.(subscriber);
    return leave;
  }
}

// --- Crear un Observable ---

export function from<T>(input: ObservableInput<T>): Observable<T> {
  const source = input as any;
  if (source instanceof Observable) return source;
  // Un Observable de otra copia de RxJS, o algo que se le parece.
  if (isFunction(source?.[INTEROP])) return new Observable((out) => source[INTEROP]().subscribe(out));
  if (isFunction(source?.subscribe)) return new Observable((out) => source.subscribe(out));
  if (isFunction(source?.then)) {
    return new Observable((out) => {
      source
        .then(
          (value: T) => {
            out.next(value);
            out.complete();
          },
          (error: unknown) => out.error(error),
        )
        .then(null, report);
    });
  }
  const isIterable = isFunction(source?.[Symbol.iterator]);
  if (!isIterable && typeof source?.length !== 'number') throw new TypeError(`Se esperaba un Observable, una promesa o una lista, no ${String(source)}.`);
  return new Observable((out) => {
    for (const value of (isIterable ? source : Array.from(source)) as Iterable<T>) {
      if (out.closed) return;
      out.next(value);
    }
    out.complete();
  });
}

export const of = <A extends unknown[]>(...values: A): Observable<A[number]> => from(values);

export const throwError = (error: unknown): Observable<never> => new Observable((out) => out.error(isFunction(error) ? error() : error));

export const defer = <T>(make: () => ObservableInput<T>): Observable<T> => new Observable((out) => from(make()).subscribe(out));

export const timer = (ms: number): Observable<0> =>
  new Observable((out) => {
    const id = setTimeout(() => {
      out.next(0);
      out.complete();
    }, ms);
    return () => clearTimeout(id);
  });

/** Los últimos valores de todos, cada vez que uno cambia. */
export const combineLatest = <A extends unknown[]>(sources: readonly [...{ [K in keyof A]: ObservableInput<A[K]> }]): Observable<A> =>
  new Observable((out) => {
    const values: unknown[] = [];
    let missing = sources.length;
    let open = sources.length;
    if (!open) out.complete();
    sources.forEach((source, i) => {
      let hasValue = false;
      through(from(source as ObservableInput<unknown>), out, {
        next: (value) => {
          values[i] = value;
          if (!hasValue) missing--;
          hasValue = true;
          if (!missing) out.next([...values] as A);
        },
        complete: () => {
          if (!--open) out.complete();
        },
      });
    });
  });

/** El último valor de cada uno, cuando terminan todos. */
export const forkJoin = <T>(sources: readonly ObservableInput<T>[]): Observable<T[]> =>
  new Observable((out) => {
    const values: T[] = [];
    let missing = sources.length;
    let open = sources.length;
    if (!open) out.complete();
    sources.forEach((source, i) => {
      let hasValue = false;
      through(from(source), out, {
        next: (value) => {
          values[i] = value;
          if (!hasValue) missing--;
          hasValue = true;
        },
        complete: () => {
          open--;
        },
        finalize: () => {
          if (open && hasValue) return;
          if (!missing) out.next(values);
          out.complete();
        },
      });
    });
  });

export const firstValueFrom = <T>(source: Observable<T>): Promise<T> => new Promise((resolve, reject) => source.pipe(first()).subscribe({ next: resolve, error: reject }));

// --- Operadores ---

interface Steps<T> extends Partial<Observer<T>> {
  finalize?(): void;
}

/** El suscriptor intermedio de un operador: lo que no se indica pasa tal cual, y un fallo va a `out` como error. */
function link<T>(out: Subscriber<any>, { next, error, complete, finalize }: Steps<T>): Subscriber<T> {
  const guard = (step: ((value: any) => void) | undefined, name: keyof Observer<T>) =>
    step
      ? (value?: any) => {
          try {
            step(value);
          } catch (failure) {
            out.error(failure);
          }
        }
      : (value?: any) => out[name](value);
  const inner = new Subscriber<T>({ next: guard(next, 'next'), error: guard(error, 'error'), complete: guard(complete, 'complete') }, finalize);
  out.add(inner);
  return inner;
}

/** Se suscribe a `source` con ese suscriptor intermedio. */
function through<T>(source: Observable<T>, out: Subscriber<any>, steps: Steps<T>) {
  const inner = link(out, steps);
  inner.add(source.subscribe(inner));
}

/** Un operador, a partir de lo que hace en cada paso. */
const operate =
  <T, R>(make: (out: Subscriber<R>) => Steps<T>): OperatorFunction<T, R> =>
  (source) =>
    new Observable((out) => through(source, out, make(out)));

export const map = <T, R>(change: (value: T, index: number) => R): OperatorFunction<T, R> =>
  operate((out) => {
    let index = 0;
    return { next: (value) => out.next(change(value, index++)) };
  });

export function filter<T, S extends T>(test: (value: T, index: number) => value is S): OperatorFunction<T, S>;
export function filter<T>(test: (value: T, index: number) => unknown): OperatorFunction<T, T>;
export function filter<T>(test: (value: T, index: number) => unknown): OperatorFunction<T, T> {
  return operate((out) => {
    let index = 0;
    return {
      next: (value) => {
        if (test(value, index++)) out.next(value);
      },
    };
  });
}

export const tap = <T>(look: (value: T) => void): OperatorFunction<T, T> =>
  operate((out) => ({
    next: (value) => {
      look(value);
      out.next(value);
    },
  }));

export const take = <T>(count: number): OperatorFunction<T, T> =>
  operate((out) => {
    let seen = 0;
    return {
      next: (value) => {
        if (++seen > count) return;
        out.next(value);
        if (seen >= count) out.complete();
      },
    };
  });

export const first =
  <T>(): OperatorFunction<T, T> =>
  (source) =>
    new Observable((out) =>
      through(source.pipe(take(1)), out, {
        next: (value) => {
          out.next(value);
          out.complete();
        },
        complete: () => out.error(Object.assign(new Error('no elements in sequence'), { name: 'EmptyError' })),
      }),
    );

export const distinctUntilChanged = <T>(isSame: (previous: T, current: T) => boolean = (a, b) => a === b): OperatorFunction<T, T> =>
  operate((out) => {
    let previous: [T] | undefined;
    return {
      next: (value) => {
        if (previous && isSame(previous[0], value)) return;
        previous = [value];
        out.next(value);
      },
    };
  });

export const startWith =
  <T>(...values: T[]): OperatorFunction<T, T> =>
  (source) =>
    new Observable((out) => {
      for (const value of values) out.next(value);
      if (out.closed) return;
      // Como en RxJS: `source` se suelta antes de avisar del final.
      let isComplete = false;
      through(source, out, {
        complete: () => {
          isComplete = true;
        },
        finalize: () => {
          if (isComplete) out.complete();
        },
      });
    });

export const finalize =
  <T>(action: () => void): OperatorFunction<T, T> =>
  (source) =>
    new Observable((out) => {
      out.add(source.subscribe(out));
      return action;
    });

export const catchError =
  <T, R>(recover: (error: any) => ObservableInput<R>): OperatorFunction<T, T | R> =>
  (source) =>
    new Observable((out) => {
      let next: Observable<R> | undefined;
      let isReady = false;
      const resume = () => {
        inner.unsubscribe();
        next!.subscribe(out);
      };
      const inner = link<T>(out, {
        error: (error) => {
          next = from(recover(error));
          if (isReady) resume();
        },
      });
      inner.add(source.subscribe(inner));
      isReady = true;
      // Falló al suscribirse: se sigue cuando `source` ya ha terminado de prepararse.
      if (next) resume();
    });

export const switchMap = <T, R>(change: (value: T, index: number) => ObservableInput<R>): OperatorFunction<T, R> =>
  operate((out) => {
    let index = 0;
    let isComplete = false;
    let inner: Subscriber<R> | null = null;
    const check = () => {
      if (isComplete && !inner) out.complete();
    };
    return {
      next: (value) => {
        inner?.unsubscribe();
        const source = from(change(value, index++));
        const mine = (inner = link<R>(out, {
          complete: () => {
            inner = null;
            check();
          },
        }));
        mine.add(source.subscribe(mine));
      },
      complete: () => {
        isComplete = true;
        check();
      },
    };
  });

export const debounceTime = <T>(ms: number): OperatorFunction<T, T> =>
  operate((out) => {
    let id: ReturnType<typeof setTimeout> | undefined;
    let last: T;
    let lastTime: number;
    const emit = () => {
      clearTimeout(id);
      id = undefined;
      out.next(last);
    };
    const emitWhenIdle = () => {
      const left = lastTime + ms - Date.now();
      if (left > 0) id = setTimeout(emitWhenIdle, left);
      else emit();
    };
    out.add(() => clearTimeout(id));
    return {
      next: (value) => {
        last = value;
        lastTime = Date.now();
        id ??= setTimeout(emitWhenIdle, ms);
      },
      complete: () => {
        if (id !== undefined) emit();
        out.complete();
      },
    };
  });

export const delay = <T>(ms: number): OperatorFunction<T, T> =>
  operate((out) => {
    let pending = 0;
    let isComplete = false;
    const check = () => {
      if (isComplete && !pending) out.complete();
    };
    return {
      next: (value) => {
        pending++;
        through(timer(ms), out, {
          next: () => out.next(value),
          complete: () => {
            pending--;
            check();
          },
        });
      },
      complete: () => {
        isComplete = true;
        check();
      },
    };
  });
