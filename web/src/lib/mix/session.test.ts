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
  it("sichere Treffer kommen direkt in ihren Platz, Vermutungen warten auf „That’s it“", () => {
    const s = getSession("m1", [1, 2, 3]);
    s.drop([f("Halden - Ostkreuz Dub.wav"), f("glass_v2.wav")], tracks, [1, 2, 3]);
    expect(s.state.slots[1].status).toBe("reading");
    expect(s.state.guesses.map((g) => [g.file.name, g.position])).toEqual([["glass_v2.wav", 2]]);
    s.confirm(s.state.guesses[0].file, 2);
    expect(s.state.guesses).toHaveLength(0);
    expect(s.state.slots[2].file?.name).toBe("glass_v2.wav");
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
