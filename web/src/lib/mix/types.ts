import type { Role } from "@/lib/chains";

// Was mix_view liefert (Migrationen 20261201120000_mixes, 20261201150000_mix_records)
export type MixView = {
  id: string;
  chain_id: string;
  mode: "one" | "together";
  state: "draft" | "pressed" | "sent" | "change_requested" | "approved";
  mixer: { role: Role; name: string };
  /** Selection zurückgezogen: Senden und Freigabe gesperrt (PR 8a) */
  paused?: boolean;
  /** ich selbst habe das Ja zurückgenommen */
  paused_by_me?: boolean;
  i_mix: boolean;
  recipe: Record<string, unknown>;
  recipe_version: number;
  length_s: number | null;
  link: string | null;
  note?: string | null;
  sent_at?: string | null;
  approved_at?: string | null;
  cues?: number[] | null;
  blends?: number[] | null;
  changed_blends?: number[];
  last_change?: { blend: number; kind: "shorter" | "longer" | "later" | "earlier" | null; note: string | null; created_at: string } | null;
  hidden_for_me?: boolean;
  tracks_asked: boolean;
  tracks_sent: boolean;
  tracks_asked_at: string | null;
  tracks_sent_at: string | null;
  tracks_reminded: boolean;
  tracks_remind_ok: boolean;
  /** Together: ich habe die Decks */
  decks_mine?: boolean;
  /** Together: die andere Person hat die Decks */
  decks_holder?: boolean;
  decks_asked_by_me?: boolean;
  decks_asked_by_other?: boolean;
  decks_ask_at?: string | null;
  ready_me?: boolean;
  ready_count?: number;
};

export const mixPath = (chain: string) => `/mix/${chain}`;
export const askPath = (chain: string) => `/mix/${chain}/ask`;
export const listenPath = (chain: string) => `/mix/${chain}/listen`;

/** Nachricht für „Ask Kofi for his tracks“ (Board „Platten laden“), editierbar. */
export function askMessage(o: { other: string; title: string; tracks: { position: number; title: string; artist: string }[]; url: string }) {
  const lines = o.tracks.map((t) => `${String(t.position).padStart(2, "0")} · ${t.artist} – ${t.title}`);
  const n = o.tracks.length === 3 ? "three" : String(o.tracks.length);
  return `Hey ${o.other}, I'm turning ${o.title} into a mix on Selectorz. Can you send me your ${n} tracks? WAV or AIFF if you have them, MP3 is fine too.\n\n${lines.join("\n")}\n\n${o.url}`;
}
