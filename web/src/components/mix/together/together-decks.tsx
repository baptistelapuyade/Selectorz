"use client";
// Together 03 · Back to back (Boards MixTogetherDecks3 „You have the decks.“ und MixTogetherListen3 „Luma has the decks.“).
// Wer die Decks hat, formt; die andere Person sieht jede Änderung und hört über den Audiostrom mit.
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { TransitionPatch } from "../../../../engine-types";
import { DotGrid } from "@/components/mix/dot-grid";
import { agoShort, describeLog, type LogEntry, type Who } from "@/lib/mix/together/protocol";
import { laneLevels, texture } from "@/lib/mix/together/lanes";
import type { DeckCtl } from "@/lib/mix/together/use-together";
import { Cta, Ghost, H1, Kicker, Layout, Note, Pills, SectionHead, type PillPerson } from "./parts";

const COLS = 200;
const ROWS = 9;
const OFF = "#222226";
const STYLE: Record<string, string> = { blend: "BLEND", quick: "QUICK", cut: "CUT" };
const clock = (s: number) => { const t = Math.max(0, Math.round(s)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`; };
const clock2 = (s: number) => { const t = Math.max(0, Math.round(s)); return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`; };

export type DecksProps = {
  ctl: DeckCtl;
  mine: boolean;
  me: Who;
  names: Record<Who, string>;
  /** Farbe je Person (Host, Gast) und Name in den Spuren */
  colors: Record<Who, string>;
  /** Track-Index → Host (0) oder Gast (1) */
  owner: (0 | 1)[];
  titles: string[];
  people: PillPerson[];
  logs: LogEntry[];
  askedByOther: boolean;
  askedByMe: boolean;
  busy: boolean;
  readyMe: boolean;
  onTake: () => void;
  onAnswer: (handOver: boolean) => void;
  onPass: () => void;
  onReady: () => void;
};

export function TogetherDecks(p: DecksProps) {
  const { ctl, mine, names } = p;
  const s = ctl.s;
  const tl = s.timeline;
  const [blend, setBlend] = useState(0);
  const [msg, setMsg] = useState("");
  const other: Who = p.me === "host" ? "guest" : "host";
  const holder = mine ? p.me : other;
  const pos = useSyncExternalStore(
    (fn) => { let id = 0; const loop = () => { fn(); id = requestAnimationFrame(loop); }; id = requestAnimationFrame(loop); return () => cancelAnimationFrame(id); },
    () => Math.round(ctl.position() * 10) / 10,
    () => 0,
  );
  // Neu zeichnen der Uhr „vor x s“ in „What just happened“
  const [, tick] = useState(0);
  useEffect(() => { const id = setInterval(() => tick((n) => n + 1), 5000); return () => clearInterval(id); }, []);

  const lanes = useMemo(() => (tl ? laneLevels(tl, p.owner, COLS) : null), [tl, p.owner]);
  // Pfeiltasten: Out-Punkt um einen Takt, mit Shift um eine Phrase (nur wer die Decks hat)
  const index = tl ? Math.min(blend, tl.transitions.length - 1) : 0;
  useEffect(() => {
    if (!mine) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      e.preventDefault();
      const d = (e.key === "ArrowLeft" ? -1 : 1) * (e.shiftKey ? 8 : 1);
      void ctl.edit(index, { outBarDelta: d }).then((n) => setMsg(n ?? ""));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mine, ctl, index]);
  if (!tl || !lanes) return null;
  const x = tl.transitions[index];
  const dur = tl.duration;
  const hostLane = (r: number, c: number) => { const v = lanes.a[c] * (0.45 + 0.55 * texture(c)); const h = Math.round(v * ROWS); return Math.abs(r - (ROWS - 1) / 2) < h / 2 ? p.colors.host : null; };
  const guestLane = (r: number, c: number) => { const v = lanes.b[c] * (0.45 + 0.55 * texture(c, 11)); const h = Math.round(v * ROWS); return Math.abs(r - (ROWS - 1) / 2) < h / 2 ? p.colors.guest : null; };
  const mixLane = (_r: number, c: number) => (lanes.top[c] === null ? null : lanes.top[c] === 0 ? p.colors.host : p.colors.guest);
  // Wie auf dem Board: volle 5 Minuten, am Ende die Länge
  const marks = Array.from({ length: Math.max(1, Math.floor((dur - 120) / 300) + 1) }, (_, i) => clock2(i * 300)).concat(clock2(dur));
  const sig = `${s.version}-${tl.duration}-${tl.transitions.map((t) => t.start).join(",")}`;
  const run = async (patch: TransitionPatch) => { setMsg(""); const n = await ctl.edit(x.index, patch); setMsg(n ?? ""); };
  const pill = (on: boolean) => `flex h-[38px] min-w-[52px] items-center justify-center rounded-full border-[1.5px] px-3.5 text-[14px] font-semibold ${on ? (mine ? "border-ink bg-ink text-bg" : "border-ink-3 bg-ink-3 text-bg") : mine ? "border-chip-border" : "border-chip-border text-ink-4"}`;
  const label = (t: string) => <span className={`text-[16px] font-bold tracking-[-0.01em] ${mine ? "text-ink" : "text-ink-4"}`}>{t}</span>;
  const looping = s.loop === x.index && s.playing;
  const A = p.titles[x.from], B = p.titles[x.to];

  return (
    <Layout testid="together-decks" extra={{ "data-mine": mine ? "1" : "0" }}
      left={<>
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <Kicker>STEP 03 · BACK TO BACK</Kicker>
            <H1>{mine ? <>You have<br />the decks.</> : <>{names[holder]} has<br />the decks.</>}</H1>
          </div>
          <span className="ml-auto">
            <span className={`inline-flex h-8 items-center gap-2 rounded-full px-3.5 font-mono text-[10px] tracking-[0.1em] ${mine ? "bg-ink text-bg" : "border-[1.5px] border-ink"}`} data-testid="decks-chip">
              <span className="h-2 w-2 rounded-full" style={{ background: p.colors[holder] }} />{mine ? "YOU HAVE THE DECKS" : `${names[holder].toUpperCase()} HAS THE DECKS`}
            </span>
          </span>
        </div>
        <Pills people={p.people} />

        <div className="mt-8 rounded-[14px] border border-line bg-surface p-1.5">
          <div className="flex flex-col gap-3 rounded-[9px] bg-ink px-5 py-[18px] text-bg">
            <div className="flex flex-wrap items-center gap-3.5">
              <button type="button" disabled={!mine} onClick={() => (s.playing ? ctl.pause() : ctl.play())} className="flex h-11 items-center gap-2.5 rounded-full bg-bg pl-1.5 pr-[18px] text-[15px] font-semibold text-ink disabled:cursor-default" data-testid="decks-play">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-ink">
                  {s.playing ? <svg width="12" height="12" viewBox="0 0 24 24" fill="#EDEDEA" aria-hidden><rect x="6" y="5" width="4" height="14" /><rect x="14" y="5" width="4" height="14" /></svg>
                    : <svg width="12" height="12" viewBox="0 0 24 24" fill="#EDEDEA" aria-hidden><path d="M7 5l12 7-12 7z" /></svg>}
                </span>{s.playing ? "Pause" : "Play"}
              </button>
              <span className="text-[32px] font-extrabold tracking-[-0.04em]" data-testid="decks-clock">{clock(pos)} <span className="text-[#6A6A70]">/ {clock(dur)}</span></span>
              <span className="ml-auto flex items-center gap-2 font-mono text-[10px] tracking-[0.1em] text-[#C4C4C8]">
                <span className="h-2 w-2 rounded-full" style={{ background: p.colors.host }} /><span className="h-2 w-2 rounded-full" style={{ background: p.colors.guest }} />YOU BOTH HEAR THIS SPOT
              </span>
            </div>
            <div className="relative flex flex-col gap-1.5 pl-[46px]">
              <span aria-hidden className="absolute -bottom-1 -top-1 rounded-[4px] border border-dashed border-bg/55" style={{ left: `calc(46px + (100% - 46px) * ${x.start / dur})`, width: `calc((100% - 46px) * ${Math.max(0.004, (x.end - x.start) / dur)})` }} />
              <span aria-hidden className="absolute -bottom-2 -top-2 w-0.5 bg-bg" style={{ left: `calc(46px + (100% - 46px) * ${Math.min(1, pos / dur)})` }} />
              <span className="absolute left-0 top-3.5 font-mono text-[9px] tracking-[0.1em]" style={{ color: p.colors.host }}>{names.host.toUpperCase()}</span>
              <DotGrid cols={COLS} rows={ROWS} pitch={5} dot={3} off={OFF} colorAt={hostLane} sig={sig + "h"} onPick={mine ? (f) => ctl.playFrom(f * dur) : undefined} label={`${names.host}’s tracks`} />
              <span className="absolute left-0 top-16 font-mono text-[9px] tracking-[0.1em]" style={{ color: p.colors.guest }}>{names.guest.toUpperCase()}</span>
              <DotGrid cols={COLS} rows={ROWS} pitch={5} dot={3} off={OFF} colorAt={guestLane} sig={sig + "g"} onPick={mine ? (f) => ctl.playFrom(f * dur) : undefined} label={`${names.guest}’s tracks`} />
              <span className="absolute bottom-1 left-0 font-mono text-[9px] tracking-[0.1em] text-[#A6A6AC]">MIX</span>
              <div className="mt-1"><DotGrid cols={COLS} rows={5} pitch={5} dot={3} off={OFF} colorAt={mixLane} sig={sig + "m"} label="The mix" /></div>
            </div>
            <div aria-hidden className="flex justify-between pl-[46px] font-mono text-[9px] tracking-[0.08em] text-[#A6A6AC]">{marks.map((m, i) => <span key={i}>{m}</span>)}</div>
          </div>
        </div>

        <ol className="mt-3 flex gap-2" aria-label="Blends">
          {tl.transitions.map((t, i) => (
            <li key={i} className="min-w-0 flex-1">
              <button type="button" onClick={() => { setBlend(i); setMsg(""); }} aria-pressed={i === x.index} className={`flex w-full flex-col gap-1 rounded-[10px] bg-surface px-3 py-2.5 text-left ${i === x.index ? "border-2 border-ink" : "border border-line"}`} data-testid={`blend-chip-${i + 1}`}>
                <span className="text-[18px] font-extrabold tracking-[-0.03em]">{t.from + 1} → {t.to + 1}</span>
                <span className="font-mono text-[9px] tracking-[0.08em] text-ink-3">{t.bars ? `${t.bars} BARS` : "CUT"} · {STYLE[t.style] ?? t.style.toUpperCase()}</span>
              </button>
            </li>
          ))}
        </ol>

        <section className="mt-7 flex flex-col gap-3.5">
          <SectionHead n={String(x.index + 1).padStart(2, "0")} title={`Blend ${x.from + 1} → ${x.to + 1}`} right="" />
          <fieldset disabled={!mine || p.busy} className="flex flex-col rounded-[12px] border border-line bg-surface px-6 pb-5 pt-[22px]" data-testid="decks-controls">
            <div className="flex flex-wrap items-baseline gap-x-3.5 gap-y-2.5 pb-[18px]">
              <span className="text-[32px] font-extrabold leading-none tracking-[-0.04em]">{x.from + 1} → {x.to + 1}</span>
              <span className="text-[15px] text-[#3A3A3D]">{A} into {B}</span>
              <span className="ml-auto flex items-center gap-1.5 font-mono text-[10px] tracking-[0.1em]"><span className="h-2 w-2 rounded-full" style={{ background: p.colors[holder] }} />{mine ? "YOU’RE SHAPING" : `${names[holder].toUpperCase()} IS SHAPING`}</span>
            </div>
            <div className="grid grid-cols-[220px_minmax(0,1fr)] items-center gap-x-6 gap-y-2.5 border-t border-line-soft py-[18px]">
              <span className="flex flex-col gap-1">{label("Move out")}<span className="text-[13px] leading-[1.35] text-ink-3">Bars. Arrow keys on your keyboard, shift for a phrase.</span></span>
              <span className="flex flex-wrap gap-2">
                {([[-8, "−8"], [-1, "−1"], [1, "+1"], [8, "+8"]] as const).map(([d, t]) => <button key={d} type="button" onClick={() => void run({ outBarDelta: d })} className={pill(false)} aria-label={`Move out ${t}`}>{t}</button>)}
              </span>
            </div>
            <div className="grid grid-cols-[220px_minmax(0,1fr)] items-center gap-x-6 gap-y-2.5 border-t border-line-soft py-[18px]">
              <span className="flex flex-col gap-1">{label("Length")}<span className="text-[13px] leading-[1.35] text-ink-3">Bars. Longer feels smoother.</span></span>
              <span className="flex flex-wrap gap-2">
                {([8, 16, 32, 64] as const).map((n) => <button key={n} type="button" aria-pressed={x.bars === n} onClick={() => void run({ bars: n, style: "blend" })} className={pill(x.bars === n)}>{n}</button>)}
              </span>
            </div>
            <div className="grid grid-cols-[220px_minmax(0,1fr)] items-center gap-x-6 gap-y-2.5 border-t border-line-soft py-[18px]">
              <span className="flex flex-col gap-1">{label("Style")}<span className="text-[13px] leading-[1.35] text-ink-3">{x.style === "cut" ? "A straight cut on the one. Good for a hard switch." : x.style === "quick" ? "Eight bars, in and out. Good for tracks that change fast." : "A long blend with a bass swap in the middle."}</span></span>
              <span className="flex flex-wrap gap-2">
                {([["blend", "Blend"], ["quick", "Quick"], ["cut", "Cut"]] as const).map(([k, t]) => <button key={k} type="button" aria-pressed={x.style === k} onClick={() => void run(k === "quick" ? { style: k, bars: 8 } : { style: k })} className={pill(x.style === k)}>{t}</button>)}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5 border-t border-line-soft pt-[18px]">
              <button type="button" onClick={() => ctl.toggleLoop(x.index)} className={`flex h-[42px] items-center rounded-full border-[1.5px] px-[18px] text-[14px] font-semibold ${mine ? "border-ink" : "border-chip-border text-ink-4"}`}>{looping ? "Stop listening" : "Listen to this blend"}</button>
              <span className="text-[13px] text-ink-3">{mine ? `${names[other]} sees every change as you make it.` : `You hear ${names[holder]}’s laptop live, a moment later. Ask for the decks to change something.`}</span>
            </div>
            {msg && <p role="status" className="mt-3 text-[14px] font-semibold" data-testid="decks-msg">{msg}</p>}
          </fieldset>
        </section>
      </>}
      right={<>
        {mine && p.askedByOther ? (
          <div className="flex flex-col gap-3 rounded-[12px] bg-ink p-4 text-bg" role="alert" data-testid="decks-ask">
            <span className="flex items-center gap-2 font-mono text-[10px] tracking-[0.1em] text-[#C4C4C8]"><span className="ping h-2 w-2 rounded-full" style={{ background: p.colors[other] }} />{names[other].toUpperCase()} ASKS</span>
            <span className="text-[22px] font-extrabold leading-[1.05] tracking-[-0.02em]">{names[other]} wants the decks.</span>
            <span className="text-[14px] leading-[1.45] text-[#C4C4C8]">They switch to {names[other]} by themselves in 10 s. Your changes are kept.</span>
            <span className="flex flex-wrap gap-2">
              <button type="button" disabled={p.busy} onClick={() => p.onAnswer(true)} className="flex h-10 items-center rounded-full bg-bg px-4 text-[14px] font-semibold text-ink">Hand over</button>
              <button type="button" disabled={p.busy} onClick={() => p.onAnswer(false)} className="flex h-10 items-center rounded-full px-4 text-[14px] font-semibold shadow-[inset_0_0_0_1.5px_#57575A]">Keep them</button>
            </span>
          </div>
        ) : !mine ? (
          <div className="flex flex-col gap-2.5">
            <Cta onClick={p.onTake} disabled={p.busy || p.askedByMe} testid="take-decks">{p.askedByMe ? `Asked ${names[holder]}…` : "Take the decks"}</Cta>
            <Note>{names[holder]} gets the question. Without an answer, the decks switch to you after 10 s.</Note>
          </div>
        ) : null}
        <div className="flex flex-col">
          <span className="font-mono text-[10px] tracking-[0.1em] text-ink-3">WHAT JUST HAPPENED</span>
          <ol className="mt-2.5" data-testid="decks-log">
            {p.logs.length === 0 && <li className="border-t border-line py-2.5 text-[14px] text-ink-3">Nothing yet. Changes show up here as they happen.</li>}
            {p.logs.slice(0, 5).map((l, i) => (
              <li key={`${l.at}-${i}`} className="grid grid-cols-[14px_1fr_auto] items-baseline gap-2.5 border-t border-line py-2.5 text-[14px] leading-[1.4]">
                <span className="h-2 w-2 rounded-full" style={{ background: p.colors[l.who] }} /><span>{describeLog(l, p.me, names)}</span>
                <span className="font-mono text-[10px] tracking-[0.1em] text-ink-3">{agoShort(l.at)}</span>
              </li>
            ))}
          </ol>
        </div>
        <span className="h-1" />
        {mine && <Ghost onClick={p.onPass} disabled={p.busy} testid="pass-decks">Pass the decks</Ghost>}
        <Cta onClick={p.onReady} disabled={p.busy} testid="ready">{p.readyMe ? "You said ready" : "Ready to press"}</Cta>
        <Note>{mine ? "Press it once you both say ready. Saying ready doesn’t end your turn." : "You can say ready without the decks."}</Note>
      </>}
    />
  );
}
