// Reine Ableitungen für „02 First pass“ und „03 Shape“ (Boards MixTimeline, MixEditor).
// Kein Audio, keine Engine zur Laufzeit: nur Rezept, Zeitleiste und Analysen rein, Anzeige-Werte raus.
import type { BarEnergy, MixRecipe, Timeline, TrackAnalysis } from "../../../engine-types";

export type PassTrack = {
  /** Rezept-Id = Position in der Kette als Text */
  id: string;
  position: number;
  title: string;
  artist: string;
  role: "A" | "B";
  color: string;
};

const WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight"];
export const numberWord = (n: number) => WORDS[n] ?? String(n);

/** 31:12 bzw. 1:02:05 */
export function clock(sec: number, pad = true): string {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, "0");
  if (h) return `${h}:${String(m).padStart(2, "0")}:${r}`;
  return `${pad ? String(m).padStart(2, "0") : m}:${r}`;
}

/** Wann ein Track „dran“ ist: der erste ab 0, jeder weitere ab seinem Bass swap (bzw. Schnitt). */
export function tracklistTimes(tl: Timeline): number[] {
  return tl.tracks.map((t, i) => (i === 0 ? 0 : tl.transitions.find((x) => x.to === i)?.bassSwap ?? t.mixStart));
}

/** Streckung in Prozent (positiv = schneller gespielt als im Original). */
export const stretchPct = (bpm: number, master: number) => (master / bpm - 1) * 100;

export const STRETCH_WARN_PCT = 6;

/** Tempo-Vorschlag für den ganzen Mix: Mitte zwischen langsamstem und schnellstem Track (hält die größte Streckung klein). */
export function tempoSuggestion(bpms: number[], master: number): number | null {
  if (bpms.length < 2) return null;
  const mm = Math.round((Math.min(...bpms) + Math.max(...bpms)) / 2);
  const worst = (m: number) => Math.max(...bpms.map((b) => Math.abs(m / b - 1)));
  return mm !== Math.round(master) && worst(mm) < worst(master) - 1e-6 ? mm : null;
}

export type BlendCard = {
  index: number;
  from: number;
  to: number;
  label: string;
  meta: string;
  chip: "AUTO" | "EDITED BY YOU" | "CHECK TEMPO";
  /** Tempo-Sprung: Track mit der größten Streckung in diesem Blend */
  jump: { title: string; bpm: number; pct: number } | null;
};

export function blendCards(recipe: MixRecipe, tl: Timeline, titles: string[]): BlendCard[] {
  return tl.transitions.map((x) => {
    const r = recipe.transitions.find((t) => t.from === x.from)!;
    const cands = [x.from, x.to].map((i) => ({ title: titles[i] ?? "", bpm: recipe.tracks[i].bpm, pct: stretchPct(recipe.tracks[i].bpm, recipe.masterBpm) }));
    const worst = cands.reduce((a, b) => (Math.abs(b.pct) > Math.abs(a.pct) ? b : a));
    const jump = Math.abs(worst.pct) >= STRETCH_WARN_PCT ? worst : null;
    const len = x.style === "cut" ? "CUT" : `${x.bars} BARS`;
    return {
      index: x.index,
      from: x.from,
      to: x.to,
      label: `${x.from + 1} → ${x.to + 1}`,
      meta: `${len} · ${clock(x.start, false)}`,
      chip: r.edited ? "EDITED BY YOU" : jump ? "CHECK TEMPO" : "AUTO",
      jump,
    };
  });
}

/** Statuszeile über der Timeline */
export function nowLine(tl: Timeline, t: number, titles: string[]): string {
  const x = tl.transitions.find((b) => t >= b.start && t < b.end);
  if (x) {
    const head = `NOW · BLEND ${x.from + 1} → ${x.to + 1}`;
    if (x.style !== "cut" && x.bassSwapOn && t < x.bassSwap) {
      const bars = Math.ceil((x.bassSwap - t) / tl.barSeconds - 1e-6);
      return `${head} · BASS SWAP IN ${bars} BAR${bars === 1 ? "" : "S"}`;
    }
    return head;
  }
  const i = tl.tracks.findIndex((tr) => t >= tr.mixStart && t < tr.mixEnd);
  if (i < 0) return t >= tl.duration ? "END OF THE MIX" : "";
  return `NOW · ${String(i + 1).padStart(2, "0")} ${(titles[i] ?? "").toUpperCase()}`;
}

// ───────── Lautstärke pro Takt → Punkthöhe der Dot-Matrix ─────────

