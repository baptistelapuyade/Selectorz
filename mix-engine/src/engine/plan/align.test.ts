import { describe, expect, it } from 'vitest';
import { kickCurves } from '../analyze/kick';
import type { MixRecipe } from '../types';
import type { PlanTrack } from './plan';
import { resolveTimeline } from './timeline';

// Engine-Schritt 2 (PO 7.12.): Ausrichtung im Übergang. Synthetische Tracks mit Kick (tiefer Sweep
// plus Klick), optional einem lauteren Basston dazwischen und einem Breakdown ohne Kick.
const SR = 22050;
type Opts = { kickAt: number; bass?: number; breakdown?: [number, number] };
function audio(bpm: number, bars: number, o: Opts): Float32Array {
  const p = 60 / bpm, pcm = new Float32Array(Math.ceil(SR * (0.5 + bars * 4 * p + 1)));
  let s = 3;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647 - 0.5; };
  for (let i = 0; i < pcm.length; i++) pcm[i] = rnd() * 0.02;
  for (let k = 0; k < bars * 4; k++) {
    const bar = Math.floor(k / 4);
    if (o.breakdown && bar >= o.breakdown[0] && bar < o.breakdown[1]) continue;
    const at = Math.round((0.5 + k * p + o.kickAt) * SR);
    for (let i = 0; i < SR * 0.25 && at + i < pcm.length; i++) { const t = i / SR; pcm[at + i] += 0.3 * Math.sin(2 * Math.PI * (50 * t + 2.8 * (1 - Math.exp(-25 * t)))) * Math.exp(-t / 0.025); }
    for (let i = 0; i < SR * 0.004; i++) pcm[at + i] += rnd() * 0.8 * Math.exp(-i / (SR * 0.001));
    if (o.bass) {
      const bt = at + Math.round(o.bass * SR);
      for (let i = 0; i < SR * 0.2 && bt + i < pcm.length; i++) pcm[bt + i] += 2 * Math.sin(2 * Math.PI * 55 * (i / SR)) * Math.min(1, i / (SR * 0.004)) * Math.exp(-i / (SR * 0.15));
    }
  }
  return pcm;
}
/** Track, dessen erkanntes Raster bei t0 = 0,5 + gridAt liegt (die Kick liegt bei 0,5 + kickAt). */
function track(id: string, bpm: number, bars: number, gridAt: number, o: Opts): PlanTrack {
  const period = 60 / bpm, pcm = audio(bpm, bars, o);
  return {
    id, title: id, bpm, duration: pcm.length / SR,
    grid: { t0: 0.5 + gridAt, period, beatsPerBar: 4, barCount: bars, residualMs: 3, inlierShare: 0.98, downbeatConfidence: 0.95, phaseShiftMs: 0, phaseAmbiguity: 0 },
    phraseBars: 8, phraseOffset: 0, introEndBar: 8, outroStartBar: bars - 8, loudness: -8,
    raw: { low: new Float32Array(0), mid: new Float32Array(0), high: new Float32Array(0), fineShift: 0, kick: kickCurves(pcm, SR) },
  };
}
function recipe(a: PlanTrack, b: PlanTrack, outBar: number, bars = 16): MixRecipe {
  return {
    engine: 'test', masterBpm: 126, masterTempoMode: 'manual',
    tracks: [a, b].map((t) => ({ id: t.id, title: t.title, bpm: t.bpm, gainDb: 0, gridShiftBeats: 0 })),
    transitions: [{ from: 0, to: 1, outBar, inBar: 0, bars, style: 'blend', bassSwap: true, bassSwapBar: bars / 2, edited: false }],
  } as unknown as MixRecipe;
}
/** Wo liegen die Kicks von B in der Mix-Zeit relativ zu denen von A (ms, + = B später)? */
function kickLag(a: PlanTrack, ak: number, b: PlanTrack, bk: number, r: MixRecipe) {
  const tl = resolveTimeline(r, [a, b]);
  const [ta, tb] = tl.tracks;
  const tr = tl.transitions[0];
  // erste Kick von A und B ab Beginn des Übergangs, auf Mix-Zeit gerechnet
  const kickMix = (t: PlanTrack, tt: typeof ta, off: number) => {
    const p = t.grid.period;
    const srcAt = tt.sourceStart + (tr.start - tt.mixStart) / tt.stretch;
    const k = Math.ceil((srcAt - 0.5 - off) / p);
    return tt.mixStart + (0.5 + off + k * p - tt.sourceStart) * tt.stretch;
  };
  const beat = 60 / tl.masterBpm;
  let d = (kickMix(b, tb, bk) - kickMix(a, ta, ak)) % beat;
  if (d > beat / 2) d -= beat;
  if (d < -beat / 2) d += beat;
  return { lagMs: d * 1000, alignMs: tb.alignBeats * b.grid.period * 1000 };
}

describe('Ausrichtung im Übergang', () => {
  it('falsch erkanntes Raster bei B (30 ms neben der Kick): Kicks liegen trotzdem übereinander', () => {
    const a = track('a', 126, 48, 0, { kickAt: 0 });
    const b = track('b', 126, 48, 0.03, { kickAt: 0 });
    const r = kickLag(a, 0, b, 0, recipe(a, b, 32));
    expect(Math.abs(r.lagMs)).toBeLessThan(3);
    expect(r.alignMs).toBeCloseTo(-30, -1);
  });
  it('auch A daneben (+20 ms) und B daneben (−25 ms), mit Tempo-Unterschied', () => {
    const a = track('a', 124, 48, -0.02, { kickAt: 0 });
    const b = track('b', 128, 48, 0.025, { kickAt: 0 });
    expect(Math.abs(kickLag(a, 0, b, 0, recipe(a, b, 32)).lagMs)).toBeLessThan(3);
  });
  it('lauterer Basston 80 ms nach der Kick bei B: richtet nach der Kick aus, nicht nach dem Bass', () => {
    const a = track('a', 126, 48, 0, { kickAt: 0 });
    const b = track('b', 126, 48, 0.02, { kickAt: 0, bass: 0.08 });
    expect(Math.abs(kickLag(a, 0, b, 0, recipe(a, b, 32)).lagMs)).toBeLessThan(3);
  });
  it('Breakdown ohne Kick bei B im Übergang: keine Korrektur', () => {
    const a = track('a', 126, 48, 0, { kickAt: 0 });
    const b = track('b', 126, 48, 0.03, { kickAt: 0, breakdown: [0, 16] });
    expect(kickLag(a, 0, b, 0, recipe(a, b, 32)).alignMs).toBe(0);
  });
  it('ohne gespeicherte Kurven (alte Analyse): keine Korrektur', () => {
    const a = track('a', 126, 48, 0, { kickAt: 0 });
    const b = { ...track('b', 126, 48, 0.03, { kickAt: 0 }), raw: undefined };
    expect(resolveTimeline(recipe(a, b, 32), [a, b]).tracks[1].alignBeats).toBe(0);
  });
});
