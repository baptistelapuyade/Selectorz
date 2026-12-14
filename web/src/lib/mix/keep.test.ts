import { describe, expect, it } from "vitest";
import { emptyIndex, expired, fileKey, hash, KEEP_DAYS, plan, stableJson } from "./keep";

const f = (name: string, size = 1000, lastModified = 1) => ({ name, size, lastModified, type: "audio/mpeg" });
const DAY = 86_400_000;

describe("Ablage im Browser (PR 9)", () => {
  it("gleiche Datei → gleicher Schlüssel, andere Datei → anderer", () => {
    expect(fileKey(f("a.mp3"))).toBe(fileKey(f("a.mp3")));
    expect(fileKey(f("a.mp3"))).not.toBe(fileKey(f("b.mp3")));
    expect(fileKey(f("a.mp3", 1000, 1))).not.toBe(fileKey(f("a.mp3", 1000, 2)));
  });

  it("hash ist stabil und unterscheidet Rezepte", () => {
    expect(hash('{"a":1}')).toBe(hash('{"a":1}'));
    expect(hash('{"a":1}')).not.toBe(hash('{"a":2}'));
  });

  it("Rezept-Schlüssel hängt nicht von der Reihenfolge der Felder ab (jsonb)", () => {
    expect(stableJson({ b: 1, a: [{ y: 2, x: 1 }] })).toBe(stableJson({ a: [{ x: 1, y: 2 }], b: 1 }));
    expect(stableJson({ a: undefined, b: 1 })).toBe(stableJson({ b: 1 }));
  });

  it("neue Dateien werden geschrieben, Index nach Position sortiert", () => {
    const { next, write, remove } = plan(emptyIndex(0), [{ position: 3, ...f("c.mp3") }, { position: 1, ...f("a.mp3") }], 5);
    expect(next.tracks.map((t) => t.position)).toEqual([1, 3]);
    expect(write).toHaveLength(2);
    expect(remove).toEqual([]);
    expect(next.usedAt).toBe(5);
  });

  it("Tauschen schreibt nichts neu, nur der Index ändert sich (AM-11g bleibt pro Mix getrennt)", () => {
    const first = plan(emptyIndex(0), [{ position: 1, ...f("a.mp3") }, { position: 2, ...f("b.mp3") }], 1).next;
    const { next, write, remove } = plan(first, [{ position: 1, ...f("b.mp3") }, { position: 2, ...f("a.mp3") }], 2);
    expect(write).toEqual([]);
    expect(remove).toEqual([]);
    expect(next.tracks.find((t) => t.position === 1)?.name).toBe("b.mp3");
  });

  it("entfernte Datei wird gelöscht, Tempo von Hand bleibt im Index (AM-11c)", () => {
    const first = plan(emptyIndex(0), [{ position: 1, ...f("a.mp3") }, { position: 2, ...f("b.mp3") }], 1).next;
    const { next, remove } = plan(first, [{ position: 1, ...f("a.mp3"), bpm: 124.5 }], 2);
    expect(remove).toEqual([fileKey(f("b.mp3"))]);
    expect(next.tracks[0].bpm).toBe(124.5);
  });

  it("abgelaufen nach 14 Tagen ohne Benutzung (AM-11e)", () => {
    expect(expired({ usedAt: 0 }, KEEP_DAYS * DAY)).toBe(false);
    expect(expired({ usedAt: 0 }, KEEP_DAYS * DAY + 1)).toBe(true);
  });
});
