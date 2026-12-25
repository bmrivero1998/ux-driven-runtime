import { DYNAMIC_CONFIG } from '@ux-driven-viewer/engine';
import { Injector, ROOT_PROVIDERS, createCustomElement } from '@ux-driven-viewer/core';
import { UXDrivenViewerWidgetComponent } from './lib/widget/ux-driven-viewer.component';

/** Punto de entrada del runtime: registra `<ux-driven-viewer>`. */
const TAG = 'ux-driven-viewer';

// La página puede cargar el script dos veces; registrar dos veces lanza un error.
if (!customElements.get(TAG)) {
  const injector = new Injector([
    ...ROOT_PROVIDERS,
    { provide: DYNAMIC_CONFIG, useValue: { errorClassName: 'is-invalid', successClassName: 'is-valid' } },
  ]);
  customElements.define(TAG, createCustomElement(UXDrivenViewerWidgetComponent, injector));
}
