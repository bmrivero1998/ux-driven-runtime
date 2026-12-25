import { Observable, Subject, Subscription } from 'rxjs';
import { ControlEvent, PristineChangeEvent, StatusChangeEvent, TouchedChangeEvent, ValueChangeEvent } from './events';
import { AsyncValidatorFn, ValidationErrors, ValidatorFn, composeAsyncValidators, composeValidators } from './validators';

export type FormControlStatus = 'VALID' | 'INVALID' | 'PENDING' | 'DISABLED';

export interface ControlOptions {
  validators?: ValidatorFn | ValidatorFn[] | null;
  asyncValidators?: AsyncValidatorFn | AsyncValidatorFn[] | null;
}

interface UpdateOptions {
  /** No avisar al formulario padre. */
  onlySelf?: boolean;
  /** `false` para no emitir eventos. */
  emitEvent?: boolean;
  /** Uso interno: el control donde empezó el cambio. */
  sourceControl?: AbstractControl;
}

type ValidatorArg = ValidatorFn | ValidatorFn[] | ControlOptions | null;

function toOptions(validators?: ValidatorArg, asyncValidators?: ControlOptions['asyncValidators']): ControlOptions {
  if (validators && typeof validators === 'object' && !Array.isArray(validators)) return validators;
  return { validators, asyncValidators };
}

/**
 * Base de los controles de formulario: valor, validez, si se tocó o modificó,
 * y los avisos de cambio.
 *
 * El comportamiento (estados, orden de los eventos, propagación al padre) es
 * el de Reactive Forms de Angular. Los miembros con `_` son internos, pero sus
 * nombres también coinciden a propósito: un host Angular puede pasar su propio
 * `FormGroup` en `external-form`, y este le cuelga los formularios del widget.
 */
export abstract class AbstractControl {
  value: any;
  status: FormControlStatus = 'VALID';
  errors: ValidationErrors | null = null;
  pristine = true;
  touched = false;

  /** Todos los cambios: valor, estado, tocado y modificado. */
  readonly events: Observable<ControlEvent>;
  readonly valueChanges: Observable<any>;
  readonly statusChanges: Observable<FormControlStatus>;

  _parent: any = null;
  private readonly _events = new Subject<ControlEvent>();
  private readonly _values = new Subject<any>();
  private readonly _statuses = new Subject<FormControlStatus>();
  private _validate: ReturnType<typeof composeValidators>;
  private _validateAsync: ReturnType<typeof composeAsyncValidators>;
  private _asyncRun: Subscription | null = null;
  /** Hay un validador asíncrono propio en curso, y si al terminar debe emitir. */
  private _ownPending: { emitEvent: boolean } | null = null;

  constructor(options: ControlOptions) {
    this.events = this._events.asObservable();
    this.valueChanges = this._values.asObservable();
    this.statusChanges = this._statuses.asObservable();
    this._validate = composeValidators(options.validators);
    this._validateAsync = composeAsyncValidators(options.asyncValidators);
  }

  // --- Lo que define cada tipo de control ---

  abstract setValue(value: any, options?: UpdateOptions): void;
  abstract patchValue(value: any, options?: UpdateOptions): void;
  abstract reset(value?: any, options?: UpdateOptions): void;
  abstract getRawValue(): any;
  protected abstract _children(): AbstractControl[];
  protected abstract _find(name: string): AbstractControl | null;
  protected abstract _updateValue(): void;
  abstract _allControlsDisabled(): boolean;

  // --- Consulta ---

  get valid(): boolean {
    return this.status === 'VALID';
  }
  get invalid(): boolean {
    return this.status === 'INVALID';
  }
  get pending(): boolean {
    return this.status === 'PENDING';
  }
  get disabled(): boolean {
    return this.status === 'DISABLED';
  }
  get enabled(): boolean {
    return this.status !== 'DISABLED';
  }
  get dirty(): boolean {
    return !this.pristine;
  }
  get untouched(): boolean {
    return !this.touched;
  }
  get parent(): FormGroup | null {
    return this._parent;
  }
  get root(): AbstractControl {
    return this._parent ? this._parent.root : this;
  }

