"use client";
import { HostRecords, GuestRecords, JoinMobile } from "@/components/mix/together/together-records";
import { TogetherDecks } from "@/components/mix/together/together-decks";
import { MixCard, TogetherNoDirect, TogetherPressGuest, TogetherReady, TogetherReconnect } from "@/components/mix/together/together-states";
import { Press } from "@/components/mix/press";
import { Rounds } from "@/components/home/rounds";
import { MixHeader } from "@/components/mix/mix-header";
import { wavePeaks } from "@/lib/mix/wave";
import type { Chain, Round } from "@/lib/chains";
import type { MixView } from "@/lib/mix/types";
import type { PillPerson } from "@/components/mix/together/parts";

const ID = "c0ffee00-0000-4000-8000-000000000001";
const T = [["Ostkreuz Dub", "Halden"], ["Glass Floor", "Teodora"], ["Slow Motor", "Okon & Vale"], ["Harbour Lights", "Sena Ruiz"], ["Low Ceiling", "Mirea"], ["After Hours Choir", "Dalton Pike"]];
const entries = T.map(([t, a], i) => ({ position: i + 1, role: (i % 2 ? "B" : "A") as "A" | "B", title: t, artist: a, url: "", comment: "", created_at: "2026-12-01T10:00:00Z" }));
const chain = (meA: boolean): Chain => ({ id: ID, title: "Slow Sunday", state: "completed", target: 6, version: 6, my_role: meA ? "A" : "B", my_turn: false, invite_open: false, public: true,
  participants: [{ role: "A", name: "Luma Reyes", handle: "luma", me: meA, approved: true, color: "#8C93FF" }, { role: "B", name: "Kofi Mensah", handle: "kofi", me: !meA, approved: true, color: "#F0532A" }], entries });
const LUMA = "#8C93FF", KOFI = "#F0532A";
const colorOf = (e: { role: "A" | "B" }) => (e.role === "A" ? LUMA : KOFI);
const peaks = (seed: number) => wavePeaks(Float32Array.from({ length: 22050 * 4 }, (_, i) => Math.sin(i / (30 + seed)) * (0.3 + 0.7 * Math.abs(Math.sin(i / 9000 + seed)))));
const ana = (bars: number) => ({ bpm: 122, phraseBars: 16, grid: { barCount: bars, residualMs: 3, inlierShare: 0.95, downbeatConfidence: 0.9, period: 0.49, t0: 0 }, duration: 300 }) as never;
const slot = (p: number, status: string, progress = 1, bars = 220) => ({ position: p, status, progress, peaks: status === "empty" ? undefined : peaks(p), analysis: status === "ready" ? ana(bars) : undefined, file: status === "empty" ? undefined : new File([], `${p}.wav`) });
const slots = (o: Record<number, [string, number?]>) => ({ slots: Object.fromEntries(entries.map((e) => [e.position, slot(e.position, o[e.position]?.[0] ?? "empty", o[e.position]?.[1] ?? 1, [220, 223, 226, 229, 232, 235][e.position - 1])])), guesses: [] }) as never;
const people = (kofiMe: boolean, kofi: PillPerson["presence"], luma: PillPerson["presence"] = "online"): PillPerson[] => [
  { name: "Luma Reyes", color: LUMA, me: !kofiMe, presence: luma }, { name: "Kofi Mensah", color: KOFI, me: kofiMe, presence: kofi }];

