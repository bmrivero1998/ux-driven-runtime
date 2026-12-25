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

const parar = UXDriven.watch(() => tienda.total, (total, anterior) => total.toFixed() + anterior.toFixed());
parar();
tienda.quitar('1');
// @ts-expect-error falta el id
tienda.quitar();
// @ts-expect-error se llama `save`
UXDriven.store({}, { guardar: 'x' });