  /** Busca un control descendiente: `get('direccion.calle')` o `get(['direccion', 'calle'])`. */
  get(path: string | string[]): AbstractControl | null {
    if (path == null) return null;
    const names = Array.isArray(path) ? path : path.split('.');
    if (names.length === 0) return null;
    return names.reduce<AbstractControl | null>((control, name) => control && control._find(name), this);
  }

  getError(code: string, path?: string | string[]): any {
    const control = path ? this.get(path) : this;
    return control?.errors ? control.errors[code] : null;
  }

  hasError(code: string, path?: string | string[]): boolean {
    return !!this.getError(code, path);
  }

  // --- Validadores ---

  /** Reemplaza los validadores. No revalida: llama después a `updateValueAndValidity()`. */
  setValidators(validators: ControlOptions['validators']): void {
    this._validate = composeValidators(validators);
  }

  setAsyncValidators(validators: ControlOptions['asyncValidators']): void {
    this._validateAsync = composeAsyncValidators(validators);
  }

  /** Fija errores a mano. Duran hasta la siguiente validación. */
  setErrors(errors: ValidationErrors | null, options: { emitEvent?: boolean; shouldHaveEmitted?: boolean } = {}): void {
    this.errors = errors;
    this._updateControlsErrors(options.emitEvent !== false, this, options.shouldHaveEmitted);
  }

  // --- Tocado y modificado ---

  markAsTouched(options: UpdateOptions = {}): void {
    const changed = !this.touched;
    this.touched = true;
    const source = options.sourceControl ?? this;
    if (!options.onlySelf) this._parent?.markAsTouched({ ...options, sourceControl: source });
    if (changed && options.emitEvent !== false) this._events.next(new TouchedChangeEvent(true, source));
  }

  markAllAsTouched(options: { emitEvent?: boolean } = {}): void {
    this.markAsTouched({ onlySelf: true, emitEvent: options.emitEvent, sourceControl: this });
    this._children().forEach((child) => child.markAllAsTouched(options));
  }

  markAsUntouched(options: UpdateOptions = {}): void {
    const changed = this.touched;
    this.touched = false;
    const source = options.sourceControl ?? this;
    this._children().forEach((child) =>
      child.markAsUntouched({ onlySelf: true, emitEvent: options.emitEvent, sourceControl: source }),
    );
    if (!options.onlySelf) this._parent?._updateTouched(options, source);
    if (changed && options.emitEvent !== false) this._events.next(new TouchedChangeEvent(false, source));
  }

  markAsDirty(options: UpdateOptions = {}): void {
    const changed = this.pristine;
    this.pristine = false;
    const source = options.sourceControl ?? this;
    if (!options.onlySelf) this._parent?.markAsDirty({ ...options, sourceControl: source });
    if (changed && options.emitEvent !== false) this._events.next(new PristineChangeEvent(false, source));
  }

  markAsPristine(options: UpdateOptions = {}): void {
    const changed = !this.pristine;
    this.pristine = true;
    const source = options.sourceControl ?? this;
    this._children().forEach((child) => child.markAsPristine({ onlySelf: true, emitEvent: options.emitEvent }));
    if (!options.onlySelf) this._parent?._updatePristine(options, source);
    if (changed && options.emitEvent !== false) this._events.next(new PristineChangeEvent(true, source));
  }

  /** Marca el control como en espera (por ejemplo, mientras sube un archivo). */
  markAsPending(options: UpdateOptions = {}): void {
    this.status = 'PENDING';
    const source = options.sourceControl ?? this;
    if (options.emitEvent !== false) {
      this._events.next(new StatusChangeEvent(this.status, source));
      this._statuses.next(this.status);
    }
    if (!options.onlySelf) this._parent?.markAsPending({ ...options, sourceControl: source });
  }

  // --- Habilitar y deshabilitar ---