// Zeitleiste 31:12 mit fünf Blends
const starts = [290, 600, 920, 1240, 1560], bars = [32, 32, 64, 8, 32], styles = ["blend", "quick", "blend", "blend", "blend"];
const tl = {
  masterBpm: 121, barSeconds: 60 / 121 * 4, duration: 1872,
  tracks: entries.map((_, i) => { const s = i ? starts[i - 1] : 0, e = i < 5 ? starts[i] + 40 : 1872; return { index: i, id: String(i + 1), mixStart: s, mixEnd: e, fader: [[s, i ? 0 : 1], [s + 40, 1], [e - 40, 1], [e, i < 5 ? 0 : 1]] }; }),
  transitions: starts.map((s, i) => ({ index: i, from: i, to: i + 1, outBar: 100, inBar: 1, bars: bars[i], style: styles[i], bassSwapOn: true, start: s, bassSwap: s + 20, end: s + 40 })),
} as never;
const mirror = { phase: "ready" as const, timeline: tl, positions: [1, 2, 3, 4, 5, 6], playing: true, loop: null, busy: false, version: 4 };
const ctl = { s: mirror, position: () => 620, play() {}, pause() {}, playFrom() {}, toggleLoop() {}, edit: async () => null };
const now = Date.now();
const logs = [
  { who: "host" as const, at: now - 2000, e: { k: "edit" as const, index: 1, patch: { style: "quick" as const, bars: 8 as const } } },
  { who: "host" as const, at: now - 20000, e: { k: "edit" as const, index: 1, patch: { bars: 32 as const, style: "blend" as const } } },
  { who: "guest" as const, at: now - 120000, e: { k: "pass" as const } },
  { who: "guest" as const, at: now - 180000, e: { k: "edit" as const, index: 3, patch: { outBarDelta: 1 } } },
];
const card = <MixCard title="Slow Sunday" duration={1840} bpm={121} blends={5} tweaked={0} />;
const mixv = (o: Partial<MixView>): MixView => ({ id: "m1", chain_id: ID, mode: "together", state: "pressed", mixer: { role: "A", name: "Luma Reyes" }, i_mix: true, recipe: {}, recipe_version: 3, length_s: 1872, link: "https://soundcloud.com/lumareyes/slow-sunday/s-7Hq2Kx", note: null, sent_at: null, cues: [0, 310, 632, 948, 1265, 1580], blends: starts, changed_blends: [], last_change: null, tracks_asked: false, tracks_sent: false, tracks_asked_at: null, tracks_sent_at: null, tracks_reminded: false, tracks_remind_ok: false, ...o });
const studio = { state: { timeline: tl, positions: [1, 2, 3, 4, 5, 6] }, press: async (_k: string, cb: (s: string, f: number) => void) => { cb("file", 1); return new Blob([new Uint8Array(10)]); } } as never;
const fake = { markPressed: async () => ({ ok: true }), checkMixLink: async () => ({ ok: true }), sendMix: async () => ({ ok: true, state: "approved" }) } as never;
const header = (step: 1 | 3 | 4, last: string) => <MixHeader strip={["AUTOMIX", "SLOW SUNDAY", "LUMA REYES × KOFI MENSAH", "TOGETHER, LIVE", last]} step={step} reach={step === 1 ? 1 : 3} onStep={() => {}} closeHref="#" ticks={false} />;
const noop = () => {};
const decks = (mine: boolean) => <TogetherDecks ctl={ctl} mine={mine} me={mine ? "host" : "guest"} names={{ host: "Luma", guest: "Kofi" }} colors={{ host: LUMA, guest: KOFI }} owner={[0, 1, 0, 1, 0, 1]} titles={T.map((t) => t[0])} people={people(!mine, "online")} logs={logs}
  askedByOther={mine} askedByMe={false} busy={false} readyMe={false} onTake={noop} onAnswer={noop} onPass={noop} onReady={noop} />;
const invite = "Hey Kofi, let’s mix Slow Sunday together on Selectorz, back to back. Open this on your laptop and bring your three tracks, I’ll be there.\n\nselectorz.art/mix/" + ID;

