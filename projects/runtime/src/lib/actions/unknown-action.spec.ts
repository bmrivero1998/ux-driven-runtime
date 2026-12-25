import { warnUnknownAction } from './unknown-action';

describe('warnUnknownAction', () => {
  let warnings: string[];
  beforeEach(() => {
    warnings = [];
    spyOn(console, 'warn').and.callFake((message: string) => void warnings.push(message));
  });
  const press = (action: string, names: string[], screen = 'u') => {
    const clickedElement = document.createElement('button');
    clickedElement.dataset['dynamicAction'] = action;
    warnUnknownAction({ action, clickedElement }, screen, names);
  };

  it('dice cuáles hay y la más parecida, una sola vez', () => {
    press('gaurdar', ['load', 'guardar', 'borrar']);
    press('gaurdar', ['load', 'guardar', 'borrar']);
    expect(warnings.length).toBe(1);
    expect(warnings[0]).toContain('"u" no tiene la acción de @click="gaurdar". ¿Quisiste decir "guardar"? En "actions" hay: load, guardar, borrar.');
    press('Sumar', ['sumar']);
    expect(warnings[1]).toContain('"sumar"?');
    press('imprimir', ['sumar']);
    expect(warnings[2]).not.toContain('Quisiste');
    press('imprimir', [], 'v');
    expect(warnings[3]).toContain('No exporta "actions"');
  });

  it('dice el evento, y avisa de una casi igual aunque su nombre tenga una palabra integrada', () => {
    const clickedElement = document.createElement('input');
    clickedElement.dataset['dynamicInput'] = 'buscra';
    warnUnknownAction({ action: 'buscra', clickedElement, originalEvent: new Event('input') }, 'e', ['buscar']);
    expect(warnings[0]).toContain('@input="buscra". ¿Quisiste decir "buscar"?');
    press('cancelOrdr', ['cancelOrder'], 'e');
    press('submitOrdr', ['submitOrder'], 'e');
    expect(warnings.slice(1)).toEqual([jasmine.stringContaining('"cancelOrder"?'), jasmine.stringContaining('"submitOrder"?')]);
    press('submit_form', ['load'], 'e');
    expect(warnings[3]).toContain('no tiene la acción "submit"');
  });

  it('las integradas y los enlaces no avisan', () => {
    for (const action of ['close', 'cancel_order', 'reset', 'next_step', 'previous_step']) press(action, ['sumar']);
    warnUnknownAction({ action: 'navigate', clickedElement: document.createElement('a') }, 'u', ['sumar']);
    expect(warnings).toEqual([]);
  });
});
