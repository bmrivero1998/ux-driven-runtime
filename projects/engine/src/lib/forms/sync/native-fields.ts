import { FormControl, FormGroup } from '@uxdriven/core';
import { Subscription } from 'rxjs';
import { FormFieldMapping } from '../../models/form-field-mapping.model';
import { FormDomValueSyncService, changeEventOf, choicesOf, isChoiceGone } from './form-dom-value-sync.service';

/** Lo que un archivo de pantalla dice de su formulario. Sin esto (un JSON), solo cuentan los `formMappings`. */
export interface ScreenForm {
  /** Los nombres de `fields`, estén o no a la vista. */
  readonly declared: string[];
  /** Tiene una acción `submit`: la pantalla es un formulario aunque no haya `fields`. */
  readonly submits: boolean;
  /** Recibe los valores del formulario cada vez que cambian. */
  setValues(values: Record<string, unknown>): void;
}

interface NativeFieldsHost {
  container: HTMLElement;
  form: FormGroup;
  /** ¿Es de este formulario, y no de un `<form @submit>` que hay dentro? */
  owns(element: Element): boolean;
  valueSync: FormDomValueSyncService;
  /** El valor al que vuelve `reset`. */
  setInitial(name: string, value: unknown): void;
  watch(name: string, control: FormControl): Subscription;
  /** Lo que dijo `validate` del campo. */
  errorOf(name: string): string | undefined;
  /** Deja el campo a la vista: puede estar en otro paso. */
  reveal(element: HTMLElement): void;
}

type NativeControl = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

interface NativeField {
  control: FormControl;
  /** Todos los que llevan ese nombre, también los desactivados. */
  elements: NativeControl[];
  /** El valor que trae el HTML. */
  html: string;
  /** Las opciones de unos radios o de un `<select>`. */
  choices: string[];
  subscription: Subscription;
}

const CONTROLS = 'input, select, textarea';
const BUTTONS = ['submit', 'button', 'reset', 'image'];
const isCheckbox = (element: Element): element is HTMLInputElement => (element as HTMLInputElement).type === 'checkbox';
const isEnabled = (element: Element): boolean => !element.matches(':disabled');
const hasFocus = (element: Element): boolean => (element.getRootNode() as Document | ShadowRoot).activeElement === element;
const hasBadInput = (element: NativeControl): boolean => element.validity.badInput;

/** Dos valores de un campo. Los archivos se comparan por referencia. */
export const sameValue = (a: unknown, b: unknown): boolean =>
  Object.is(a, b) || (Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((item, i) => item === b[i]));

/**
 * Los campos escritos a mano en la plantilla de una pantalla: cada
 * `<input name="correo">` tiene su control en el formulario. Quien manda es el
 * navegador: su valor, su validación y sus mensajes.
 */
export class NativeFields {
  private readonly fields = new Map<string, NativeField>();
  private readonly listeners = new AbortController();
  /** Los que muestran un mensaje puesto aquí. No impide enviar: es de lo que se envió antes. */
  private readonly told = new Set<NativeControl>();
  /** El valor que traía cada uno en el HTML del pintado anterior. */
  private readonly written = new WeakMap<Element, string>();
  /** Los que ya son de `fields`. */
  private placed = new Set<Element>();
  /** Se está pulsando Enter en un campo que no es del formulario. */
  private isOutside = false;
  private readonly warned = new Set<string>();

