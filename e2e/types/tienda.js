export const tienda = UXDriven.store(
  {
    items: /** @type {{ id: string, precio: number }[]} */ ([]),
    /** @returns {number} */
    get total() { return this.items.reduce((suma, item) => suma + item.precio, 0); },
    /** @param {string} id */
    quitar(id) {
      this.items = this.items.filter((item) => item.id !== id);
      // @ts-expect-error no existe
      this.itms;
    },
  },
  { save: 'tienda' },
);

/** La sesión de otra API, que las plantillas y `validate` leen como un store. */
export const pagos = UXDriven.createHttp({ baseUrl: 'https://pagos.ejemplo.com', session: { login: '/entrar' } }).session;

const parar = UXDriven.watch(() => tienda.total, (total, anterior) => total.toFixed() + anterior.toFixed());
parar();
tienda.quitar('1');
// @ts-expect-error falta el id
tienda.quitar();
UXDriven.store({ paso: 1 }, { save: { key: 'asistente', storage: 'session' } }).paso.toFixed();
UXDriven.store({}, { save: { key: 'propio', storage: { get: () => null, set: (texto) => texto.trim(), remove: () => {} } } });
// @ts-expect-error no puede ser async
UXDriven.store({}, { save: { key: 'propio', storage: { get: async () => null, set: () => {}, remove: () => {} } } });
// @ts-expect-error falta `key`
UXDriven.store({}, { save: { storage: 'session' } });
// @ts-expect-error se llama `save`
UXDriven.store({}, { guardar: 'x' });