/** Energie pro Takt auf 0.15..1 abgebildet (pro Track normiert, robust gegen Ausreißer). */
export function barAmps(bars: BarEnergy[]): number[] {
  if (!bars.length) return [];
  const e = bars.map((b) => (b.low + b.mid + b.high) / 3);
  const s = [...e].sort((a, b) => a - b);
  const lo = s[Math.floor(s.length * 0.1)];
  const hi = s[Math.min(s.length - 1, Math.floor(s.length * 0.95))];
  return e.map((v) => (hi - lo < 1e-6 ? 0.8 : 0.15 + 0.85 * Math.min(1, Math.max(0, (v - lo) / (hi - lo)))));
}

/** Takt (im Original) an einer Mix-Zeit; null, wenn der Track dort nicht spielt bzw. vor/nach der Datei. */
export function sourceBarAt(tl: Timeline, recipe: MixRecipe, a: Pick<TrackAnalysis, "grid" | "duration">, i: number, t: number, clampToMix = true): number | null {
  const tr = tl.tracks[i];
  if (clampToMix && (t < tr.mixStart || t >= tr.mixEnd)) return null;
  const src = tr.sourceStart + (t - tr.mixStart) / tr.stretch;
  if (src < 0 || src >= a.duration) return null;
  const t0 = a.grid.t0 + recipe.tracks[i].gridShiftBeats * a.grid.period;
  return Math.floor((src - t0) / (4 * a.grid.period));
}

/** Bayer-4×4 für die Halftone-Übergänge (wie im Board) */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
export const dither = (r: number, c: number, p: number) => p > (BAYER[(r % 4) * 4 + (c % 4)] + 0.5) / 16;

/** Welcher Track die Mix-Spur an Zeit t färbt (Halftone im Übergang). */
export function mixOwner(tl: Timeline, t: number, r: number, c: number): number | null {
  if (t < 0 || t >= tl.duration) return null;
  for (const x of tl.transitions) {
    if (t >= x.start && t < x.end) {
      const p = x.style === "cut" ? (t >= x.bassSwap ? 1 : 0) : (t - x.start) / Math.max(1e-6, x.end - x.start);
      return dither(r, c, p) ? x.to : x.from;
    }
  }
  let owner = 0;
  for (let i = 0; i < tl.tracks.length; i++) if (t >= tl.tracks[i].mixStart) owner = i;
  return owner;
}

// ───────── Rezept laden (AM-11) ─────────

/** Passt ein gespeichertes Rezept zu den jetzt geladenen Tracks? Dann übernehmen, sonst neu planen. */
export function storedRecipeFits(stored: unknown, ids: string[]): stored is MixRecipe {
  if (!stored || typeof stored !== "object") return false;
  const r = stored as Partial<MixRecipe>;
  if (!Array.isArray(r.tracks) || !Array.isArray(r.transitions) || typeof r.masterBpm !== "number") return false;
  if (r.tracks.length !== ids.length || r.tracks.some((t, i) => t?.id !== ids[i])) return false;
  return r.transitions.length === Math.max(0, ids.length - 1);
}

/** „Set the one here“: um wie viele Beats das Raster verschoben wird, damit der Beat an der Stelle zur Eins wird. */
export function oneShiftBeats(src: number, t0: number, period: number): number {
  const k = Math.round((src - t0) / period);
  const m = ((k % 4) + 4) % 4;
  return m === 3 ? -1 : m;
}

/** Wert eines Verlaufs (wie evalEnvelope der Engine, hier ohne die Engine zu laden). */
export function envAt(env: Array<[number, number]>, t: number): number {
  if (!env.length) return 0;
  if (t <= env[0][0]) return env[0][1];
  for (let i = 1; i < env.length; i++) {
    const [t1, v1] = env[i];
    if (t <= t1) {
      const [t0, v0] = env[i - 1];
      return t1 === t0 ? v1 : v0 + ((v1 - v0) * (t - t0)) / (t1 - t0);
    }
  }
  return env[env.length - 1][1];
}

/** Dunklere Personenfarbe für „Bass out“ (Board: #8C93FF → #4B4F8A) */
export function dim(hex: string, k = 0.55): string {
  const n = parseInt(hex.replace("#", ""), 16);
  const c = (v: number) => Math.round(v * k).toString(16).padStart(2, "0");
  return `#${c((n >> 16) & 255)}${c((n >> 8) & 255)}${c(n & 255)}`;
}

/** Fenster im Blend-Labor: Takte um den Blend, auf 8 gerundet, mindestens 48 */
export function editorWindow(bars: number): { total: number; before: number } {
  const total = Math.max(48, Math.ceil((bars + 32) / 8) * 8);
  return { total, before: Math.floor((total - bars) / 2 / 8) * 8 };
}

