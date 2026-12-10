"use client";
// Together 01: Host lädt ein und bekommt die Platten (Boards MixTogetherInvite3, MixTogetherLoad3),
// Gast kommt dazu und bringt die eigenen drei (MixTogetherJoin3), am Handy MixTogetherJoinMobil.
import Link from "next/link";
import { useState, useTransition } from "react";
import { emailMeLink, switchToOne } from "@/app/(build)/mix/actions";
import { DotWave } from "@/components/mix/dot-wave";
import { firstName, type Chain, type Entry } from "@/lib/chains";
import { gridOk, type SessionState, type Slot } from "@/lib/mix/session";
import { Check, Cta, H1, Kicker, LaptopCard, Layout, Note, Pills, SectionHead, Waiting, type PillPerson } from "./parts";

const ACCEPT = "audio/*,.aif,.aiff,.flac,.m4a";
const FORMATS = "MP3 · WAV · AIFF · FLAC · M4A";
const WORD = ["zero", "one", "two", "three", "four", "five", "six"];

type Common = {
  chain: Chain;
  title: string;
  people: PillPerson[];
  colorOf: (e: Entry) => string;
  state: SessionState;
  onFile: (position: number, f: File) => void;
  onFiles: (files: FileList | null) => void;
};

/** Eine Zeile der Trackliste (gleicher Aufbau auf allen drei Boards) */
function TrackCard({ e, slot, color, pick, right, waiting }: { e: Entry; slot: Slot | undefined; color: string; pick: string; right?: string; waiting?: string; }) {
  const s = slot ?? { position: e.position, status: "empty" as const, progress: 0 };
  const a = s.analysis;
  const empty = s.status === "empty" && !!waiting;
  return (
    <li className={`flex flex-col gap-3 rounded-[10px] p-3.5 ${empty ? "border-[1.5px] border-dashed border-field-border" : "border border-line bg-surface"}`} data-testid={`slot-${e.position}`} data-status={s.status}>
      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2">
        <span className="font-mono text-[11px] text-ink-3">{String(e.position).padStart(2, "0")}</span>
        <span className="flex flex-col gap-[3px]">
          <span className="text-[20px] font-extrabold leading-none tracking-[-0.03em]">{e.title}</span>
          <span className="flex items-center gap-1.5 text-[13px] text-ink-3"><span aria-hidden className="h-2 w-2 rounded-full" style={{ background: color }} />{e.artist ? `${e.artist} · ` : ""}{pick}</span>
        </span>
        <span className="ml-auto flex items-center gap-3">
          {right ? <span className="ping font-mono text-[10px] tracking-[0.1em]">{right}</span>
            : s.status === "ready" && a ? (gridOk(a)
              ? <span className="flex h-[26px] items-center gap-1.5 rounded-full bg-ink px-2.5 font-mono text-[10px] tracking-[0.08em] text-bg"><Check />GRID OK</span>
              : <span className="flex h-[26px] items-center rounded-full border-[1.5px] border-ink px-2.5 font-mono text-[10px] tracking-[0.08em]">CHECK THE GRID</span>)
            : s.status === "reading" ? <span className="font-mono text-[10px] tracking-[0.1em]">FINDING THE ONE… {Math.round(s.progress * 100)} %</span>
            : s.status === "error" ? <span className="font-mono text-[10px] tracking-[0.1em]">CAN’T READ THIS FILE</span>
            : empty ? <span className="font-mono text-[10px] tracking-[0.1em] text-ink-3">{waiting}</span> : null}
        </span>
      </div>
      {(s.status === "ready" || s.status === "reading") && s.peaks ? (
        <div className="flex flex-col gap-1.5 rounded-[6px] bg-ink p-2.5">
          <DotWave peaks={s.peaks} color={color} progress={s.status === "ready" ? 1 : s.progress} />
          <div aria-hidden className="flex justify-between font-mono text-[9px] tracking-[0.08em] text-[#A6A6AC]">
            <span>BAR 1</span><span>{right ? "ARRIVING…" : s.status === "ready" ? `PHRASES OF ${a?.phraseBars ?? 8}` : "COUNTING BARS…"}</span><span>{a && !right ? `BAR ${a.grid.barCount}` : ""}</span>
          </div>
        </div>
      ) : empty ? (
        <div className="flex h-11 items-center justify-center rounded-[6px] border-[1.5px] border-dashed border-field-border font-mono text-[10px] tracking-[0.1em] text-ink-3">{waiting.replace(/ BRINGS IT ON JOINING$/, "").replace(/^/, "WAITING FOR ")}</div>
      ) : s.status === "reading" && right ? (
        <div className="h-11 rounded-[6px] bg-ink" aria-hidden><div className="h-full rounded-[6px] bg-[#2A2A2E]" style={{ width: `${Math.round(s.progress * 100)}%` }} /></div>
      ) : null}
    </li>
  );
}

