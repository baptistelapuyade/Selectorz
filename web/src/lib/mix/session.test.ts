// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

vi.mock("./engine", () => ({ loadEngine: () => new Promise(() => {}) }));
const { getSession } = await import("./session");

const tracks = [
  { position: 1, title: "Ostkreuz Dub", artist: "Halden" },
  { position: 2, title: "Glass Floor", artist: "Halden" },
  { position: 3, title: "Low Ceiling", artist: "Halden" },
];
const f = (name: string) => new File([new Uint8Array(4)], name);

describe("Mix-Session: Ablegen und Zuordnen", () => {
  it("sichere Treffer direkt, Vermutungen auch sofort im Slot und zusätzlich in der Liste zum Prüfen", () => {
    const s = getSession("m1", [1, 2, 3]);
    s.drop([f("Halden - Ostkreuz Dub.wav"), f("glass_v2.wav"), f("ID_0412.mp3")], tracks, [1, 2, 3]);
    expect(s.state.slots[1].status).toBe("reading");
    expect(s.state.slots[2].file?.name).toBe("glass_v2.wav");
    expect(s.state.guesses.map((g) => [g.file.name, g.position])).toEqual([["glass_v2.wav", 2], ["ID_0412.mp3", null]]);
  });
  it("Dropdown: freie Wahl verschiebt, vergebener Track tauscht, nie zwei Dateien auf einem Track", () => {
    const s = getSession("m3", [1, 2, 3]);
    const a = f("glass_v2.wav");
    const b = f("ID_0412.mp3");
    s.drop([a, b], tracks, [1, 2, 3]);
    // b ohne Treffer → auf Track 3
    s.assign(b, 3);
    expect(s.state.slots[3].file).toBe(b);
    // a von 2 auf 3 (vergeben an b) → tauschen
    s.assign(a, 3);
    expect(s.state.slots[3].file).toBe(a);
    expect(s.state.slots[2].file).toBe(b);
    expect(s.state.guesses.map((g) => [g.file.name, g.position])).toEqual([["glass_v2.wav", 3], ["ID_0412.mp3", 2]]);
    // a auf freien Track 1 → Track 3 wird frei
    s.assign(a, 1);
    expect(s.state.slots[1].file).toBe(a);
    expect(s.state.slots[3].status).toBe("empty");
    const files = Object.values(s.state.slots).map((x) => x.file).filter(Boolean);
    expect(new Set(files).size).toBe(files.length);
  });
  it("Tausch mit einer sicher zugeordneten Datei nimmt diese in die Liste auf", () => {
    const s = getSession("m4", [1, 2, 3]);
    const sure = f("Halden - Ostkreuz Dub.wav");
    const odd = f("ID_0412.mp3");
    s.drop([sure, odd], tracks, [1, 2, 3]);
    s.assign(odd, 1);
    expect(s.state.slots[1].file).toBe(odd);
    expect(s.state.guesses.find((g) => g.file === sure)?.position).toBeNull();
  });
  it("ein Platz mit unlesbarer Datei bleibt offen für die nächste Zuordnung", () => {
    const s = getSession("m2", [1, 2, 3]);
    s.put(1, f("broken.ogg"));
    (s as unknown as { patch: (p: number, x: object) => void }).patch(1, { status: "error", error: "unreadable" });
    s.drop([f("Ostkreuz Dub.wav")], tracks, [1, 2, 3]);
    expect(s.state.guesses).toHaveLength(0);
    expect(s.state.slots[1].file?.name).toBe("Ostkreuz Dub.wav");
  });
});

describe("Mix-Session: Tempo von Hand", () => {
  const ana = { bpm: 125, bpmMedian: 125, grid: { t0: 0.1, period: 0.48, barCount: 40, residualMs: 1, inlierShare: 1, downbeatConfidence: 1 }, beats: [], downbeats: [], bars: [] };
  it("merkt die erkannte BPM, zeigt sie zum Zurücksetzen und schreibt nichts in den Cache", async () => {
    const s = getSession("m-bpm", [1, 2, 3]);
    const file = f("Jackfruit.mp3");
    s.put(1, file);
    (s as unknown as { patch: (p: number, x: object) => void }).patch(1, { status: "ready", analysis: ana });
    await s.setBpm(1, 124);
    expect(s.state.slots[1].analysis?.bpm).toBe(124);
    expect(s.state.slots[1].detectedBpm).toBe(125);
    // zweites Setzen behält die ursprünglich erkannte BPM
    await s.setBpm(1, 123.5);
    expect(s.state.slots[1].detectedBpm).toBe(125);
    s.resetBpm(1);
    expect(s.state.slots[1].analysis?.bpm).toBe(125);
    expect(s.state.slots[1].detectedBpm).toBeUndefined();
    // die erkannte BPM von Hand eintippen zählt nicht als „set by you“
    await s.setBpm(1, 124);
    await s.setBpm(1, 125);
    expect(s.state.slots[1].detectedBpm).toBeUndefined();
  });
  it("neue Datei im Slot vergisst das von Hand gesetzte Tempo", async () => {
    const s = getSession("m-bpm2", [1, 2, 3]);
    s.put(1, f("a.mp3"));
    (s as unknown as { patch: (p: number, x: object) => void }).patch(1, { status: "ready", analysis: ana });
    await s.setBpm(1, 124);
    s.put(1, f("b.mp3"));
    expect(s.state.slots[1].detectedBpm).toBeUndefined();
  });
});
