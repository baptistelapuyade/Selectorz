import { describe, expect, it } from 'vitest';
import type { BarEnergy } from '../types';
import { barTime, chooseBarPhase, detectSections, fitGrid, phaseScan, phraseOffset, refinePhase } from './grid';
import { FPS } from './features';
import { peakFrames, postprocess } from './postprocess';

/** Beats wie aus Beat This!: auf 20-ms-Frames gerundet, mit Störungen. */
function detected(bpm: number, bars: number, t0 = 0.3, opts: { spurious?: number[]; missing?: number[] } = {}) {
  const p = 60 / bpm;
  const beats: number[] = [];
  for (let k = 0; k < bars * 4; k++) {
    if (opts.missing?.includes(k)) continue;
    beats.push(Math.round((t0 + k * p) * 50) / 50);
  }
  for (const s of opts.spurious ?? []) beats.push(Math.round((t0 + s * p) * 50) / 50);
  beats.sort((a, b) => a - b);
  const downbeats = beats.filter((b) => Math.abs(((b - t0) / p) % 4) < 0.1);
  return { beats, downbeats, duration: t0 + bars * 4 * p + 0.5 };
}

describe('fitGrid', () => {
  it('trifft das Tempo trotz 20-ms-Raster auf 0,01 BPM', () => {
    for (const bpm of [118, 122, 124, 125.5, 128, 132]) {
      const d = detected(bpm, 96);
      const g = fitGrid(d.beats, d.downbeats, d.duration)!;
      expect(Math.abs(60 / g.period - bpm)).toBeLessThan(0.01);
      expect(g.inlierShare).toBeGreaterThan(0.99);
      expect(g.t0).toBeCloseTo(0.3, 2);
      expect(g.barCount).toBe(96);
    }
  });

  it('ist robust gegen falsche Beats (Break) und fehlende Beats', () => {
    const d = detected(122, 96, 0.3, { spurious: [200.5, 201.5, 202.5, 210.5], missing: [10, 11, 205, 206, 207] });
    const g = fitGrid(d.beats, d.downbeats, d.duration)!;
    expect(Math.abs(60 / g.period - 122)).toBeLessThan(0.01);
    expect(g.downbeatConfidence).toBeGreaterThan(0.9);
    expect(g.t0).toBeCloseTo(0.3, 2);
  });

  it('findet die Takt-Phase aus den Downbeats', () => {
    const d = detected(124, 64, 0.3);
    const p = 60 / 124;
    const shifted = d.downbeats.map((x) => Math.round((x + 2 * p) * 50) / 50); // „eins“ liegt zwei Beats später
    const g = fitGrid(d.beats, shifted, d.duration)!;
    expect(g.t0).toBeCloseTo(0.3 + 2 * p, 2);
  });

  it('meldet Tempowechsel über eine niedrige Trefferquote', () => {
    const a = detected(124, 32, 0.3);
    const end = a.beats[a.beats.length - 1];
    const b = detected(128, 32, end + 60 / 128);
    const g = fitGrid([...a.beats, ...b.beats], [...a.downbeats, ...b.downbeats], b.duration)!;
    expect(g.inlierShare).toBeLessThan(0.8);
  });
});

describe('refinePhase', () => {
  it('richtet ein um 12 ms verschobenes Raster an den Kicks aus', () => {
    const sr = 22050;
    const bpm = 124;
    const p = 60 / bpm;
    const pcm = new Float32Array(sr * 30);
    let s = 7;
    for (let i = 0; i < pcm.length; i++) { s = (s * 16807) % 2147483647; pcm[i] = (s / 2147483647 - 0.5) * 0.02; } // Rauschen
    for (let t = 0.5; t < 29.5; t += p) {
      const at = Math.round(t * sr);
      for (let i = 0; i < sr * 0.25; i++) {
        const tt = i / sr;
        pcm[at + i] += 0.8 * Math.sin(2 * Math.PI * (50 * tt + (70 / 25) * (1 - Math.exp(-25 * tt)))) * Math.exp(-tt / 0.12);
      }
    }
    const shift = refinePhase(pcm, sr, { t0: 0.5 + 0.012, period: p });
    expect(Math.abs(shift + 0.012)).toBeLessThan(0.0025);
  });
  it('findet auch einen großen Versatz (70 ms), ohne auf den Offbeat zu springen', () => {
    const sr = 22050, p = 60 / 125;
    const pcm = new Float32Array(sr * 30);
    let s = 11;
    for (let i = 0; i < pcm.length; i++) { s = (s * 16807) % 2147483647; pcm[i] = (s / 2147483647 - 0.5) * 0.02; }
    for (let t = 0.5; t < 29.5; t += p) {
      const at = Math.round(t * sr);
      for (let i = 0; i < sr * 0.25; i++) { const tt = i / sr; pcm[at + i] += 0.8 * Math.sin(2 * Math.PI * (50 * tt + (70 / 25) * (1 - Math.exp(-25 * tt)))) * Math.exp(-tt / 0.12); }
      // Hi-Hat auf dem Offbeat (hoch, soll nicht zählen)
      const off = Math.round((t + p / 2) * sr);
      for (let i = 0; i < sr * 0.03 && off + i < pcm.length; i++) { s = (s * 16807) % 2147483647; pcm[off + i] += (s / 2147483647 - 0.5) * 0.6 * Math.exp(-i / (sr * 0.008)); }
    }
    const shift = refinePhase(pcm, sr, { t0: 0.5 + 0.07, period: p });
    expect(Math.abs(shift + 0.07)).toBeLessThan(0.0025);
  });
});

