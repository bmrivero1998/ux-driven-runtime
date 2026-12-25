import type * as Rxjs from 'rxjs';
// Por su ruta, y no como 'rxjs': así es siempre el de verdad, también con MINI_RXJS=1.
// @ts-expect-error este archivo no trae tipos
import * as realModule from '../../../../../node_modules/rxjs/dist/esm/index.js';
import { FormControl, FormGroup } from '@uxdriven/core';
import { TestBed, fakeAsync, provideHttpClientTesting, tick } from '@uxdriven/core/testing';
import { UXDrivenViewerWidgetComponent } from '../widget/ux-driven-viewer.component';
import * as miniModule from './mini-rxjs';

type Rx = typeof Rxjs;
type Log = (text: unknown) => void;
type Case = (rx: Rx, log: Log, wait: (ms: number) => void) => void;

const real = realModule as Rx;
const mini = miniModule as unknown as Rx;

const show = (value: any): string => (value instanceof Error ? `${value.name}: ${value.message}` : (JSON.stringify(value) ?? String(value)));
const boom = (text = 'fallo') => new Error(text);

/** Un suscriptor que lo anota todo. */
const watch = (log: Log, name = '') => ({
  next: (value: unknown) => log(`${name}next ${show(value)}`),
  error: (error: unknown) => log(`${name}error ${show(error)}`),
  complete: () => log(`${name}complete`),
});

/** Un origen a mano que anota cuándo se suscriben y cuándo lo sueltan. */
const probe = (rx: Rx, log: Log, name = 'origen') => {
  const outputs: Rxjs.Subscriber<any>[] = [];
  const source = new rx.Observable<any>((out) => {
    log(`${name}: suscrito`);
    outputs.push(out);
    return () => log(`${name}: suelto`);
  });
  return { source, out: () => outputs[outputs.length - 1] };
};

