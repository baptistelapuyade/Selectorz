import { describe, expect, it } from "vitest";
import { bandLuminance, halfInk, NAME_BAND, TITLE_BAND } from "./cover-ink";

const img = (w: number, h: number, f: (x: number, y: number) => [number, number, number, number]) => {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.set(f(x, y), (y * w + x) * 4);
  return d;
};

describe("Cover-Text je Hälfte", () => {
  it("helles Foto → dunkle Schrift, dunkles Foto → helle Schrift", () => {
    const bright = img(10, 20, () => [240, 240, 240, 255]);
    const dark = img(10, 20, () => [15, 15, 15, 255]);
    const b = halfInk(bandLuminance(bright, 10, 20, NAME_BAND, "image", "#000000", "#0B0B0C"), bandLuminance(bright, 10, 20, TITLE_BAND, "image", "#000000", "#0B0B0C"));
    const d = halfInk(bandLuminance(dark, 10, 20, NAME_BAND, "image", "#000000", "#0B0B0C"), bandLuminance(dark, 10, 20, TITLE_BAND, "image", "#000000", "#0B0B0C"));
    expect([b.name, b.title]).toEqual(["#111111", "#111111"]);
    expect([d.name, d.title]).toEqual(["#F2F2F0", "#F2F2F0"]);
  });
  it("Namen und Titel getrennt: oben hell, unten dunkel", () => {
    const split = img(10, 20, (_x, y) => (y < 10 ? [245, 245, 245, 255] : [10, 10, 10, 255]));
    const r = halfInk(bandLuminance(split, 10, 20, NAME_BAND, "image", "#000", "#0B0B0C"), bandLuminance(split, 10, 20, TITLE_BAND, "image", "#000", "#0B0B0C"));
    expect([r.name, r.title]).toEqual(["#111111", "#F2F2F0"]);
  });
  it("Maske: Personenfarbe durch Alpha auf dem Grund", () => {
    const empty = img(10, 20, () => [0, 0, 0, 0]);
    const full = img(10, 20, () => [0, 0, 0, 255]);
    expect(halfInk(bandLuminance(empty, 10, 20, NAME_BAND, "mask", "#E4F45A", "#0B0B0C"), 0).name).toBe("#F2F2F0");
    expect(halfInk(bandLuminance(full, 10, 20, NAME_BAND, "mask", "#E4F45A", "#0B0B0C"), 0).name).toBe("#111111");
  });
  it("Mittelgrau: Schatten als Absicherung", () => {
    expect(halfInk(0.18, 0.18).titleShade).toBe(true);
    expect(halfInk(0.9, 0.01).titleShade).toBe(false);
  });
});
