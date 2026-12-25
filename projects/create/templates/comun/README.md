# Mi app

Hecha con [UXDriven](../../../../README.md). Requiere Node 20 o superior.

```bash
npm install
npm start          # http://localhost:4200, se recarga al guardar
npm test           # ejecuta los *.test.js
npm run build      # genera dist/app, lista para subir a cualquier servidor
npm run preview    # abre dist/app como en producción: http://localhost:4300
```

Empieza por `app/index.js`, donde están las rutas, y por `app/screens/`, donde está cada pantalla.

| Guía | |
|---|---|
| [Crear una app](../../../../docs/apps.md) | Rutas, pantallas, controladores y publicación. |
| [Componentes](../../../../docs/components.md) | Campos, botones, tablas y pasos sin escribir HTML. |
| [Llamar a tu API](../../../../docs/http.md) | Con cualquier backend. |
| [Probar tu app](../../../../docs/testing.md) | Acciones, stores y pantallas. |
| [Autocompletado y tipos](../../../../docs/types.md) | Que el editor complete `UXDriven`. |
| [Herramientas](../../../../docs/tools.md) | Puerto, proxy, carpeta de publicación y caché. |