const CASES: Record<string, Case> = {
  // --- Suscripciones ---
  'orden de limpieza': (rx, log) => {
    const parent = new rx.Subscription(() => log('inicial'));
    const child = new rx.Subscription(() => log('hija'));
    const twice = () => log('dos veces');
    parent.add(() => log('una'));
    parent.add(child);
    parent.add(child);
    parent.add({ unsubscribe: () => log('objeto') });
    parent.add(twice);
    parent.add(twice);
    parent.add(undefined);
    parent.add(parent);
    parent.unsubscribe();
    parent.unsubscribe();
    parent.add(() => log('tarde'));
    log([parent.closed, child.closed]);
  },
  'una hija que termina antes, o que se quita': (rx, log) => {
    const parent = new rx.Subscription();
    const early = new rx.Subscription(() => log('antes'));
    const removed = new rx.Subscription(() => log('quitada'));
    const task = () => log('no sale');
    [early, removed, task].forEach((item) => parent.add(item));
    early.unsubscribe();
    parent.remove(removed);
    parent.remove(task);
    parent.unsubscribe();
    log(removed.closed);
  },
  'una limpieza que falla no impide las demás': (rx, log) => {
    const parent = new rx.Subscription();
    const child = new rx.Subscription();
    child.add(() => {
      throw boom('hija');
    });
    parent.add(() => {
      throw boom('primera');
    });
    parent.add(child);
    parent.add(() => log('última'));
    try {
      parent.unsubscribe();
    } catch (error: any) {
      log([error.name, error.errors.map(show)]);
    }
  },
  'después de terminar no llega nada, y se limpia después de avisar': (rx, log) => {
    const { source, out } = probe(rx, log);
    const subscription = source.subscribe(watch(log));
    subscription.add(() => log('añadida'));
    out().next(1);
    out().complete();
    out().next(2);
    out().error(boom());
    log(subscription.closed);
    const other = source.subscribe(watch(log));
    out().error(boom());
    out().complete();
    log(other.closed);
  },
  'darse de baja durante la emisión': (rx, log) => {
    const subject = new rx.Subject<number>();
    const subscriptions: Rxjs.Subscription[] = [];
    subscriptions.push(subject.subscribe((value) => (log(`a ${value}`), subscriptions[0].unsubscribe(), subscriptions[1].unsubscribe())));
    subscriptions.push(subject.subscribe((value) => log(`b ${value}`)));
    subscriptions.push(subject.subscribe((value) => log(`c ${value}`)));
    subject.next(1);
    subject.next(2);
    log(subject.observed);
  },
  'suscribirse y emitir durante la emisión': (rx, log) => {
    const subject = new rx.Subject<number>();
    subject.subscribe((value) => {
      log(`a ${value}`);
      if (value !== 1) return;
      subject.subscribe((later) => log(`nuevo ${later}`));
      subject.next(2);
    });
    subject.subscribe((value) => log(`b ${value}`));
    subject.next(1);
    subject.next(3);
  },
  'las formas de subscribe': (rx, log) => {
    const source = rx.of(1, 2);
    source.subscribe();
    source.subscribe(null, null, () => log('solo complete'));
    source.subscribe(log, undefined, () => log('fin'));
    rx.throwError(() => boom()).subscribe(null, (error) => log(show(error)));
    const observer = { total: 0, next(value: number) { this.total += value; } };
    source.subscribe(observer);
    log(observer.total);
    const subject = new rx.Subject<number>();
    subject.subscribe(watch(log, 'puente '));
    source.subscribe(subject);
  },
  'los errores que nadie atiende salen después, sin cortar a los demás': (rx, log, wait) => {
    const subject = new rx.Subject<number>();
    subject.subscribe(() => {
      throw boom('en next');
    });
    subject.subscribe(watch(log));
    subject.next(1);
    subject.next(2);
    rx.throwError(() => boom('sin error')).subscribe();
    rx.throwError(() => 0).subscribe({ error: () => { throw boom('en error'); } });
    rx.of(1).subscribe({ complete: () => { throw boom('en complete'); } });
    log('síncrono');
    wait(9);
  },
  'un Observable que falla al suscribirse': (rx, log, wait) => {
    const source = new rx.Observable<number>((out) => {
      out.next(1);
      throw boom();
    });
    source.subscribe(watch(log));
    source.subscribe();
    new rx.Observable<number>((out) => {
      out.complete();
      return () => log('limpieza');
    }).subscribe(watch(log));
    new rx.Observable<number>().subscribe(watch(log));
    wait(1);
  },

  // --- Subjects ---
  'Subject: terminar, y llegar tarde': (rx, log) => {
    const done = new rx.Subject<number>();
    done.subscribe(watch(log));
    done.subscribe({ complete: () => done.subscribe(watch(log, 'dentro ')) });
    done.complete();
    done.next(1);
    done.error(boom());
    done.subscribe(watch(log, 'tarde '));
    const failed = new rx.Subject<number>();
    failed.subscribe(watch(log));
    failed.error(boom());
    failed.subscribe(watch(log, 'tarde '));
    log([done.observed, failed.observed]);
  },
  'Subject.asObservable': (rx, log) => {
    const subject = new rx.Subject<number>();
    const observable = subject.asObservable();
    const subscription = observable.subscribe(watch(log));
    subject.next(1);
    log(subject.observed);
    subscription.unsubscribe();
    log([subject.observed, 'next' in observable]);
  },
  BehaviorSubject: (rx, log) => {
    const subject = new rx.BehaviorSubject(1);
    subject.subscribe((value) => {
      log(`a ${value} ${subject.value}`);
      if (value === 2) subject.next(3);
    });
    subject.next(2);
    subject.asObservable().subscribe(watch(log, 'b '));
    subject.complete();
    subject.subscribe(watch(log, 'c '));
    log(subject.getValue());
  },
  ReplaySubject: (rx, log) => {
    const last = new rx.ReplaySubject<number>(1);
    last.subscribe(watch(log, 'a '));
    [1, 2].forEach((value) => last.next(value));
    last.subscribe(watch(log, 'b '));
    last.complete();
    last.next(3);
    last.subscribe(watch(log, 'c '));
    const all = new rx.ReplaySubject<number>();
    [1, 2, 3].forEach((value) => all.next(value));
    all.pipe(rx.take(2)).subscribe(watch(log, 'd '));
    all.error(boom());
    all.subscribe(watch(log, 'e '));
  },

  // --- Crear ---
  'from: listas, textos, promesas': (rx, log, wait) => {
    rx.from([1, 2]).subscribe(watch(log));
    rx.from('sí').subscribe(watch(log));
    rx.from(new Set([1])).subscribe(watch(log));
    rx.from({ length: 2, 0: 'a', 1: 'b' }).subscribe(watch(log));
    rx.from([1, 2, 3]).pipe(rx.take(1)).subscribe(watch(log));
    rx.from(Promise.resolve(1)).subscribe(watch(log, 'promesa '));
    rx.from(Promise.reject(boom())).subscribe(watch(log, 'rechazada '));
    rx.from(Promise.resolve(2)).subscribe(watch(log, 'de baja ')).unsubscribe();
    log('síncrono');
    wait(1);
  },
  'from: lo que no se puede': (rx, log) => {
    for (const value of [null, undefined, 1, {}]) {
      try {
        rx.from(value as any);
        log('sin error');
      } catch (error: any) {
        log(error.name);
      }
      rx.of(1).pipe(rx.switchMap(() => value as any)).subscribe({ error: (error) => log(`en switchMap ${error.name}`) });
    }
  },
  'of, throwError y defer': (rx, log) => {
    rx.of().subscribe(watch(log));
    rx.of(null, undefined).subscribe(watch(log));
    rx.throwError(() => boom()).subscribe(watch(log));
    rx.throwError('texto').subscribe(watch(log));
    let times = 0;
    const deferred = rx.defer(() => rx.of(++times));
    log(times);
    deferred.subscribe(watch(log));
    deferred.subscribe(watch(log));
    rx.defer(() => { throw boom(); }).subscribe(watch(log));
  },
  timer: (rx, log, wait) => {
    rx.timer(10).subscribe(watch(log));
    rx.timer(5).subscribe(watch(log, 'de baja ')).unsubscribe();
    wait(9);
    log('todavía no');
    wait(5);
  },
  combineLatest: (rx, log) => {
    const [a, b] = [new rx.Subject<number>(), new rx.Subject<number>()];
    const subscription = rx.combineLatest([a, b, rx.of('c')]).subscribe(watch(log));
    a.next(1);
    a.next(2);
    b.next(3);
    a.complete();
    b.next(4);
    b.complete();
    log(subscription.closed);
    rx.combineLatest([]).subscribe(watch(log, 'vacía '));
    const [c, d] = [new rx.Subject<number>(), new rx.Subject<number>()];
    rx.combineLatest([c, d]).subscribe(watch(log, 'falla '));
    c.next(1);
    c.error(boom());
    log(d.observed);
    rx.combineLatest([rx.of<number[]>(), rx.of(1)]).subscribe(watch(log, 'sin valor '));
  },
  forkJoin: (rx, log) => {
    const [a, b] = [new rx.Subject<number>(), new rx.Subject<number>()];
    rx.forkJoin([a, b]).subscribe(watch(log));
    [1, 2].forEach((value) => a.next(value));
    b.next(3);
    b.complete();
    a.next(4);
    a.complete();
    rx.forkJoin([]).subscribe(watch(log, 'vacía '));
    const [c, d] = [probe(rx, log, 'c'), probe(rx, log, 'd')];
    rx.forkJoin([c.source, d.source]).subscribe(watch(log, 'sin valor '));
    d.out().next(1);
    c.out().complete();
    const [e, f] = [probe(rx, log, 'e'), probe(rx, log, 'f')];
    rx.forkJoin([e.source, f.source]).subscribe(watch(log, 'falla '));
    e.out().next(1);
    e.out().error(boom());
    rx.forkJoin([rx.of(1), rx.of(2)]).subscribe(watch(log, 'síncrona '));
  },
  firstValueFrom: (rx, log, wait) => {
    for (const source of [rx.of(1, 2), rx.of(), rx.throwError(() => boom())]) {
      rx.firstValueFrom<unknown>(source).then(log, (error) => log(show(error)));
      wait(1);
    }
  },

  // --- Operadores ---
  'map, filter y tap': (rx, log) => {
    rx.of(5, 6, 7)
      .pipe(rx.map((value, i) => value * 10 + i), rx.filter((value, i) => i !== 1), rx.tap((value) => log(`tap ${value}`)))
      .subscribe(watch(log));
  },
  'un operador que falla da de baja el origen': (rx, log) => {
    const fail = () => {
      throw boom();
    };
    for (const operator of [rx.map(fail), rx.filter(fail), rx.tap(fail), rx.switchMap(fail), rx.distinctUntilChanged(fail)]) {
      const { source, out } = probe(rx, log);
      source.pipe(operator as Rxjs.OperatorFunction<any, any>).subscribe(watch(log));
      [1, 2, 3].forEach((value) => out().next(value));
    }
  },
  'orden de limpieza con operadores': (rx, log) => {
    const pipeline = () => {
      const { source, out } = probe(rx, log);
      const result = source.pipe(rx.finalize(() => log('finalize 1')), rx.map((value) => value), rx.finalize(() => log('finalize 2')));
      return { result, out };
    };
    const a = pipeline();
    a.result.subscribe(watch(log)).unsubscribe();
    const b = pipeline();
    b.result.subscribe(watch(log)).add(() => log('del suscriptor'));
    b.out().complete();
    const c = pipeline();
    c.result.subscribe(watch(log));
    c.out().error(boom());
    rx.of(1).pipe(rx.finalize(() => log('síncrono'))).subscribe(watch(log));
  },
  'take y first': (rx, log) => {
    const { source, out } = probe(rx, log);
    source.pipe(rx.take(2)).subscribe(watch(log));
    [1, 2, 3].forEach((value) => out().next(value));
    source.pipe(rx.first()).subscribe(watch(log));
    [1, 2].forEach((value) => out().next(value));
    rx.of().pipe(rx.first()).subscribe(watch(log));
    rx.of().pipe(rx.take(1)).subscribe(watch(log));
    rx.throwError(() => boom()).pipe(rx.first()).subscribe(watch(log));
    // Emite otra vez mientras se recibe el primero.
    for (const operator of [rx.take<number>(1), rx.first<number>()]) {
      const subject = new rx.Subject<number>();
      subject.pipe(operator).subscribe((value) => (log(value), subject.next(value + 1)));
      subject.next(1);
    }
  },
  distinctUntilChanged: (rx, log) => {
    rx.of(undefined, undefined, 1, 1, NaN, NaN, 2, 1).pipe(rx.distinctUntilChanged()).subscribe((value) => log(String(value)));
    rx.of(1, 3, 4, 6, 7).pipe(rx.distinctUntilChanged((a, b) => a % 2 === b % 2)).subscribe(watch(log));
  },
  startWith: (rx, log) => {
    const { source, out } = probe(rx, log);
    source.pipe(rx.startWith(0, 1)).subscribe(watch(log));
    out().next(2);
    out().complete();
    source.pipe(rx.startWith(0), rx.take(1)).subscribe(watch(log));
    source.pipe(rx.startWith(0)).subscribe(watch(log)).unsubscribe();
    rx.throwError(() => boom()).pipe(rx.startWith(0)).subscribe(watch(log));
  },
  catchError: (rx, log, wait) => {
    const { source, out } = probe(rx, log);
    const other = probe(rx, log, 'otro');
    const subscription = source.pipe(rx.catchError((error) => (log(show(error)), other.source))).subscribe(watch(log));
    out().next(1);
    out().error(boom());
    other.out().next(2);
    subscription.unsubscribe();
    rx.throwError(() => boom()).pipe(rx.catchError(() => rx.of('síncrono'))).subscribe(watch(log));
    rx.throwError(() => boom()).pipe(rx.catchError(() => rx.throwError(() => boom('otro')))).subscribe(watch(log));
    rx.throwError(() => boom()).pipe(rx.catchError(() => { throw boom('al recuperar'); })).subscribe(watch(log));
    rx.throwError(() => boom()).pipe(rx.catchError(() => Promise.resolve('promesa'))).subscribe(watch(log));
    source.pipe(rx.catchError(() => rx.of(0))).subscribe(watch(log));
    out().complete();
    // Un fallo del origen justo después de emitir, sin haber terminado de suscribirse.
    new rx.Observable<number>((o) => {
      o.next(1);
      o.error(boom());
      return () => log('limpieza del origen');
    }).pipe(rx.catchError(() => rx.of(2))).subscribe(watch(log));
    wait(1);
  },
  switchMap: (rx, log, wait) => {
    const { source, out } = probe(rx, log);
    const inner = [probe(rx, log, 'a'), probe(rx, log, 'b')];
    source.pipe(rx.switchMap((value: number, i) => (log(`${value}, ${i}`), inner[value].source))).subscribe(watch(log));
    out().next(0);
    inner[0].out().next('a1');
    out().next(1);
    inner[0].out().next('a2');
    inner[1].out().next('b1');
    out().complete();
    inner[1].out().next('b2');
    inner[1].out().complete();
    // Se da de baja con uno en marcha, o falla el de dentro.
    const subscription = source.pipe(rx.switchMap(() => inner[0].source)).subscribe(watch(log));
    out().next(1);
    subscription.unsubscribe();
    source.pipe(rx.switchMap(() => inner[0].source)).subscribe(watch(log));
    out().next(1);
    inner[0].out().error(boom());
    rx.of(1, 2).pipe(rx.switchMap((value) => rx.of(value, value * 10))).subscribe(watch(log));
    rx.of(1, 2).pipe(rx.switchMap((value) => Promise.resolve(value))).subscribe(watch(log));
    rx.of().pipe(rx.switchMap(() => rx.of(1))).subscribe(watch(log));
    wait(1);
  },
  'switchMap: emitir mientras responde el anterior': (rx, log) => {
    const subject = new rx.Subject<number>();
    subject.pipe(rx.switchMap((value) => rx.of(`${value} a`, `${value} b`))).subscribe((text) => {
      log(text);
      if (text === '1 a') subject.next(2);
    });
    subject.next(1);
    subject.complete();
  },
  debounceTime: (rx, log, wait) => {
    const { source, out } = probe(rx, log);
    source.pipe(rx.debounceTime(10)).subscribe(watch(log));
    const send = (value: unknown, ms: number) => (out().next(value), wait(ms), log(`+${ms}`));
    send(1, 6);
    send(2, 6);
    send(3, 12);
    send(undefined, 10);
    send(4, 9);
    out().next(5);
    out().complete();
    wait(20);
    source.pipe(rx.debounceTime(10)).subscribe(watch(log));
    out().next(1);
    out().error(boom());
    wait(20);
    const subscription = source.pipe(rx.debounceTime(10)).subscribe(watch(log));
    out().next(1);
    subscription.unsubscribe();
    wait(20);
    source.pipe(rx.debounceTime(10)).subscribe(watch(log));
    out().complete();
  },
  'debounceTime: emitir al recibir': (rx, log, wait) => {
    const subject = new rx.Subject<number>();
    subject.pipe(rx.debounceTime(10)).subscribe((value) => {
      log(value);
      if (value < 3) subject.next(value + 1);
    });
    subject.next(1);
    for (let i = 0; i < 5; i++) wait(8), log('+8');
  },
  delay: (rx, log, wait) => {
    const { source, out } = probe(rx, log);
    source.pipe(rx.delay(10)).subscribe(watch(log));
    out().next(1);
    wait(5);
    out().next(2);
    out().complete();
    wait(6);
    log('+6');
    wait(6);
    rx.of().pipe(rx.delay(10)).subscribe(watch(log, 'vacío '));
    source.pipe(rx.delay(10)).subscribe(watch(log));
    out().next(1);
    out().error(boom());
    source.pipe(rx.delay(10)).subscribe(watch(log)).unsubscribe();
    wait(20);
  },
};

