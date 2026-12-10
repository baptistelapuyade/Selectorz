import { describe, expect, it } from "vitest";
import { blendMarks, mixRaster, mixSpans, spanAtPct } from "./raster";

const entries = [1, 2, 3, 4, 5, 6].map((p) => ({ position: p, role: (p % 2 ? "A" : "B") as "A" | "B", title: `T${p}`, artist: "X" }));
const cues = [0, 310, 632, 948, 1265, 1580];

describe("Mix-Raster", () => {
  it("baut Abschnitte aus den Startzeiten, der letzte endet an der Mix-Länge", () => {
    const s = mixSpans(entries, cues, 1872);
    expect(s.map((x) => [x.start, x.end])).toEqual([[0, 310], [310, 632], [632, 948], [948, 1265], [1265, 1580], [1580, 1872]]);
  });

  it("lässt fehlende Tracks weg und verteilt ohne Zeiten gleichmäßig", () => {
    expect(mixSpans(entries, [0, -1, 600, 900, 1200, 1500], 1800).map((x) => x.position)).toEqual([1, 3, 4, 5, 6]);
    expect(mixSpans(entries.slice(0, 2), null, 600).map((x) => x.start)).toEqual([0, 300]);
  });

  it("setzt Blend-Marken an die gespeicherten Zeiten, sonst an den nächsten Track", () => {
    const s = mixSpans(entries, cues, 1872);
    expect(blendMarks(s, [298, 620, 930, 1250, 1566], 1872).map((b) => b.at)).toEqual([298, 620, 930, 1250, 1566]);
    expect(blendMarks(s, null, 1872)[0]).toMatchObject({ n: 1, at: 310 });
  });

  it("färbt Spalten in der Rolle ihres Tracks und rastert vor dem Wechsel in die nächste Farbe", () => {
    const s = mixSpans(entries.slice(0, 2), [0, 500], 1000);
    const cells = mixRaster(s, 1000, 100, 4);
    expect(cells).toHaveLength(400);
    const bottom = cells.slice(300);
    expect(bottom[10].role).toBe("A"); // mitten im ersten Track
    expect(bottom[90].role).toBe("B"); // zweiter Track
    const blend = bottom.slice(42, 50).map((c) => c.role);
    expect(blend).toContain("A");
    expect(blend).toContain("B"); // gerastert
    expect(bottom.every((c) => c.on)).toBe(true); // unterste Reihe immer an
  });

  it("findet den Track zu einer Klickposition", () => {
    const s = mixSpans(entries, cues, 1872);
    expect(spanAtPct(s, 1872, 0)?.position).toBe(1);
    expect(spanAtPct(s, 1872, 0.5)?.position).toBe(3);
    expect(spanAtPct(s, 1872, 1)?.position).toBe(6);
  });
});
