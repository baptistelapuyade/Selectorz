// Kick-Erkennung auf 1,5 ms genau: Feinlage des Rasters (pro Track) und Ausrichtung im Übergang (pro Blend).
import type { BeatGrid } from '../types';

/**
 * Einsatz-Kurven eines Tracks, gespeichert mit der Analyse (raw.kick), damit Blends ohne erneutes
 * Lesen des Audios ausgerichtet werden können. low: tiefes Band < 150 Hz (Kick und Bass);
 * click: über 2 kHz (der Klick am Anfang einer Kick, ein Basston hat ihn kaum).
 * Werte als Uint8 (× KICK_SCALE), etwa 0,6 MB je Kurve für 7 Minuten.
 */
export interface KickCurves {
  fps: number;
  low: Uint8Array;
  click: Uint8Array;
}

const HOP = 32; // ~1,5 ms bei 22 050 Hz
const KICK_SCALE = 60;
/** Ab diesem Verhältnis (stärkste Lage / Median) gilt der Klick als vorhanden. */
const CLICK_CONTRAST = 1.5;

/** Onset-Funktion eines Bands (RBJ-Biquads, Hüllkurve je HOP Samples, positive log-Änderung). */
function bandOnsets(pcm: Float32Array, sampleRate: number, kind: 'low' | 'click'): Uint8Array {
  // RBJ-Biquads 2. Ordnung (Q 0,707)
  const biquad = (type: 'lp' | 'hp', fc: number) => {
    const w0 = (2 * Math.PI * fc) / sampleRate, alpha = Math.sin(w0) / (2 * Math.SQRT1_2), cw = Math.cos(w0), a0 = 1 + alpha;
    const k = type === 'lp' ? (1 - cw) / 2 : (1 + cw) / 2;
    return { b0: k / a0, b1: (type === 'lp' ? 2 * k : -2 * k) / a0, b2: k / a0, a1: (-2 * cw) / a0, a2: (1 - alpha) / a0, x1: 0, x2: 0, y1: 0, y2: 0 };
  };
  // zweimal Hochpass: 24 dB/Oktave halten den Grundton eines lauten Basses heraus
  const stages = kind === 'low' ? [biquad('lp', 150)] : [biquad('hp', 2000), biquad('hp', 2000)];
  const nFrames = Math.floor(pcm.length / HOP);
  const odf = new Uint8Array(nFrames);
  let prev = 0;
  for (let f = 0; f < nFrames; f++) {
    let e = 0;
    for (let i = f * HOP; i < (f + 1) * HOP; i++) {
      let x = pcm[i];
      for (const q of stages) {
        const y = q.b0 * x + q.b1 * q.x1 + q.b2 * q.x2 - q.a1 * q.y1 - q.a2 * q.y2;
        q.x2 = q.x1; q.x1 = x; q.y2 = q.y1; q.y1 = y;
        x = y;
      }
      e += x * x;
    }
    const l = Math.log1p(100 * Math.sqrt(e / HOP));
    if (f > 0) odf[f] = Math.min(255, Math.round(Math.max(0, l - prev) * KICK_SCALE));
    prev = l;
  }
  return odf;
}

export function kickCurves(pcm: Float32Array, sampleRate: number): KickCurves {
  return { fps: sampleRate / HOP, low: bandOnsets(pcm, sampleRate, 'low'), click: bandOnsets(pcm, sampleRate, 'click') };
}

export interface KickScan {
  /** Verschiebung in Sekunden (positiv = Kick liegt später als das Raster). */
  shift: number;
  /** Stärke an der besten Lage geteilt durch den Median über alle Lagen (1 = keine Kick erkennbar). */
  contrast: number;
  /** Anzahl Beats im Bereich. */
  beats: number;
}

/**
 * Wo liegen die Kicks relativ zum Raster, für die Beats im Bereich [from, to) (Sekunden im Track)?
 * Gesucht wird die Lage, an der tiefer Einsatz und Klick zusammen am stärksten sind: so gewinnt die
 * Kick und nicht ein Basston kurz danach (Fabe Ger: Bass +77 ms, Kick −17 ms). Hebt sich der Klick
 * nicht ab (Sinus-Kick), zählt nur das tiefe Band.
 */
