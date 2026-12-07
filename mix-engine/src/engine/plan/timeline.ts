// Rezept + Analyse → exakte Zeitleiste mit Automationen. Reine Funktion.
// Das Rezept enthält nur Entscheidungen (Takte, Längen, Tempo); alle Zeiten werden hier
// abgeleitet, damit der Editor später nur das Rezept verändern muss.
import type { Envelope, MixRecipe, Timeline, TimelineTrack, TimelineTransition } from '../types';
import { scanKick } from '../analyze/kick';
import type { PlanTrack } from './plan';

export const BASS_CUT_DB = -40;
const FADE_STEPS = 8;
const EDGE_FADE_S = 0.01;
const CUT_FADE_S = 0.01;

/** Taktzeit im Original unter Berücksichtigung der Raster-Korrektur. */
export function sourceBarTime(t: PlanTrack, gridShiftBeats: number, bar: number): number {
  return t.grid.t0 + gridShiftBeats * t.grid.period + bar * 4 * t.grid.period;
}

/** Mindestens so viele Takte werden für die Ausrichtung angeschaut (auch bei Quick und Cut). */
const ALIGN_MIN_BARS = 8;
/** So deutlich muss sich die Kick abheben (beste Lage / Median), sonst keine Korrektur.
 *  Echte Tracks mit Kick: 3–300; Breakdowns und Rauschen: höchstens 2,7 (Messreihe 7.12.). */
const ALIGN_CONTRAST = 3;

/**
 * Ausrichtung im Übergang (Engine-Schritt 2, PO 7.12.): Wo liegen die Kicks von A und von B in den
 * Takten, in denen beide laufen? B wird so verschoben, dass seine Kicks in der Mix-Zeit auf denen von A
 * liegen. Misst damit genau, was man hört, statt sich auf die Feinlage jedes Tracks allein zu verlassen.
 * Ergebnis in Beats von B (0, wenn Kurven fehlen oder keine klare Kick zu finden ist).
 */
export function alignIncoming(
  a: PlanTrack, effA: number, outBar: number, strA: number,
  b: PlanTrack, effB: number, inBar: number, strB: number,
  bars: number,
): number {
  const ka = a.raw?.kick, kb = b.raw?.kick;
  if (!ka || !kb) return 0;
  const n = Math.max(ALIGN_MIN_BARS, bars);
  const scan = (t: PlanTrack, k: NonNullable<typeof ka>, eff: number, bar: number) => {
    const grid = { t0: t.grid.t0 + eff * t.grid.period, period: t.grid.period };
    const from = sourceBarTime(t, eff, bar);
    return scanKick(k, grid, from, from + n * 4 * t.grid.period - 1e-6, Math.min(0.1, 0.2 * t.grid.period));
  };
  const sa = scan(a, ka, effA, outBar);
  const sb = scan(b, kb, effB, inBar);
  if (sa.beats < 16 || sb.beats < 16 || !(sa.contrast >= ALIGN_CONTRAST) || !(sb.contrast >= ALIGN_CONTRAST)) return 0;
  // Kick von A liegt in der Mix-Zeit bei sa.shift·strA nach dem Beat; B soll dort auch liegen
  const max = Math.min(0.1, 0.2 * b.grid.period);
  const delta = Math.max(-max, Math.min(max, sb.shift - (sa.shift * strA) / strB));
  return delta / b.grid.period;
}

function fadeIn(from: number, to: number): Envelope {
  const env: Envelope = [];
  for (let i = 0; i <= FADE_STEPS; i++) {
    const x = i / FADE_STEPS;
    env.push([from + (to - from) * x, Math.sin((x * Math.PI) / 2)]);
  }
  return env;
}

function fadeOut(from: number, to: number): Envelope {
  const env: Envelope = [];
  for (let i = 0; i <= FADE_STEPS; i++) {
    const x = i / FADE_STEPS;
    env.push([from + (to - from) * x, Math.cos((x * Math.PI) / 2)]);
  }
  return env;
}

