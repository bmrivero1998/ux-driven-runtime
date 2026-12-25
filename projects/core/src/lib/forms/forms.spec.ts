import {
  AbstractControl,
  FormBuilder,
  FormControl,
  FormGroup,
  PristineChangeEvent,
  StatusChangeEvent,
  TouchedChangeEvent,
  ValidationErrors,
  Validators,
  ValueChangeEvent,
} from '@uxdriven/core';
import { Subject } from 'rxjs';

const errorsOf = (validator: (c: AbstractControl) => ValidationErrors | null, value: unknown) => validator(new FormControl(value));

describe('Formularios', () => {
  it('un grupo reúne valor y validez, y excluye los controles deshabilitados', () => {
    const group = new FormGroup({ a: new FormControl('', Validators.required), b: new FormControl(2) });
    expect([group.value, group.valid]).toEqual([{ a: '', b: 2 }, false]);

    group.get('a')!.disable();
    expect([group.value, group.valid]).toEqual([{ b: 2 }, true]);
    expect(group.getRawValue()).toEqual({ a: '', b: 2 });
  });

  it('avisa primero en el control y después en el padre, con el control de origen', () => {
    const name = new FormControl('');
    const group = new FormGroup({ name });
    const log: string[] = [];
    const kind = (event: unknown) =>
      event instanceof ValueChangeEvent ? 'valor' : event instanceof StatusChangeEvent ? 'estado'
        : event instanceof TouchedChangeEvent ? 'tocado' : event instanceof PristineChangeEvent ? 'modificado' : '?';
    name.events.subscribe((event) => log.push(`campo ${kind(event)}`));
    group.events.subscribe((event) => log.push(`grupo ${kind(event)} ${event.source === name}`));

    name.setValue('x');
    name.markAsTouched();
    name.markAsDirty();
    expect(log).toEqual([
      'campo valor', 'campo estado', 'grupo valor true', 'grupo estado true',
      'grupo tocado true', 'campo tocado',
      'grupo modificado true', 'campo modificado',
    ]);
  });

  it('emitEvent: false no emite y onlySelf no llega al padre', () => {
    const name = new FormControl('');
    const group = new FormGroup({ name });
    const values: unknown[] = [];
    group.valueChanges.subscribe((value) => values.push(value));
    name.setValue('a', { emitEvent: false });
    expect([group.value, values]).toEqual([{ name: 'a' }, []]);
    name.setValue('b', { onlySelf: true });
    expect(group.value).toEqual({ name: 'a' });
  });

  it('una validación asíncrona nueva cancela la anterior', () => {
    const runs: Subject<ValidationErrors | null>[] = [];
    const control = new FormControl('', { asyncValidators: () => runs[runs.push(new Subject()) - 1] });
    control.setValue('x');
    expect([control.status, runs[0].observed]).toEqual(['PENDING', false]);
    runs[1].next({ ocupado: true });
    runs[1].complete();
    expect([control.status, control.errors]).toEqual(['INVALID', { ocupado: true }]);
  });

  it('reset deja el formulario como nuevo', () => {
    const group = new FormBuilder().group({ a: ['x', { validators: Validators.required }], b: [1] });
    group.get('a')!.markAsTouched();
    group.get('a')!.markAsDirty();
    group.reset({ b: 5 });
    expect([group.value, group.touched, group.dirty]).toEqual([{ a: null, b: 5 }, false, false]);
  });

  it('agrega, busca y quita controles', () => {
    const group = new FormGroup<any>({ dir: new FormGroup({ calle: new FormControl('Sol') }) });
    group.addControl('cp', new FormControl('28001'));
    expect(group.get('dir.calle')?.value).toBe('Sol');
    expect(group.get('dir.no')).toBeNull();
    expect(group.get('constructor')).toBeNull();
    group.removeControl('dir');
    expect(group.value).toEqual({ cp: '28001' });
  });

  it('valida como se espera', () => {
    expect(errorsOf(Validators.required, [])).toEqual({ required: true });
    expect(errorsOf(Validators.required, 0)).toBeNull();
    expect(errorsOf(Validators.requiredTrue, false)).toEqual({ required: true });
    expect(errorsOf(Validators.email, 'a@b')).toBeNull();
    expect(errorsOf(Validators.email, 'a@')).toEqual({ email: true });
    expect(errorsOf(Validators.min(3), '2')).toEqual({ min: { min: 3, actual: '2' } });
    expect(errorsOf(Validators.max(3), '')).toBeNull();
    expect(errorsOf(Validators.minLength(3), 'ab')).toEqual({ minlength: { requiredLength: 3, actualLength: 2 } });
    expect(errorsOf(Validators.minLength(3), '')).toBeNull();
    expect(errorsOf(Validators.maxLength(1), 'ab')).toEqual({ maxlength: { requiredLength: 1, actualLength: 2 } });
    expect(errorsOf(Validators.pattern('[a-z]+'), 'ab1')).toEqual({ pattern: { requiredPattern: '^[a-z]+$', actualValue: 'ab1' } });
  });

  it('un control se puede llamar como una propiedad de los objetos, salvo `__proto__`', () => {
    const child = new FormControl('a', Validators.required);
    const group = new FormGroup<any>({});
    group.addControl('constructor', child);
    expect(group.get('constructor')).toBe(child);
    group.reset();
    expect(child.value).toBeNull();
    expect(group.valid).toBeFalse();
    expect(() => group.addControl('__proto__', new FormControl(''))).toThrowError(/__proto__/);
    expect(new FormBuilder().group({}).controls['toString']).toBeUndefined();
  });
});