  /** Un control deshabilitado no se valida ni aparece en el `value` del padre (sí en `getRawValue()`). */
  disable(options: UpdateOptions = {}): void {
    const keepParentDirty = this._parentMarkedDirty(options.onlySelf);
    this.status = 'DISABLED';
    this.errors = null;
    this._children().forEach((child) => child.disable({ ...options, onlySelf: true }));
    this._updateValue();
    if (options.emitEvent !== false) this._emitValueAndStatus(options.sourceControl ?? this);
    this._updateAncestors(options, keepParentDirty);
  }

  enable(options: UpdateOptions = {}): void {
    const keepParentDirty = this._parentMarkedDirty(options.onlySelf);
    this.status = 'VALID';
    this._children().forEach((child) => child.enable({ ...options, onlySelf: true }));
    this.updateValueAndValidity({ onlySelf: true, emitEvent: options.emitEvent });
    this._updateAncestors(options, keepParentDirty);
  }

  // --- Recalcular ---

  /** Recalcula el valor y la validez, avisa y sube hasta la raíz. */
  updateValueAndValidity(options: UpdateOptions = {}): void {
    this.status = this._allControlsDisabled() ? 'DISABLED' : 'VALID';
    this._updateValue();

    if (this.enabled) {
      const shouldHaveEmitted = this._cancelAsyncRun();
      this.errors = this._validate ? this._validate(this) : null;
      this.status = this._calculateStatus();
      if (this.valid || this.pending) this._runAsyncValidator(shouldHaveEmitted, options.emitEvent);
    }

    const source = options.sourceControl ?? this;
    if (options.emitEvent !== false) this._emitValueAndStatus(source);
    if (!options.onlySelf) this._parent?.updateValueAndValidity({ ...options, sourceControl: source });
  }

  // --- Interno ---

  setParent(parent: any): void {
    this._parent = parent;
  }

  // Los tres siguientes solo los llama el `FormGroup` de un host Angular sobre sus hijos.
  _registerOnCollectionChange(_callback: () => void): void {}
  _syncPendingControls(): boolean {
    return false;
  }
  _updateTreeValidity(options: { emitEvent?: boolean } = {}): void {
    this._children().forEach((child) => child._updateTreeValidity(options));
    this.updateValueAndValidity({ onlySelf: true, emitEvent: options.emitEvent });
  }

  _updateControlsErrors(emitEvent: boolean, changed: AbstractControl, shouldHaveEmitted?: boolean): void {
    this.status = this._calculateStatus();
    if (emitEvent) this._statuses.next(this.status);
    if (emitEvent || shouldHaveEmitted) this._events.next(new StatusChangeEvent(this.status, changed));
    this._parent?._updateControlsErrors(emitEvent, changed, shouldHaveEmitted);
  }

  _updatePristine(options: UpdateOptions, changed: AbstractControl): void {
    const pristine = !this._anyControls((control) => control.dirty);
    const didChange = this.pristine !== pristine;
    this.pristine = pristine;
    if (!options.onlySelf) this._parent?._updatePristine(options, changed);
    if (didChange) this._events.next(new PristineChangeEvent(pristine, changed));
  }

  _updateTouched(options: UpdateOptions, changed: AbstractControl): void {
    this.touched = this._anyControls((control) => control.touched);
    this._events.next(new TouchedChangeEvent(this.touched, changed));
    if (!options.onlySelf) this._parent?._updateTouched(options, changed);
  }

  _anyControlsDirty(): boolean {
    return this._anyControls((control) => control.dirty);
  }

  /** ¿Algún hijo HABILITADO cumple la condición? */
  protected _anyControls(condition: (control: AbstractControl) => boolean): boolean {
    return this._children().some((control) => control.enabled && condition(control));
  }

  private _calculateStatus(): FormControlStatus {
    if (this._allControlsDisabled()) return 'DISABLED';
    if (this.errors) return 'INVALID';
    if (this._ownPending || this._anyControls((control) => control.pending)) return 'PENDING';
    if (this._anyControls((control) => control.invalid)) return 'INVALID';
    return 'VALID';
  }

