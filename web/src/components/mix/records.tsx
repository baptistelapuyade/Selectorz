"use client";
// Automix 01 · Platten laden (Board „01 · Platten laden v2“), am Handy „Mix it on your laptop“
// (Board „Press it: am Laptop weitermachen v2“), Fehler und Grenzfälle 01–04, 06, 07 (Board „Fehler und Grenzfälle v2“).
import Link from "next/link";
import { inkOn } from "@/lib/color";
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { askTracks, emailMeLink, remindTracks, startTogether } from "@/app/(build)/mix/actions";
import { DotWave } from "@/components/mix/dot-wave";
import { TempoFix } from "@/components/mix/tempo-fix";
import { ago, firstName, type Chain, type Role } from "@/lib/chains";
import { askMessage, askPath, type MixView } from "@/lib/mix/types";
import { gridOk, useSession, type Slot } from "@/lib/mix/session";
import { palette, selectionTitle } from "@/lib/selection";

const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
const FORMATS = "MP3 · WAV · AIFF · FLAC · M4A";
const ACCEPT = "audio/*,.aif,.aiff,.flac,.m4a";
const Arrow = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden className="cta-arrow"><path d="M5 12h14" /><path d="M13 6l6 6-6 6" /></svg>
);
const Check = ({ s = 11 }: { s?: number }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden><path d="M5 12l5 5 9-10" /></svg>
);

