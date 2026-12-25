/** HTML que ya pasó por el saneado. Es lo único que un componente inserta con `innerHTML`. */
export class SafeHtml {
  constructor(private readonly html: string) {}

  toString(): string {
    return this.html;
  }
}

/** Marca un HTML como seguro. No lo limpia: hay que llamarlo DESPUÉS de sanearlo (DOMPurify). */
export class DomSanitizer {
  bypassSecurityTrustHtml(html: string): SafeHtml {
    return new SafeHtml(html ?? '');
  }
}
