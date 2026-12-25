import { TableColumn } from '../models/component.model';

const text = (value: unknown): string => (value === null || value === undefined ? '' : String(value));

/**
 * Cómo se escribe cada valor de una columna, con el formato del idioma
 * indicado (por defecto, el de la página). Lo que no se puede interpretar se
 * muestra tal cual: es preferible a una celda vacía o a un "NaN".
 */
export function formatterFor({ format, currency }: TableColumn, locale = pageLanguage()): (value: unknown) => string {
  try {
    if (format === 'number' || format === 'money') {
      const number = new Intl.NumberFormat(
        locale,
        format === 'number' ? {} : currency ? { style: 'currency', currency } : { minimumFractionDigits: 2, maximumFractionDigits: 2 },
      );
      return (value) => (text(value).trim() === '' || Number.isNaN(Number(value)) ? text(value) : number.format(Number(value)));
    }
    if (format === 'date' || format === 'datetime') {
      const options: Intl.DateTimeFormatOptions = { dateStyle: 'medium', ...(format === 'datetime' ? { timeStyle: 'short' } : {}) };
      const local = new Intl.DateTimeFormat(locale, options);
      // "2026-05-01" es un día, no un instante: en otra zona horaria se vería el anterior.
      const day = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });
      return (value) => {
        const date = new Date(value as string);
        if (text(value) === '' || Number.isNaN(date.getTime())) return text(value);
        return (/^\d{4}-\d\d-\d\d$/.test(text(value)) ? day : local).format(date);
      };
    }
  } catch {
    // Idioma o moneda que no existen.
  }
  return text;
}

const pageLanguage = (): string | undefined => (typeof document === 'undefined' ? undefined : document.documentElement.lang || undefined);
