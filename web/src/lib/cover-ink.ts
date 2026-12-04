// Cover-Text je Hälfte (Board CoverTextB2): Unter Namen und Titel wird gemessen, wie hell die Hälfte ist,
// und dunkle oder helle Schrift genommen. Reine Rechnung, damit testbar; das Laden der Bilder steht in record.tsx.
import { inkForLuminance, luminance } from "./color";

/** Bereiche (Anteil der Höhe), in denen Text steht */
export const NAME_BAND: [number, number] = [0, 0.14];
export const TITLE_BAND: [number, number] = [0.6, 1];

const lin = (v: number) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };

/**
 * Mittlere relative Luminanz eines Bandes in RGBA-Pixeln.
 * mode "image": das Bild selbst (Schwarz-Weiß-Foto). mode "mask": das Bild ist eine Maske (Alpha),
 * durch die die Personenfarbe auf dem Grund liegt.
 */
export function bandLuminance(data: Uint8ClampedArray, w: number, h: number, band: [number, number], mode: "image" | "mask", color: string, ground: string) {
  const y0 = Math.floor(band[0] * h), y1 = Math.max(y0 + 1, Math.ceil(band[1] * h));
  const lc = luminance(color), lg = luminance(ground);
  let sum = 0, n = 0;
  for (let y = y0; y < y1; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, a = data[i + 3] / 255;
    sum += mode === "mask" ? lg + (lc - lg) * a : lg + (0.2126 * lin(data[i]) + 0.7152 * lin(data[i + 1]) + 0.0722 * lin(data[i + 2]) - lg) * a;
    n++;
  }
  return n ? sum / n : lg;
}

export type HalfInk = { name: string; title: string; nameShade: boolean; titleShade: boolean };

/** Aus den gemessenen Helligkeiten: Schriftfarbe je Stelle; unter 4.5:1 zusätzlich ein leichter Schatten. */
export function halfInk(nameLum: number, titleLum: number): HalfInk {
  const n = inkForLuminance(nameLum), t = inkForLuminance(titleLum);
  return { name: n.ink, title: t.ink, nameShade: n.contrast < 4.5, titleShade: t.contrast < 4.5 };
}

/** Ohne Foto: Punktfeld in der Personenfarbe, rund 17 % Fläche */
export const dotFieldLuminance = (color: string, ground: string) => luminance(ground) + (luminance(color) - luminance(ground)) * 0.17;
