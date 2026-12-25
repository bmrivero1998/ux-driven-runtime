import { ComponentFactory, ComponentRef } from '@uxdriven/core';
import { Observable, Subject, Subscription } from 'rxjs';
import { DynamicContentService } from '../content/dynamic-content.service';
import { ApiDrivenContent, Observer, expandComponents, languageVersion } from '@uxdriven/engine';
import { rememberControl } from '../screen/keep-focus';
import { ModalAction, ModalFrameComponent } from './modal-frame.component';

export class ModalService {
  private modalResult$ = new Subject<any>();
  
  // ARREGLO 1: Guardamos la referencia del componente vivo para poder matarlo después
  private activeComponentRef: ComponentRef<ModalFrameComponent> | null = null;
  // Suscripciones a los EventEmitters del componente activo (close/triggerAction).
  // Sin esto, cada `open()` deja una suscripción viva sobre la instancia
  // anterior — no se dispara en producción porque su DOM ya está desmontado,
  // pero es una fuga de memoria real y, si algo (test o no) reutiliza la
  // instancia, provoca que el mismo evento se procese más de una vez.
  private activeComponentSubscriptions = new Subscription();

  /** Lo que tenía el foco al abrir: lo recupera al cerrar. */
  private opener: () => HTMLElement | null = () => null;

  /** ¿La pantalla que abre el modal tiene una acción con ese nombre? */
  isOwnAction: (action: string) => boolean = () => false;

  static readonly deps = [ComponentFactory, DynamicContentService];

  constructor(
    private components: ComponentFactory,
    private dcs: DynamicContentService
  ) {}

 /**
   * Ahora acepta 'contentSource' que puede ser:
   * 1. Un string (ID/UUID) -> Va a la API.
   * 2. Un Array/Objeto (JSON en duro) -> Lo renderiza directo.
   */
  public open(contentSource: string | any[] | any, branch?: string, initialData?: any, onAction?: ModalAction): Observable<any> {
    
    // 1. Limpieza preventiva
    if (this.activeComponentRef) {
        this.close(null);
    }

    // Función auxiliar para renderizar (evita repetir código)
    const render = (config: ApiDrivenContent[]) => {
       if (config && config.length > 0) {
         const content = expandComponents(config[0]);
         content.formInitialData = { ...content.formInitialData, ...initialData };
         this.attachModalComponent(content, onAction);
         const language = new Observer(() => this.activeComponentRef?.instance.changeLanguage(expandComponents(config[0])));
         language.track(languageVersion);
         this.activeComponentSubscriptions.add(() => language.stop());
       } else {
         console.warn('ModalService: Configuración vacía o inválida.');
       }
    };

    // 2. Lógica de decisión
    if (typeof contentSource === 'string') {
        // ES UN ID: Vamos a buscarlo a la API
        this.dcs.getContent(contentSource).subscribe((response: any) => {
            let config: ApiDrivenContent[] = [];
            try {
                // Parche para JSON stringificado
                if (response?.content && typeof response.content === 'string') {
                    config = JSON.parse(response.content);
                } else if (Array.isArray(response)) {
                    config = response;
                }
            } catch (e) { console.error('Error parseando modal:', e); }
            
            render(config);
        });
    } else {
        // ES UN JSON EN DURO (Array u Objeto)
        let config: ApiDrivenContent[] = [];
        if (Array.isArray(contentSource)) {
            config = contentSource;
        } else if (contentSource) {
            config = [contentSource]; // Si pasaron un solo objeto, lo envolvemos
        }
        
        // Renderizamos directo (podrías meter un setTimeout(0) si quieres asincronía visual)
        render(config);
    }

    return this.modalResult$.asObservable();
  }

  private attachModalComponent(contentConfig: ApiDrivenContent, onAction?: ModalAction) {
    const componentRef = this.components.create(ModalFrameComponent);
    const active = document.activeElement;
    this.opener = active instanceof HTMLElement ? rememberControl(active) : () => null;

    // Guardamos la referencia globalmente
    this.activeComponentRef = componentRef;

    componentRef.instance.contentConfig = contentConfig;
    componentRef.instance.onAction = onAction;
    componentRef.instance.isOwnAction = this.isOwnAction;

    this.activeComponentSubscriptions = new Subscription();

    // Suscripción al evento de cierre INTERNO del componente (la X o backdrop)
    this.activeComponentSubscriptions.add(
      componentRef.instance.close.subscribe((result: any) => {
        this.close(result); // Reutilizamos el método público
      })
    );

    this.activeComponentSubscriptions.add(
      componentRef.instance.triggerAction.subscribe((eventData: any) => {
        this.modalResult$.next(eventData);
      })
    );

    document.body.appendChild(componentRef.element);
    componentRef.detectChanges();
    componentRef.instance.focus();
  }

  /**
   * Cierra el modal, destruye el DOM y emite el resultado.
   * Ahora sí funciona si lo llamas desde fuera.
   */
  public close(result: any = null): void {
    // 1. Emitir resultado
    this.modalResult$.next(result);
    this.modalResult$ = new Subject<any>(); // Reset del subject

    // 2. DESTRUIR EL COMPONENTE VISUAL
    this.activeComponentSubscriptions.unsubscribe();
    if (this.activeComponentRef) {
        const active = document.activeElement;
        const hadFocus = !active || active === document.body || this.activeComponentRef.element.contains(active);
        this.activeComponentRef.destroy();
        this.activeComponentRef = null; // Limpiar referencia
        if (hadFocus) this.opener()?.focus({ preventScroll: true });
    }
  }
}