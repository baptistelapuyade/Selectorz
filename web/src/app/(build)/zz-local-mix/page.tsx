import { Suspense } from "react";
import { CompleteWrap } from "./complete-wrap";
import { MixFlow } from "@/components/mix/mix-flow";
import { KofiAsk } from "@/components/mix/kofi-ask";
import type { Chain } from "@/lib/chains";
import type { MixView } from "@/lib/mix/types";

// Nur lokal für Vergleichsbilder (wird nach dem Lauf gelöscht)
const names = [["Ostkreuz Dub", "Halden"], ["Glass Floor", "Teodora"], ["Slow Motor", "Okon & Vale"], ["Harbour Lights", "Sena Ruiz"], ["Low Ceiling", "Mirea"], ["After Hours Choir", "Dalton Pike"]];
const chain = (me: "A" | "B"): Chain => ({
  id: "11111111-1111-4111-8111-111111111111", title: "Slow Sunday", state: "completed", target: 6, version: 1, my_role: me, my_turn: false, invite_open: false, public: true,
  participants: [
    { role: "A", name: "Luma Reyes", handle: "luma", me: me === "A", color: "#8C93FF" },
    { role: "B", name: "Kofi Mensah", handle: "kofi", me: me === "B", color: "#F0532A" },
  ],
  entries: names.map(([t, a], i) => ({ position: i + 1, role: i % 2 ? "B" : "A", title: t, artist: a, url: "https://soundcloud.com/x/y", comment: "", created_at: "2026-11-30T10:00:00Z" })),
});
const mix = (v: string): MixView => ({
  id: "22222222-2222-4222-8222-222222222222", chain_id: "11111111-1111-4111-8111-111111111111", mode: "one", state: "draft",
  mixer: { role: "A", name: "Luma Reyes" }, i_mix: v !== "kofi", recipe: {}, recipe_version: 0, length_s: null, link: null,
  tracks_asked: v === "asked" || v === "nudge" || v === "sent" || v === "kofisent", tracks_sent: v === "sent" || v === "kofisent",
  tracks_asked_at: "2026-11-27T10:00:00Z", tracks_sent_at: v === "sent" || v === "kofisent" ? new Date(Date.now() - 120000).toISOString() : null,
  tracks_reminded: false, tracks_remind_ok: v === "nudge",
});

async function Inner({ searchParams }: { searchParams: Promise<{ v?: string }> }) {
  const { v = "base" } = await searchParams;
  if (v === "complete") return <CompleteWrap c={{ ...chain("A"), public: false, participants: chain("A").participants.map((p) => ({ ...p, approved: p.role === "A" })) }} />;
  if (v === "kofi" || v === "kofisent") return <KofiAsk chain={chain("B")} mix={mix(v)} />;
  return <MixFlow chain={chain("A")} mix={mix(v)} email="luma@example.com" site="https://www.selectorz.art" />;
}

export default function Page(p: { searchParams: Promise<{ v?: string }> }) {
  return <Suspense fallback={null}><Inner {...p} /></Suspense>;
}
