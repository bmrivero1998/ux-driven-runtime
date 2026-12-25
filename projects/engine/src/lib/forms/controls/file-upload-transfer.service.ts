import { HttpClient, HttpErrorResponse, HttpEvent, HttpEventType, inject } from '@ux-driven-viewer/core';
import { Observable, combineLatest, distinctUntilChanged, map, startWith, catchError, defer, of, switchMap, throwError } from 'rxjs';
import { DYNAMIC_CONFIG } from '../../config/dynamic-config.token';
import { customUploader } from '../../extensions/registry';
import { FileUploadConfig, FileUploader, UploadValues } from '../../models/form-field-mapping.model';
import { text } from '../../i18n/i18n';
import { valueAt } from '../../util/value-at';
import { resolveTrustedUrl } from './trusted-url';

/** Estado de una subida en curso. */
export interface UploadState {
  status: 'uploading' | 'done';
  /** Avance de 0 a 100, sumando todos los archivos. */
  progress: number;
  /** Solo con `done`: la respuesta del servidor (JSON ya interpretado, o texto). Un arreglo si hay varios archivos. */
  result?: unknown;
}

/** La subida no se pudo hacer. `message` está listo para mostrarse al usuario; si es una función, sigue al idioma actual. */
export class FileUploadError extends Error {
  constructor(message: string | (() => string)) {
    super(typeof message === 'string' ? message : undefined);
    this.name = 'FileUploadError';
    if (typeof message === 'function') Object.defineProperty(this, 'message', { get: message });
  }
}

/**
 * Sube archivos a la `uploadUrl` configurada en un campo, con avance.
 *
 * Una petición por archivo, en paralelo. Cancelar la suscripción las aborta.
 * Nada depende de un backend concreto: el cuerpo, las cabeceras y cómo leer la
 * respuesta se configuran, y `upload` sustituye a la petición entera.
 */
export class FileUploadTransferService {
  private readonly http = inject(HttpClient);
  private readonly config = inject(DYNAMIC_CONFIG, { optional: true });

  /**
   * Convierte la `uploadUrl` del JSON en la URL real, o lanza `FileUploadError`
   * si el origen no está permitido (ver `resolveTrustedUrl`).
   */
  public resolveUrl(url: string, extraOrigins: string[] = []): string {
    try {
      return resolveTrustedUrl(url, this.config, extraOrigins, 'subida');
    } catch {
      throw new FileUploadError(() => text(url?.trim() ? 'file.untrustedUrl' : 'file.noUrl'));
    }
  }

  /**
   * Sube los archivos. Emite el avance y, al terminar, un último estado
   * `done` con la respuesta. Falla con `FileUploadError`.
   */
  public upload(files: File[], config: FileUploadConfig, extraOrigins: string[] = []): Observable<UploadState> {
    let send: (file: File) => Observable<FileProgress>;
    try {
      send = config.upload ? this.customUpload(config.upload) : this.request(config, extraOrigins);
    } catch (error) {
      return throwError(() => error);
    }

    const transfers = files.map((file) =>
      send(file).pipe(
        startWith<FileProgress>({ loaded: 0, total: file.size, done: false }),
        catchError((error) => throwError(() => this.toUploadError(error, file, config.errorPath))),
      ),
    );

    return combineLatest(transfers).pipe(
      map((states): UploadState => {
        const done = states.every((state) => state.done);
        const total = states.reduce((sum, state) => sum + state.total, 0);
        const loaded = states.reduce((sum, state) => sum + state.loaded, 0);
        const progress = done ? 100 : total > 0 ? Math.min(99, Math.floor((loaded / total) * 100)) : 0;

        if (!done) return { status: 'uploading', progress };

        const results = states.map((state) => state.result ?? null);
        return { status: 'done', progress: 100, result: files.length > 1 || config.multiple ? results : results[0] };
      }),
      distinctUntilChanged((a, b) => a.status === b.status && a.progress === b.progress),
    );
  }