/** Änderung an einem Blend anwenden (wie editTransition der Engine, ohne Prüfung). */
export function patchTransition(recipe: MixRecipe, index: number, patch: { outBarDelta?: number; inBarDelta?: number; bars?: number; style?: "blend" | "quick" | "cut"; bassSwap?: boolean }): MixRecipe {
  const t = { ...recipe.transitions[index], edited: true };
  if (patch.outBarDelta) t.outBar += patch.outBarDelta;
  if (patch.inBarDelta) t.inBar += patch.inBarDelta;
  if (patch.bars !== undefined && patch.bars !== t.bars) { t.bars = patch.bars; t.bassSwapBar = patch.bars / 2; }
  if (patch.style) t.style = patch.style;
  if (patch.bassSwap !== undefined) t.bassSwap = patch.bassSwap;
  return { ...recipe, transitions: recipe.transitions.map((x, i) => (i === index ? t : x)) };
}

/**
 * Darf eine Änderung rein? Ja, wenn das Rezept danach gültig ist – oder wenn es schon vorher
 * an anderer Stelle ungültig war und die Änderung daran nichts verschlechtert (gleicher Fehler).
 */
export function acceptEdit(errBefore: string | null, errAfter: string | null): boolean {
  return errAfter === null || (errBefore !== null && errAfter === errBefore);
}

/**
 * Länge wählen, auch wenn sie an der Stelle nicht passt: Kandidaten in sinnvoller Reihenfolge
 * (erst so lassen, dann Out-Punkt früher, dann In-Punkt früher, dann beides), in Phrasen zu 8 Takten.
 */
export function lengthCandidates(bars: number): { outBarDelta: number; inBarDelta: number }[] {
  const out: { outBarDelta: number; inBarDelta: number }[] = [{ outBarDelta: 0, inBarDelta: 0 }];
  const steps = Math.max(1, Math.ceil(bars / 8));
  for (let k = 1; k <= steps; k++) out.push({ outBarDelta: -8 * k, inBarDelta: 0 });
  for (let k = 1; k <= steps; k++) out.push({ outBarDelta: 0, inBarDelta: -8 * k });
  for (let a = 1; a <= steps; a++) for (let b = 1; b <= steps; b++) out.push({ outBarDelta: -8 * a, inBarDelta: -8 * b });
  return out;
}

/** Text, wenn wir die Punkte verschieben mussten, damit die Länge passt. */
export function lengthMovedNote(bars: number, d: { outBarDelta: number; inBarDelta: number }): string {
  const parts: string[] = [];
  if (d.outBarDelta) parts.push(`the out point ${-d.outBarDelta} bars earlier`);
  if (d.inBarDelta) parts.push(`the in point ${-d.inBarDelta} bars earlier`);
  return parts.length ? `Moved ${parts.join(" and ")} so ${bars} bars fit.` : "";
}

/** Lautstärke: 1-dB-Schritte, sinnvoller Bereich */
export const GAIN_MIN = -12;
export const GAIN_MAX = 6;
export const clampGain = (db: number) => Math.max(GAIN_MIN, Math.min(GAIN_MAX, Math.round(db)));
export const gainLabel = (db: number) => (Math.round(db) === 0 ? "0 dB" : `${db > 0 ? "+" : "−"}${Math.abs(Math.round(db))} dB`);

// ───────── Raster nudgen (Board MixEditor10) ─────────
/** Schritt und Grenze für ◀ ▶ im Feld GRID (ms). */
export const NUDGE_STEP_MS = 5;
export const NUDGE_MAX_MS = 100;

/**
 * Nudge steckt im Nachkomma-Anteil von gridShiftBeats (ganze Beats = „Set the one here“).
 * Positiv = der Track klingt später: dafür liegt das Raster früher im Track (gridShift negativ).
 */
export function nudgeMs(gridShiftBeats: number, period: number): number {
  const frac = gridShiftBeats - Math.round(gridShiftBeats);
  return Math.round(-frac * period * 1000) || 0;
}

/** gridShiftBeats mit neuem Nudge (ganze Beats bleiben). */
export function withNudge(gridShiftBeats: number, period: number, ms: number): number {
  const clamped = Math.max(-NUDGE_MAX_MS, Math.min(NUDGE_MAX_MS, Math.round(ms)));
  return Math.round(gridShiftBeats) - clamped / 1000 / period;
}

export const nudgeLabel = (ms: number) => `${ms > 0 ? "+" : ms < 0 ? "−" : ""}${Math.abs(ms)} ms`;

/** Raster unsicher, wenn mehr als ein Fünftel der 16-Takt-Abschnitte die Kick woanders sieht (Messung 7.12.: saubere House-Tracks ≤ 0,11, Breaks und Fabe Ger ≥ 0,29). */
export const PHASE_AMBIGUITY_MAX = 0.2;