/** Como el EventEmitter de Angular: envuelve al suscriptor que recibe. */
class ForeignEmitter<T> extends real.Subject<T> {
  override subscribe(target?: any, error?: any, complete?: any): Rxjs.Subscription {
    const bound = typeof target === 'object' && target ? { next: target.next?.bind(target), error: target.error?.bind(target), complete: target.complete?.bind(target) } : { next: target, error, complete };
    return super.subscribe(bound);
  }
}

/** Lo que anota un caso con esa versión. `wait` adelanta el reloj, y anota los errores que salen solos. */
function record(rx: Rx, run: Case): string[] {
  const lines: string[] = [];
  const log: Log = (text) => lines.push(typeof text === 'string' ? text : show(text));
  run(rx, log, (ms) => {
    for (let i = 0; i < ms; i++) {
      try {
        tick(1);
      } catch (error) {
        log(`sin atender: ${show(error)}`);
      }
    }
  });
  return lines;
}

describe('mini-rxjs', () => {
  describe('se comporta como RxJS', () => {
    for (const [name, run] of Object.entries(CASES)) {
      it(name, fakeAsync(() => {
        const expected = record(real, run);
        expect(expected.length).toBeGreaterThan(0);
        expect(record(mini, run)).toEqual(expected);
      }));
    }
  });

  describe('se entiende con otra copia de RxJS', () => {
    const { Observable: MiniObservable, Subject: MiniSubject, Subscription: MiniSubscription, BehaviorSubject: MiniBehavior, ReplaySubject: MiniReplay, ...tools } = mini;
    const { Observable, Subject, Subscription, BehaviorSubject, ReplaySubject, ...realTools } = real;
    // Los orígenes de una copia y los operadores de la otra.
    const mixes: Record<string, Rx> = {
      'orígenes de RxJS, operadores propios': { ...real, ...tools } as Rx,
      'orígenes propios, operadores de RxJS': { ...mini, ...realTools } as Rx,
    };
    for (const [mix, rx] of Object.entries(mixes)) {
      for (const [name, run] of Object.entries(CASES)) {
        it(`${mix}: ${name}`, fakeAsync(() => {
          expect(record(rx, run)).toEqual(record(real, run));
        }));
      }
    }

    it('acepta lo que solo tiene subscribe, y suelta lo que devuelve', () => {
      const log: string[] = [];
      const foreign = {
        subscribe(observer: Rxjs.Observer<number>) {
          observer.next(1);
          return { unsubscribe: () => log.push('suelto') };
        },
      };
      mini.from(foreign as any).subscribe(watch((text) => log.push(String(text)))).unsubscribe();
      expect(log).toEqual(['next 1', 'suelto']);
    });

    it('suelta un EventEmitter como el de Angular', () => {
      const emitter = new ForeignEmitter<number>();
      const received: number[] = [];
      const subscription = emitter.pipe(mini.map((value) => value * 2)).subscribe((value) => received.push(value));
      emitter.next(1);
      subscription.unsubscribe();
      emitter.next(2);
      expect(received).toEqual([2]);
      expect(emitter.observed).toBeFalse();
    });
  });

  it('`externalForm` puede ser un formulario con otra copia de RxJS', fakeAsync(() => {
    const form = new FormGroup({ nombre: new FormControl('') });
    const emitters = ['valueChanges', 'statusChanges', 'events'].map((name) => {
      const emitter = new ForeignEmitter<any>();
      (form as any)[name].subscribe((value: unknown) => emitter.next(value));
      Object.defineProperty(form, name, { value: emitter });
      return emitter;
    });

    TestBed.configureTestingModule({ providers: [provideHttpClientTesting()] });
    const fixture = TestBed.createComponent(UXDrivenViewerWidgetComponent);
    const states: any[] = [];
    fixture.componentInstance.formStateChanged.subscribe((state) => states.push(state));
    fixture.componentInstance.externalForm = form;
    fixture.componentInstance.formStateDebounce = 20;
    fixture.detectChanges();
    expect(emitters.map((emitter) => emitter.observed)).toEqual([true, true, true]);

    states.length = 0;
    form.get('nombre')!.setValue('Ana');
    const before = states.length;
    tick(25);
    expect(states.length).toBe(before + 1);
    expect(states[states.length - 1].value).toEqual({ nombre: 'Ana' });
    form.get('nombre')!.markAsTouched();
    expect(states[states.length - 1].touched).toBeTrue();

    fixture.destroy();
    states.length = 0;
    form.get('nombre')!.setValue('Eva');
    form.get('nombre')!.markAsUntouched();
    tick(25);
    expect(states).toEqual([]);
  }));
});
