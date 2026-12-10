// Drei Spuren der Decks-Ansicht (Boards Decks3 / Listen3): eine pro Person, darunter der Mix.
// Pro Spalte: wie laut die Tracks der Person dort laufen (Fader der Zeitleiste) und wer überwiegt.
import type { Envelope, Timeline } from "../../../../engine-types";

export function evalEnv(env: Envelope, t: number): number {
  if (!env.length) return 1;
  if (t <= env[0][0]) return env[0][1];
  for (let i = 1; i < env.length; i++) {
    const [t1, v1] = env[i];
    if (t <= t1) { const [t0, v0] = env[i - 1]; return t1 === t0 ? v1 : v0 + ((v1 - v0) * (t - t0)) / (t1 - t0); }
  }
  return env[env.length - 1][1];
}

/** owner[i]: zu welcher Spur Track i gehört (0 = erste Person, 1 = zweite). Ergebnis je Spalte. */
export function laneLevels(tl: Timeline, owner: (0 | 1)[], cols: number): { a: number[]; b: number[]; top: (0 | 1 | null)[] } {
  const a = new Array<number>(cols).fill(0), b = new Array<number>(cols).fill(0);
  for (let c = 0; c < cols; c++) {
    const t = ((c + 0.5) / cols) * tl.duration;
    for (const tr of tl.tracks) {
      if (t < tr.mixStart || t > tr.mixEnd) continue;
      const v = Math.max(0, Math.min(1, evalEnv(tr.fader, t)));
      if (owner[tr.index] === 0) a[c] = Math.max(a[c], v); else b[c] = Math.max(b[c], v);
    }
  }
  const top = a.map((x, c) => (x === 0 && b[c] === 0 ? null : x >= b[c] ? 0 : 1));
  return { a, b, top };
}

/** Gleichmäßiges „Rauschen“ pro Spalte, damit die Spur nach Musik aussieht (wie auf dem Board), stabil pro Mix */
export function texture(c: number, seed = 7): number {
  const x = Math.sin((c + 1) * 12.9898 + seed * 78.233) * 43758.5453;
  return x - Math.floor(x);
}
