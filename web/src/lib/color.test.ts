import { describe, expect, it } from "vitest";
import { hexToOklch, inkForLuminance, luminance, oklchToHex, unisonTones } from "./color";
import { ACCENTS } from "./accents";

describe("Farben", () => {
  it("OKLCH hin und zurück trifft die Farbe", () => {
    for (const h of ["#8C93FF", "#F0532A", "#E4F45A", "#6EC1FF"]) expect(oklchToHex(...hexToOklch(h))).toBe(h);
  });
  it("Unison: A heller, B dunkler, gleicher Farbton (Lilac: B eine Stufe dunkler als im Board, damit Schrift 4.5:1 hat)", () => {
    const t = unisonTones("#8C93FF");
    expect(t).toEqual({ A: "#ADB6FE", B: "#5F61C8" });
    for (const a of [...ACCENTS.day, ...ACCENTS.night]) {
      const [L] = hexToOklch(a.hex), x = unisonTones(a.hex);
      expect(hexToOklch(x.A)[0]).toBeGreaterThan(L);
      expect(hexToOklch(x.B)[0]).toBeLessThan(L);
      expect(Math.abs(hexToOklch(x.A)[2] - hexToOklch(x.B)[2])).toBeLessThan(0.2);
    }
  });
  it("Schrift auf Flächen: immer mindestens 4.5:1", () => {
    for (const a of [...ACCENTS.day, ...ACCENTS.night]) {
      const x = unisonTones(a.hex);
      for (const c of [a.hex, x.A, x.B]) expect(inkForLuminance(luminance(c)).contrast).toBeGreaterThanOrEqual(4.5);
    }
    expect(inkForLuminance(0.9).ink).toBe("#111111");
    expect(inkForLuminance(0.01).ink).toBe("#F2F2F0");
  });
});
