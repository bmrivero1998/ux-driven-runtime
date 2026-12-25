/** Lo que este paquete usa de React, para no pedir sus tipos. No se publica. */
declare module 'react' {
  export type ReactNode = unknown;
  export class Component<P, S = object> {
    constructor(props: P);
    props: Readonly<P>;
    state: S;
  }
  export function createElement(type: unknown, props?: object | null, ...children: ReactNode[]): ReactNode;
}
declare module 'react-dom/client' {
  export function createRoot(container: Element): { render(node: unknown): void; unmount(): void };
}
