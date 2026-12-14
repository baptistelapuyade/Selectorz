"use client";
// Mix it together (Back to back, AM-20 bis AM-24): ein Ablauf für beide Browser.
// Host: Einladen → Platten kommen an → Build the mix → Decks → Ready → Pressen (Press) → Link → live.
// Gast: Dazukommen → eigene drei ablegen (gehen direkt zum Host) → Decks/Mithören → Ready → warten → live.
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { switchToOne } from "@/app/(build)/mix/actions";
import { track as log } from "@/components/analytics";
import { firstName, type Chain, type Entry } from "@/lib/chains";
import { palette, selectionTitle } from "@/lib/selection";
import type { MixView } from "@/lib/mix/types";
import { useTogether } from "@/lib/mix/together/use-together";
import type { Who } from "@/lib/mix/together/protocol";
import { MixHeader, type MixStep } from "../mix-header";
import { Press } from "../press";
import { initials, type PillPerson, type Presence } from "./parts";
import { TogetherDecks } from "./together-decks";
import { GuestRecords, HostRecords, JoinMobile } from "./together-records";
import { MixCard, TogetherNoDirect, TogetherPressGuest, TogetherReady, TogetherReconnect } from "./together-states";

export function TogetherFlow({ chain, mix, email, site }: { chain: Chain; mix: MixView; email: string; site: string }) {
  const router = useRouter();
  const t = useTogether(chain, mix);
  const { who, view, linkState, studio, studioState, sessionState, session } = t;
  const people = chain.participants;
  const me = people.find((p) => p.me)!;
  const other = people.find((p) => !p.me)!;
  const o = firstName(other.name);
  const nameOf = (r: "A" | "B") => people.find((p) => p.role === r)?.name ?? "";
  const col = palette(people.map((p) => ({ role: p.role, color: p.color ?? null })));
  const title = selectionTitle(chain, nameOf("A"), nameOf("B"));
  const colorOf = (e: Entry) => col[e.role];
  const hostP = who === "host" ? me : other;
  const guestP = who === "host" ? other : me;
  const names: Record<Who, string> = { host: firstName(hostP.name), guest: firstName(guestP.name) };
  const colors: Record<Who, string> = { host: col[hostP.role], guest: col[guestP.role] };
  const [, startSwitch] = useTransition();
  const doSwitch = () => startSwitch(async () => { await switchToOne(chain.id); });

  // Präsenz für die Pills
  const otherPresence: Presence = linkState.other ? "online" : linkState.everOpen ? "offline" : "away";
  const pills: PillPerson[] = [hostP, guestP].map((p) => ({ name: p.name, color: col[p.role], me: p.me, presence: p.me ? "online" : otherPresence }));

  // Gast hört über den Audiostrom mit (Variante A)
  const audio = useRef<HTMLAudioElement>(null);
  useEffect(() => { if (audio.current) audio.current.srcObject = t.stream; if (t.stream) void audio.current?.play().catch(() => {}); }, [t.stream]);

  // ───────── Host: bauen, nach Abbruch neu bauen ─────────
  const [building, setBuilding] = useState(false);
  const [flash, setFlash] = useState("");
  const built = useRef(false);
  const positions = useMemo(() => chain.entries.map((e) => e.position), [chain.entries]);
  const allHere = positions.every((p) => sessionState.slots[p]?.status === "ready");
  const build = async () => {
    if (!studio || building) return;
    const first = !built.current;
    setBuilding(true); setFlash("");
    const v = (await t.refresh()) ?? view;
    await studio.build(positions, v.recipe, v.recipe_version);
    setBuilding(false);
    if (studio.state.phase === "error") { setFlash(studio.state.error === "memory" ? "Your laptop is out of breath. Close a few tabs and reload." : studio.state.error ?? ""); return; }
    built.current = true;
    // Wer baut, hat die Decks (Board Load3)
    if (first && !v.decks_mine) await t.decks.take();
    log("mix_built", { tracks: positions.length, together: true });
  };
  useEffect(() => {
    if (who === "host" && built.current && allHere && studioState?.phase === "idle" && linkState.conn === "open" && !building) void build();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [who, allHere, studioState?.phase, linkState.conn]);

  // ───────── Schritt ─────────
  const [readyView, setReadyView] = useState(!!view.ready_me);
  const live = view.state === "approved";
  const pressedOrLater = view.state === "pressed" || live;
  const bothReady = (view.ready_count ?? 0) >= 2;
  useEffect(() => { if (who === "guest" && live) router.push(`/mix/${chain.id}/listen`); }, [who, live, router, chain.id]);

  const sayReady = async () => { await t.decks.ready(true); setReadyView(true); };
  const back = async () => { await t.decks.ready(false); setReadyView(false); };

  const hasMix = who === "host" ? !!studioState?.timeline && studioState.phase !== "idle" : !!t.ctl.s.timeline;
  const pressing = who === "host" && (bothReady || pressedOrLater) && hasMix;
  const step: MixStep = pressing || readyView ? 4 : hasMix ? 3 : 1;
  const strip = ["AUTOMIX", title.toUpperCase(), `${nameOf("A").toUpperCase()} × ${nameOf("B").toUpperCase()}`, "TOGETHER, LIVE",
    linkState.conn === "open" ? (step === 3 ? "BACK TO BACK" : "BOTH ONLINE") : linkState.conn === "lost" ? `${o.toUpperCase()} DROPPED OUT` : linkState.conn === "failed" ? "CAN’T CONNECT" : `${o.toUpperCase()} NOT HERE YET`];
  const header = <MixHeader strip={strip} step={step} reach={hasMix ? 3 : 1} onStep={(n) => { if (n === 3 && readyView) void back(); }} closeHref={`/chain/${chain.id}`} ticks={false} />;

  const tl = who === "host" ? studioState?.timeline : t.ctl.s.timeline;
  const card = tl ? <MixCard title={title} duration={tl.duration} bpm={tl.masterBpm} blends={tl.transitions.length} tweaked={0} /> : null;
  const invite = `Hey ${o}, let’s mix ${title} together on Selectorz, back to back. Open this on your laptop and bring your three tracks, I’ll be there.\n\n${site}/mix/${chain.id}`;
  const owner = useMemo(() => (tl ? tl.tracks.map((_, i) => (chain.entries.find((e) => e.position === (who === "host" ? studioState?.positions : t.ctl.s.positions)?.[i])?.role === hostP.role ? 0 : 1) as 0 | 1) : []), [tl, chain.entries, who, studioState?.positions, t.ctl.s.positions, hostP.role]);
  const titles = (who === "host" ? studioState?.positions : t.ctl.s.positions)?.map((p) => chain.entries.find((e) => e.position === p)?.title ?? "") ?? [];

  const onFile = (p: number, f: File) => { session.put(p, f); if (who === "host") studio?.invalidate(); };
  const onFiles = (fl: FileList | null) => {
    const files = Array.from(fl ?? []);
    if (!files.length) return;
    const mine = chain.entries.filter((e) => e.role === me.role);
    session.drop(files, mine.map((e) => ({ position: e.position, title: e.title, artist: e.artist })), mine.map((e) => e.position));
  };

  let body: React.ReactNode;
  if (linkState.conn === "failed") {
    body = <TogetherNoDirect other={o} people={pills} onRetry={() => t.link.retry()} onSwitch={doSwitch} kicker={`STEP 01 · ${title.toUpperCase()} · TOGETHER`} />;
  } else if (linkState.conn === "lost" && !live) {
    body = <TogetherReconnect other={o} people={pills} host={who === "host"} busy={false} onRetry={() => t.link.retry()} onSwitch={doSwitch} />;
  } else if (pressing && studio && studioState) {
    const ePos = studioState.positions;
    const tracks = ePos.map((p) => chain.entries.find((e) => e.position === p)!).map((e) => ({ title: e.title, artist: e.artist, position: e.position }));
    return (
      <div className="flex flex-1 flex-col">
        <JoinMobile chain={chain} title={title} email={email} colors={{ A: col.A, B: col.B }} otherOnline={linkState.other} host />
        <div className="hidden flex-1 flex-col md:flex">
          <Press studio={studio} s={studioState} mix={{ ...view, i_mix: true }} chainId={chain.id} title={title} pair={`${firstName(nameOf("A"))} × ${firstName(nameOf("B"))}`.toUpperCase()}
            tracks={tracks} colors={{ A: col.A, B: col.B }} otherColor={col[other.role]} other={o}
            onStep={() => {}}
            together={{
              onStage: (st, f) => t.sendPress(st === "done" ? "upload" : "press", st === "beats" ? f / 3 : st === "blends" ? (1 + f) / 3 : st === "file" ? (2 + f) / 3 : 1),
              // Erst den eigenen Stand auf „live“ holen, dann Kofi Bescheid geben (Kofi wechselt danach die Seite)
              onLive: () => { void t.changed().then(() => t.sendPress("live", 1)); },
            }} />
        </div>
      </div>
    );
  } else if (who === "guest" && (bothReady || pressedOrLater)) {
    const st = t.press?.stage === "live" || live ? "live" : t.press?.stage === "upload" || view.state === "pressed" ? "upload" : "press";
    body = <TogetherPressGuest host={names.host} people={pills} card={card} stage={st} progress={t.press?.progress ?? 0} />;
  } else if (readyView && hasMix) {
    body = (
      <TogetherReady people={pills} host={names.host} busy={t.busyRpc}
        me={{ name: me.name, initials: initials(me.name), color: col[me.role] }} other={{ name: other.name, first: o, initials: initials(other.name), color: col[other.role] }}
        readyMe={!!view.ready_me} readyOther={(view.ready_count ?? 0) - (view.ready_me ? 1 : 0) > 0} readySince="just now" card={card}
        onBack={() => void back()} />
    );
  } else if (hasMix) {
    body = (
      <TogetherDecks ctl={t.ctl} mine={!!view.decks_mine} me={who} names={names} colors={colors} owner={owner} titles={titles} people={pills} logs={t.logs}
        askedByOther={!!view.decks_asked_by_other} askedByMe={!!view.decks_asked_by_me} busy={t.busyRpc} readyMe={!!view.ready_me}
        onTake={() => void t.decks.take()} onAnswer={(h) => void t.decks.answer(h)} onPass={() => void t.decks.pass()} onReady={() => void sayReady()} />
    );
  } else if (who === "host") {
    body = <HostRecords chain={chain} title={title} people={pills} colorOf={colorOf} state={sessionState} onFile={onFile} onFiles={onFiles}
      otherOnline={linkState.other} joined={linkState.everOpen} invite={invite} onBuild={() => void build()} building={building || studioState?.phase === "planning" || studioState?.phase === "stretching"}
      arriving={(p) => (sessionState.slots[p]?.status === "reading" ? sessionState.slots[p]!.progress : null)} flash={flash} />;
  } else {
    body = <GuestRecords chain={chain} title={title} people={pills} colorOf={colorOf} state={sessionState} onFile={onFile} onFiles={onFiles} sent={t.sent} />;
  }

  return (
    <div className="flex flex-1 flex-col" data-testid="together" data-who={who} data-conn={linkState.conn}>
      {header}
      <JoinMobile chain={chain} title={title} email={email} colors={{ A: col.A, B: col.B }} otherOnline={linkState.other} host={who === "host"} />
      {body}
      {who === "guest" && <audio ref={audio} autoPlay data-testid="together-audio" className="hidden" />}
    </div>
  );
}