/** Eigenes leeres Feld: hier ablegen oder wählen */
function DropSlot({ e, color, pick, onFile }: { e: Entry; color: string; pick: string; onFile: (f: File) => void }) {
  return (
    <li className="flex flex-col gap-3 rounded-[10px] border-[1.5px] border-dashed border-field-border p-3.5" data-testid={`slot-${e.position}`} data-status="empty"
      onDragOver={(ev) => ev.preventDefault()} onDrop={(ev) => { ev.preventDefault(); ev.stopPropagation(); const f = ev.dataTransfer.files?.[0]; if (f) onFile(f); }}>
      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2">
        <span className="font-mono text-[11px] text-ink-3">{String(e.position).padStart(2, "0")}</span>
        <span className="flex flex-col gap-[3px]">
          <span className="text-[20px] font-extrabold leading-none tracking-[-0.03em]">{e.title}</span>
          <span className="flex items-center gap-1.5 text-[13px] text-ink-3"><span aria-hidden className="h-2 w-2 rounded-full" style={{ background: color }} />{e.artist ? `${e.artist} · ` : ""}{pick}</span>
        </span>
        <label className="ml-auto flex cursor-pointer items-center gap-2 font-mono text-[10px] tracking-[0.1em] text-ink-3">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden><path d="M12 4v11" /><path d="M7 10l5 5 5-5" /><path d="M5 20h14" /></svg>
          DROP IT HERE
          <input type="file" accept={ACCEPT} className="sr-only" aria-label={`File for ${e.title}`} onChange={(ev) => { const f = ev.target.files?.[0]; if (f) onFile(f); ev.target.value = ""; }} />
        </label>
      </div>
    </li>
  );
}

/** „Drop them all at once“ (Join3) */
function DropZone({ onFiles, text }: { onFiles: (f: FileList | null) => void; text: string }) {
  return (
    <label className="flex cursor-pointer flex-col items-center gap-3.5 rounded-[14px] border-2 border-dashed border-ink px-7 py-9 text-center">
      <span aria-hidden className="flex h-16 w-16 items-center justify-center rounded-full bg-ink text-bg">
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M12 3v12" /><path d="M7 10l5 5 5-5" /><path d="M4 19h16" /></svg>
      </span>
      <span className="text-[32px] font-extrabold leading-[0.95] tracking-[-0.04em]">Drop them<br />all at once.</span>
      <span className="text-[14px] leading-[1.45] text-ink-3">{text}</span>
      <span className="flex h-11 items-center rounded-full border-[1.5px] border-ink px-5 text-[15px] font-semibold">Choose files</span>
      <span className="font-mono text-[10px] tracking-[0.1em] text-ink-3">{FORMATS}</span>
      <input type="file" multiple accept={ACCEPT} className="sr-only" aria-label="Choose files" data-testid="files" onChange={(ev) => { onFiles(ev.target.files); ev.target.value = ""; }} />
    </label>
  );
}

function HowYouMix({ chainId, text }: { chainId: string; text: string }) {
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-col gap-2.5 pb-5">
      <span className="font-mono text-[10px] tracking-[0.1em] text-ink-3">HOW YOU MIX</span>
      <div role="radiogroup" aria-label="How you mix" className="grid grid-cols-2 rounded-full bg-line-soft p-[3px]">
        <button type="button" role="radio" aria-checked={false} disabled={pending} onClick={() => start(async () => { await switchToOne(chainId); })} className="h-10 rounded-full text-[14px] font-semibold text-ink-3">One of you mixes</button>
        <button type="button" role="radio" aria-checked className="h-10 rounded-full bg-ink text-[14px] font-semibold text-bg">Together</button>
      </div>
      <span className="text-[13px] leading-[1.45] text-ink-3">{text}</span>
    </div>
  );
}

