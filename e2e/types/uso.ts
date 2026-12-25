import type { ActionContext, AppConfig, Fields, ScreenModule, UXDrivenViewerElement } from '@uxdriven/runtime';
import { createContext, mockDialogs, mockHttp, renderScreen, reset, waitFor } from '@uxdriven/runtime/testing';
import { store } from '@uxdriven/runtime';
import * as pantalla from './pantalla.js';

interface Producto { id: string; nombre: string }

export const listar = (): Promise<Producto[]> => UXDriven.http.get('/productos');
export const fields: Fields = { nombre: { label: 'Nombre' } };
export const config: AppConfig = { routes: { '/': pantalla } };
export const modulo: ScreenModule = pantalla;
// @ts-expect-error el paquete publica el global, no exporta valores
export const otroStore = store({});
const inicial = { total: 0 };
export const cobrar = async ({ data, viewer }: ActionContext<typeof inicial>): Promise<void> => {
  data.total += 1;
  viewer.refresh();
  // @ts-expect-error es un número
  data.total = 'x';
};

export const conErrores: AppConfig = { routes: {}, onError: (error, { action, go }) => (action === 'pagar' ? go('/ayuda') : console.error(error)) };
export const sinErrores: AppConfig = { routes: {}, onError: false };
// @ts-expect-error solo `false` lo desactiva
export const mal: AppConfig = { routes: {}, onError: true };

UXDriven.piece('mapa', (element, { options, send, signal }) => {
  element.addEventListener('click', () => send({ zoom: options.zoom.trim() }), { signal });
  return () => element.remove();
});
UXDriven.piece('video', async (element) => element.append(''));
export const pieza: UXDriven.Piece = (_, { send }) => send();
UXDriven.piece('lista', (_, { options, fail }) => {
  if (!options.props.filas) fail(new Error('Sin filas'));
  return { update: (next) => next.props.filas.length, destroy() {} };
});
UXDriven.piece('lista', async () => ({ update: async (next) => void next.zoom.trim() }));
// @ts-expect-error las opciones son textos
UXDriven.piece('lista', () => ({ update: (next) => next.zoom.toFixed() }));
// @ts-expect-error las opciones son textos
UXDriven.piece('mapa', (_, { options }) => options.zoom.toFixed());

const viewer: UXDrivenViewerElement = document.createElement('ux-driven-viewer');
viewer.apiUrl = '/api/pantalla';
viewer.localSchema = [UXDriven.section('a')];
viewer.gridGap = 8;
viewer.addEventListener('errorOccurred', (event) => event.detail.trim());
viewer.addEventListener('errorOccurred', ({ code }) => code === 'form-invalid');
// @ts-expect-error no es un tipo de error
viewer.addEventListener('errorOccurred', ({ code }) => code === 'formulario');
// @ts-expect-error solo `errorOccurred` lo lleva
viewer.addEventListener('ready', ({ code }) => code);
viewer.addEventListener('contentUpdated', ({ detail }) => detail.changedIds.join());
viewer.addEventListener('click', (event) => event.clientX);
document.querySelector('ux-driven-viewer')?.updateSections([]).mode.trim();
// @ts-expect-error es un número
viewer.gridGap = 'ocho';
// @ts-expect-error es un texto
viewer.addEventListener('errorOccurred', (event) => event.detail.toFixed());

export const mensaje = (error: unknown): string => (error instanceof UXDriven.HttpError && error.status === 404 ? error.message : '');

export async function probar(): Promise<void> {
  const context = createContext({ data: pantalla.data, values: { correo: 'a@b.c' }, route: { params: { id: '1' } } });
  context.data.intentos.toFixed();
  context.visited.join();
  context.fieldErrors.correo?.at(0);
  context.fieldValues.correo?.at(0);
  context.resets.length.toFixed();
  await cobrar(createContext({ data: inicial }));
  const { requests } = mockHttp({ 'GET /productos': [], 'POST /productos': ({ body, params }) => [body, params['id']] });
  (await waitFor(() => requests[0])).url.pathname.trim();
  (await waitFor(() => requests.find(({ method }) => method === 'POST'))).body;
  mockDialogs({ confirm: true }).toasts[0]?.text.trim();
  const { element, errors } = await renderScreen(pantalla, { route: { params: { id: '1' } } });
  element.refresh();
  errors.join();
  reset();
  // @ts-expect-error no hay ese dato
  context.data.nada;
}
