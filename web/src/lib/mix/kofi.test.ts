import { describe, expect, it } from "vitest";
import { changeShort, changeText, initials, mixRows } from "./kofi";

describe("Kofis Seite", () => {
  it("Änderung in Worten", () => {
    expect(changeText({ blend: 3, kind: "shorter", note: null })).toBe("Blend 3, shorter.");
    expect(changeText({ blend: 2, kind: null, note: "x" })).toBe("Blend 2.");
    expect(changeShort({ blend: 3, kind: "later" })).toBe("Blend 3 · Later");
  });
  it("Tracklist mit Zeiten, fehlende Tracks ausgelassen, Blends dazwischen", () => {
    const t = [1, 2, 3, 4, 5, 6].map((p) => ({ position: p, title: `T${p}`, artist: "A", role: (p % 2 ? "A" : "B") as "A" | "B" }));
    const rows = mixRows(t, [0, 310, -1, 632, 948, 1265], [302, 620, 930, 1247]);
    expect(rows.map((r) => r.title)).toEqual(["T1", "T2", "T4", "T5", "T6"]);
    expect(rows[1]).toMatchObject({ at: "5:10", blend: { n: 2, at: "10:20", sec: 620 } });
    expect(rows[4].blend).toBeNull();
  });
  it("Initialen", () => expect(initials("Luma Reyes")).toBe("LR"));
});