export function Records({ chain, mix, email, site, onBuild, building = false, header: headerEl, flash, onTracksChanged, banner }: { chain: Chain; mix: MixView; email: string; site: string; onBuild: () => void; building?: boolean; header: ReactNode; flash?: string; onTracksChanged: () => void; banner?: ReactNode }) {
  const people = chain.participants;
  const me = people.find((p) => p.me)!;
  const other = people.find((p) => !p.me)!;
  const col = palette(people.map((p) => ({ role: p.role, color: p.color ?? null })));
  const colorOf = (r: Role) => col[r];
  const title = selectionTitle(chain, people.find((p) => p.role === "A")?.name ?? "", people.find((p) => p.role === "B")?.name ?? "");
  const o = firstName(other.name);
  const entries = chain.entries;
  const mine = entries.filter((e) => e.role === me.role);
  const theirs = entries.filter((e) => e.role !== me.role);
  const { session, state } = useSession(mix.id, entries.map((e) => e.position));
  // „Saved on this laptop“: eigene Dateien liegen in der Ablage des Browsers (PR 9)
  const [forgotten, setForgotten] = useState(false);
  const kept = !forgotten && session.keeper.ok && !session.keeper.off && Object.values(state.slots).some((x) => x.file && x.file.size > 0 && !x.remote && x.status === "ready");
  const tracks = entries.map((e) => ({ position: e.position, title: e.title, artist: e.artist }));
  const all = entries.map((e) => e.position);

  const [asked, setAsked] = useState(mix.tracks_asked);
  const [msg, setMsg] = useState(() => askMessage({ other: o, title, tracks: theirs, url: `${site}${askPath(chain.id)}` }));
  const [copied, setCopied] = useState<"" | "msg" | "link">("");
  const [peek, setPeek] = useState(false);
  const [note, setNote] = useState("");
  const [tempoFor, setTempoFor] = useState<number | null>(null);
  const [reminded, setReminded] = useState(mix.tracks_reminded);
  const [mailed, setMailed] = useState<"" | "sent" | string>("");
  const [pending, start] = useTransition();
  const [over, setOver] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const ready = Object.values(state.slots).filter((s) => s.status === "ready");
  const minesReady = mine.every((e) => state.slots[e.position]?.status === "ready");
  const theirsMissing = theirs.filter((e) => state.slots[e.position]?.status !== "ready").length;
  const allReady = ready.length === entries.length;
  const showNudge = asked && !mix.tracks_sent && mix.tracks_remind_ok && !reminded && theirsMissing > 0;
  const status = mix.tracks_sent
    ? `${o.toUpperCase()} SENT THE TRACKS · ${mix.tracks_sent_at ? ago(mix.tracks_sent_at).toUpperCase() : "JUST NOW"}`
    : asked ? `ASKED ${o.toUpperCase()} · WAITING FOR ${theirsMissing}`
    : `YOURS ${mine.filter((e) => state.slots[e.position]?.status === "ready").length} READY · ${o.toUpperCase()}'S ${theirs.length - theirsMissing} OF ${theirs.length}`;

  const onFiles = (list: FileList | File[] | null) => {
    const files = Array.from(list ?? []).filter((f) => f.size > 0);
    // Neue Dateien: ein schon gebauter Mix muss neu gebaut werden (sonst spielt er alte Analysen/Audio)
    if (files.length) { session.drop(files, tracks, all); onTracksChanged(); }
  };

  const ask = () => {
    setAsked(true);
    start(async () => { await askTracks(mix.id); });
  };
  const share = async () => {
    try {
      if (navigator.share) { await navigator.share({ text: msg }); return; }
    } catch { /* abgebrochen */ }
    await copy("msg");
  };
  const copy = async (what: "msg" | "link") => {
    try { await navigator.clipboard.writeText(what === "msg" ? msg : `${site}/mix/${chain.id}`); setCopied(what); setTimeout(() => setCopied(""), 2200); } catch { /* ohne Rechte */ }
  };
  const build = () => { if (building) return; if (Object.values(state.slots).filter((x) => x.status === "ready").length < 2) { setNote("Add at least two tracks to build a mix."); return; } onBuild(); };
  const remind = () => start(async () => { const r = await remindTracks(mix.id); if (r.ok) setReminded(true); else setNote(r.error); });
  const mailMe = () => start(async () => { const r = await emailMeLink(chain.id); setMailed(r.ok ? "sent" : r.error); });

  // Browser kann nicht mixen (Board 07): ohne Worker/WebAudio/WebAssembly
  const [canMix, setCanMix] = useState(true);
  const [live, setLive] = useState(false);
  useEffect(() => {
    const ok = typeof Worker !== "undefined" && typeof WebAssembly !== "undefined" && typeof OfflineAudioContext !== "undefined";
    queueMicrotask(() => { setLive(true); if (!ok) setCanMix(false); });
  }, []);
  const memoryOut = Object.values(state.slots).some((s) => s.error === "memory");

  const picker = (r: Role) => (r === me.role ? "your pick" : `${o}’s pick`);
  const waitLabel = mix.tracks_sent ? `${o.toUpperCase()} SENT IT · DROP IT HERE` : asked ? "ASKED · DROP IT HERE WHEN IT ARRIVES" : `DROP IT HERE WHEN ${o.toUpperCase()} SENDS IT`;

  const header = headerEl;

  const slotView = (e: (typeof entries)[number], i: number) => {
    const s: Slot = state.slots[e.position] ?? { position: e.position, status: "empty", progress: 0 };
    const color = colorOf(e.role);
    const waiting = s.status === "empty";
    const err = s.status === "error";
    const a = s.analysis;
    const fileLabel = s.file ? `${s.file.name}${a ? ` · ${mmss(a.duration)}` : ""}` : "";
    return (
      <li key={e.position} className="flex gap-3.5" data-testid={`slot-${e.position}`} data-status={s.status}>
        <div aria-hidden className="flex w-9 flex-none flex-col items-center">
          <span className="flex h-6 w-9 items-center justify-center rounded-full font-mono text-[11px] font-semibold " style={{ background: color, color: inkOn(color) }}>{String(e.position).padStart(2, "0")}</span>
          <span className="w-0.5 flex-1" style={{ background: i === entries.length - 1 ? "transparent" : "var(--color-line)" }} />
        </div>
        <div className="min-w-0 flex-1 pb-3.5">
          <div
            className={`flex flex-col gap-3 rounded-[6px] p-3.5 ${waiting ? "border-[1.5px] border-dashed border-field-border" : err ? "border-[1.5px] border-ink bg-surface" : "border border-line bg-surface"}`}
            onDragOver={(ev) => { ev.preventDefault(); }}
            onDrop={(ev) => { ev.preventDefault(); ev.stopPropagation(); const f = ev.dataTransfer.files?.[0]; if (f) { session.put(e.position, f); onTracksChanged(); } }}
          >
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <span className="flex min-w-0 flex-[1_1_260px] flex-col gap-1">
                <span className="text-[22px] font-extrabold leading-none tracking-[-0.03em]">{e.title}</span>
                <span className="text-[13px] text-ink-3">{e.artist ? `${e.artist} · ` : ""}{picker(e.role)}</span>
              </span>
              {s.status === "ready" && a && (
                <span className="flex items-center gap-3.5">
                  <span className="max-w-[260px] truncate text-[13px] text-ink-3">{fileLabel}</span>
                  <button type="button" onClick={() => setTempoFor(tempoFor === e.position ? null : e.position)} aria-expanded={tempoFor === e.position} aria-label={`Tempo ${a.bpm.toFixed(1)} BPM, fix it`} className="rounded-[4px] text-[22px] font-extrabold tracking-[-0.03em] underline decoration-field-border decoration-2 underline-offset-4 hover:decoration-ink" data-testid={`bpm-${e.position}`}>{a.bpm.toFixed(1)}<span className="ml-1 font-mono text-[10px] font-medium tracking-[0.08em]">BPM</span></button>
                  {s.detectedBpm !== undefined ? (
                    <>
                      <span className="flex h-[22px] items-center rounded-full border-[1.5px] border-ink px-2 font-mono text-[10px] tracking-[0.08em]" data-testid={`set-by-you-${e.position}`}>SET BY YOU</span>
                      <button type="button" onClick={() => { session.resetBpm(e.position); onTracksChanged(); }} className="text-[13px] font-semibold underline underline-offset-[3px]" data-testid={`back-${e.position}`}>Back to {s.detectedBpm.toFixed(1)}</button>
                    </>
                  ) : (
                    <button type="button" onClick={() => setTempoFor(tempoFor === e.position ? null : e.position)} className="text-[13px] font-semibold underline underline-offset-[3px]">Fix tempo</button>
                  )}
                  {gridOk(a) ? (
                    <span className="flex h-[26px] items-center gap-1.5 rounded-full bg-ink px-2.5 font-mono text-[10px] tracking-[0.08em] text-bg"><Check />GRID OK</span>
                  ) : (
                    <span className="flex h-[26px] items-center rounded-full border-[1.5px] border-ink px-2.5 font-mono text-[10px] tracking-[0.08em]">CHECK THE GRID</span>
                  )}
                </span>
              )}
              {s.status === "reading" && (
                <span className="flex items-center gap-3.5">
                  <span className="max-w-[260px] truncate text-[13px] text-ink-3">{fileLabel}</span>
                  <span className="font-mono text-[11px] font-semibold tracking-[0.1em]">FINDING THE ONE… {Math.round(s.progress * 100)} %</span>
                </span>
              )}
              {waiting && (
                <label className="flex cursor-pointer items-center gap-2 font-mono text-[10px] font-medium tracking-[0.1em] text-ink-3">
                  {mix.tracks_sent && e.role !== me.role ? (
                    <span aria-hidden className="flex h-[18px] w-[18px] items-center justify-center rounded-full bg-ink text-bg"><Check s={10} /></span>
                  ) : (
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden><path d="M12 4v11" /><path d="M7 10l5 5 5-5" /><path d="M5 20h14" /></svg>
                  )}
                  {e.role === me.role ? "DROP IT HERE" : waitLabel}
                  <input type="file" accept={ACCEPT} className="sr-only" aria-label={`File for ${e.title}`} onChange={(ev) => { const f = ev.target.files?.[0]; if (f) { session.put(e.position, f); onTracksChanged(); } ev.target.value = ""; }} />
                </label>
              )}
              {err && <span className="text-[13px] text-ink-3">{s.file?.name}</span>}
            </div>
            {err && (
              <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2.5">
                <span className="flex-[1_1_220px] text-[14px] leading-[1.45]">
                  {s.error === "memory" ? "Your laptop is out of breath. Close a few tabs, then try this file again." : "This file won’t open in your browser. WAV, AIFF, MP3, FLAC and M4A work."}
                </span>
                <label className="flex h-10 cursor-pointer items-center rounded-full border-2 border-ink bg-ink px-4 text-[14px] font-semibold text-bg">
                  Choose another file
                  <input type="file" accept={ACCEPT} className="sr-only" onChange={(ev) => { const f = ev.target.files?.[0]; if (f) { session.put(e.position, f); onTracksChanged(); } ev.target.value = ""; }} />
                </label>
              </div>
            )}
            {tempoFor === e.position && a && (
              <TempoFix bpm={a.bpm} title={e.title} onSet={(v) => { void session.setBpm(e.position, v); setTempoFor(null); onTracksChanged(); }} onCancel={() => setTempoFor(null)} />
            )}
            {(s.status === "ready" || s.status === "reading") && s.peaks && (
              <div className="flex flex-col gap-1.5 rounded-[6px] bg-ink p-2.5">
                <DotWave peaks={s.peaks} color={color} progress={s.status === "ready" ? 1 : s.progress} />
                <div aria-hidden className="flex justify-between font-mono text-[9px] tracking-[0.08em] text-[#A6A6AC]">
                  <span>BAR 1</span><span>{s.status === "ready" ? `PHRASES OF ${a?.phraseBars ?? 8}` : "COUNTING BARS…"}</span><span>{a ? `BAR ${a.grid.barCount}` : ""}</span>
                </div>
              </div>
            )}
          </div>
        </div>
      </li>
    );
  };

  const guesses = state.guesses;

  if (!canMix) return (
    <main className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col gap-3 px-4 py-16 md:px-12">
      <h1 className="text-[40px] font-extrabold leading-[0.9] tracking-[-0.045em]">This browser can’t mix yet.</h1>
      <p className="text-[15px] leading-[1.45] text-ink-3">Open the link in a current Chrome, Safari or Firefox on your laptop. Your selection is waiting there.</p>
      <button type="button" onClick={() => copy("link")} className="flex h-11 items-center gap-2 self-start rounded-full border-[1.5px] border-ink px-[18px] text-[14px] font-semibold">{copied === "link" ? "Copied ✓" : "Copy link"}</button>
    </main>
  );

  return (
    <div className="flex flex-1 flex-col">
      {header}

      {/* ───────── Handy: Mix it on your laptop ───────── */}
      <div className="flex flex-1 flex-col md:hidden" data-testid="mix-mobile">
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
              <span className="relative box-border h-[130px] w-[130px] rounded-full p-[5px]" style={{ background: `conic-gradient(${col.A} 0 120deg, ${col.B} 120deg 230deg, #2A2A2E 230deg)` }}>
                <span className="flex h-full w-full items-center justify-center rounded-full bg-[repeating-radial-gradient(circle,#1B1B1E_0_2px,#121214_3px_5px)]">
                  <span className="flex h-11 w-11 flex-col items-center justify-center rounded-full text-center text-[7px] font-extrabold leading-[0.9] text-night-bg" style={{ background: `linear-gradient(90deg, ${col.A} 50%, ${col.B} 50%)` }}>{title.split(/\s+/).slice(0, 2).map((w, k) => <span key={k} className="block max-w-[40px] truncate">{w}</span>)}</span>
                </span>
              </span>
              <span className="label-mono absolute bottom-2.5 left-3 text-[8px] text-night-t2">PRESSING · 64 %</span>
            </span>
          </span>
          <span className="relative h-3 w-[348px] max-w-full rounded-b-[12px] rounded-t-[2px] bg-line shadow-[0_6px_14px_rgba(17,17,17,0.12)]"><span className="absolute left-1/2 top-0 -ml-[30px] h-[5px] w-[60px] rounded-b-[6px] bg-field-border" /></span>
          <span className="mt-4 text-center text-[13px] text-ink-3">Automix runs in your laptop’s browser. Your files never leave it.</span>
        </section>
        <h1 className="mx-4 mt-6 text-[44px] font-extrabold leading-[0.88] tracking-[-0.05em]">Mix it on your laptop.</h1>
        <p className="mx-4 mt-3 text-[15px] leading-[1.45] text-ink-2">The blends need your audio files and a bigger screen. Three steps, then you press it.</p>
        <ol className="mx-4 mt-[18px]">
          {[["01", "Open the link on your laptop", "We email it to you, or copy it."], ["02", `Drop in your ${mine.length === 3 ? "three" : mine.length} tracks`, "MP3, WAV, AIFF. Nothing gets uploaded."], ["03", `${o} sends the other ${theirs.length === 3 ? "three" : theirs.length}`, `Ask now. ${o} can do it from a phone.`]].map(([n, h, t]) => (
            <li key={n} className="flex items-start gap-3 border-t border-line py-3">
              <span className="flex h-[22px] flex-none items-center rounded-full bg-ink px-[7px] font-mono text-[10px] text-bg">{n}</span>
              <span className="flex flex-col gap-[3px]"><span className="text-[15px] font-semibold">{h}</span><span className="text-[13px] text-ink-3">{t}</span></span>
            </li>
          ))}
        </ol>
        <section className="mx-4 mt-2 flex items-center gap-3 rounded-[18px] bg-surface p-3.5 shadow-[0_1px_2px_rgba(17,17,17,0.06),0_16px_40px_rgba(17,17,17,0.07)]">
          <span className="flex h-9 w-9 flex-none items-center justify-center rounded-full font-mono text-[10px] font-semibold" style={{ background: colorOf(other.role), color: inkOn(colorOf(other.role)) }}>{initials(other.name)}</span>
          <span className="flex flex-1 flex-col gap-0.5">
            <span className="text-[15px] font-semibold">{o}’s tracks</span>
            <span className="text-[12px] text-ink-3">{mix.tracks_sent ? "Sent" : `0 of ${theirs.length}`} · {theirs.map((t) => t.title).join(", ")}</span>
          </span>
          <button type="button" onClick={() => { if (!asked) ask(); void share(); }} className="flex h-9 items-center whitespace-nowrap rounded-full border-[1.5px] border-ink px-3.5 text-[13px] font-semibold">
            {copied === "msg" ? "Copied ✓" : asked ? `Ask ${o} again` : `Ask ${o}`}
          </button>
        </section>
        <div className="mx-4 mt-[18px] flex flex-col gap-2 text-[14px] font-semibold">
          Send the link to
          <span className="flex h-[52px] items-center rounded-[8px] border border-field-border bg-surface px-3.5 text-[16px] font-normal">{email}</span>
        </div>
        <div className="mt-auto flex flex-col gap-2.5 border-t border-line px-4 pb-6 pt-[18px]">
          <button type="button" disabled={pending || mailed === "sent"} aria-busy={pending} onClick={mailMe} className="cta flex h-[58px] items-center justify-between rounded-full bg-ink px-[22px] text-[16px] font-semibold text-bg shadow-cta disabled:opacity-70">
            {mailed === "sent" ? "Sent. Check your inbox" : pending ? "Sending…" : "Email me the link"} <Arrow />
          </button>
          <button type="button" onClick={() => copy("link")} className="text-center text-[14px] font-semibold underline underline-offset-[3px]">{copied === "link" ? "Copied ✓" : "Copy link instead"}</button>
          {mailed && mailed !== "sent" && <p role="alert" className="text-center text-[13px] text-error-text">{mailed}</p>}
        </div>
      </div>

      {/* ───────── Laptop: Bring your records ───────── */}
      <main
        className={`mx-auto hidden w-full max-w-[1440px] flex-wrap items-start gap-12 px-12 pb-[72px] pt-6 md:flex ${over ? "outline-2 outline-dashed outline-ink" : ""}`}
        onDragOver={(ev) => { ev.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(ev) => { ev.preventDefault(); setOver(false); onFiles(ev.dataTransfer.files); }}
        data-testid="mix-records"
        data-live={live ? "1" : "0"}
      >
        {banner && <div className="w-full">{banner}</div>}
        <div className="flex min-w-0 flex-[999_1_620px] flex-col">
          <p className="label-mono text-[11px] text-ink-3">STEP 01 · {title.toUpperCase()}</p>
          <h1 className="mt-3.5 text-[96px] font-extrabold leading-[0.86] tracking-[-0.055em]">Bring your<br />records.</h1>
          <div className="mt-6 flex flex-wrap items-center gap-2">
            {[me, other].map((p, k) => (
              <span key={p.role} className="contents">
                {k === 1 && <span aria-hidden className="font-mono text-[13px] text-ink-3">×</span>}
                <span className="flex h-9 min-w-0 max-w-full items-center gap-2 rounded-full pl-2 pr-3.5 text-[14px] font-semibold" style={{ background: colorOf(p.role), color: inkOn(colorOf(p.role)) }}>
                  <span aria-hidden className="flex h-[22px] w-[22px] flex-none items-center justify-center rounded-full bg-ink font-mono text-[9px] font-semibold" style={{ color: colorOf(p.role) }}>{initials(p.name)}</span>
                  <span className="truncate whitespace-nowrap">{p.name}{p.me ? " · you" : ""}</span>
                </span>
              </span>
            ))}
          </div>

          <section className="mt-14 flex flex-col">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5 border-t-2 border-ink pt-3">
              <h2 className="flex items-center gap-2.5">
                <span className="flex h-[22px] items-center rounded-full bg-ink px-2 font-mono text-[10px] font-medium text-bg">01</span>
                <span className="text-[22px] font-semibold leading-none tracking-[-0.02em]">Your {entries.length === 6 ? "six" : entries.length} tracks</span>
              </h2>
              <span className="ml-auto font-mono text-[10px] font-medium tracking-[0.1em] text-ink-3" data-testid="ask-status">{status}</span>
            </div>

            {asked && !mix.tracks_sent && (
              <div className="mt-5 flex flex-col gap-2.5">
                <label htmlFor="askmsg" className="font-mono text-[10px] tracking-[0.1em] text-ink-3">YOUR MESSAGE TO {o.toUpperCase()} · EDIT IT IF YOU LIKE</label>
                <textarea id="askmsg" rows={7} value={msg} onChange={(ev) => setMsg(ev.target.value)} className="w-full resize-y rounded-[6px] border border-line bg-surface p-3.5 text-[15px] leading-[1.5]" />
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" onClick={share} className="flex h-11 items-center gap-2 rounded-full border-2 border-ink bg-ink px-[18px] text-[14px] font-semibold text-bg">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><path d="M12 3v13" /><path d="M7 8l5-5 5 5" /><path d="M5 21h14" /></svg>Send…
                  </button>
                  <button type="button" onClick={() => copy("msg")} className={`h-11 rounded-full border-[1.5px] border-ink px-[18px] text-[14px] font-semibold ${copied === "msg" ? "bg-ink text-bg" : ""}`}>{copied === "msg" ? "Copied ✓" : "Copy message"}</button>
                  <span className="flex-[1_1_200px] text-[13px] leading-[1.4] text-ink-3">With the link, {o} can tick them off. You’ll see it here.</span>
                </div>
              </div>
            )}

            {showNudge && (
              <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2.5" data-testid="nudge">
                <span className="flex-[1_1_240px] text-[15px] leading-[1.45]">{o} hasn’t sent the tracks yet. A nudge, or mix what you’ve got?</span>
                <button type="button" disabled={pending} aria-busy={pending} onClick={remind} className="flex h-10 items-center gap-2.5 rounded-full border-[1.5px] border-ink px-4 text-[14px] font-semibold">{pending ? "Sending…" : "Send one reminder"}{pending && <span aria-hidden className="busy-dot" />}</button>
                <button type="button" onClick={build} disabled={building} aria-busy={building} className="inline-flex items-center gap-2 text-[14px] font-semibold underline underline-offset-[3px]">{building ? `Building with your ${mine.length}…` : `Build with your ${mine.length} for now`}{building && <span aria-hidden className="busy-dot" />}</button>
              </div>
            )}

            {guesses.length > 0 && (
              <div className="mt-8 flex flex-col gap-3.5" data-testid="matches">
                <div className="rounded-[6px] border border-line bg-surface">
                  {guesses.map((g, k) => (
                    <GuessRow
                      key={`${g.file.name}-${k}`}
                      file={g.file}
                      first={k === 0}
                      current={Object.values(state.slots).find((x) => x.file === g.file)?.position ?? null}
                      options={entries.map((e) => {
                        const holder = state.slots[e.position]?.file;
                        return { position: e.position, label: `${String(e.position).padStart(2, "0")} · ${e.title}${e.artist ? ` – ${e.artist}` : ""}`, swap: !!holder && holder !== g.file };
                      })}
                      onPick={(p) => { session.assign(g.file, p); onTracksChanged(); }}
                    />
                  ))}
                </div>
                <p className="text-[14px] leading-[1.45] text-ink-3">We matched what we could. Check each file and change it if it’s wrong. Pick a track another file has and the two swap.</p>
              </div>
            )}

            <div className="h-10" />
            <ol className="flex flex-col">{entries.map(slotView)}</ol>
          </section>
        </div>

        <aside className="flex max-w-[440px] flex-[1_1_340px] flex-col gap-4">
          <div className="flex flex-col gap-2.5 pb-5">
            <span className="font-mono text-[10px] tracking-[0.1em] text-ink-3">HOW YOU MIX</span>
            <div role="radiogroup" aria-label="How you mix" className="grid grid-cols-2 rounded-full bg-line-soft p-[3px]">
              <button type="button" role="radio" aria-checked={!peek} onClick={() => setPeek(false)} className={`h-10 rounded-full text-[14px] font-semibold ${!peek ? "bg-ink text-bg" : "text-ink-3"}`}>One of you mixes</button>
              <button type="button" role="radio" aria-checked={peek} onClick={() => setPeek(true)} className={`h-10 rounded-full text-[14px] font-semibold ${peek ? "bg-ink text-bg" : "text-ink-3"}`}>Together</button>
            </div>
            <span className="text-[13px] leading-[1.45] text-ink-3">
              {peek ? <>Live, both online at your laptops. Each of you drops your own {theirs.length === 3 ? "three" : theirs.length}, nobody sends files.{" "}
                <button type="button" disabled={pending} onClick={() => start(async () => { const r = await startTogether(chain.id); if (r && !r.ok) setNote(r.error); })} className="font-semibold text-ink underline underline-offset-[3px]" data-testid="invite-together">Invite {o} to mix together</button></>
                : `You mix here. ${o} sends you the other ${theirs.length === 3 ? "three" : theirs.length} tracks, you drop them in with yours.`}
            </span>
          </div>
          <label className="flex cursor-pointer flex-col items-center gap-3.5 rounded-[14px] border-2 border-dashed border-ink px-7 py-9 text-center">
            <span aria-hidden className="flex h-16 w-16 items-center justify-center rounded-full bg-ink text-bg">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M12 3v12" /><path d="M7 10l5 5 5-5" /><path d="M4 19h16" /></svg>
            </span>
            <span className="text-[32px] font-extrabold leading-[0.95] tracking-[-0.04em]">Drop them<br />all at once.</span>
            <span className="text-[14px] leading-[1.45] text-ink-3">Yours and {o}’s, in any order. We match every file to its track by title, you check the matches.</span>
            <span className="flex h-11 items-center rounded-full border-[1.5px] border-ink px-5 text-[15px] font-semibold">Choose files</span>
            <span className="font-mono text-[10px] tracking-[0.1em] text-ink-3">{FORMATS}</span>
            <input ref={fileInput} type="file" multiple accept={ACCEPT} className="sr-only" aria-label="Choose files" data-testid="files" onChange={(ev) => { onFiles(ev.target.files); ev.target.value = ""; }} />
          </label>
          <div className="rounded-[14px] border border-line bg-surface p-1.5">
            <div className="flex flex-col gap-3.5 rounded-[9px] bg-ink p-5 text-bg">
              <div className="flex items-center justify-between font-mono text-[10px] tracking-[0.1em] text-[#A6A6AC]">
                <span>LOCAL ONLY</span>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><rect x="5" y="11" width="14" height="9" rx="1.5" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
              </div>
              <span className="text-[30px] font-extrabold leading-[0.95] tracking-[-0.045em]">Your files never leave this computer.</span>
              <span className="text-[14px] leading-[1.45] text-[#C4C4C8]">Selectorz reads them right here in your browser. Nothing gets uploaded. Your browser keeps a copy on this laptop, so a reload doesn’t cost you your place.</span>
              {kept && (
                <span className="flex items-center justify-between gap-3 border-t border-[#2A2A2E] pt-3 text-[13px] text-[#C4C4C8]" data-testid="kept">
                  <span className="font-mono text-[10px] tracking-[0.1em] text-[#A6A6AC]">SAVED ON THIS LAPTOP</span>
                  <button type="button" onClick={() => { void session.keeper.forget(true); setForgotten(true); }} className="font-semibold text-bg underline underline-offset-[3px]">Forget them</button>
                </span>
              )}
            </div>
          </div>

          {memoryOut && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-[6px] bg-ink p-4 text-bg" role="alert">
              <span className="flex flex-[1_1_260px] flex-col gap-1.5">
                <span className="text-[20px] font-extrabold leading-[1.05] tracking-[-0.02em]">Your laptop is out of breath.</span>
                <span className="text-[14px] leading-[1.45] text-[#C4C4C8]">Your blends are saved. Close a few tabs and reload, then drop the files in again.</span>
              </span>
              <button type="button" onClick={() => location.reload()} className="h-11 rounded-full border-2 border-bg bg-bg px-[18px] text-[14px] font-semibold text-ink">Reload</button>
            </div>
          )}

          <div className="mt-2 flex flex-col gap-3">
            {!asked && theirsMissing > 0 && (
              <button type="button" onClick={ask} className="cta flex h-[58px] items-center justify-between rounded-full border-2 border-ink bg-ink px-[22px] text-[16px] font-semibold text-bg shadow-cta">
                <span className="flex items-center gap-2.5"><span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: colorOf(other.role) }} />Ask {o} for the tracks</span>
                <Arrow />
              </button>
            )}
            {allReady ? (
              <button type="button" onClick={build} disabled={building} aria-busy={building} data-testid="build" className="cta flex h-[58px] items-center justify-between rounded-full bg-ink px-[22px] text-[16px] font-semibold text-bg shadow-cta">{building ? "Building the mix…" : "Build the mix"} <Arrow /></button>
            ) : (
              <button type="button" onClick={build} disabled={!minesReady} aria-disabled={!minesReady} className="flex h-[52px] items-center justify-between rounded-full border-[1.5px] border-chip-border px-[22px] text-[15px] font-semibold text-ink-4">
                Build the mix<span className="font-mono text-[10px] tracking-[0.1em]">{theirsMissing ? `WAITING FOR ${theirsMissing} FROM ${o.toUpperCase()}` : `${entries.length - ready.length} STILL READING`}</span>
              </button>
            )}
            {!allReady && (
              <span className="self-center text-center text-[13px] leading-[1.45] text-ink-3">
                When all {entries.length === 6 ? "six" : entries.length} are here, Build the mix becomes the main button.{" "}
                {minesReady && <button type="button" onClick={build} disabled={building} aria-busy={building} className="inline-flex items-center gap-2 font-semibold underline underline-offset-[3px]">{building ? `Building with your ${mine.length}…` : `Build with your ${mine.length} for now`}{building && <span aria-hidden className="busy-dot" />}</button>}
              </span>
            )}
            {(note || (flash && !building)) && <p role="status" className="text-center text-[13px] leading-[1.45] text-ink-2">{note || flash}</p>}
          </div>
        </aside>
      </main>
    </div>
  );
}

