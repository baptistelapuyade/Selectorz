// Aus erkannten Beats/Downbeats ein konstantes Raster, Phrasen, Energie pro Takt,
// Intro und Outro ableiten. Reine Funktionen.
import type { BarEnergy, BeatGrid } from '../types';
import { FPS } from './features';

const INLIER_S = 0.035;

function median(xs: number[]): number {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function linfit(k: number[], t: number[]): { a: number; p: number } {
  const n = k.length;
  let sk = 0, st = 0, skk = 0, skt = 0;
  for (let i = 0; i < n; i++) { sk += k[i]; st += t[i]; skk += k[i] * k[i]; skt += k[i] * t[i]; }
  const p = (n * skt - sk * st) / (n * skk - sk * sk);
  const a = (st - p * sk) / n;
  return { a, p };
}

export function medianBpm(beats: number[]): number {
  const d: number[] = [];
  for (let i = 1; i < beats.length; i++) d.push(beats[i] - beats[i - 1]);
  return 60 / median(d);
}

/**
 * Konstantes 4/4-Raster per robuster linearer Regression über alle Beats.
 * Ein BPM-Fehler von 0,1 % verschiebt nach 32 Takten schon ~60 ms – deshalb Regression
 * statt nur Median.
 */
export function fitGrid(beats: number[], downbeats: number[], duration: number): BeatGrid | null {
  if (beats.length < 8) return null;
  // 1) Grobe Periode: Median über 8-Beat-Spannen (Frame-Raster von 20 ms mittelt sich heraus)
  const spans: number[] = [];
  for (let i = 0; i + 8 < beats.length; i++) spans.push((beats[i + 8] - beats[i]) / 8);
  const pMed = median(spans.length ? spans : [60 / medianBpm(beats)]);
  // 2) Globale Suche über Periode und Phase: maximiere die Zahl der Beats auf dem Raster.
  //    Robust gegen einzelne falsche oder fehlende Beats (z. B. im Break).
  let best = { p: pMed, a: beats[0], score: -1 };
  const bins = 72;
  for (let s = -300; s <= 300; s++) {
    const p = pMed * (1 + s * 0.0001);
    const hist = new Float64Array(bins);
    for (const b of beats) {
      const ph = (((b / p) % 1) + 1) % 1;
      hist[Math.floor(ph * bins) % bins]++;
    }
    // Fensterbreite ≈ ±INLIER_S
    const w = Math.max(1, Math.round(((2 * INLIER_S) / p) * bins));
    for (let c = 0; c < bins; c++) {
      let sc = 0;
      for (let j = 0; j < w; j++) sc += hist[(c + j) % bins];
      if (sc > best.score) best = { p, a: ((c + w / 2) / bins) * p, score: sc };
    }
  }
  // 3) Indizes vergeben und mit den passenden Beats per Regression verfeinern
  let fit = { a: best.a, p: best.p };
  let idx: number[] = beats.map((b) => Math.round((b - fit.a) / fit.p));
  for (let iter = 0; iter < 4; iter++) {
    const k2: number[] = [];
    const t2: number[] = [];
    for (let i = 0; i < beats.length; i++) {
      if (Math.abs(beats[i] - (fit.a + fit.p * idx[i])) < INLIER_S) { k2.push(idx[i]); t2.push(beats[i]); }
    }
    if (k2.length < 8) break;
    fit = linfit(k2, t2);
    idx = beats.map((b) => Math.round((b - fit.a) / fit.p));
  }
  const resid = beats.map((b, i) => Math.abs(b - (fit.a + fit.p * idx[i])));
  const inliers = resid.filter((r) => r < INLIER_S).length;

  // Takt-Phase: Mehrheitsentscheid der Downbeats modulo 4
  const votes = [0, 0, 0, 0];
  for (const d of downbeats) {
    const k = Math.round((d - fit.a) / fit.p);
    votes[((k % 4) + 4) % 4]++;
  }
  let phase = 0;
  for (let i = 1; i < 4; i++) if (votes[i] > votes[phase]) phase = i;
  const total = votes.reduce((x, y) => x + y, 0);

  // erster Downbeat >= 0
  let k0 = Math.ceil(-fit.a / fit.p - 1e-9);
  while ((((k0 - phase) % 4) + 4) % 4 !== 0) k0++;
  const t0 = fit.a + fit.p * k0;
  const barCount = Math.max(0, Math.floor((duration - t0) / (4 * fit.p) + 1e-6));
  return {
    t0,
    period: fit.p,
    beatsPerBar: 4,
    barCount,
    residualMs: median(resid) * 1000,
    inlierShare: inliers / beats.length,
    downbeatConfidence: total ? votes[phase] / total : 0,
    phaseShiftMs: 0,
    phaseAmbiguity: 0,
  };
}

/** Wendet die Feinjustierung an (t0 verschieben, Taktzahl neu). */
export function applyPhaseShift(grid: BeatGrid, shift: number, duration: number): BeatGrid {
  let t0 = grid.t0 + shift;
  if (t0 < 0) t0 += 4 * grid.period;
  const barCount = Math.max(0, Math.floor((duration - t0) / (4 * grid.period) + 1e-6));
  return { ...grid, t0, barCount, phaseShiftMs: shift * 1000 };
}

/**
 * Feinjustierung der Raster-Phase an den Kick-Einsätzen.
 * Beat This! liefert Beats im 20-ms-Raster und (je nach Material) mit einigen ms Versatz
 * zum hörbaren Einsatz. Für taktgenaue Übergänge richten wir das Raster an den Kick-Einsätzen
 * aus (tiefes Band < 150 Hz zusammen mit dem Klick > 2 kHz, siehe phaseScan). Suchbereich ±100 ms (höchstens 1/5 Schlag): bei echten
 * Tracks lag das Raster bis 90 ms hinter der Kick, mit ±25 ms blieben 30–40 ms Versatz zwischen
 * zwei Tracks hörbar (PO-Test 7.12., Manuold/Jackfruit/Fugazi).
 * Gibt die Verschiebung in Sekunden zurück (positiv = später).
 */
export function refinePhase(pcm: Float32Array, sampleRate: number, grid: Pick<BeatGrid, 't0' | 'period'>, maxShift = Math.min(0.1, 0.2 * grid.period)): number {
  return phaseScan(pcm, sampleRate, grid, maxShift).shift;
}

/** Onset-Funktion eines Bands (RBJ-Biquads, Hüllkurve je hop Samples, positive log-Änderung). */
function bandOnsets(pcm: Float32Array, sampleRate: number, hop: number, kind: 'low' | 'click'): Float32Array {
  // RBJ-Biquads 2. Ordnung (Q 0,707)
  const biquad = (type: 'lp' | 'hp', fc: number) => {
    const w0 = (2 * Math.PI * fc) / sampleRate, alpha = Math.sin(w0) / (2 * Math.SQRT1_2), cw = Math.cos(w0), a0 = 1 + alpha;
    const k = type === 'lp' ? (1 - cw) / 2 : (1 + cw) / 2;
    return { b0: k / a0, b1: (type === 'lp' ? 2 * k : -2 * k) / a0, b2: k / a0, a1: (-2 * cw) / a0, a2: (1 - alpha) / a0, x1: 0, x2: 0, y1: 0, y2: 0 };
  };
  // low: Tiefpass 150 Hz (Kick und Bass) · click: zweimal Hochpass 2 kHz (der Klick am Anfang einer
  // Kick; ein Basston hat ihn kaum, und 24 dB/Oktave halten seinen Grundton heraus)
  const stages = kind === 'low' ? [biquad('lp', 150)] : [biquad('hp', 2000), biquad('hp', 2000)];
  const nFrames = Math.floor(pcm.length / hop);
  const env = new Float32Array(nFrames);
  for (let f = 0; f < nFrames; f++) {
    let e = 0;
    for (let i = f * hop; i < (f + 1) * hop; i++) {
      let x = pcm[i];
      for (const q of stages) {
        const y = q.b0 * x + q.b1 * q.x1 + q.b2 * q.x2 - q.a1 * q.y1 - q.a2 * q.y2;
        q.x2 = q.x1; q.x1 = x; q.y2 = q.y1; q.y1 = y;
        x = y;
      }
      e += x * x;
    }
    env[f] = Math.sqrt(e / hop);
  }
  const odf = new Float32Array(nFrames);
  for (let f = 1; f < nFrames; f++) odf[f] = Math.max(0, Math.log1p(100 * env[f]) - Math.log1p(100 * env[f - 1]));
  return odf;
}

/**
 * Wie refinePhase, liefert zusätzlich, wie eindeutig die gefundene Lage ist.
 * Die Lage ist die, an der tiefe Einsätze (< 150 Hz) und der Klick (über 2 kHz) zusammen am stärksten
 * sind: so gewinnt die Kick und nicht ein Basston kurz danach (Fabe Ger: Bass +77 ms, Kick −17 ms).
 * ambiguity: Anteil der 16-Takt-Abschnitte, deren eigene beste Lage mehr als 8 ms von der Lage
 * über den ganzen Track abweicht (erst ab vier Abschnitten, sonst 0). Grundlage für „Check by ear“.
 */
/** Ab diesem Verhältnis (stärkste Lage / Median) gilt der Klick als vorhanden. */
const CLICK_CONTRAST = 1.5;

export function phaseScan(pcm: Float32Array, sampleRate: number, grid: Pick<BeatGrid, 't0' | 'period'>, maxShift = Math.min(0.1, 0.2 * grid.period)): { shift: number; ambiguity: number } {
  const hop = 32; // ~1,5 ms bei 22 050 Hz
  const low = bandOnsets(pcm, sampleRate, hop, 'low');
  const click = bandOnsets(pcm, sampleRate, hop, 'click');
  const fps = sampleRate / hop;
  const steps = Math.round(maxShift * fps);
  const end = pcm.length / sampleRate;
  const sum = (odf: Float32Array, f: number, w: number) => { let x = 0; for (let k = -w; k <= w; k++) x += odf[f + k] ?? 0; return x; };
  // beste Verschiebung (in Frames) für die Beats im Bereich [from, to)
  const bestIn = (from: number, to: number) => {
    const L: number[] = [], C: number[] = [];
    for (let s = -steps; s <= steps; s++) {
      let l = 0, c = 0;
      for (let t = from + s / fps; t < to + s / fps && t < end; t += grid.period) {
        if (t < 0) continue;
        const f = Math.round(t * fps);
        // kleines Fenster (±1 Frame) für den Anstieg im Bass, etwas breiter (±3) für den Klick
        l += sum(low, f, 1);
        c += sum(click, f, 3);
      }
      L.push(l); C.push(c);
    }
    // Den Klick nur mitzählen, wenn er sich deutlich abhebt (Kick ohne Klick, z. B. reine Sinus-Kick: nur Bass)
    const sorted = [...C].sort((a, b) => a - b);
    const med = sorted[Math.floor(sorted.length / 2)];
    const useClick = med > 0 && sorted[sorted.length - 1] >= CLICK_CONTRAST * med;
    let best = 0, bestScore = -Infinity;
    for (let i = 0; i < L.length; i++) {
      const score = useClick ? L[i] * C[i] : L[i];
      if (score > bestScore) { bestScore = score; best = i - steps; }
    }
    return { best, bestScore };
  };
  const all = bestIn(grid.t0, Infinity);
  const seg = 16 * 4 * grid.period;
  let n = 0, off = 0;
  for (let from = grid.t0; from + seg <= end; from += seg) {
    const r = bestIn(from, from + seg);
    if (!(r.bestScore > 0)) continue;
    n++;
    if (Math.abs(r.best - all.best) / fps > 0.008) off++;
  }
  // Unter vier Abschnitten (gut zwei Minuten) lässt sich nichts Verlässliches sagen
  return { shift: all.best / fps, ambiguity: n >= 4 ? off / n : 0 };
}

export function barTime(grid: Pick<BeatGrid, 't0' | 'period'>, bar: number): number {
  return grid.t0 + bar * 4 * grid.period;
}

const dB = (x: number) => 10 * Math.log10(x + 1e-12);

/** Mittlere Bandleistung je Takt (dB). */
export function barEnergies(grid: BeatGrid, low: Float32Array, mid: Float32Array, high: Float32Array): BarEnergy[] {
  const out: BarEnergy[] = [];
  for (let b = 0; b < grid.barCount; b++) {
    const f0 = Math.max(0, Math.round(barTime(grid, b) * FPS));
    const f1 = Math.min(low.length, Math.round(barTime(grid, b + 1) * FPS));
    let l = 0, m = 0, h = 0;
    for (let f = f0; f < f1; f++) { l += low[f]; m += mid[f]; h += high[f]; }
    const n = Math.max(1, f1 - f0);
    out.push({ low: dB(l / n), mid: dB(m / n), high: dB(h / n) });
  }
  return out;
}

const total = (e: BarEnergy) => dB(10 ** (e.low / 10) + 10 ** (e.mid / 10) + 10 ** (e.high / 10));

function meanOf(xs: number[], from: number, to: number): number {
  const a = Math.max(0, from);
  const b = Math.min(xs.length, to);
  if (b <= a) return NaN;
  let s = 0;
  for (let i = a; i < b; i++) s += xs[i];
  return s / (b - a);
}

/** Versatz des 8-Takt-Phrasenrasters: dort, wo sich die Energie am stärksten ändert. */
export function phraseOffset(bars: BarEnergy[], phraseBars = 8): number {
  if (bars.length < phraseBars * 3) return 0;
  const nov: number[] = [0];
  for (let b = 1; b < bars.length; b++) {
    nov.push(
      Math.abs(bars[b].low - bars[b - 1].low) + Math.abs(bars[b].mid - bars[b - 1].mid) + Math.abs(bars[b].high - bars[b - 1].high),
    );
  }
  const score = (o: number) => {
    let s = 0, n = 0;
    for (let b = o; b < bars.length; b += phraseBars) if (b > 0) { s += nov[b]; n++; }
    return n ? s / n : 0;
  };
  let best = 0;
  let bestScore = score(0);
  for (let o = 1; o < phraseBars; o++) {
    const s = score(o);
    if (s > bestScore * 1.25 && s > bestScore) { best = o; bestScore = s; }
  }
  return best;
}

export interface Sections {
  introEndBar: number;
  outroStartBar: number;
  introSource: 'energy' | 'bass' | 'default';
  outroSource: 'energy' | 'bass' | 'default';
}

function medianOf(xs: number[], from: number, to: number): number {
  const a = xs.slice(Math.max(0, from), Math.min(xs.length, to)).sort((x, y) => x - y);
  if (!a.length) return NaN;
  const m = a.length >> 1;
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}

/**
 * Intro: ein ruhigerer Anfang (weniger Gesamtenergie, Mitten oder Bass als der Track
 * sonst hat), der an einer Phrasengrenze in den vollen Track springt. Gesucht wird nur in
 * den ersten 64 Takten. Viele Club-Tracks starten mit voller Energie; dann gibt es kein
 * Intro, und der Einstieg liegt am Anfang (`default`).
 * Outro: die ruhigere Strecke am Ende, ab einem Energieabfall an einer Phrasengrenze.
 * Ein kurzer Break mitten im Track zählt nicht, weil danach wieder alles voll ist.
 */
export function detectSections(bars: BarEnergy[], offset: number, phraseBars = 8): Sections {
  const n = bars.length;
  const tot = bars.map(total);
  const low = bars.map((b) => b.low);
  const mid = bars.map((b) => b.mid);
  const fullTot = medianOf(tot, 0, n);
  const fullMid = medianOf(mid, 0, n);
  const sortedLow = [...low].sort((a, b) => a - b);
  const fullLow = sortedLow[Math.floor(sortedLow.length * 0.8)] ?? 0;
  const starts: number[] = [];
  for (let p = offset; p < n; p += phraseBars) starts.push(p);
  const P = phraseBars;
  const quiet = (from: number, to: number) =>
    fullTot - medianOf(tot, from, to) >= 3 || fullMid - medianOf(mid, from, to) >= 6 || fullLow - medianOf(low, from, to) >= 6;

  let introEndBar = -1;
  let introSource: Sections['introSource'] = 'default';
  for (const p of starts) {
    if (p < P || p > Math.min(64, 0.4 * n)) continue;
    if (!quiet(0, p)) continue;
    const jump = Math.max(meanOf(tot, p, p + P) - meanOf(tot, p - P, p), meanOf(mid, p, p + P) - meanOf(mid, p - P, p));
    const lowJump = meanOf(low, p, p + P) - meanOf(low, p - P, p);
    const bassIn = lowJump >= 3 || (meanOf(low, p - P, p) < fullLow - 6 && meanOf(low, p, p + P) >= fullLow - 3);
    if (jump >= 3) { introEndBar = p; introSource = 'energy'; break; }
    if (bassIn) { introEndBar = p; introSource = 'bass'; break; }
  }
  if (introEndBar < 0) introEndBar = starts[0] ?? 0;

  let outroStartBar = -1;
  let outroSource: Sections['outroSource'] = 'default';
  for (const p of starts) {
    if (p > n - 16 || p < 0.6 * n) continue;
    if (!quiet(p, n)) continue;
    const drop = Math.max(meanOf(tot, p - P, p) - meanOf(tot, p, p + P), meanOf(mid, p - P, p) - meanOf(mid, p, p + P));
    const lowDrop = meanOf(low, p - P, p) - meanOf(low, p, p + P);
    const bassOut = lowDrop >= 3 || (meanOf(low, p - P, p) >= fullLow - 3 && meanOf(low, p, p + P) < fullLow - 6);
    if (drop >= 3) { outroStartBar = p; outroSource = 'energy'; break; }
    if (bassOut) { outroStartBar = p; outroSource = 'bass'; break; }
  }
  if (outroStartBar < 0) {
    const cands = starts.filter((p) => p <= n - 32);
    outroStartBar = cands.length ? cands[cands.length - 1] : Math.max(0, n - 16);
  }
  return { introEndBar, outroStartBar, introSource, outroSource };
}

/** Energie pro Beat in drei Bändern (dB), ab dem frühesten Rasterbeat >= 0. */
function beatEnergies(t0: number, period: number, low: Float32Array, mid: Float32Array, high: Float32Array) {
  const first = t0 - Math.floor(t0 / period) * period;
  const nb = Math.max(0, Math.floor((low.length / FPS - first) / period) - 1);
  const e = [new Float64Array(nb), new Float64Array(nb), new Float64Array(nb)];
  for (let j = 0; j < nb; j++) {
    const f0 = Math.round((first + j * period) * FPS);
    const f1 = Math.max(f0 + 1, Math.round((first + (j + 1) * period) * FPS));
    let l = 0, m = 0, h = 0;
    for (let f = f0; f < f1; f++) { l += low[f]; m += mid[f]; h += high[f]; }
    const c = f1 - f0;
    e[0][j] = dB(l / c); e[1][j] = dB(m / c); e[2][j] = dB(h / c);
  }
  return { first, e, nb };
}

/** Wie viele der 12 stärksten Energiewechsel auf Phrasengrenzen liegen (je Versatz 0–7). */
function phraseAlignment(e: Float64Array[], nb: number, phase: number, phraseBars = 8): number[] {
  const nbar = Math.floor((nb - phase) / 4);
  const bar = (k: number, band: number) => {
    let s = 0;
    for (let j = 0; j < 4; j++) s += e[band][phase + 4 * k + j];
    return s / 4;
  };
  const nov: Array<[number, number]> = [];
  for (let k = 1; k < nbar; k++) {
    let v = 0;
    for (let band = 0; band < 3; band++) v += Math.abs(bar(k, band) - bar(k - 1, band));
    nov.push([v, k]);
  }
  nov.sort((a, b) => b[0] - a[0]);
  const counts = new Array(phraseBars).fill(0);
  for (const [, k] of nov.slice(0, 12)) counts[k % phraseBars]++;
  return counts;
}

/**
 * Prüft die „Eins“: Beat This! verwechselt bei manchen Tracks die Takthälften (Eins auf
 * Beat 3). Club-Tracks beginnen fast immer mit der Eins, und ihre großen Energiewechsel
 * liegen auf 8-Takt-Grenzen. Wenn das Raster ab dem ersten Beat deutlich besser zu den
 * Phrasen passt als das Raster des Modells, nehmen wir den ersten Beat als Eins.
 */
export function chooseBarPhase(
  grid: BeatGrid,
  low: Float32Array,
  mid: Float32Array,
  high: Float32Array,
  duration: number,
): { grid: BeatGrid; changed: boolean } {
  const { first, e, nb } = beatEnergies(grid.t0, grid.period, low, mid, high);
  const model = Math.round((grid.t0 - first) / grid.period) % 4;
  if (model === 0 || nb < 64) return { grid, changed: false };
  const atStart = phraseAlignment(e, nb, 0)[0];
  const modelBest = Math.max(...phraseAlignment(e, nb, model));
  if (atStart >= 6 && atStart >= modelBest + 2) {
    const barCount = Math.max(0, Math.floor((duration - first) / (4 * grid.period) + 1e-6));
    return { grid: { ...grid, t0: first, barCount }, changed: true };
  }
  return { grid, changed: false };
}
