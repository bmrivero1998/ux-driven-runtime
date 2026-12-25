/** Lo que publica el global `UXDriven`. Sus tipos salen de aquí: ver `types.ts`. */
export * from '@uxdriven/engine/authoring';
export { createApp } from './lib/app/create-app';
export type { App, AppConfig } from './lib/app/create-app';
export type { GuardContext, GuardedRoute, RouteTarget, ScreenSource, ServerRoute } from './lib/app/access';
export { confirm, modal } from './lib/dialogs/dialogs';
export type { ConfirmOptions, ModalSource } from './lib/dialogs/dialogs';
export { toast } from './lib/dialogs/toast';
export type { ToastOptions } from './lib/dialogs/toast';
