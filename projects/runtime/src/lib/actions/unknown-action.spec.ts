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

  it('las integradas y los enlaces no avisan', () => {
    for (const action of ['close', 'cancel_order', 'reset', 'next_step', 'previous_step']) press(action, ['sumar']);
    warnUnknownAction({ action: 'navigate', clickedElement: document.createElement('a') }, 'u', ['sumar']);
    expect(warnings).toEqual([]);
  });
});
