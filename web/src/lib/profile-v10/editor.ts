import type { CrateRecord } from "./crate";
import { usedMoments } from "./crate";

// Editor M2 (Boards M2Editor, M2MobEditor): Zustand aus der Datenbank (my_profile_v10)
export type V10Basics = {
  display_name: string;
  accent: string;
  photo_path: string | null;
  photo_style: "dots" | "bw";
  genres: string[];
  city: string;
};

export type V10State = {
  id: string;
  handle: string;
  status: "draft" | "published" | "withdrawn" | "suspended";
  live: boolean;
  draft: { basics: V10Basics; crate: CrateRecord[] };
  changed: { basics: boolean; crate: boolean };
  published_accent: string | null;
};

// Farben auf M2Basics_v3: Lilac, Orange, Mint, Lime, Pink
export const V10_COLORS: { v: string; name: string }[] = [
  { v: "#8C93FF", name: "Lilac" },
  { v: "#F0532A", name: "Orange" },
  { v: "#7FD9C4", name: "Mint" },
  { v: "#E4F45A", name: "Lime" },
  { v: "#F2A3C7", name: "Pink" },
];

export type EditorStatus = "error" | "changes" | "live" | "draft";

export function changeCount(s: V10State) {
  return (s.changed.basics ? 1 : 0) + (s.changed.crate ? 1 : 0);
}

export function changeText(n: number) {
  return n === 1 ? "1 change is" : `${n} changes are`;
}

// Was fehlt fürs Veröffentlichen? (Datenbank prüft dasselbe)
export function missing(s: V10State): ("photo" | "name" | "record")[] {
  const out: ("photo" | "name" | "record")[] = [];
  if (!s.draft.basics.photo_path) out.push("photo");
  if (!s.draft.basics.display_name.trim()) out.push("name");
  if (!s.draft.crate.length) out.push("record");
  return out;
}

// text: Desktop (M2Editor), short: mobil (M2MobEditor)
export function statusLine(s: V10State, error: boolean): { text: string; short: string; dot: string } {
  const live = s.live;
  const n = changeCount(s);
  if (error) return { text: live ? "LIVE · CAN’T PUBLISH YET" : "CAN’T PUBLISH YET", short: "CAN’T PUBLISH YET", dot: "#B4321A" };
  if (!live) return { text: "NOT LIVE YET", short: "NOT LIVE YET", dot: "#B9B9B4" };
  if (n > 0) return { text: "LIVE · CHANGES NOT PUBLISHED", short: "LIVE · CHANGES", dot: "#E4F45A" };
  return { text: "LIVE · UP TO DATE", short: "LIVE · UP TO DATE", dot: "#7FD9C4" };
}

// mobil kürzer: „8 records · 3 moments“
export function crateSubShort(crate: CrateRecord[]) {
  if (!crate.length) return "Add your first record";
  const m = new Set(crate.map((r) => r.moment)).size;
  return `${crate.length} ${crate.length === 1 ? "record" : "records"} · ${m} ${m === 1 ? "moment" : "moments"}`;
}

// Untertitel der Kiste im Editor: „8 records · Doors, Peak, Lights on, New“
export function crateSub(crate: CrateRecord[]) {
  if (!crate.length) return "Add your first record";
  const moments = usedMoments(crate).map((m) => m.label);
  return `${crate.length} ${crate.length === 1 ? "record" : "records"} · ${moments.join(", ")}`;
}

// Die acht festen Bereiche in Seitenreihenfolge (M2Editor). Ab P2 bis P4 werden sie nacheinander frei.
export const AREAS: { k: string; title: string; soonSub: string }[] = [
  { k: "crate", title: "Your crate", soonSub: "" },
  { k: "gigs", title: "Next gigs", soonSub: "Shows when you add a gig" },
  { k: "play", title: "How I play", soonSub: "Add a mix to show how you play a night" },
  { k: "chains", title: "Chains", soonSub: "Shows once you finish a chain or open a seat" },
  { k: "played", title: "Played at", soonSub: "Fills itself from past gigs, from 3 nights on" },
  { k: "notes", title: "Liner notes", soonSub: "A line in your words, plus a few facts" },
  { k: "links", title: "Elsewhere", soonSub: "Instagram, SoundCloud, RA, up to six" },
  { k: "booking", title: "Booking", soonSub: "How promoters reach you" },
];

// Schlüssel für die Editor-Seiten: Mit Cache Components bleiben besuchte Seiten erhalten (React Activity),
// ihr useState auch. Ändert sich der Stand in der Datenbank, baut der neue Schlüssel den Editor neu auf.
export function stateKey(s: V10State) {
  const t = JSON.stringify([s.handle, s.status, s.live, s.draft, s.changed]);
  let h = 0x811c9dc5;
  for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(36);
}
