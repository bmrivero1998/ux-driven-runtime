import { Alert, Avatar, Button, Dialog, Menu, Switch, Tabs, Tag } from '@uxdriven/ui';
import { CheckIcon, EllipsisIcon, PencilIcon, PrinterIcon, XIcon } from '@uxdriven/ui/icons';
import { lookActions, topBar } from './look.js';

const { html } = UXDriven;

const STATES = {
  nuevo: { name: 'Nuevo', color: 'info' },
  preparando: { name: 'En preparación', color: 'warning' },
  enviado: { name: 'Enviado', color: 'primary' },
  entregado: { name: 'Entregado', color: 'success' },
  cancelado: { name: 'Cancelado', color: 'neutral' },
};

export const id = 'pedidos';
export const title = 'Pedidos';
export const data = {
  tab: 'abiertos',
  editing: null,
  notice: '',
  orders: [
    { id: 1048, customer: 'Lucía Peña', items: 'Café de Oaxaca, 2 bolsas', state: 'nuevo', total: 445, address: 'Av. México 32, Coyoacán', note: '' },
    { id: 1047, customer: 'Mateo Ruiz', items: 'Café de Chiapas, 1 bolsa', state: 'preparando', total: 210, address: 'Durango 180, Roma Norte', note: 'Molienda para prensa francesa.' },
    { id: 1045, customer: 'Ximena Ortiz', items: 'Suscripción mensual', state: 'preparando', total: 390, address: 'Madero 14, Querétaro', note: '' },
    { id: 1042, customer: 'Bruno Salas', items: 'Prensa francesa', state: 'enviado', total: 620, address: 'Hidalgo 7, Puebla', note: '' },
    { id: 1039, customer: 'Abril Campos', items: 'Filtros de papel, 3 cajas', state: 'entregado', total: 255, address: 'Reforma 90, Toluca', note: '' },
    { id: 1031, customer: 'Iker Lozano', items: 'Café de Veracruz, 1 bolsa', state: 'cancelado', total: 195, address: 'Juárez 55, Xalapa', note: '' },
  ],
};

const list = (orders, empty) => ({
  type: 'table',
  locale: 'es-MX',
  empty,
  rows: orders,
  columns: [
    { label: 'Pedido', cell: ({ id }) => html`<strong class="number">${id}</strong>` },
    { label: 'Cliente', cell: ({ customer, items }) => html`<div class="person">${Avatar({ name: customer, size: 'small' })}<div>${customer}<small>${items}</small></div></div>` },
    { label: 'Estado', cell: ({ state }) => Tag({ text: STATES[state].name, color: STATES[state].color }) },
    { label: 'Total', key: 'total', format: 'money', currency: 'MXN' },
    {
      label: '',
      align: 'right',
      cell: ({ id, state }) => Menu({
        icon: EllipsisIcon, label: `Acciones del pedido ${id}`, variant: 'ghost', size: 'small', align: 'end',
        items: [
          { text: 'Editar', icon: PencilIcon, action: 'edit', params: { id } },
          { text: 'Marcar como entregado', icon: CheckIcon, action: 'move', params: { id, to: 'entregado' }, disabled: state === 'entregado' },
          { text: 'Imprimir la etiqueta', icon: PrinterIcon, action: 'print', params: { id } },
          { divider: true },
          { text: 'Cancelar el pedido', icon: XIcon, danger: true, action: 'move', params: { id, to: 'cancelado' }, disabled: state === 'cancelado' },
        ],
      }),
    },
  ],
});

export const components = ({ orders, tab, editing, notice }) => {
  const isIn = (...states) => orders.filter(({ state }) => states.includes(state));
  const open = isIn('nuevo', 'preparando', 'enviado');
  const order = orders.find(({ id }) => id === editing);
  return [
    topBar('/pedidos'),
    { type: 'container', direction: 'row', class: 'heading', children: [
      { type: 'text', as: 'h1', text: 'Pedidos' },
      Button({ text: 'Imprimir etiquetas', icon: PrinterIcon, variant: 'outline', color: 'neutral', action: 'print' }),
    ] },
    notice && Alert({ kind: 'success', text: notice, closable: true, action: 'hideNotice' }),
    Tabs({ label: 'Pedidos', value: tab, action: 'show', items: [
      { id: 'abiertos', title: 'Abiertos', badge: open.length, children: [list(open, 'No queda ninguno por entregar.')] },
      { id: 'entregados', title: 'Entregados', badge: isIn('entregado').length, children: [list(isIn('entregado'), 'Aún no se entrega ninguno.')] },
      { id: 'cancelados', title: 'Cancelados', badge: isIn('cancelado').length, children: [list(isIn('cancelado'), 'Ninguno, por suerte.')] },
    ] }),
    Dialog({
      open: !!order,
      title: `Pedido ${editing ?? ''}`,
      closeAction: 'stopEditing',
      children: order && [
        html`<div class="person">${Avatar({ name: order.customer })}<div>${order.customer}<small>${order.items}</small></div></div>`,
        { type: 'select', name: 'state', label: 'Estado', value: order.state, options: Object.entries(STATES).map(([value, { name }]) => ({ value, label: name })) },
        { type: 'input', name: 'address', label: 'Dirección', value: order.address, required: true },
        { type: 'input', name: 'note', label: 'Nota', value: order.note, multiline: true, rows: 3, help: 'La ve quien prepara el pedido.' },
        Switch({ name: 'notify', label: 'Avisar al cliente del cambio', value: true }),
      ],
      footer: [Button({ text: 'Cancelar', variant: 'ghost', color: 'neutral', action: 'stopEditing' }), Button({ text: 'Guardar' })],
    }),
  ];
};

const change = (data, id, changes) => Object.assign(data.orders.find((order) => order.id === Number(id)), changes);

export const actions = {
  ...lookActions,
  show({ data, value }) { data.tab = value; },
  edit({ data, params }) { data.editing = Number(params.id); },
  stopEditing({ data }) { data.editing = null; },
  hideNotice({ data }) { data.notice = ''; },
  print() { window.print(); },
  move({ data, params: { id, to } }) {
    change(data, id, { state: to });
    data.notice = `El pedido ${id} ahora está ${STATES[to].name.toLowerCase()}.`;
  },
  async submit({ data, values: { state, address, note } }) {
    await new Promise((resolve) => setTimeout(resolve, 500));
    const id = data.editing;
    change(data, id, { state, address, note });
    data.editing = null;
    data.notice = `El pedido ${id} quedó guardado.`;
  },
};
