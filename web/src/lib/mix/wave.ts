// Dot-Matrix-Wellenform wie auf den Boards („Platten laden“): 176 Spalten × 9 Reihen, runde 3-px-Punkte.
// Aus dem dekodierten Audio werden nur Spitzenwerte je Spalte behalten (Leistungsplan L7), kein Audio.

export const WAVE_COLS = 176;
export const WAVE_ROWS = 9;

/** Lautheit je Spalte (0..1), normiert auf die lauteste Spalte. */
export function wavePeaks(pcm: Float32Array, cols = WAVE_COLS): number[] {
  const out = new Array<number>(cols).fill(0);
  if (!pcm.length) return out;
  const step = pcm.length / cols;
  for (let c = 0; c < cols; c++) {
    const a = Math.floor(c * step), b = Math.max(a + 1, Math.floor((c + 1) * step));
    let sum = 0;
    for (let i = a; i < b; i++) sum += pcm[i] * pcm[i];
    out[c] = Math.sqrt(sum / (b - a));
  }
  const max = Math.max(...out);
  return max > 0 ? out.map((v) => Math.round((v / max) * 1000) / 1000) : out;
}

/** Ist der Punkt in Reihe r bei dieser Lautheit an? Gleiche Regel wie das Board. */
export const dotOn = (r: number, amp: number, rows = WAVE_ROWS) => Math.abs(r - (rows - 1) / 2) <= amp * 4.4 + 0.2;
