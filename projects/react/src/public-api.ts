/**
 * Componentes de React en las pantallas de UXDriven. Cada uno es una pieza (docs/piezas.md) con su propia raíz de React.
 * Guía: docs/react.md
 */
import type { Piece } from '@uxdriven/engine/authoring';
import { Component, createElement } from 'react';
import { createRoot } from 'react-dom/client';

/** El global que publica el script del framework: este paquete no lo importa. */
declare const UXDriven: { piece(name: string, make: Piece): void };

/** Un componente de React, función o clase. Sin los tipos de React, que quizá no estén instalados. */
export type ReactComponent<P> = ((props: P, ...rest: any[]) => any) | (new (props: P, ...rest: any[]) => any);

export interface ReactPieceTools<P = Record<string, any>> {
  /** Lo que se puso en `data-props="${{ … }}"`; vacío si no se puso. Una fecha llega como texto. */
  props: { [K in keyof P]: any } & Record<string, any>;
  /** Todos sus `data-*`, como texto. */
  options: Record<string, string>;
  /** Ejecuta la acción de su `@change`, que recibe esto en `value`. Solo pasa el primer argumento. */
  send: (value?: unknown) => void;
}

/**
 * No es una respuesta posible: hace que TypeScript lea `mode: 'single'` como ese texto, y no como uno cualquiera, que
 * un componente rechazaría. Ocurre porque `P` se deduce en la misma llamada.
 */
declare const never: unique symbol;
type Literal = '\0' | 0 | [] | Literal[] | { [name: string]: Literal };
interface Exact {
  [name: string]: Literal;
  [never]: never;
}

/**
 * Un error al pintar no quita lo demás: llega a la app como el de cualquier pieza. Vale para React 18, que no tiene
 * `onUncaughtError`, y para los siguientes.
 */
class Guard extends Component<{ fail: (error: unknown) => void; children?: unknown }, { failed?: boolean }> {
  override state: { failed?: boolean } = {};
  static getDerivedStateFromError = () => ({ failed: true });
  componentDidCatch(error: unknown): void {
    this.props.fail(error);
  }
  render(): unknown {
    return this.state.failed ? null : this.props.children;
  }
}

/**
 * Registra un componente de React como pieza: `<div data-piece="calendar" data-props="${{ month }}" @change="chooseDay">`.
 * `toProps` decide sus props; sin ella, son las de `data-props` y `onChange`, que ejecuta `@change`.
 *
 *     reactPiece('calendar', DayPicker, ({ props, send }) => ({ ...props, mode: 'single', onSelect: send }));
 */
export function reactPiece<P extends object>(
  name: string,
  component: ReactComponent<P>,
  toProps: (tools: ReactPieceTools<P>) => P | Exact = ({ props, send }) => ({ ...props, onChange: send }),
): void {
  UXDriven.piece(name, (element, { options, send, fail }) => {
    // Aparte de lo que ponga la plantilla, y sin contar en el diseño de la página.
    const box = document.createElement('div');
    box.style.display = 'contents';
    element.append(box);
    const root = createRoot(box);
    let attempt = 0;
    const onFail = (error: unknown) => {
      attempt++; // el siguiente cambio empieza de nuevo
      fail(error);
    };
    const update = (next: typeof options) => {
      // Puede venir de un servidor, y sería HTML sin sanear: solo lo pone `toProps`.
      const { dangerouslySetInnerHTML, ...given } = (next.props ?? {}) as Record<string, any>;
      const props = toProps({ props: given as ReactPieceTools<P>['props'], options: next, send });
      root.render(createElement(Guard, { key: attempt, fail: onFail }, createElement(component, props)));
    };
    update(options);
    // Quitarla puede ser lo que hizo el propio componente: React no deja desmontar mientras pinta.
    return { update, destroy: () => queueMicrotask(() => root.unmount()) };
  });
}