export function resolveTimeline(recipe: MixRecipe, analyses: PlanTrack[]): Timeline {
  const byId = new Map(analyses.map((a) => [a.id, a]));
  const src = recipe.tracks.map((rt) => {
    const a = byId.get(rt.id);
    if (!a) throw new Error(`Analyse für ${rt.id} fehlt`);
    return a;
  });
  const master = recipe.masterBpm;
  const beatSec = 60 / master;
  const barSec = 4 * beatSec;
  const swapRamp = beatSec / 2;

  const tracks: TimelineTrack[] = recipe.tracks.map((rt, i) => ({
    index: i,
    id: rt.id,
    stretch: src[i].bpm / master,
    sourceStart: 0,
    sourceEnd: src[i].duration,
    mixStart: 0,
    mixEnd: 0,
    gainDb: rt.gainDb,
    alignBeats: 0,
    fader: [],
    lowShelfDb: [],
  }));

  const transitions: TimelineTransition[] = [];
  for (let i = 0; i < tracks.length; i++) {
    const tr = tracks[i];
    const tOut = recipe.transitions.find((x) => x.from === i);
    if (i === 0) {
      tr.sourceStart = 0;
      tr.mixStart = 0;
    }
    const mixAt = (sourceTime: number) => tr.mixStart + (sourceTime - tr.sourceStart) * tr.stretch;

    if (tOut && i + 1 < tracks.length) {
      const next = tracks[i + 1];
      const effA = recipe.tracks[i].gridShiftBeats + tr.alignBeats;
      const outSrc = sourceBarTime(src[i], effA, tOut.outBar);
      const start = mixAt(outSrc);
      next.alignBeats = alignIncoming(src[i], effA, tOut.outBar, tr.stretch, src[i + 1], recipe.tracks[i + 1].gridShiftBeats, tOut.inBar, next.stretch, tOut.bars);
      const inSrc = sourceBarTime(src[i + 1], recipe.tracks[i + 1].gridShiftBeats + next.alignBeats, tOut.inBar);
      next.sourceStart = Math.max(0, inSrc);
      // Falls der In-Takt vor dem Dateianfang läge: Mix-Start entsprechend verschieben
      next.mixStart = start + (next.sourceStart - inSrc) * next.stretch;
      const end = start + tOut.bars * barSec;
      const bassSwap = start + tOut.bassSwapBar * barSec;
      tr.sourceEnd = Math.min(src[i].duration, sourceBarTime(src[i], effA, tOut.outBar + tOut.bars));
      tr.mixEnd = Math.min(end, mixAt(tr.sourceEnd));
      transitions.push({
        index: transitions.length,
        from: i,
        to: i + 1,
        outBar: tOut.outBar,
        inBar: tOut.inBar,
        bars: tOut.bars,
        style: tOut.style ?? 'blend',
        bassSwapOn: tOut.bassSwap ?? true,
        start,
        bassSwap,
        end,
      });
    } else {
      tr.sourceEnd = src[i].duration;
      tr.mixEnd = mixAt(tr.sourceEnd);
    }

    // Fader und Bass swap je nach Stil
    const prev = transitions.find((x) => x.to === i);
    const next = transitions.find((x) => x.from === i);
    const fader: Envelope = [];
    const low: Envelope = [];
    if (prev) {
      if (prev.style === 'cut') fader.push([prev.bassSwap - CUT_FADE_S / 2, 0], [prev.bassSwap + CUT_FADE_S / 2, 1]);
      else if (prev.style === 'quick') fader.push(...fadeIn(prev.bassSwap - barSec, prev.bassSwap));
      else fader.push(...fadeIn(prev.start, prev.bassSwap));
      if (prev.style !== 'cut' && prev.bassSwapOn) {
        low.push([prev.start, BASS_CUT_DB], [prev.bassSwap - swapRamp / 2, BASS_CUT_DB], [prev.bassSwap + swapRamp / 2, 0]);
      } else low.push([prev.start, 0]);
    } else {
      fader.push([tr.mixStart, 0], [tr.mixStart + EDGE_FADE_S, 1]);
      low.push([tr.mixStart, 0]);
    }
    if (next) {
      if (next.style === 'cut') fader.push([next.bassSwap - CUT_FADE_S / 2, 1], [next.bassSwap + CUT_FADE_S / 2, 0]);
      else if (next.style === 'quick') fader.push(...fadeOut(next.bassSwap, next.bassSwap + barSec));
      else fader.push(...fadeOut(next.bassSwap, next.end));
      if (next.style !== 'cut' && next.bassSwapOn) low.push([next.bassSwap - swapRamp / 2, 0], [next.bassSwap + swapRamp / 2, BASS_CUT_DB]);
    } else fader.push([tr.mixEnd - EDGE_FADE_S, 1], [tr.mixEnd, 0]);
    tr.fader = fader;
    tr.lowShelfDb = low;
  }

  const duration = tracks.reduce((m, t) => Math.max(m, t.mixEnd), 0);
  return { masterBpm: master, barSeconds: barSec, duration, tracks, transitions };
}

/** Wert eines Verlaufs zu einem Zeitpunkt (stückweise linear, außen konstant). */
export function evalEnvelope(env: Envelope, t: number): number {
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

/** Takt eines Tracks → Mix-Zeit (z. B. für die Tracklist oder Sprungmarken). */
export function mixTimeOfBar(tl: Timeline, recipe: MixRecipe, analyses: PlanTrack[], trackIndex: number, bar: number): number {
  const a = analyses.find((x) => x.id === recipe.tracks[trackIndex].id)!;
  const tr = tl.tracks[trackIndex];
  return tr.mixStart + (sourceBarTime(a, recipe.tracks[trackIndex].gridShiftBeats + (tr.alignBeats ?? 0), bar) - tr.sourceStart) * tr.stretch;
}
