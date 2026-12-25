import { Subject } from 'rxjs';

/** Salida de un componente. Es un `Subject` con `emit()`. */
export class EventEmitter<T> extends Subject<T> {
  emit(value?: T): void {
    this.next(value as T);
  }
}
