import { describe, expect, it } from "vitest";
import { dotOn, wavePeaks } from "./wave";

describe("Dot-Matrix-Wellenform", () => {
  it("176 Spalten, normiert auf die lauteste", () => {
    const pcm = new Float32Array(17600);
    for (let i = 0; i < pcm.length; i++) pcm[i] = (i < 8800 ? 0.1 : 0.5) * Math.sin(i / 3);
    const p = wavePeaks(pcm);
    expect(p).toHaveLength(176);
    expect(Math.max(...p)).toBe(1);
    expect(p[10]).toBeGreaterThan(0.15);
    expect(p[10]).toBeLessThan(0.25);
  });
  it("Stille gibt nur die Mittellinie", () => {
    expect(wavePeaks(new Float32Array(1000)).every((v) => v === 0)).toBe(true);
    expect([0, 1, 2, 3, 4, 5, 6, 7, 8].filter((r) => dotOn(r, 0))).toEqual([4]);
    expect([0, 1, 2, 3, 4, 5, 6, 7, 8].filter((r) => dotOn(r, 1))).toHaveLength(9);
  });
});