describe('phaseScan', () => {
  const sr = 22050, p = 60 / 128, seg = 16 * 4 * p;
  const kick = (pcm: Float32Array, at: number, amp: number) => {
    for (let i = 0; i < sr * 0.25 && at + i < pcm.length; i++) { const tt = i / sr; pcm[at + i] += amp * Math.sin(2 * Math.PI * (50 * tt + (70 / 25) * (1 - Math.exp(-25 * tt)))) * Math.exp(-tt / 0.025); }
  };
  /** vier 16-Takt-Abschnitte; bass(abschnitt) = Stärke eines tiefen Schlags 70 ms nach der Kick */
  const track = (bass: (k: number) => number) => {
    const pcm = new Float32Array(Math.ceil(sr * (0.5 + 4 * seg + 1)));
    let s = 5;
    for (let i = 0; i < pcm.length; i++) { s = (s * 16807) % 2147483647; pcm[i] = (s / 2147483647 - 0.5) * 0.02; }
    for (let t = 0.5; t < 0.5 + 4 * seg - 0.01; t += p) {
      kick(pcm, Math.round(t * sr), 0.5);
      const b = bass(Math.floor((t - 0.5) / seg));
      if (b) kick(pcm, Math.round((t + 0.07) * sr), b);
    }
    return pcm;
  };
  it('klare Kick: alle Abschnitte auf derselben Lage, eindeutig', () => {
    const r = phaseScan(track(() => 0), sr, { t0: 0.53, period: p });
    expect(Math.abs(r.shift + 0.03)).toBeLessThan(0.0025);
    expect(r.ambiguity).toBe(0);
  });
  it('Kick mit Klick gegen lauteren Basston 80 ms später: nimmt die Kick (Fabe Ger, 7.12.)', () => {
    const pcm = new Float32Array(Math.ceil(sr * 40));
    let s = 9;
    const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647 - 0.5; };
    for (let i = 0; i < pcm.length; i++) pcm[i] = rnd() * 0.02;
    for (let t = 0.5; t < 39; t += p) {
      const at = Math.round(t * sr);
      kick(pcm, at, 0.1);
      for (let i = 0; i < sr * 0.004; i++) pcm[at + i] += rnd() * 0.8 * Math.exp(-i / (sr * 0.001)); // Klick
      const bt = Math.round((t + 0.08) * sr);
      for (let i = 0; i < sr * 0.2 && bt + i < pcm.length; i++) pcm[bt + i] += 2.0 * Math.sin(2 * Math.PI * 55 * (i / sr)) * Math.min(1, i / (sr * 0.004)) * Math.exp(-i / (sr * 0.15));
    }
    const r = phaseScan(pcm, sr, { t0: 0.5 + 0.04, period: p });
    expect(Math.abs(r.shift + 0.04)).toBeLessThan(0.003);
  });
  it('zu kurz für ein Urteil (unter vier Abschnitten): eindeutig', () => {
    const pcm = track((k) => (k % 2 ? 2 : 0)).subarray(0, Math.round(sr * (0.5 + 3 * seg)));
    expect(phaseScan(pcm, sr, { t0: 0.53, period: p }).ambiguity).toBe(0);
  });
  it('Bass zwischen den Kicks, mal stärker, mal schwächer: Abschnitte springen, unsicher', () => {
    const r = phaseScan(track((k) => (k % 2 ? 2 : 0)), sr, { t0: 0.53, period: p });
    expect(r.ambiguity).toBeGreaterThanOrEqual(0.5);
  });
});

