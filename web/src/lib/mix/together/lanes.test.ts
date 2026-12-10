import { describe, expect, it } from "vitest";
import { evalEnv, laneLevels } from "./lanes";

const tr = (index: number, mixStart: number, mixEnd: number, fader: [number, number][]) => ({ index, id: String(index), mixStart, mixEnd, fader }) as never;

describe("Together: Spuren der Decks-Ansicht", () => {
  it("Fader linear zwischen den Punkten, außerhalb gehalten", () => {
    expect(evalEnv([[10, 0], [20, 1]], 15)).toBeCloseTo(0.5);
    expect(evalEnv([[10, 0], [20, 1]], 5)).toBe(0);
    expect(evalEnv([[10, 0], [20, 1]], 25)).toBe(1);
  });

  it("je Person eine Spur, im Übergang beide, oben wer lauter ist", () => {
    const tl = { duration: 100, tracks: [tr(0, 0, 60, [[40, 1], [60, 0]]), tr(1, 40, 100, [[40, 0], [60, 1]])], transitions: [] } as never;
    const r = laneLevels(tl, [0, 1], 10);
    expect(r.a[0]).toBe(1);
    expect(r.b[0]).toBe(0);
    expect(r.a[4]).toBeGreaterThan(0);
    expect(r.b[4]).toBeGreaterThan(0);
    expect(r.top[0]).toBe(0);
    expect(r.top[9]).toBe(1);
  });
});