  private _emitValueAndStatus(source: AbstractControl): void {
    this._events.next(new ValueChangeEvent(this.value, source));
    this._events.next(new StatusChangeEvent(this.status, source));
    this._values.next(this.value);
    this._statuses.next(this.status);
  }

  private _runAsyncValidator(shouldHaveEmitted: boolean, emitEvent?: boolean): void {
    if (!this._validateAsync) return;
    this.status = 'PENDING';
    this._ownPending = { emitEvent: emitEvent !== false };
    this._asyncRun = this._validateAsync(this).subscribe((errors) => {
      this._ownPending = null;
      this.setErrors(errors, { emitEvent, shouldHaveEmitted });
    });
  }

  /** Cancela la validación asíncrona anterior. Devuelve si aquella iba a emitir. */
  private _cancelAsyncRun(): boolean {
    if (!this._asyncRun) return false;
    this._asyncRun.unsubscribe();
    const shouldHaveEmitted = this._ownPending?.emitEvent ?? false;
    this._ownPending = null;
    return shouldHaveEmitted;
  }

  /** ¿El padre está modificado por sí mismo, y no porque lo esté alguno de sus hijos? */
  private _parentMarkedDirty(onlySelf?: boolean): boolean {
    return !onlySelf && !!this._parent?.dirty && !this._parent._anyControlsDirty();
  }

  private _updateAncestors(options: UpdateOptions, keepDirty: boolean): void {
    if (!this._parent || options.onlySelf) return;
    this._parent.updateValueAndValidity(options);
    if (!keepDirty) this._parent._updatePristine({}, this);
    this._parent._updateTouched({}, this);
  }
}

/** Un campo. */
export class FormControl<T = any> extends AbstractControl {
  declare value: T;

  /** `state` es el valor inicial, o `{ value, disabled }`. */
  constructor(
    state: T | { value: T; disabled: boolean } | null = null,
    validators?: ValidatorArg,
    asyncValidators?: ControlOptions['asyncValidators'],
  ) {
    const options = toOptions(validators, asyncValidators);
    super(options);
    this._applyState(state);
    this.updateValueAndValidity({ onlySelf: true, emitEvent: composeAsyncValidators(options.asyncValidators) !== null });
  }

  setValue(value: any, options: UpdateOptions = {}): void {
    this.value = value;
    this.updateValueAndValidity(options);
  }

  patchValue(value: any, options: UpdateOptions = {}): void {
    this.setValue(value, options);
  }

  /** Vuelve a `state` (por defecto `null`) y queda sin tocar ni modificar. */
  reset(state: any = null, options: UpdateOptions = {}): void {
    this._applyState(state);
    this.markAsPristine(options);
    this.markAsUntouched(options);
    this.setValue(this.value, options);
  }

  getRawValue(): T {
    return this.value;
  }

  protected _children(): AbstractControl[] {
    return [];
  }

  protected _find(): null {
    return null;
  }

  protected _updateValue(): void {}

  _allControlsDisabled(): boolean {
    return this.disabled;
  }

  private _applyState(state: any): void {
    const isState =
      typeof state === 'object' && state !== null && Object.keys(state).length === 2 && 'value' in state && 'disabled' in state;
    if (!isState) {
      this.value = state;
      return;
    }
    this.value = state.value;
    const silent = { onlySelf: true, emitEvent: false };
    state.disabled ? this.disable(silent) : this.enable(silent);
  }
}

/** Un conjunto de controles con nombre. Es válido si lo son todos los habilitados. */
export class FormGroup<C extends Record<string, AbstractControl> = any> extends AbstractControl {
  readonly controls: C;

  constructor(controls: C, validators?: ValidatorArg, asyncValidators?: ControlOptions['asyncValidators']) {
    const options = toOptions(validators, asyncValidators);
    super(options);
    this.controls = controls;
    this._children().forEach((control) => control.setParent(this));
    this.updateValueAndValidity({ onlySelf: true, emitEvent: composeAsyncValidators(options.asyncValidators) !== null });
  }

