import { Subject } from 'rxjs';

/** Salida de un componente. Es un `Subject` con `emit()`. */
export class EventEmitter<T> extends Subject<T> {
  /** Solo mientras se emite: de qué clase es el valor. El elemento lo añade a su evento, junto a `detail`. */
  code?: string;

  emit(value?: T): void {
    this.next(value as T);
  }

  emitWithCode(value: T, code: string | undefined): void {
    this.code = code;
    try {
      this.emit(value);
    } finally {
      this.code = undefined;
    }
  }
}