/** Eine Zeile pro Datei (Board MixMatch8): Dropdown mit der aktuellen Zuordnung, alle Tracks wählbar, vergebene tauschen. */
function GuessRow({ file, first, current, options, onPick }: {
  file: File; first: boolean; current: number | null;
  options: { position: number; label: string; swap: boolean }[]; onPick: (p: number) => void;
}) {
  return (
    <div className={`flex min-h-[72px] flex-wrap items-center gap-x-4 gap-y-2.5 px-[18px] py-3 ${first ? "" : "border-t border-line"}`} data-testid="guess">
      <span className="min-w-0 flex-[1_1_240px] truncate text-[15px] font-semibold">{file.name}</span>
      <label className="relative block min-w-[280px] flex-[0_1_420px]">
        <span className="sr-only">Track for {file.name}</span>
        <select
          value={current ?? ""}
          onChange={(ev) => ev.target.value && onPick(Number(ev.target.value))}
          className={`h-12 w-full cursor-pointer appearance-none rounded-full bg-surface pl-[18px] pr-[52px] text-[16px] font-semibold ${current === null ? "border-[1.5px] border-dashed border-ink-3" : "border-2 border-ink"}`}
        >
          {current === null && <option value="" disabled>Which track is it?</option>}
          {options.map((o) => <option key={o.position} value={o.position}>{o.label}{o.swap && o.position !== current ? "  ⇄ swap" : ""}</option>)}
        </select>
        <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="pointer-events-none absolute right-5 top-[15px]"><path d="M6 9l6 6 6-6" /></svg>
      </label>
    </div>
  );
}

