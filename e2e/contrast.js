/** El contraste real de cada texto con lo que tiene detrás, contando las transparencias. Lo pinta el navegador: vale con `color-mix`. */
const contrasts = (page, selector) =>
  page.evaluate((selector) => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
    const paint = (colors) => {
      canvas.clearRect(0, 0, 1, 1);
      for (const color of colors) {
        canvas.fillStyle = color;
        canvas.fillRect(0, 0, 1, 1);
      }
      return [...canvas.getImageData(0, 0, 1, 1).data.slice(0, 3)];
    };
    const luminance = (color) => {
      const [r, g, b] = color.map((part) => (part / 255 <= 0.04045 ? part / 255 / 12.92 : ((part / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    return [...document.querySelectorAll(selector)].map((element) => {
      const behind = [];
      for (let at = element; at; at = at.parentElement) behind.unshift(getComputedStyle(at).backgroundColor);
      const base = getComputedStyle(document.documentElement).colorScheme.includes('dark') ? '#121418' : '#fff';
      const colors = [base, ...behind];
      const [low, high] = [luminance(paint(colors)), luminance(paint([...colors, getComputedStyle(element).color]))].sort((a, b) => a - b);
      return [element.textContent.trim(), Math.round(((high + 0.05) / (low + 0.05)) * 100) / 100];
    });
  }, selector);

module.exports = { contrasts };