  constructor(private readonly host: NativeFieldsHost) {
    const { container } = host;
    const options = { capture: true, signal: this.listeners.signal };
    // Al bajar por el árbol: el formulario ya tiene el valor cuando se entera el resto de la página.
    for (const type of ['input', 'change']) container.addEventListener(type, (event) => this.onInput(event), options);
    container.addEventListener('focusout', ({ target }) => this.fieldOf(target)?.control.markAsTouched(), options);
    // Enter en un buscador sin `name` no envía el formulario de al lado. El navegador lo envía al terminar `keypress`, pulsando su botón si lo tiene.
    container.addEventListener('keypress', (event) => {
      this.isOutside = event.key === 'Enter' && this.isLoose(event.target as HTMLInputElement);
      if (this.isOutside) setTimeout(() => (this.isOutside = false));
    }, options);
    // Lo siguiente que se pulse puede llegar antes que el `setTimeout`.
    container.addEventListener('keyup', () => (this.isOutside = false), options);
    const root = container.getRootNode();
    for (const type of ['click', 'submit']) {
      (root === document ? window : root).addEventListener(type, (event) => {
        if (!this.isOutside || !container.contains(event.target as Node)) return;
        event.preventDefault();
        event.stopImmediatePropagation();
      }, options);
    }
    // `<button type="reset">`: el navegador vacía los campos después de avisar.
    container.addEventListener('reset', ({ target }) => {
      if (host.owns(target as Element)) setTimeout(() => this.fields.forEach((field) => field.control.reset(this.read(field.elements))));
    }, options);
  }

  get size(): number {
    return this.fields.size;
  }

  has(name: string): boolean {
    return this.fields.has(name);
  }

  /** Para los formularios por pasos, que buscan sus campos así. */
  get mappings(): FormFieldMapping[] {
    return [...this.fields.keys()].map((controlName) => ({ controlName, domSelector: `[name="${controlName.replace(/["\\]/g, '\\$&')}"]` }));
  }

  /**
   * Deja en el formulario los campos que hay ahora en la página. Lo que escribió
   * el usuario se queda; en lo que no ha tocado se ve lo que diga el HTML.
   */
  scan(mappings: FormFieldMapping[], declared: string[], emitEvent: boolean): void {
    const { container, form } = this.host;
    const placed = new Set(mappings.map(({ controlName }) => controlName));
    const taken = (this.placed = new Set<Element>(mappings.flatMap(({ domSelector }) => {
      try {
        return [...container.querySelectorAll(domSelector)];
      } catch {
        return []; // el selector está mal escrito: ya se informó
      }
    })));
    const found = new Map<string, NativeControl[]>();
    for (const element of container.querySelectorAll<NativeControl>(CONTROLS)) {
      const { name } = element;
      if (!this.host.owns(element) || taken.has(element) || BUTTONS.includes(element.type) || name === '__proto__') continue;
      if (!name) this.follow([element], isCheckbox(element) || !hasFocus(element));
      else if (!placed.has(name)) found.get(name)?.push(element) ?? found.set(name, [element]);
      if (globalThis.UX_DEV !== false && declared.includes(name)) this.warnRepeated(name, placed.has(name));
    }

    let changed = false;
    for (const name of [...this.fields.keys()]) {
      if (found.has(name)) continue;
      this.release(name);
      changed = true;
    }
    for (const [name, elements] of found) {
      const field = this.fields.get(name) ?? this.create(name);
      this.update(name, field, elements, emitEvent);
      if (elements.some(isEnabled) === (form.controls[name] === field.control)) continue;
      changed = true;
      // Uno desactivado no se envía, pero recuerda si el usuario lo cambió.
      if (form.controls[name]) delete form.controls[name];
      else form.controls[name] = field.control;
    }
    if (changed) form.updateValueAndValidity({ emitEvent });
  }

  private create(name: string): NativeField {
    const control = new FormControl('', () => this.problemOf(name));
    control.setParent(this.host.form);
    const field: NativeField = { control, elements: [], html: '', choices: [], subscription: new Subscription() };
    this.fields.set(name, field);
    field.subscription.add(
      control.valueChanges.subscribe((value) => {
        if (sameValue(this.read(field.elements), value)) return;
        // Lo cambió el código: `reset`, por ejemplo.
        this.write(field.elements, value);
        control.setValue(this.read(field.elements), { emitEvent: false });
      }),
    );
    field.subscription.add(this.host.watch(name, control));
    return field;
  }

