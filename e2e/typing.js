/** Escribir como una persona, igual en todos los navegadores. */
const { browserName } = require('../scripts/browser');

/**
 * Selecciona lo que hay en el campo y escribe encima. `fill` de Playwright, en un Firefox normal
 * y con un campo `email` o `number`, no borra lo anterior: lo añade al final.
 */
async function replaceText(field, text) {
  await field.press('ControlOrMeta+A');
  await field.pressSequentially(text);
}

/**
 * Un teclado que compone (IME) sobre el campo con el foco, con el cursor al final.
 * `compose(texto)` cambia lo que se está componiendo; `commit(texto)` lo termina.
 *
 * En Chromium es el IME de verdad. Los demás no dejan manejarlo desde una prueba: ahí se
 * envían los mismos eventos y, como hace el navegador, la composición se corta
 * (`compositionend`) si alguien escribe en el campo, mueve su cursor, le quita el foco o lo saca de la página.
 */
async function startIme(page) {
  if (browserName === 'chromium') {
    const session = await page.context().newCDPSession(page);
    return {
      compose: (text) => session.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length }),
      commit: (text) => session.send('Input.insertText', { text }),
    };
  }
  await page.evaluate(() => {
    const field = document.activeElement;
    const native = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value');
    const before = field.value;
    let composing = false;
    const send = (type, data) => field.dispatchEvent(new CompositionEvent(type, { data, bubbles: true }));
    const end = (data) => {
      if (!composing) return;
      composing = false;
      send('compositionend', data);
    };
    Object.defineProperty(field, 'value', {
      configurable: true,
      get: () => native.get.call(field),
      set: (value) => {
        native.set.call(field, value);
        end(value);
      },
    });
    for (const name of ['setSelectionRange', 'setRangeText', 'select']) {
      field[name] = (...args) => {
        end(field.value);
        return Object.getPrototypeOf(field)[name].apply(field, args);
      };
    }
    field.addEventListener('blur', () => end(field.value));
    new MutationObserver(() => field.isConnected || end(field.value)).observe(document, { childList: true, subtree: true });

    window.ime = (text, last) => {
      if (!composing) {
        composing = true;
        send('compositionstart', '');
      }
      send('compositionupdate', text);
      native.set.call(field, before + text);
      if (last) end(text);
      field.dispatchEvent(new InputEvent('input', { data: text, inputType: 'insertCompositionText', isComposing: !last, bubbles: true }));
    };
  });
  return {
    compose: (text) => page.evaluate((value) => window.ime(value, false), text),
    commit: (text) => page.evaluate((value) => window.ime(value, true), text),
  };
}

module.exports = { replaceText, startIme };