export function Harness({ v }: { v: string }) {
  const wrap = (h: React.ReactNode, b: React.ReactNode) => <div className="flex flex-1 flex-col">{h}{b}</div>;
  switch (v) {
    case "invite": return wrap(header(1, "KOFI NOT HERE YET"), <HostRecords chain={chain(true)} title="Slow Sunday" people={people(false, "away")} colorOf={colorOf} state={slots({ 1: ["ready"], 3: ["ready"], 5: ["reading", 0.62] })} onFile={noop} onFiles={noop} otherOnline={false} joined={false} invite={invite} onBuild={noop} building={false} arriving={() => null} />);
    case "load": return wrap(header(1, "KOFI ONLINE"), <HostRecords chain={chain(true)} title="Slow Sunday" people={people(false, "online")} colorOf={colorOf} state={slots({ 1: ["ready"], 2: ["ready"], 3: ["ready"], 4: ["reading", 0.64], 5: ["ready"] })} onFile={noop} onFiles={noop} otherOnline joined invite={invite} onBuild={noop} building={false} arriving={(p) => (p === 4 ? 0.64 : null)} />);
    case "join": return wrap(header(1, "YOU JOINED"), <GuestRecords chain={chain(false)} title="Slow Sunday" people={people(true, "online")} colorOf={colorOf} state={slots({ 2: ["ready"], 4: ["reading", 0.4] })} onFile={noop} onFiles={noop} sent={{}} />);
    case "joinmobile": return <JoinMobile chain={chain(false)} title="Slow Sunday" email="kofi@example.com" colors={{ A: LUMA, B: KOFI }} otherOnline host={false} />;
    case "hostmobile": return <JoinMobile chain={chain(true)} title="Slow Sunday" email="luma@example.com" colors={{ A: LUMA, B: KOFI }} otherOnline={false} host />;
    case "decks": return wrap(header(3, "BACK TO BACK"), decks(true));
    case "listen": return wrap(header(3, "BACK TO BACK"), decks(false));
    case "ready": return wrap(header(4, "BOTH ONLINE"), <TogetherReady people={people(false, "online")} host="Luma" busy={false} me={{ name: "Luma Reyes", initials: "LR", color: LUMA }} other={{ name: "Kofi Mensah", first: "Kofi", initials: "KM", color: KOFI }} readyMe readyOther={false} readySince="20 s ago" card={card} onBack={noop} />);
    case "presskofi": return wrap(header(4, "PRESSING ON LUMA’S LAPTOP"), <TogetherPressGuest host="Luma" people={people(true, "online")} card={card} stage="press" progress={0.64} />);
    case "reconnect": return wrap(header(3, "KOFI DROPPED OUT"), <TogetherReconnect other="Kofi" people={people(false, "offline")} host busy={false} onRetry={noop} onSwitch={noop} />);
    case "reconnectkofi": return wrap(header(3, "LUMA DROPPED OUT"), <TogetherReconnect other="Luma" people={people(true, "online", "offline").map((p) => p.me ? p : { ...p, presence: "offline" })} host={false} busy={false} onRetry={noop} onSwitch={noop} />);
    case "nodirect": return wrap(header(1, "CAN’T CONNECT"), <TogetherNoDirect other="Kofi" people={people(false, "online")} onRetry={noop} onSwitch={noop} kicker="STEP 01 · SLOW SUNDAY · TOGETHER" />);
    case "press": case "presslive": return (
      <div className="flex flex-1 flex-col">
        <Press studio={studio} s={{ timeline: tl, positions: [1, 2, 3, 4, 5, 6] } as never} mix={mixv(v === "presslive" ? { state: "approved" } : {})} chainId={ID} title="Slow Sunday" pair="LUMA × KOFI"
          tracks={entries.map((e) => ({ title: e.title, artist: e.artist, position: e.position }))} colors={{ A: LUMA, B: KOFI }} otherColor={KOFI} other="Kofi" onStep={noop} actions={fake} together={{ onStage: noop, onLive: noop }} />
      </div>
    );
    default: {
      const rounds: Round[] = [
        { id: "c2", title: "Night Bus", state: "completed", target: 6, count: 6, my_role: "A", my_turn: false, other: { name: "Ines Okafor", handle: "ines", color: "#F2A3C7" }, last: null, updated_at: new Date(now - 600000).toISOString(), my_yes: true, other_yes: true, public: true, mix: { state: "draft", i_mix: false, sent_at: null, hidden: false, length_s: null, change: null, mode: "together", invited_at: new Date(now - 600000).toISOString() } as never },
        { id: "c3", title: "Low Ceiling", state: "completed", target: 6, count: 6, my_role: "A", my_turn: false, other: { name: "Kofi Mensah", handle: "kofi", color: KOFI }, last: null, updated_at: new Date(now - 1200000).toISOString(), my_yes: true, other_yes: true, public: true, mix: { state: "draft", i_mix: true, sent_at: null, hidden: false, length_s: null, change: null, mode: "together", invited_at: new Date(now - 1200000).toISOString() } as never },
      ];
      return <div className="px-4 py-8 md:px-20"><Rounds rounds={rounds} /></div>;
    }
  }
}