describe('Phrasen und Abschnitte', () => {
  const bar = (low: number, mid: number, high: number): BarEnergy => ({ low, mid, high });

  it('Intro endet am Energiesprung, Outro beginnt am Abfall', () => {
    const bars: BarEnergy[] = [];
    for (let b = 0; b < 96; b++) {
      const main = b >= 16 && b < 80;
      bars.push(main ? bar(-5, -8, -15) : bar(-6, -20, -16));
    }
    const s = detectSections(bars, 0);
    expect(s.introEndBar).toBe(16);
    expect(s.outroStartBar).toBe(80);
    expect(s.introSource).toBe('energy');
  });

  it('Track mit voller Energie ab Takt 0: kein Intro, kein Outro-Fehlalarm durch einen Break', () => {
    const bars: BarEnergy[] = [];
    for (let b = 0; b < 160; b++) bars.push(b >= 64 && b < 80 ? bar(-15, -25, -20) : bar(-5, -8, -15));
    const s = detectSections(bars, 0);
    expect(s.introEndBar).toBe(0);
    expect(s.introSource).toBe('default');
    expect(s.outroSource).toBe('default');
    expect(s.outroStartBar).toBe(128);
  });

  it('Phrasenversatz folgt den Energiewechseln', () => {
    const bars: BarEnergy[] = [];
    for (let b = 0; b < 100; b++) bars.push(Math.floor((b - 4) / 8) % 2 ? bar(-5, -8, -15) : bar(-12, -20, -25));
    expect(phraseOffset(bars)).toBe(4);
  });

  it('barTime', () => {
    expect(barTime({ t0: 1, period: 0.5 }, 3)).toBe(7);
  });
});

describe('postprocess (minimal, wie Beat This!)', () => {
  it('lokale Maxima über 7 Frames, Plateaus gemittelt, Downbeats auf Beats gezogen', () => {
    const beat = new Float32Array(100).fill(-5);
    beat[10] = 3; beat[12] = 2; beat[40] = 1; beat[41] = 1; beat[70] = -1;
    expect(peakFrames(beat)).toEqual([10, 40.5]);
    const down = new Float32Array(100).fill(-5);
    down[11] = 2;
    const r = postprocess(beat, down);
    expect(r.beats).toEqual([0.2, 0.81]);
    expect(r.downbeats).toEqual([0.2]);
  });
});

describe('chooseBarPhase', () => {
  /** Frame-Energien: alle 8 Takte ab Beat 0 wechselt die Energie (Phrasen ab Trackbeginn). */
  function frames(bpm: number, bars: number) {
    const p = 60 / bpm;
    const n = Math.ceil(bars * 4 * p * FPS) + 10;
    const low = new Float32Array(n), mid = new Float32Array(n), high = new Float32Array(n);
    for (let f = 0; f < n; f++) {
      const t = f / FPS;
      const barIdx = Math.floor(t / (4 * p));
      const loud = Math.floor(barIdx / 8) % 2 === 0;
      const beatPos = (t / p) % 1;
      const kick = beatPos < 0.2 ? 4 : 1;
      low[f] = (loud ? 1 : 0.1) * kick; mid[f] = loud ? 1 : 0.05; high[f] = loud ? 0.5 : 0.2;
    }
    return { low, mid, high, duration: n / FPS, p };
  }
  it('korrigiert eine um zwei Beats versetzte Eins, wenn die Phrasen ab Beat 0 liegen', () => {
    const { low, mid, high, duration, p } = frames(125, 160);
    const grid = { t0: 2 * p, period: p, beatsPerBar: 4 as const, barCount: 150, residualMs: 3, inlierShare: 1, downbeatConfidence: 0.55, phaseShiftMs: 0, phaseAmbiguity: 0 };
    const r = chooseBarPhase(grid, low, mid, high, duration);
    expect(r.changed).toBe(true);
    expect(r.grid.t0).toBeCloseTo(0, 6);
  });
  it('lässt eine passende Eins unverändert', () => {
    const { low, mid, high, duration, p } = frames(125, 160);
    const grid = { t0: 0, period: p, beatsPerBar: 4 as const, barCount: 150, residualMs: 3, inlierShare: 1, downbeatConfidence: 0.9, phaseShiftMs: 0, phaseAmbiguity: 0 };
    expect(chooseBarPhase(grid, low, mid, high, duration).changed).toBe(false);
  });
});
