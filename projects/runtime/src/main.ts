import { DYNAMIC_CONFIG, http, sessionInterceptor } from '@uxdriven/engine';
import * as authoring from '@uxdriven/engine/authoring';
import { DEFAULT_XSRF, HTTP_INTERCEPTORS, Injector, ROOT_PROVIDERS, createCustomElement } from '@uxdriven/core';
import { createApp } from './lib/app/create-app';
import { confirm, modal } from './lib/dialogs/dialogs';
import { toast } from './lib/dialogs/toast';
import { UXDrivenViewerWidgetComponent } from './lib/widget/ux-driven-viewer.component';

/** Punto de entrada del runtime: registra `<ux-driven-viewer>` y publica `UXDriven` (pantallas en JS, extensiones, apps, avisos y ventanas). */
const TAG = 'ux-driven-viewer';

Object.assign(globalThis, { UXDriven: { ...authoring, createApp, toast, confirm, modal } });

// La página puede cargar el script dos veces; registrar dos veces lanza un error.
if (!customElements.get(TAG)) {
  const injector = new Injector([
    ...ROOT_PROVIDERS,
    { provide: DYNAMIC_CONFIG, useValue: { errorClassName: 'is-invalid', successClassName: 'is-valid' } },
    { provide: HTTP_INTERCEPTORS, useValue: [sessionInterceptor] },
    { provide: DEFAULT_XSRF, useValue: () => http.config.csrf === undefined },
  ]);
  customElements.define(TAG, createCustomElement(UXDrivenViewerWidgetComponent, injector));
}
