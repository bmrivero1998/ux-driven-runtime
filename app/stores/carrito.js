/**
 * Un store: datos que usan varias pantallas y las funciones que los cambian.
 * Al cambiar, se actualiza todo lo que lo use, también el menú.
 */
export const carrito = UXDriven.store(
  {
    items: [],

    get total() {
      return this.items.reduce((suma, item) => suma + item.cantidad, 0);
    },
    get importe() {
      return this.items.reduce((suma, item) => suma + item.precio * item.cantidad, 0);
    },

    agregar({ id, nombre, precio }) {
      const item = this.items.find((otro) => otro.id === id);
      if (item) item.cantidad++;
      else this.items.push({ id, nombre, precio, cantidad: 1 });
    },
    quitar(id) {
      this.items = this.items.filter((item) => item.id !== id);
    },
    vaciar() {
      this.items = [];
    },
  },
  { save: 'carrito' }, // sigue ahí al recargar la página
);
