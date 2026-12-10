// Mix als Punkte-Raster (Boards DeskSelectionMix_V2Punkte, SelectionMix3): jeder Track in seiner Länge
// in seiner Personenfarbe, die Blends als geordnetes Raster aus Punkten beider Farben.
// Reine Logik ohne Audio: Höhen sind eine ruhige Pseudo-Kurve (Selectorz speichert kein Audio).
import type { Role } from "@/lib/chains";

export type MixSpan = { position: number; role: Role; title: string; artist: string; start: number; end: number };
export type RasterCell = { role: Role; on: boolean };

const BAYER = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

/**
 * Abschnitte pro Track aus den Startzeiten (cues, Sekunden, -1 = fehlt) und der Länge.
 * Fehlende Tracks fallen weg; ohne cues werden die Tracks gleich lang verteilt.
 */
export function mixSpans(entries: { position: number; role: Role; title: string; artist: string }[], cues: number[] | null, length: number): MixSpan[] {
  const len = Math.max(1, length);
  const present = entries
    .map((e) => ({ e, at: cues?.[e.position - 1] }))
    .filter((x) => cues == null || (x.at != null && x.at >= 0));
  if (!present.length) return [];
  const starts = cues == null ? present.map((_, i) => (i * len) / present.length) : present.map((x) => Math.min(len, x.at!));
  return present.map((x, i) => ({ ...x.e, start: starts[i], end: i < present.length - 1 ? Math.max(starts[i], starts[i + 1]) : len }));
}

/** Blend-Marken in Prozent der Mix-Länge (B1 … B5). Ohne gespeicherte Blends: Übergang an der Startzeit des nächsten Tracks. */
export function blendMarks(spans: MixSpan[], blends: number[] | null, length: number) {
  const len = Math.max(1, length);
  return spans.slice(1).map((s, i) => {
    const at = blends?.[i] != null && blends[i] >= 0 ? blends[i] : s.start;
    return { n: i + 1, at, pct: Math.min(100, Math.max(0, (at / len) * 100)) };
  });
}

/**
 * Raster mit cols × rows Zellen, zeilenweise von oben. Die letzten 18 % jedes Tracks (vor dem nächsten)
 * rastern in die Farbe des nächsten Tracks, wie ein Halftone-Verlauf.
 */
export function mixRaster(spans: MixSpan[], length: number, cols: number, rows: number): RasterCell[] {
  if (!spans.length || cols < 1 || rows < 1) return [];
  const len = Math.max(1, length);
  const out: RasterCell[] = [];
  const colInfo = Array.from({ length: cols }, (_, c) => {
    const t = ((c + 0.5) / cols) * len;
    let k = spans.findIndex((s) => t >= s.start && t < s.end);
    if (k < 0) k = spans.length - 1;
    const s = spans[k];
    const fr = s.end > s.start ? (t - s.start) / (s.end - s.start) : 0;
    const amp = 0.45 + 0.5 * Math.abs(Math.sin(c * 0.37) * Math.cos(c * 0.11 + k));
    return { k, fr, h: Math.max(2, Math.round(amp * rows)) };
  });
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const { k, fr, h } = colInfo[c];
      let role = spans[k].role;
      if (k < spans.length - 1 && fr > 0.82) {
        const p = (fr - 0.82) / 0.18;
        if (BAYER[r % 4][c % 4] / 16 < p) role = spans[k + 1].role;
      }
      out.push({ role, on: r >= rows - h });
    }
  return out;
}

/** Abschnitt (Track), der zur Spalte c gehört – für Klick auf das Raster */
export function spanAtPct(spans: MixSpan[], length: number, pct: number) {
  const t = Math.min(1, Math.max(0, pct)) * Math.max(1, length);
  return spans.find((s) => t >= s.start && t < s.end) ?? spans[spans.length - 1] ?? null;
}
