import { describe, expect, it } from "vitest";
// Reine Engine-Funktionen direkt aus dem Quelltext (kein Audio, keine Worker)
import { editTransition } from "../../../../mix-engine/src/engine/plan/edit";
import { plan, type PlanTrack } from "../../../../mix-engine/src/engine/plan/plan";
import { resolveTimeline } from "../../../../mix-engine/src/engine/plan/timeline";
import {
  barAmps, blendCards, clock, mixOwner, nowLine, numberWord, oneShiftBeats, sourceBarAt, storedRecipeFits,
  stretchPct, tempoSuggestion, tracklistTimes,
} from "./firstpass";

function track(id: string, bpm: number, bars = 192): PlanTrack {
  const period = 60 / bpm;
  return {
    id, title: `T${id}`, bpm, duration: 1 + bars * 4 * period + 2,
    grid: { t0: 1, period, beatsPerBar: 4, barCount: bars, residualMs: 3, inlierShare: 0.98, downbeatConfidence: 0.9, phaseShiftMs: 0 },
    phraseBars: 8, phraseOffset: 0, introEndBar: 32, outroStartBar: bars - 32, loudness: -10,
  };
}
const six = [124, 124, 122, 113, 124, 125].map((b, i) => track(String(i + 1), b));
const titles = six.map((t) => t.title);

describe("First pass", () => {
  const recipe = plan(six);
  const tl = resolveTimeline(recipe, six);

  it("Kennzahlen und Zahlwörter", () => {
    expect(numberWord(6)).toBe("six");
    expect(numberWord(5)).toBe("five");
    expect(clock(1872)).toBe("31:12");
    expect(clock(62)).toBe("01:02");
    expect(clock(62, false)).toBe("1:02");
    expect(clock(3725)).toBe("1:02:05");
    expect(tl.transitions).toHaveLength(5);
  });

  it("Tracklist: erster bei 00:00, jeder weitere am Bass swap, aufsteigend", () => {
    const times = tracklistTimes(tl);
    expect(times[0]).toBe(0);
    expect(times[1]).toBeCloseTo(tl.transitions[0].bassSwap, 6);
    for (let i = 1; i < times.length; i++) expect(times[i]).toBeGreaterThan(times[i - 1]);
  });

  it("Tracklist-Zeiten ändern sich, wenn ein Blend verschoben wird", () => {
    const before = tracklistTimes(tl);
    const e = editTransition(recipe, six, 0, { outBarDelta: -8 });
    expect(e.ok).toBe(true);
    const after = tracklistTimes(resolveTimeline((e as { recipe: typeof recipe }).recipe, six));
    expect(after[1]).toBeLessThan(before[1]);
  });

  it("Blend-Karten: Länge, Startzeit, Chip", () => {
    const cards = blendCards(recipe, tl, titles);
    expect(cards.map((c) => c.label)).toEqual(["1 → 2", "2 → 3", "3 → 4", "4 → 5", "5 → 6"]);
    expect(cards[0].meta).toMatch(/^(8|16|32|64) BARS · \d+:\d\d$/);
    // 113 BPM auf ca. 124: Tempo-Sprung über 6 %
    expect(cards[2].chip).toBe("CHECK TEMPO");
    expect(cards[2].jump?.title).toBe("T4");
    expect(cards[0].chip).toBe("AUTO");
    const e = editTransition(recipe, six, 0, { bars: 16 });
    const r2 = (e as { recipe: typeof recipe }).recipe;
    expect(blendCards(r2, resolveTimeline(r2, six), titles)[0].chip).toBe("EDITED BY YOU");
    const cut = (editTransition(recipe, six, 1, { style: "cut" }) as { recipe: typeof recipe }).recipe;
    expect(blendCards(cut, resolveTimeline(cut, six), titles)[1].meta).toMatch(/^CUT · /);
  });

  it("Tempo-Vorschlag nur, wenn er die größte Streckung verkleinert", () => {
    expect(stretchPct(113, 121)).toBeCloseTo(7.08, 1);
    expect(tempoSuggestion([124, 124, 122, 113, 124, 125], 124)).toBe(119);
    expect(tempoSuggestion([120, 122], 121)).toBeNull();
    expect(tempoSuggestion([120], 120)).toBeNull();
  });

  it("Statuszeile: im Blend mit Bass swap, sonst Track", () => {
    const x = tl.transitions[1];
    expect(nowLine(tl, x.start + 0.01, titles)).toMatch(/^NOW · BLEND 2 → 3 · BASS SWAP IN \d+ BARS$/);
    expect(nowLine(tl, x.bassSwap + 0.5, titles)).toBe("NOW · BLEND 2 → 3");
    expect(nowLine(tl, 1, titles)).toBe("NOW · 01 T1");
    expect(nowLine(tl, tl.duration + 1, titles)).toBe("END OF THE MIX");
  });

  it("Halftone der Mix-Spur: vor dem Blend der alte, danach der neue Track", () => {
    const x = tl.transitions[0];
    expect(mixOwner(tl, x.start - 1, 0, 0)).toBe(0);
    expect(mixOwner(tl, x.end + 1, 0, 0)).toBe(1);
    const mid = [0, 1, 2, 3].flatMap((r) => [0, 1, 2, 3].map((c) => mixOwner(tl, (x.start + x.end) / 2, r, c)));
    expect(new Set(mid)).toEqual(new Set([0, 1]));
    expect(mixOwner(tl, tl.duration + 1, 0, 0)).toBeNull();
  });

  it("Takt an Mix-Zeit und Energie pro Takt", () => {
    expect(sourceBarAt(tl, recipe, six[0], 0, 0.5 + 1)).toBe(0);
    expect(sourceBarAt(tl, recipe, six[0], 0, tl.tracks[0].mixEnd + 1)).toBeNull();
    const amps = barAmps([{ low: -30, mid: -30, high: -30 }, { low: -10, mid: -10, high: -10 }, { low: -20, mid: -20, high: -20 }]);
    expect(Math.min(...amps)).toBeGreaterThanOrEqual(0.15);
    expect(Math.max(...amps)).toBeLessThanOrEqual(1);
    expect(amps[1]).toBeGreaterThan(amps[2]);
  });

  it("Gespeichertes Rezept passt nur zu denselben Tracks in derselben Reihenfolge", () => {
    expect(storedRecipeFits(recipe, ["1", "2", "3", "4", "5", "6"])).toBe(true);
    expect(storedRecipeFits(recipe, ["1", "2", "3", "4", "5"])).toBe(false);
    expect(storedRecipeFits(recipe, ["2", "1", "3", "4", "5", "6"])).toBe(false);
    expect(storedRecipeFits({}, ["1"])).toBe(false);
    expect(storedRecipeFits(JSON.parse(JSON.stringify(recipe)), ["1", "2", "3", "4", "5", "6"])).toBe(true);
  });

  it("Set the one here: Beat an der Stelle wird zur Eins", () => {
    expect(oneShiftBeats(1, 1, 0.5)).toBe(0);
    expect(oneShiftBeats(1.5, 1, 0.5)).toBe(1);
    expect(oneShiftBeats(2.0, 1, 0.5)).toBe(2);
    expect(oneShiftBeats(2.5, 1, 0.5)).toBe(-1);
    expect(oneShiftBeats(3.0, 1, 0.5)).toBe(0);
  });
});

