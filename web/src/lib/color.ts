// Farbrechnung im OKLCH-Raum: gleiche Akzentfarbe beider DJs → zwei Töne derselben Farbe (Board UnisonTones1, Variante 3).

const toLin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toSrgb = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

export function hexToOklch(hex: string): [number, number, number] {
  const [r, g, b] = [1, 3, 5].map((i) => toLin(parseInt(hex.slice(i, i + 2), 16) / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [L, Math.hypot(A, B), Math.atan2(B, A)];
}

export function oklchToHex(L: number, C: number, H: number): string {
  let rgb = [0, 0, 0];
  // Chroma verringern, bis die Farbe im sRGB-Bereich liegt
  for (let i = 0; i < 40; i++) {
    const a = C * Math.cos(H), b = C * Math.sin(H);
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
    if (rgb.every((x) => x >= -0.001 && x <= 1.001)) break;
    C *= 0.95;
  }
  return "#" + rgb.map((x) => Math.round(Math.max(0, Math.min(1, toSrgb(Math.max(0, Math.min(1, x))))) * 255).toString(16).padStart(2, "0")).join("").toUpperCase();
}

/** Gleiche Farbe: A etwas heller, B etwas dunkler, gleicher Farbton. */
export function unisonTones(hex: string): { A: string; B: string } {
  const [L, C, H] = hexToOklch(hex);
  const clampL = (x: number) => Math.max(0.25, Math.min(0.97, x));
  // Liegt ein Ton im Mittelbereich (weder dunkle noch helle Schrift erreicht 4.5:1), weiter nach außen schieben
  const tone = (l0: number, c: number, dir: 1 | -1) => {
    let l = clampL(l0), out = oklchToHex(l, c, H);
    while (inkForLuminance(luminance(out)).contrast < 4.5 && l > 0.25 && l < 0.97) { l = clampL(l + 0.02 * dir); out = oklchToHex(l, c, H); }
    return out;
  };
  return { A: tone(L + 0.09, C * 0.85, 1), B: tone(L - 0.12, C, -1) };
}

export function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => toLin(parseInt(hex.slice(i, i + 2), 16) / 255));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const INK = "#111111", PAPER = "#F2F2F0";
const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/** Schrift auf einer Fläche dieser Helligkeit (relative Luminanz): dunkel oder hell, was mehr Kontrast hat. */
export function inkForLuminance(lum: number): { ink: string; contrast: number } {
  const dark = ratio(lum, luminance(INK)), light = ratio(lum, luminance(PAPER));
  return dark >= light ? { ink: INK, contrast: dark } : { ink: PAPER, contrast: light };
}

/** Schrift auf einer Akzentfläche */
export const inkOn = (hex: string) => inkForLuminance(luminance(hex)).ink;
