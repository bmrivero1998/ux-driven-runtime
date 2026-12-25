# @ux-driven-viewer/engine

Motor de UI dinámica (Backend-Driven UI), sin framework. Renderiza HTML y CSS descritos en un JSON y los sincroniza con un formulario reactivo: validadores, máscaras, visibilidad condicional, estado de botones y acciones.

Es la librería que usa por dentro el custom element [`<ux-driven-viewer>`](../../README.md). Úsala directamente solo si quieres controlar tú la carga de contenido; para lo demás, el custom element es más simple.

## Uso

```ts
import { ComponentFactory, Injector, ROOT_PROVIDERS } from '@ux-driven-viewer/core';
import { DYNAMIC_CONFIG, DynamicViewerComponent } from '@ux-driven-viewer/engine';

const injector = new Injector([
  ...ROOT_PROVIDERS,
  // Opcional
  { provide: DYNAMIC_CONFIG, useValue: { errorClassName: 'is-invalid', successClassName: 'is-valid' } },
]);

const section = /* un objeto del JSON, ver docs/schema.md */;
const viewer = injector.get(ComponentFactory).create(DynamicViewerComponent);

viewer.setInput('contentId', section.id_DocumentHTMLCSS);
viewer.setInput('htmlContentString', section.htmlComponent);
viewer.setInput('cssContentString', section.cssComponent);
viewer.setInput('formId', section.formId);
viewer.setInput('formMappings', section.formMappings);
viewer.setInput('buttonConfigs', section.buttonConfigs);
viewer.instance.formSubmitted.subscribe((event) => console.log(event));

document.body.appendChild(viewer.element);
viewer.detectChanges(); // después de cada tanda de setInput
// viewer.destroy() al terminar
```

## Agregar cabeceras a las peticiones

```ts
import { HTTP_INTERCEPTORS, HttpInterceptor } from '@ux-driven-viewer/core';

const auth: HttpInterceptor = (request, next) => {
  request.headers.set('Authorization', `Bearer ${token}`);
  return next(request);
};

// en los proveedores del Injector
{ provide: HTTP_INTERCEPTORS, useValue: [auth] }
```

Si usas `session` (ver `docs/session.md`), pon `sessionInterceptor`, de `@ux-driven-viewer/engine`: lleva la credencial y la renueva.

## Idioma

Los textos del motor están en español. En inglés:

```ts
import { i18n } from '@ux-driven-viewer/engine';
import ux from '@ux-driven-viewer/engine/en';

await i18n.configure({ locale: 'en', messages: { en: { ux } } });
```

Otro idioma, o cambiar un texto: ver [Idiomas](../../docs/i18n.md).

## Documentación

- [Formato del JSON](../../docs/schema.md)
- [Validadores y controles](../../docs/validators.md)
- [Lógica condicional](../../docs/conditional-logic.md)
- [Estilos](../../docs/styling.md)
- [Seguridad](../../docs/security.md)

## Licencia

MIT