  /** Una petición por archivo a `uploadUrl`. */
  private request(config: FileUploadConfig, extraOrigins: string[]): (file: File) => Observable<FileProgress> {
    const url = this.resolveUrl(config.uploadUrl ?? '', extraOrigins);
    const method = config.method === 'PUT' || config.method === 'PATCH' ? config.method : 'POST';

    return (file) =>
      combineLatest([valuesFor(config.headers, file), valuesFor(config.data, file)]).pipe(
        switchMap(([headers, data]) => {
          let body: File | FormData = file;
          if (config.bodyType !== 'binary') {
            body = new FormData();
            // Antes que el archivo: hay servidores que leen el cuerpo en orden (S3, por ejemplo).
            for (const [name, value] of Object.entries(data)) body.append(name, value);
            body.append(config.fieldName || 'file', file, file.name);
          }
          return this.http.request(method, url, { body, headers, observe: 'events', reportProgress: true, responseType: 'text' });
        }),
        map((event) => this.toProgress(event, file, config.resultPath)),
      );
  }

  /** La función de la página, con la misma forma que una petición: avisa del avance y se puede cancelar. */
  private customUpload(upload: string | FileUploader): (file: File) => Observable<FileProgress> {
    const run = typeof upload === 'function' ? upload : customUploader(upload);
    if (!run) throw new FileUploadError(`La subida "${upload}" no está registrada con UXDriven.uploader.`);

    return (file) =>
      new Observable((observer) => {
        const controller = new AbortController();
        const onProgress = (percent: number) =>
          observer.next({ loaded: (Math.min(Math.max(Number(percent) || 0, 0), 100) / 100) * file.size, total: file.size, done: false });
        Promise.resolve()
          .then(() => run(file, { onProgress, signal: controller.signal }))
          .then(
            (result) => {
              observer.next({ loaded: file.size, total: file.size, done: true, result });
              observer.complete();
            },
            (error) => observer.error(error),
          );
        return () => controller.abort();
      });
  }

  private toProgress(event: HttpEvent<string>, file: File, resultPath: string | undefined): FileProgress {
    if (event.type === HttpEventType.UploadProgress) {
      return { loaded: event.loaded, total: event.total ?? file.size, done: false };
    }
    if (event.type === HttpEventType.Response) {
      const response = this.parseBody(event.body);
      const result = resultPath ? valueAt(response, resultPath) : response;
      if (resultPath && result === undefined) {
        throw new FileUploadError(() => text('file.noPath', { name: file.name, path: resultPath }));
      }
      return { loaded: file.size, total: file.size, done: true, result };
    }
    return { loaded: 0, total: file.size, done: false };
  }

  private toUploadError(error: unknown, file: File, errorPath: string | undefined): FileUploadError {
    if (error instanceof FileUploadError) return error;

    const localized = (key: 'offline' | 'rejectedSize' | 'rejectedType' | 'forbidden' | 'failedStatus' | 'failed', status?: number) =>
      new FileUploadError(() => text(`file.${key}`, { name: file.name, status }));

    if (error instanceof HttpErrorResponse) {
      const reason = errorPath && typeof error.error === 'string' ? valueAt(this.parseBody(error.error), errorPath) : undefined;
      if (typeof reason === 'string' && reason) return new FileUploadError(reason);
      if (error.status === 0) return localized('offline');
      if (error.status === 413) return localized('rejectedSize');
      if (error.status === 415) return localized('rejectedType');
      if (error.status === 401 || error.status === 403) return localized('forbidden');
      return localized('failedStatus', error.status);
    }
    // El motivo que da la función de la página. Los que lanza el navegador (`fetch` sin red) no son para el usuario.
    if (error instanceof Error && !(error instanceof TypeError || error instanceof DOMException) && error.message) return new FileUploadError(error.message);
    return localized('failed');
  }

  /** JSON si lo es, texto si no, `null` si la respuesta viene vacía. */
  private parseBody(body: string | null | undefined): unknown {
    if (body === null || body === undefined || body === '') return null;
    try {
      return JSON.parse(body);
    } catch {
      return body;
    }
  }
}

interface FileProgress {
  loaded: number;
  total: number;
  done: boolean;
  result?: unknown;
}

/** Cabeceras o datos extra, que pueden ser fijos o calcularse para cada archivo. Los que no tienen valor no se envían. */
function valuesFor(values: UploadValues | undefined, file: File): Observable<Record<string, string>> {
  const toText = (record: Record<string, unknown> | undefined) =>
    Object.fromEntries(Object.entries(record ?? {}).flatMap(([name, value]) => (value === undefined || value === null ? [] : [[name, String(value)]])));
  return typeof values === 'function' ? defer(async () => toText(await values(file))) : of(toText(values));
}
