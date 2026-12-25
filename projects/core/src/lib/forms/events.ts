import type { AbstractControl, FormControlStatus } from './controls';

/** Algo que cambió en un control. `source` es el control donde se originó. */
export abstract class ControlEvent {
  abstract readonly source: AbstractControl;
}

export class ValueChangeEvent extends ControlEvent {
  constructor(readonly value: any, readonly source: AbstractControl) {
    super();
  }
}

export class StatusChangeEvent extends ControlEvent {
  constructor(readonly status: FormControlStatus, readonly source: AbstractControl) {
    super();
  }
}

export class TouchedChangeEvent extends ControlEvent {
  constructor(readonly touched: boolean, readonly source: AbstractControl) {
    super();
  }
}

export class PristineChangeEvent extends ControlEvent {
  constructor(readonly pristine: boolean, readonly source: AbstractControl) {
    super();
  }
}
