// Selections (M2 Teil 2a): Personenfarben, White label, Texte für Seite und Story.
import { ROLE_COLOR, firstName, type Role } from "@/lib/chains";
import { SITE } from "@/lib/story";
import { ACCENTS } from "@/lib/accents";
import { unisonTones } from "@/lib/color";

export type SelPerson = { role: Role; name: string; handle: string | null; color: string | null; instagram: string | null };
export type SelEntry = { position: number; role: Role; title: string; artist: string; url: string; comment: string };
export type Selection = { id: string; title: string; target: number; completed_at: string; participants: SelPerson[]; entries: SelEntry[] };
export type ProfileSelection = {
  id: string; title: string; completed_at: string;
  me: SelPerson; other: SelPerson; tracks: { title: string; artist: string }[];
};

export const STAMPS = ["SAME WAVE", "PROMO ONLY", "NOT FOR SALE", "TEST PRESSING"] as const;
/** Stempel auf Cover und Story bei gleicher Farbe (PO 4.12.) */
export const UNISON_STAMP = "UNISON";

// Gleiche Akzentfarbe: White label (PO 19.11.2026), sonst die Akzente der Personen; ohne Seite die Rollenfarbe
/** Farben für Cover, Story und Poster. Gleiche Akzentfarbe: White label (Schwarz-Weiß mit Stempel). */
export function assetPalette(people: Pick<SelPerson, "role" | "color">[]) {
  const a = people.find((p) => p.role === "A")?.color ?? ROLE_COLOR.A;
  const b = people.find((p) => p.role === "B")?.color ?? ROLE_COLOR.B;
  const white = a.toLowerCase() === b.toLowerCase();
  return { white, A: white ? "#F4F4F1" : a, B: white ? "#BDBDB8" : b } as const;
}

/**
 * Farben für die Bedienung. Bei gleicher Akzentfarbe („Unison“) zwei Töne derselben Farbe:
 * A etwas heller, B etwas dunkler (PO 4.12., Board UnisonTones1 Variante 3). White label nur in Cover und Story.
 */
export function palette(people: Pick<SelPerson, "role" | "color">[]) {
  const a = people.find((p) => p.role === "A")?.color ?? ROLE_COLOR.A;
  const b = people.find((p) => p.role === "B")?.color ?? ROLE_COLOR.B;
  if (a.toLowerCase() !== b.toLowerCase()) return { white: false, unison: false, shared: null, A: a, B: b } as const;
  const t = unisonTones(a);
  return { white: false, unison: true, shared: a.toUpperCase(), A: t.A, B: t.B } as const;
}

/** Name der gemeinsamen Farbe („Lilac“) für den Unison-Hinweis */
export const accentName = (hex: string) => [...ACCENTS.day, ...ACCENTS.night].find((x) => x.hex === hex.toUpperCase())?.name ?? null;

// Stempel: zufällig pro Selection, aber fest (aus der ID abgeleitet)
export function stampFor(id: string) {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return STAMPS[h % STAMPS.length];
}

export const selectionTitle = (s: { title: string }, a: string, b: string) => s.title.trim() || `${firstName(a)} × ${firstName(b)}`;
export const selectionPath = (id: string) => `/s/${id}`;
export const selectionUrl = (id: string) => `${SITE}/s/${id}`;
export const pickLabel = (e: { position: number }, names: Record<Role, string>, role: Role) =>
  e.position === 1 ? `${firstName(names[role])} picked` : `${firstName(names[role])} answered`;