  private update(name: string, field: NativeField, elements: NativeControl[], emitEvent: boolean): void {
    const { valueSync } = this.host;
    const { control, elements: before } = field;
    const html = valueSync.htmlValue(elements);
    const isNew = !elements.some((element) => before.includes(element));
    field.elements = elements;
    const isSame = html === field.html;
    const choices = choicesOf(elements);
    const hasOtherChoices = !sameValue(choices, field.choices);
    if (isNew || !isSame || hasOtherChoices) {
      // Lo elegido ya no existe: cuenta lo que diga la plantilla.
      const isGone = isChoiceGone(control.value, field.choices, choices);
      field.html = html;
      if (choices.length > 0) field.choices = choices;
      const copies = elements.map((element) => element.cloneNode(true) as NativeControl);
      valueSync.useHtmlValue(copies);
      this.host.setInitial(name, this.read(copies));
      if (isGone) {
        this.clearErrors(elements);
        valueSync.useHtmlValue(elements);
        control.markAsPristine();
      }
      // Es otro elemento para el mismo campo, o lo elegido cambió de sitio.
      else if (before.length > 0 && isSame && (isNew || (control.dirty && elements[0].type === 'radio'))) this.write(elements, control.value);
      else if (before.length > 0 && !isSame && control.pristine && !elements.some(hasBadInput)) valueSync.useHtmlValue(elements);
    }
    this.follow(elements, !elements.some(hasFocus));
    const value = this.read(elements);
    if (!sameValue(value, control.value)) control.setValue(value, { emitEvent });
    // El HTML pudo cambiar lo que se exige: `required`, `min`...
    else control.updateValueAndValidity({ emitEvent: false });
  }

  release(name: string): void {
    const field = this.fields.get(name);
    if (!field) return;
    field.subscription.unsubscribe();
    this.fields.delete(name);
    if (this.host.form.controls[name] === field.control) delete this.host.form.controls[name];
  }

  destroy(): void {
    this.listeners.abort();
    [...this.fields.keys()].forEach((name) => this.release(name));
  }

  // --- Valores ---

  private fieldOf(target: EventTarget | null): NativeField | undefined {
    const field = this.fields.get((target as NativeControl).name);
    return field?.elements.includes(target as NativeControl) ? field : undefined;
  }

  private onInput({ target, type }: Event): void {
    const field = this.fieldOf(target);
    if (!field || changeEventOf(target as Element) !== type) return;
    this.clearErrors(field.elements);
    // Aunque sea el mismo valor: en un número, "abc" y nada se leen igual, y solo uno es válido.
    field.control.setValue(this.read(field.elements));
    field.control.markAsDirty();
  }

  private read(all: NativeControl[]): unknown {
    const { valueSync } = this.host;
    const elements = all.filter(isEnabled);
    const checked = () => (elements as HTMLInputElement[]).filter((element) => element.checked).map(({ value }) => value);
    if (isCheckbox(all[0]) && all.length > 1) return checked();
    if (all[0].type === 'radio') return checked()[0] ?? '';
    const [element] = elements.length > 0 ? elements : all;
    return valueSync.valueOf(element, { fileUploadConfig: { multiple: (element as HTMLInputElement).multiple } });
  }

  private write(elements: NativeControl[], value: unknown): void {
    for (const element of elements) {
      const isInGroup = isCheckbox(element) && elements.length > 1;
      this.host.valueSync.writeValue(element, isInGroup ? Array.isArray(value) && value.includes(element.value) : value);
    }
  }

  /** `value="${nombre}"`: si la plantilla cambia ese valor, el campo lo toma. El navegador deja de hacer caso al atributo cuando el usuario escribe. */
  private follow(elements: NativeControl[], isFree: boolean): void {
    const { valueSync } = this.host;
    const changed = elements.filter((element) => {
      const before = this.written.get(element);
      const html = valueSync.htmlValue([element]);
      this.written.set(element, html);
      return before !== undefined && before !== html;
    });
    if (!isFree || changed.length === 0) return;
    this.clearErrors(changed);
    // De unas opciones se elige una: cuenta el grupo entero.
    valueSync.useHtmlValue(elements[0].type === 'radio' ? elements : changed);
  }

