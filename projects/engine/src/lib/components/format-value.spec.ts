import { TableColumn } from '../models/component.model';
import { valueAt } from '../util/value-at';
import { formatterFor } from './format-value';

describe('formatterFor', () => {
  const format = (options: Partial<TableColumn>, value: unknown, locale = 'es-MX') => formatterFor({ label: '', ...options }, locale)(value);

  it('números y dinero, en el idioma indicado', () => {
    expect(format({ format: 'number' }, 1234.5)).toBe('1,234.5');
    expect(format({ format: 'number' }, 1234.5, 'de-DE')).toBe('1.234,5');
    expect(format({ format: 'money', currency: 'MXN' }, '99')).toBe('$99.00');
    expect(format({ format: 'money' }, 99)).toBe('99.00');
  });

  it('una fecha sin hora es ese día en cualquier zona horaria', () => {
    expect(format({ format: 'date' }, '2026-05-01')).toBe('1 may 2026');
    expect(format({ format: 'datetime' }, new Date(2026, 4, 1, 15, 30).toISOString())).toMatch(/1 may 2026.*(3:30|15:30)/);
  });

  it('lo que no se puede interpretar se muestra tal cual', () => {
    for (const name of ['number', 'money', 'date', 'datetime'] as const) {
      expect([null, undefined, '', 'pronto'].map((value) => format({ format: name }, value))).toEqual(['', '', '', 'pronto']);
    }
    expect(format({ format: 'money', currency: 'pesos' }, 5)).toBe('5');
    expect(format({}, false)).toBe('false');
  });
});

describe('valueAt', () => {
  it('sigue la ruta solo por propiedades propias', () => {
    const source = { a: { b: [{ c: 1 }] }, 'x.y': 2, vacio: null };
    expect(['a.b.0.c', 'x.y', 'vacio', 'a.no.c', 'constructor.name', 'a.b.length'].map((path) => valueAt(source, path))).toEqual([1, 2, null, undefined, undefined, 1]);
    expect(valueAt('texto', 'length')).toBeUndefined();
  });
});