export function scanKick(c: KickCurves, grid: Pick<BeatGrid, 't0' | 'period'>, from: number, to: number, maxShift: number): KickScan {
  const { fps, low, click } = c;
  const steps = Math.round(maxShift * fps);
  const end = low.length / fps;
  const sum = (odf: Uint8Array, f: number, w: number) => { let x = 0; for (let k = -w; k <= w; k++) x += odf[f + k] ?? 0; return x; };
  // erster Beat im Bereich
  const k0 = Math.max(0, Math.ceil((from - grid.t0) / grid.period - 1e-9));
  const first = grid.t0 + k0 * grid.period;
  const L: number[] = [], C: number[] = [];
  let beats = 0;
  for (let s = -steps; s <= steps; s++) {
    let l = 0, cl = 0, n = 0;
    for (let t = first; t < to && t < end; t += grid.period) {
      const ts = t + s / fps;
      n++;
      if (ts < 0) continue;
      const f = Math.round(ts * fps);
      // kleines Fenster (±1 Frame) für den Anstieg im Bass, etwas breiter (±3) für den Klick
      l += sum(low, f, 1);
      cl += sum(click, f, 3);
    }
    beats = n;
    L.push(l); C.push(cl);
  }
  const med = (xs: number[]) => { const a = [...xs].sort((x, y) => x - y); return a[Math.floor(a.length / 2)]; };
  const cm = med(C);
  const useClick = cm > 0 && Math.max(...C) >= CLICK_CONTRAST * cm;
  const score = L.map((l, i) => (useClick ? l * C[i] : l));
  let best = 0;
  for (let i = 1; i < score.length; i++) if (score[i] > score[best]) best = i;
  const sm = med(score);
  return { shift: (best - steps) / fps, contrast: sm > 0 ? score[best] / sm : score[best] > 0 ? Infinity : 1, beats };
}

/**
 * Feinlage des Rasters über den ganzen Track, dazu wie eindeutig sie ist.
 * ambiguity: Anteil der 16-Takt-Abschnitte, deren eigene beste Lage mehr als 8 ms von der Lage
 * über den ganzen Track abweicht (erst ab vier Abschnitten, sonst 0). Grundlage für „Check by ear“.
 */
export function phaseScanCurves(c: KickCurves, grid: Pick<BeatGrid, 't0' | 'period'>, maxShift = Math.min(0.1, 0.2 * grid.period)): { shift: number; ambiguity: number } {
  const end = c.low.length / c.fps;
  const all = scanKick(c, grid, grid.t0, Infinity, maxShift);
  const seg = 16 * 4 * grid.period;
  let n = 0, off = 0;
  for (let from = grid.t0; from + seg <= end; from += seg) {
    const r = scanKick(c, grid, from, from + seg - 1e-6, maxShift);
    if (!(r.contrast > 1)) continue;
    n++;
    if (Math.abs(r.shift - all.shift) > 0.008) off++;
  }
  // Unter vier Abschnitten (gut zwei Minuten) lässt sich nichts Verlässliches sagen
  return { shift: all.shift, ambiguity: n >= 4 ? off / n : 0 };
}

export function phaseScan(pcm: Float32Array, sampleRate: number, grid: Pick<BeatGrid, 't0' | 'period'>, maxShift = Math.min(0.1, 0.2 * grid.period)) {
  return phaseScanCurves(kickCurves(pcm, sampleRate), grid, maxShift);
}

/**
 * Feinjustierung der Raster-Phase an den Kick-Einsätzen. Beat This! liefert Beats im 20-ms-Raster
 * und (je nach Material) mit bis zu 90 ms Versatz zum hörbaren Einsatz (PO-Test 7.12.).
 * Suchbereich ±100 ms (höchstens 1/5 Schlag). Gibt die Verschiebung in Sekunden zurück (positiv = später).
 */
export function refinePhase(pcm: Float32Array, sampleRate: number, grid: Pick<BeatGrid, 't0' | 'period'>, maxShift = Math.min(0.1, 0.2 * grid.period)): number {
  return phaseScan(pcm, sampleRate, grid, maxShift).shift;
}
