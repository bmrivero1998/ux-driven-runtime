import { InjectionToken } from '../di/injector';

/** El `document` de la página. `ROOT_PROVIDERS` lo provee. */
export const DOCUMENT = new InjectionToken<Document>('DOCUMENT');