  /** Si ya hay un control con ese nombre, se conserva el que estaba. */
  addControl(name: string, control: AbstractControl, options: { emitEvent?: boolean } = {}): void {
    // Asignarlo no crea un control: cambia el objeto.
    if (name === '__proto__') throw new Error('Un formulario no se puede llamar "__proto__", ni un campo.');
    const controls = this.controls as Record<string, AbstractControl>;
    if (!Object.hasOwn(controls, name)) {
      controls[name] = control;
      control.setParent(this);
    }
    this.updateValueAndValidity({ emitEvent: options.emitEvent });
  }

  removeControl(name: string, options: { emitEvent?: boolean } = {}): void {
    delete (this.controls as Record<string, AbstractControl>)[name];
    this.updateValueAndValidity({ emitEvent: options.emitEvent });
  }

  /** ¿Existe y está habilitado? */
  contains(name: string): boolean {
    return !!this._find(name)?.enabled;
  }

  /** Exige un valor para cada control, y ninguno de más. Para un subconjunto usa `patchValue`. */
  setValue(value: Record<string, any>, options: UpdateOptions = {}): void {
    for (const name of Object.keys(this.controls)) {
      if (value[name] === undefined) throw new Error(`Falta el valor del control "${name}".`);
    }
    for (const name of Object.keys(value)) {
      const control = this._find(name);
      if (!control) throw new Error(`No existe el control "${name}".`);
      control.setValue(value[name], { onlySelf: true, emitEvent: options.emitEvent });
    }
    this.updateValueAndValidity(options);
  }

  patchValue(value: Record<string, any> | null | undefined, options: UpdateOptions = {}): void {
    if (value == null) return;
    for (const name of Object.keys(value)) {
      this._find(name)?.patchValue(value[name], { onlySelf: true, emitEvent: options.emitEvent });
    }
    this.updateValueAndValidity(options);
  }

  reset(value: Record<string, any> | null = {}, options: UpdateOptions = {}): void {
    for (const [name, control] of Object.entries(this.controls)) {
      control.reset(value && Object.hasOwn(value, name) ? value[name] : null, { onlySelf: true, emitEvent: options.emitEvent });
    }
    this._updatePristine(options, this);
    this._updateTouched(options, this);
    this.updateValueAndValidity(options);
  }

  /** Todos los valores, incluidos los de los controles deshabilitados. */
  getRawValue(): any {
    const value: Record<string, any> = {};
    for (const name of Object.keys(this.controls)) value[name] = this.controls[name].getRawValue();
    return value;
  }

  protected _children(): AbstractControl[] {
    return Object.values(this.controls);
  }

  protected _find(name: string): AbstractControl | null {
    return Object.prototype.hasOwnProperty.call(this.controls, name) ? this.controls[name] : null;
  }

  protected _updateValue(): void {
    // Se ejecuta con cada tecla en todos los ancestros: bucle simple, sin arrays intermedios.
    const value: Record<string, any> = {};
    for (const name of Object.keys(this.controls)) {
      const control = this.controls[name];
      if (control.enabled || this.disabled) value[name] = control.value;
    }
    this.value = value;
  }

  _allControlsDisabled(): boolean {
    let isEmpty = true;
    for (const name in this.controls) {
      if (this.controls[name].enabled) return false;
      isEmpty = false;
    }
    return !isEmpty || this.disabled;
  }
}

/** Crea un `FormGroup` a partir de `{ campo: [valorInicial, opciones] }`. */
export class FormBuilder {
  group(config: Record<string, [any, ControlOptions?] | AbstractControl>): FormGroup {
    // Sin prototipo: un campo se puede llamar `constructor` o `toString`.
    const controls: Record<string, AbstractControl> = Object.create(null);
    for (const [name, entry] of Object.entries(config)) {
      controls[name] = entry instanceof AbstractControl ? entry : new FormControl(entry[0], entry[1]);
    }
    return new FormGroup(controls);
  }
}