describe("Blend-Labor Hilfen", async () => {
  const { envAt, dim, editorWindow } = await import("./firstpass");
  it("Verlauf, Farbe, Fenster", () => {
    expect(envAt([[0, 0], [10, 1]], 5)).toBeCloseTo(0.5);
    expect(envAt([[0, 0], [10, 1]], 20)).toBe(1);
    expect(dim("#8C93FF")).toBe("#4d518c");
    expect(editorWindow(64)).toEqual({ total: 96, before: 16 });
    expect(editorWindow(8)).toEqual({ total: 48, before: 16 });
    expect(editorWindow(32)).toEqual({ total: 64, before: 16 });
  });
});

describe("Formen trotz Fehler an anderer Stelle", async () => {
  const { patchTransition, acceptEdit } = await import("./firstpass");
  const { validateRecipe } = await import("../../../../mix-engine/src/engine/plan/edit");
  it("kurze Tracks: Automatik kann ungültig sein, harmlose Änderung geht trotzdem", () => {
    const short = [122, 124, 120, 124, 123, 125].map((b, i) => track(String(i + 1), b, 24));
    const r = plan(short);
    const before = validateRecipe(r, short);
    const next = patchTransition(r, 0, { bars: 8, style: "blend" });
    const after = validateRecipe(next, short);
    expect(next.transitions[0]).toMatchObject({ bars: 8, bassSwapBar: 4, edited: true });
    expect(acceptEdit(before, after)).toBe(true);
    // gültiges Rezept, ungültige Änderung → abgelehnt
    expect(acceptEdit(null, "kaputt")).toBe(false);
    expect(acceptEdit("alt", "neu")).toBe(false);
  });
});

describe("Länge, Lautstärke", async () => {
  const { lengthCandidates, lengthMovedNote, clampGain, gainLabel, patchTransition, acceptEdit } = await import("./firstpass");
  const { validateRecipe } = await import("../../../../mix-engine/src/engine/plan/edit");
  it("32 Takte passen nicht mehr: Out-Punkt rückt früher, mit Hinweis", () => {
    const ts = [124, 124].map((b, i) => track(String(i + 1), b, 64));
    const r0 = plan(ts);
    // Out ans Ende schieben, dann 32 Takte wählen
    const late = { ...r0, transitions: [{ ...r0.transitions[0], outBar: 56, bars: 8, bassSwapBar: 4 }] };
    const before = validateRecipe(late, ts);
    expect(before).toBeNull();
    let done: { note: string; ok: boolean } = { note: "", ok: false };
    for (const d of lengthCandidates(32)) {
      const next = patchTransition(late, 0, { bars: 32, style: "blend", ...d });
      if (acceptEdit(before, validateRecipe(next, ts))) { done = { note: lengthMovedNote(32, d), ok: true }; break; }
    }
    expect(done.ok).toBe(true);
    expect(done.note).toBe("Moved the out point 24 bars earlier so 32 bars fit.");
  });
  it("Lautstärke in ganzen dB, begrenzt", () => {
    expect(clampGain(9)).toBe(6);
    expect(clampGain(-20)).toBe(-12);
    expect(gainLabel(0)).toBe("0 dB");
    expect(gainLabel(-3)).toBe("−3 dB");
    expect(gainLabel(2)).toBe("+2 dB");
  });
});