  /** ¿Está suelto, en un formulario que sí tiene campos? */
  private isLoose(element: HTMLInputElement): boolean {
    if (element.localName !== 'input' || element.name || !element.form || this.placed.has(element) || BUTTONS.includes(element.type)) return false;
    return [...element.form.elements].some((other) => this.placed.has(other) || this.fieldOf(other));
  }

  /** Escribe en un campo, como recién abierto con ese valor. Devuelve `false` si no está en la página. */
  fill(name: string, value: unknown): boolean {
    const field = this.fields.get(name);
    if (!field) return false;
    this.clear([field]);
    field.control.reset(value);
    return true;
  }

  private warnRepeated(name: string, isPlaced: boolean): void {
    if (this.warned.has(name)) return;
    this.warned.add(name);
    console.warn(
      `[UXDriven] "${name}" está en "fields" y también escrito a mano en la plantilla. ` +
        (isPlaced ? 'Cuenta el de "fields": quita el otro.' : `Cuenta el escrito a mano. Para usar el de "fields", colócalo: \${fields.${name}}.`),
    );
  }

  // --- Errores ---

  /** Un mensaje puesto aquí no cuenta. */
  private isInvalid(element: NativeControl): boolean {
    const { validity } = element;
    if (!element.willValidate || validity.valid) return false;
    if (!this.told.has(element)) return true;
    for (const reason in validity) if (reason !== 'valid' && reason !== 'customError' && validity[reason as keyof ValidityState]) return true;
    return false;
  }

  private problemOf(name: string): Record<string, unknown> | null {
    const invalid = this.fields.get(name)?.elements.find((element) => this.isInvalid(element));
    const error = this.host.errorOf(name);
    return invalid ? { native: invalid.validationMessage } : error ? { form: error } : null;
  }

  /** Los elementos de un campo, y el que el navegador da por malo. */
  problemElements(name: string): { elements: NativeControl[]; invalid?: NativeControl } {
    const elements = this.fields.get(name)?.elements ?? [];
    return { elements, invalid: elements.find((element) => this.isInvalid(element)) };
  }

  /** ¿El navegador no puede mostrar un mensaje en él? Uno oculto, por ejemplo. */
  isMute(name: string): boolean {
    const field = this.fields.get(name);
    return !!field && !field.elements.some(({ willValidate }) => willValidate);
  }

  /** Muestra lo que dijo el servidor de un campo cuando se llame a `show`. Devuelve dónde, o `undefined` si no se puede. */
  setError(name: string, message: string): NativeControl | undefined {
    const element = this.fields.get(name)?.elements.find(({ willValidate }) => willValidate);
    if (!element) return undefined;
    element.setCustomValidity(message);
    this.told.add(element);
    return element;
  }

  show(element: NativeControl): void {
    this.host.reveal(element);
    element.reportValidity();
  }

  clearErrors(elements: Iterable<NativeControl> = [...this.told]): void {
    for (const element of elements) if (this.told.delete(element)) element.setCustomValidity('');
  }

  /** Lleva al primero que esté mal, y el navegador muestra por qué. `false` si no hay ninguno. */
  report(candidates: Iterable<Element> = this.host.container.querySelectorAll(CONTROLS)): boolean {
    this.clearErrors();
    for (const element of candidates) {
      const field = this.fieldOf(element);
      if (!field || this.host.form.controls[(element as NativeControl).name] !== field.control || !field.control.invalid) continue;
      const error = field.control.errors?.['form'];
      const invalid = field.elements.find((candidate) => this.isInvalid(candidate)) ?? (error && this.setError((element as NativeControl).name, error));
      if (!invalid) continue;
      this.show(invalid);
      return true;
    }
    return false;
  }

  /** Antes de `reset`: quita los mensajes y lo que el navegador no pudo leer, como un número a medias. */
  clear(fields: Iterable<NativeField> = this.fields.values()): void {
    for (const { elements } of fields) {
      this.clearErrors(elements);
      elements.filter(hasBadInput).forEach((element) => (element.value = ''));
    }
  }
}
