// Kofis Seiten und Änderungswünsche (Schritt 6): reine Helfer.
import { clockLong } from "./press";

export type ChangeKind = "shorter" | "longer" | "later" | "earlier";
export type MixChange = { blend: number; kind: ChangeKind | null; note: string | null };
export const CHANGE_KINDS: [ChangeKind, string, string][] = [["shorter", "Shorter", "→←"], ["longer", "Longer", "←→"], ["later", "Later", "→"], ["earlier", "Earlier", "←"]];
const WORD: Record<ChangeKind, string> = { shorter: "shorter", longer: "longer", later: "later", earlier: "earlier" };

/** „Blend 3, shorter.“ bzw. „Blend 3.“ */
export const changeText = (c: MixChange) => (c.kind ? `Blend ${c.blend}, ${WORD[c.kind]}.` : `Blend ${c.blend}.`);
/** „Blend 3 · Shorter“ */
export const changeShort = (c: { blend: number; kind: ChangeKind | null }) => (c.kind ? `Blend ${c.blend} · ${WORD[c.kind][0].toUpperCase()}${WORD[c.kind].slice(1)}` : `Blend ${c.blend}`);

/** Zeilen der Tracklist auf Kofis Seite: Track-Zeit (übernimmt) und Blend-Zeit danach. */
export function mixRows(tracks: { position: number; title: string; artist: string; role: "A" | "B"; comment?: string }[], cues: number[] | null, blends: number[] | null) {
  const present = tracks.filter((t) => (cues?.[t.position - 1] ?? 0) >= 0);
  return present.map((t, i) => ({
    ...t,
    at: cues?.[t.position - 1] != null && cues[t.position - 1] >= 0 ? clockLong(cues[t.position - 1]) : null,
    blend: i < present.length - 1 ? { n: i + 1, at: blends?.[i] != null ? clockLong(blends[i]) : null, sec: blends?.[i] ?? null } : null,
  }));
}

/** Initialen „Luma Reyes“ → „LR“ */
export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");
