import { describe, expect, it } from "vitest";
import { agoShort, chunks, describeEdit, describeLog, FileAssembler, mirrorOf, topicOf } from "./protocol";

const analysis = { id: "2" } as never;

describe("Together: Dateien über den Datenkanal", () => {
  it("teilt in Stücke und setzt sie in der Reihenfolge wieder zusammen, mit Fortschritt", async () => {
    const bytes = new Uint8Array(40_000).map((_, i) => i % 251);
    const parts = chunks(bytes.buffer, 16 * 1024);
    expect(parts.map((p) => p.byteLength)).toEqual([16384, 16384, 7232]);
    const a = new FileAssembler();
    a.begin({ t: "file", position: 2, name: "glass-floor.wav", type: "audio/wav", size: bytes.byteLength, analysis, peaks: [] });
    const prog = parts.map((p) => a.part(p)!.progress);
    expect(prog[0]).toBeCloseTo(16384 / 40000);
    expect(prog.at(-1)).toBe(1);
    const done = a.end(2)!;
    expect(done.file.name).toBe("glass-floor.wav");
    expect(new Uint8Array(await done.file.arrayBuffer())).toEqual(bytes);
  });

  it("verwirft eine unvollständige Datei oder eine falsche Position", () => {
    const a = new FileAssembler();
    a.begin({ t: "file", position: 4, name: "x.mp3", type: "audio/mpeg", size: 10, analysis, peaks: [] });
    a.part(new ArrayBuffer(4));
    expect(a.end(4)).toBeNull();
    a.begin({ t: "file", position: 4, name: "x.mp3", type: "audio/mpeg", size: 4, analysis, peaks: [] });
    a.part(new ArrayBuffer(4));
    expect(a.end(6)).toBeNull();
    expect(a.part(new ArrayBuffer(1))).toBeNull();
  });
});

describe("Together: What just happened", () => {
  it("beschreibt Änderungen wie auf den Boards", () => {
    expect(describeEdit("Luma", 1, { style: "quick", bars: 8 })).toBe("Luma set blend 2 to Quick");
    expect(describeEdit("You", 1, { bars: 32, style: "blend" })).toBe("You set blend 2 to 32 bars");
    expect(describeEdit("Kofi", 3, { outBarDelta: 1 })).toBe("Kofi moved the out point of blend 4 one bar later");
    expect(describeEdit("Kofi", 0, { inBarDelta: -8 })).toBe("Kofi moved the in point of blend 1 one phrase earlier");
  });

  it("Decks-Wechsel aus beiden Sichten", () => {
    const names = { host: "Luma", guest: "Kofi" } as const;
    const pass = { who: "guest" as const, at: 0, e: { k: "pass" as const } };
    expect(describeLog(pass, "host", names)).toBe("Kofi passed the decks to you");
    expect(describeLog(pass, "guest", names)).toBe("You passed the decks to Luma");
    expect(describeLog({ who: "host", at: 0, e: { k: "edit", index: 3, patch: { outBarDelta: 1 } } }, "guest", names)).toBe("Luma moved the out point of blend 4 one bar later");
  });

  it("Zeitangabe kurz und in Großbuchstaben", () => {
    const now = 1_000_000;
    expect(agoShort(now - 3000, now)).toBe("NOW");
    expect(agoShort(now - 20_000, now)).toBe("20 S");
    expect(agoShort(now - 120_000, now)).toBe("2 MIN");
  });

  it("Spiegel ohne Audio, Kanal pro Mix", () => {
    const m = mirrorOf({ phase: "ready", recipe: null, timeline: null, analyses: [{}], positions: [1, 2], playing: true, loop: null, busy: false, version: 3, secret: "x" } as never);
    expect(Object.keys(m)).not.toContain("secret");
    expect(Object.keys(m)).not.toContain("analyses");
    expect(topicOf("abc")).toBe("mix:abc");
  });
});
