// Stand des Mixes pro Runde auf Home (Boards M1cHomeRounds4_Mix, HomeRoundsMixLuma, HomeRoundsMixKofi).
// Schwarze Pill nur, wo die Person handeln muss: „Needs a yes“ (Kofi) und „Kofi asked for a change“ (Luma).
import { firstName } from "@/lib/chains";
import { changeShort, type ChangeKind } from "./kofi";

export type RoundMix = {
  state: "draft" | "pressed" | "sent" | "change_requested" | "approved";
  i_mix: boolean;
  sent_at: string | null;
  hidden: boolean;
  length_s: number | null;
  change: { blend: number; kind: ChangeKind | null; note: string | null } | null;
  /** Together: Back to back an zwei Laptops */
  mode?: "one" | "together";
  invited_at?: string | null;
  /** Together: die andere Person hat die Session seit der Einladung geöffnet */
  other_here?: boolean;
};
export type MixHomeKind = "pill" | "mixing" | "wait" | "mixed" | "public" | "paused";
export type MixHome = {
  kind: MixHomeKind;
  label: string;
  /** Aktion in der Tabelle (Desktop) bzw. im Knopf; null = keine */
  action: { label: string; mobile: string; href: string } | null;
  /** Zweite Zeile unter dem Titel */
  sub: string | null;
  /** gehört in „Your turn“ */
  turn: boolean;
};

const agoWords = (iso: string | null | undefined, now: number) => {
  if (!iso) return "";
  const m = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000));
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
};
const days = (iso: string | null, now: number) => (iso ? Math.max(0, Math.floor((now - new Date(iso).getTime()) / 864e5)) : 0);

/**
 * Für fertige Runden: was Home zum Mix zeigt. null = kein Mix-Thema
 * (Runde nicht fertig, oder ohne Mix noch nicht öffentlich: dann gilt der normale Status).
 */
export function mixHome(r: { id: string; state: string; public?: boolean; my_yes?: boolean; other: { name: string } | null; mix?: RoundMix | null }, now = Date.now()): MixHome | null {
  if (r.state !== "completed") return null;
  const other = firstName(r.other?.name ?? "");
  const m = r.mix;
  // Ohne Mix bietet Home das Mixen erst an, wenn die Selection öffentlich ist (AM-01)
  if (!m && !r.public) return null;
  // Zurückgezogen, während es einen Mix gibt (PO 10.12.): pausiert, bis wieder beide Ja sagen
  if (m && !r.public)
    return { kind: "paused", label: "Paused", action: m.i_mix && m.state !== "approved" ? { label: "Back to the mix", mobile: "Continue on your laptop", href: `/mix/${r.id}` } : { label: "Open the selection", mobile: "Open the selection", href: `/chain/${r.id}` }, sub: `${r.my_yes === false ? "You" : other} took back the yes · needs both yeses again`, turn: false };
  if (!m) return { kind: "public", label: "Public", action: { label: "Press it into a mix", mobile: "Press it into a mix", href: `/mix/${r.id}` }, sub: null, turn: false };
  // Together (Boards HomeRoundsMixLuma3_Together, M1cHomeRounds6_Together): eingeladen bzw. Einladung bekommen
  if (m.mode === "together" && (m.state === "draft" || m.state === "pressed"))
    return m.i_mix
      ? { kind: "wait", label: `Waiting for ${other}`, action: { label: "Back to the session", mobile: "Back to the session", href: `/mix/${r.id}` }, sub: `Invited ${other} ${agoWords(m.invited_at, now)}`.trim() + (m.other_here ? "" : " · not here yet"), turn: false }
      : { kind: "pill", label: "Invited", action: { label: "Join on your laptop", mobile: "Join on your laptop", href: `/mix/${r.id}` }, sub: `${other} invited you to mix together, back to back`, turn: true };
  switch (m.state) {
    case "draft":
    case "pressed":
      return m.i_mix
        ? { kind: "mixing", label: "Mixing", action: { label: "Back to the mix", mobile: "Continue on your laptop", href: `/mix/${r.id}` }, sub: "Saved on your laptop · not sent", turn: false }
        : { kind: "mixing", label: `${other} is mixing`, action: null, sub: `${other} is mixing it · you get an email`, turn: false };
    case "sent": {
      if (m.i_mix) {
        const d = days(m.sent_at, now);
        return { kind: "wait", label: `Waiting for ${other}`, action: null, sub: `Mix sent ${d === 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`}`, turn: false };
      }
      return { kind: "pill", label: "Needs a yes", action: { label: "Listen to the mix", mobile: "Listen to the mix", href: `/mix/${r.id}/listen` }, sub: `${other} pressed it into a mix`, turn: true };
    }
    case "change_requested": {
      if (!m.i_mix) return { kind: "wait", label: `Waiting for ${other}`, action: null, sub: `You asked for ${m.change ? changeShort(m.change).toLowerCase() : "a change"}`, turn: false };
      const b = m.change?.blend;
      return {
        kind: "pill",
        label: `${other} asked for a change`,
        action: { label: b ? `Fix blend ${b}` : "Fix the mix", mobile: "Fix it on your laptop", href: `/mix/${r.id}${b ? `?fix=${b}` : ""}` },
        sub: m.change ? `${changeShort(m.change)}${m.change.note ? ` · “${m.change.note}”` : ""}` : null,
        turn: true,
      };
    }
    case "approved":
      return { kind: "mixed", label: "Mixed", action: { label: "Share the mix", mobile: "Share the mix", href: `/s/${r.id}?story=mix` }, sub: m.hidden ? "Off your page · still on the other page" : "Live on both pages", turn: false };
  }
}