/** Host: Einladen (Invite3) und Platten kommen an (Load3) */
export function HostRecords({ chain, title, people, colorOf, state, onFile, onFiles, otherOnline, joined, invite, onBuild, building, arriving, flash }: Common & {
  otherOnline: boolean;
  /** Gast war schon einmal da: Einladung ist erledigt */
  joined: boolean;
  invite: string;
  onBuild: () => void;
  building: boolean;
  /** Position → Fortschritt beim Ankommen */
  arriving: (p: number) => number | null;
  flash?: string;
}) {
  const me = chain.participants.find((p) => p.me)!;
  const other = chain.participants.find((p) => !p.me)!;
  const o = firstName(other.name);
  const [msg, setMsg] = useState(invite);
  const [copied, setCopied] = useState("");
  const entries = chain.entries;
  const theirs = entries.filter((e) => e.role !== me.role);
  const here = entries.filter((e) => state.slots[e.position]?.status === "ready").length;
  /** Board Invite3: zählt Dateien, die da sind (auch noch beim Lesen) */
  const present = entries.filter((e) => (state.slots[e.position]?.status ?? "empty") !== "empty").length;
  const theirsHere = theirs.filter((e) => state.slots[e.position]?.status === "ready").length;
  const all = here === entries.length;
  const copy = async (what: string, text: string) => { try { await navigator.clipboard.writeText(text); setCopied(what); setTimeout(() => setCopied(""), 2000); } catch { /* gesperrt */ } };
  const share = async () => { try { if (navigator.share) { await navigator.share({ text: msg }); return; } } catch { return; } await copy("msg", msg); };
  const url = invite.split(/\s+/).find((w) => /^https?:\/\//.test(w)) ?? "";
  const loading = otherOnline || joined;

  return (
    <Layout testid="together-records" extra={{ "data-role": "host" }}
      left={<>
        <Kicker>STEP 01 · {title.toUpperCase()} · TOGETHER</Kicker>
        <H1 size={96}>{loading ? <>{o}’s in.<br />Records arriving.</> : <>Mix it<br />together.</>}</H1>
        <Pills people={people} />
        {!loading && (
          <section className="mt-14 flex flex-col gap-3.5">
            <SectionHead n="01" title={`Invite ${o}`} right={<span className="ping">WAITING FOR {o.toUpperCase()} TO JOIN</span>} />
            <label htmlFor="invite" className="font-mono text-[10px] tracking-[0.1em] text-ink-3">YOUR MESSAGE TO {o.toUpperCase()} · EDIT IT IF YOU LIKE</label>
            <textarea id="invite" rows={4} value={msg} onChange={(ev) => setMsg(ev.target.value)} className="min-h-[120px] w-full resize-y rounded-[8px] border border-field-border bg-surface p-3.5 text-[16px] leading-[1.5]" />
            <span className="flex flex-wrap items-center gap-2.5">
              <button type="button" onClick={() => void share()} className="flex h-11 items-center rounded-full bg-ink px-[18px] text-[15px] font-semibold text-bg">{copied === "msg" ? "Copied ✓" : "Send…"}</button>
              <button type="button" onClick={() => void copy("link", url)} className="flex h-11 items-center rounded-full border-[1.5px] border-ink px-[18px] text-[15px] font-semibold">{copied === "link" ? "Copied ✓" : "Copy link"}</button>
              <span className="text-[14px] text-ink-3">{o} needs a laptop and also gets an email.</span>
            </span>
          </section>
        )}
        <section className={`${loading ? "mt-14" : "mt-12"} flex flex-col`}>
          <SectionHead n={loading ? "01" : "02"} title={`Your ${WORD[entries.length] ?? entries.length} tracks`}
            right={loading ? `${o.toUpperCase()} IS BRINGING ${WORD[theirs.length]?.toUpperCase()} · ${theirsHere} OF ${theirs.length} HERE` : `${present} OF ${entries.length} · ${o.toUpperCase()} BRINGS THE OTHER ${WORD[theirs.length]?.toUpperCase()}`} />
          <ol className="mt-3 flex flex-col gap-2.5">
            {entries.map((e) => {
              const mine = e.role === me.role;
              const slot = state.slots[e.position];
              if (mine && (!slot || slot.status === "empty")) return <DropSlot key={e.position} e={e} color={colorOf(e)} pick="your pick" onFile={(f) => onFile(e.position, f)} />;
              const arr = !mine ? arriving(e.position) : null;
              return <TrackCard key={e.position} e={e} slot={slot} color={colorOf(e)} pick={mine ? "your pick" : `${o}’s pick`}
                right={arr !== null && slot?.status !== "ready" ? `ARRIVING FROM ${o.toUpperCase()} · ${Math.round(arr * 100)} %` : undefined}
                waiting={!mine ? `${o.toUpperCase()} BRINGS IT ON JOINING` : undefined} />;
            })}
          </ol>
        </section>
      </>}
      right={<>
        <HowYouMix chainId={chain.id} text={loading ? `Back to back. ${o}’s tracks arrive here as ${o} drops them.` : "Back to back at two laptops. One of you has the decks, the other listens along and asks for them when it’s their turn. Nobody sends files."} />
        <label className="sr-only">Your files<input type="file" multiple accept={ACCEPT} data-testid="files" onChange={(ev) => { onFiles(ev.target.files); ev.target.value = ""; }} /></label>
        <LaptopCard head={`Straight from ${o}’s laptop to yours.`} body={`${o}’s tracks go directly into your browser, encrypted. Selectorz only connects you two and keeps the blend settings. Nothing is uploaded, nothing is saved, and ${o}’s files can’t be downloaded from your side.`} />
        <span className="h-3" />
        {all ? <Cta onClick={onBuild} disabled={building} busy={building} testid="build">{building ? "Building the mix…" : "Build the mix"}</Cta>
          : <Waiting tag={loading ? `${theirs.length - theirsHere} MORE FROM ${o.toUpperCase()}` : `WAITING FOR ${o.toUpperCase()}`} testid="build-waiting">Build the mix</Waiting>}
        {flash ? <p role="status" className="text-center text-[13px] text-ink-2">{flash}</p> : null}
        {loading
          ? <Note>When all {WORD[entries.length]} are here, Build the mix becomes the main button. Whoever presses it starts with the decks.</Note>
          : <SwitchNote chainId={chain.id} o={o} />}
      </>}
    />
  );
}

function SwitchNote({ chainId, o }: { chainId: string; o: string }) {
  const [pending, start] = useTransition();
  return <Note>{o} not coming? <button type="button" disabled={pending} onClick={() => start(async () => { await switchToOne(chainId); })} className="underline underline-offset-[3px]">Switch to One of you mixes</button></Note>;
}

/** Gast: „Luma is here. Bring your three.“ (Join3) */
export function GuestRecords({ chain, title, people, colorOf, state, onFile, onFiles, sent }: Common & { sent: Record<number, number> }) {
  const me = chain.participants.find((p) => p.me)!;
  const other = chain.participants.find((p) => !p.me)!;
  const o = firstName(other.name);
  const mine = chain.entries.filter((e) => e.role === me.role);
  const here = mine.filter((e) => state.slots[e.position]?.status === "ready").length;
  const n = WORD[mine.length] ?? String(mine.length);
  return (
    <Layout testid="together-records" extra={{ "data-role": "guest" }}
      left={<>
        <Kicker>MIX REQUEST · {title.toUpperCase()} · TOGETHER</Kicker>
        <H1 size={96}>{o} is here.<br />Bring your {n}.</H1>
        <Pills people={people} />
        <p className="mt-7 max-w-[640px] text-[18px] leading-[1.45] text-[#3A3A3D]">You mix {title} back to back. Your {n} tracks go straight from this laptop to {o}’s browser. One of you has the decks at a time, the other listens along and asks for them.</p>
        <section className="mt-12 flex flex-col">
          <SectionHead n="01" title={`Your ${n}`} right={`${here} OF ${mine.length} HERE`} />
          <ol className="mt-3 flex flex-col gap-2.5">
            {mine.map((e) => {
              const slot = state.slots[e.position];
              if (!slot || slot.status === "empty") return <DropSlot key={e.position} e={e} color={colorOf(e)} pick="your pick" onFile={(f) => onFile(e.position, f)} />;
              const p = sent[e.position];
              return <TrackCard key={e.position} e={e} slot={slot} color={colorOf(e)} pick="your pick"
                right={slot.status === "ready" && p !== undefined && p < 1 ? `SENDING TO ${o.toUpperCase()} · ${Math.round(p * 100)} %` : undefined} />;
            })}
          </ol>
        </section>
      </>}
      right={<>
        <DropZone onFiles={onFiles} text="We match every file to its track by title, you check the matches." />
        <LaptopCard head={`Straight from your laptop to ${o}’s.`} body={`Your tracks go directly into ${o}’s browser, encrypted. Selectorz only connects you two and keeps the blend settings. Nothing is uploaded, nothing is saved, and your files can’t be downloaded on ${o}’s side.`} />
        <MailMe chainId={chain.id} desktop />
      </>}
    />
  );
}

function MailMe({ chainId, desktop }: { chainId: string; desktop?: boolean }) {
  const [state, setState] = useState("");
  const [pending, start] = useTransition();
  const send = () => start(async () => { const r = await emailMeLink(chainId); setState(r.ok ? "sent" : r.error); });
  if (desktop) return <Note>On your phone? This needs a laptop. <button type="button" onClick={send} disabled={pending} className="underline underline-offset-[3px]">{state === "sent" ? "Sent. Check your inbox" : "Email me the link"}</button></Note>;
  return (
    <>
      <button type="button" disabled={pending || state === "sent"} aria-busy={pending} onClick={send} className="cta flex h-[58px] items-center justify-between rounded-full bg-ink px-[22px] text-[16px] font-semibold text-bg shadow-cta disabled:opacity-70">
        {state === "sent" ? "Sent. Check your inbox" : pending ? "Sending…" : "Email me the link"}
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden><path d="M5 12h14" /><path d="M13 6l6 6-6 6" /></svg>
      </button>
      {state && state !== "sent" && <p role="alert" className="text-center text-[13px] text-error-text">{state}</p>}
    </>
  );
}

/** Handy: „Join on your laptop.“ (MixTogetherJoinMobil). Auch für den Host am Handy, mit eigenem Text. */
export function JoinMobile({ chain, title, email, colors, otherOnline, host }: { chain: Chain; title: string; email: string; colors: { A: string; B: string }; otherOnline: boolean; host: boolean }) {
  const me = chain.participants.find((p) => p.me)!;
  const other = chain.participants.find((p) => !p.me)!;
  const o = firstName(other.name);
  const mine = chain.entries.filter((e) => e.role === me.role);
  const n = WORD[mine.length] ?? String(mine.length);
  const [copied, setCopied] = useState(false);
  const copy = async () => { try { await navigator.clipboard.writeText(location.href); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* gesperrt */ } };
  const oc = colors[other.role];
  return (
    <div className="flex flex-1 flex-col md:hidden" data-testid="together-mobile">
      <header className="flex h-14 items-center gap-1 pl-1 pr-4">
        <Link href={`/chain/${chain.id}`} aria-label="Back" className="flex h-11 w-11 items-center justify-center">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden><path d="M19 12H5" /><path d="M11 6l-6 6 6 6" /></svg>
        </Link>
        <span className="text-[16px] font-semibold">{title}</span>
        <span className="label-mono ml-auto text-ink-3">AUTOMIX</span>
      </header>
      <section className="mx-4 mt-2 flex flex-col items-center rounded-[18px] bg-surface px-[18px] pb-[22px] pt-[26px] shadow-[0_1px_2px_rgba(17,17,17,0.06),0_16px_40px_rgba(17,17,17,0.07)]">
        <span className="flex rounded-t-[14px] bg-night-surface px-[7px] pb-[9px] pt-[7px]">
          <span className="relative flex h-[176px] w-[290px] items-center justify-center overflow-hidden rounded-[6px] bg-night-bg">
            <span aria-hidden className="absolute inset-0 bg-[radial-gradient(circle,#1E1E22_1px,transparent_1.3px)] bg-[length:10px_10px]" />
            <span className="relative box-border h-[130px] w-[130px] rounded-full p-[5px]" style={{ background: `conic-gradient(${colors.A} 0 120deg, ${colors.B} 120deg 230deg, #2A2A2E 230deg)` }}>
              <span className="flex h-full w-full items-center justify-center rounded-full bg-[repeating-radial-gradient(circle,#1B1B1E_0_2px,#121214_3px_5px)]">
                <span className="flex h-11 w-11 flex-col items-center justify-center rounded-full text-center text-[7px] font-extrabold leading-[0.9] text-night-bg" style={{ background: `linear-gradient(90deg, ${colors.A} 50%, ${colors.B} 50%)` }}>{title.split(/\s+/).slice(0, 2).map((w, k) => <span key={k} className="block max-w-[40px] truncate">{w}</span>)}</span>
              </span>
            </span>
            <span className="label-mono absolute bottom-2.5 left-3 text-[8px] text-night-t2">TOGETHER · LIVE</span>
          </span>
        </span>
        <span className="relative h-3 w-[348px] max-w-full rounded-b-[12px] rounded-t-[2px] bg-line shadow-[0_6px_14px_rgba(17,17,17,0.12)]"><span className="absolute left-1/2 top-0 -ml-[30px] h-[5px] w-[60px] rounded-b-[6px] bg-field-border" /></span>
        <span className="mt-4 text-center text-[13px] text-ink-3">{host ? `${o}’s tracks come straight to your laptop. Nothing gets uploaded.` : `Your ${n} go from your laptop straight to ${o}’s. Nothing gets uploaded.`}</span>
      </section>
      <h1 className="mx-4 mt-6 text-[44px] font-extrabold leading-[0.88] tracking-[-0.05em]">{host ? "Mix it on your laptop." : "Join on your laptop."}</h1>
      <p className="mx-4 mt-3 text-[15px] leading-[1.45] text-ink-2">{host ? `You mix ${title} with ${o}, back to back. It needs your ${n} tracks and a bigger screen.` : `${o} wants to mix ${title} with you, back to back. It needs your ${n} tracks and a bigger screen.`}</p>
      <ol className="mx-4 mt-[18px]">
        {[["01", "Open the link on your laptop", "We email it to you, or copy it."], ["02", `Drop in your ${n} tracks`, `${mine.map((e) => e.title).join(", ")}. MP3, WAV or AIFF.`], ["03", "Mix back to back", "One of you has the decks, the other listens along."]].map(([k, h, t]) => (
          <li key={k} className="flex items-start gap-3 border-t border-line py-3">
            <span className="flex h-[22px] flex-none items-center rounded-full bg-ink px-[7px] font-mono text-[10px] text-bg">{k}</span>
            <span className="flex flex-col gap-[3px]"><span className="text-[15px] font-semibold">{h}</span><span className="text-[13px] text-ink-3">{t}</span></span>
          </li>
        ))}
      </ol>
      <section className="mx-4 mt-2 flex items-center gap-3 rounded-[18px] bg-surface p-3.5 shadow-[0_1px_2px_rgba(17,17,17,0.06),0_16px_40px_rgba(17,17,17,0.07)]">
        <span className="flex h-9 w-9 flex-none items-center justify-center rounded-full font-mono text-[10px] font-semibold text-ink" style={{ background: oc }}>{other.name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase()}</span>
        <span className="flex flex-1 flex-col gap-0.5">
          <span className="text-[15px] font-semibold">{otherOnline ? `${o} is in the session` : `${o} isn’t here yet`}</span>
          <span className="text-[12px] text-ink-3">{otherOnline ? "Waiting for you" : "Opens when you’re both online"}</span>
        </span>
        {otherOnline && <span className="flex items-center gap-1.5 whitespace-nowrap font-mono text-[10px] tracking-[0.1em]"><span className="h-[7px] w-[7px] rounded-full" style={{ background: oc }} />ONLINE</span>}
      </section>
      <div className="mx-4 mt-[18px] flex flex-col gap-2 text-[14px] font-semibold">
        Send the link to
        <span className="flex h-[52px] items-center rounded-[8px] border border-field-border bg-surface px-3.5 text-[16px] font-normal">{email}</span>
      </div>
      <div className="mt-auto flex flex-col gap-2.5 border-t border-line px-4 pb-6 pt-[18px]">
        <MailMe chainId={chain.id} />
        <button type="button" onClick={() => void copy()} className="text-center text-[14px] font-semibold underline underline-offset-[3px]">{copied ? "Copied ✓" : "Copy link instead"}</button>
      </div>
    </div>
  );
}
