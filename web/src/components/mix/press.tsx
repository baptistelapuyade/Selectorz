"use client";
// 04 Press it (Boards SigPressDesk2, PressActions6 Nr. 01–05, MixStates4 Nr. 09): der Mix wird im Browser
// gepresst (Ring = echter Fortschritt), danach „Get it out there“: Download, privat hochladen, an Kofi senden.
// Audio verlässt nie den Browser (AM-03); gespeichert werden nur Länge, Sprungmarken, Link und Notiz.
import { useEffect, useMemo, useRef, useState } from "react";
import { track as log } from "@/components/analytics";
import { checkMixLink, markPressed, sendMix } from "@/app/(build)/mix/actions";
import { inkOn } from "@/lib/color";
import { fileKey, getKeeper, hash, stableJson } from "@/lib/mix/keep";
import { useLeaveGuard } from "@/lib/mix/leave-guard";
import { getSession } from "@/lib/mix/session";
import { numberWord } from "@/lib/mix/firstpass";
import { cuesFor, fileName, fileSizes, linkService, pressedLine, pressProgress, PLACEHOLDER, SERVICE_NAME, tracklist, UPLOAD_URL, type LinkService, type PressStage } from "@/lib/mix/press";
import type { Studio, StudioState } from "@/lib/mix/studio";
import type { MixView } from "@/lib/mix/types";
import { selectionUrl } from "@/lib/selection";

type Track = { title: string; artist: string; position: number };
type LinkState = { url: string; service: LinkService; status: "ok" | "blocked" } | null;

const CIRC = 2 * Math.PI * 200;

/** Server-Aktionen; austauschbar für die lokale Vorschau ohne Datenbank (Vergleichsbilder) */
export type PressActions = { markPressed: typeof markPressed; checkMixLink: typeof checkMixLink; sendMix: typeof sendMix };
const REAL: PressActions = { markPressed, checkMixLink, sendMix };

export function Press({ studio, s, mix, tracks, title, pair, colors, other, otherColor, chainId, onStep, actions = REAL, together }: {
  studio: Studio;
  s: StudioState;
  mix: MixView;
  tracks: Track[];
  title: string;
  /** „LUMA × KOFI“ */
  pair: string;
  colors: { A: string; B: string };
  /** Vorname der anderen Person */
  other: string;
  /** Farbe der anderen Person (Hinweis „approved“) */
  otherColor?: string;
  chainId: string;
  onStep: (n: 1 | 2 | 3) => void;
  actions?: PressActions;
  /** Together: beide haben Ready gesagt, der Link macht den Mix sofort live (Board PressTogether) */
  together?: { onStage: (stage: PressStage, fraction: number) => void; onLive: () => void };
}) {
  const [stage, setStage] = useState<PressStage>("beats");
  const [progress, setProgress] = useState(0);
  const [failed, setFailed] = useState<string | null>(null);
  const [mp3, setMp3] = useState<Blob | null>(null);
  const [run, setRun] = useState(0);
  const [mixState, setMixState] = useState(mix.state);
  const [sentAt, setSentAt] = useState<string | null>(mix.state === "sent" ? mix.sent_at ?? null : null);
  const [link, setLink] = useState<LinkState>(() => {
    const svc = mix.link ? linkService(mix.link) : null;
    return mix.link && svc && mix.state !== "change_requested" ? { url: mix.link, service: svc, status: "ok" } : null;
  });
  const [got, setGot] = useState<{ mp3: boolean; wav: boolean }>({ mp3: false, wav: false });
  const [wav, setWav] = useState<number | null>(null);
  const [panel, setPanel] = useState<null | "upload" | "send">(null);

  const tl = s.timeline;
  const duration = tl?.duration ?? 0;
  const blends = tl?.transitions.length ?? 0;
  const done = stage === "done" && !!mp3;

  // Pressen beim Betreten (und bei „Press it again“). Der Auftrag lebt im Ref, damit ein doppelter
  // Effekt (Strict Mode, Neuzeichnen) nicht zweimal presst; jeder Effekt hört nur zu.
  type Result = { blob: Blob; state: MixView["state"]; minutes: number; tracks: number } | { error: string };
  const job = useRef<{ run: number; p: Promise<Result> } | null>(null);
  const togetherRef = useRef(together);
  useEffect(() => { togetherRef.current = together; });
  const [going, setGoing] = useState("");
  const logged = useRef(-1);
  const listen = useRef<((st: Exclude<PressStage, "done">, f: number) => void) | null>(null);
  useEffect(() => {
    let alive = true;
    listen.current = (st, f) => { if (alive) { setStage(st); setProgress(pressProgress(st, f)); } };
    if (!job.current || job.current.run !== run) {
      setFailed(null); setMp3(null); setStage("beats"); setProgress(0);
      job.current = {
        run,
        p: (async (): Promise<Result> => {
          try {
            // Schon gepresst und das Rezept ist gleich: MP3 von diesem Laptop (PR 9, AM-11b)
            const files = getSession(mix.id, studio.state.positions).state.slots;
            const key = hash(stableJson({ r: studio.state.recipe, f: studio.state.positions.map((p) => (files[p]?.file ? fileKey(files[p].file!) : "")) }));
            const keeper = getKeeper(mix.id);
            let blob = await keeper.loadMp3(key);
            if (!blob) {
              blob = await studio.press("mp3", (st, f) => { listen.current?.(st, f); togetherRef.current?.onStage(st, f); });
              void keeper.saveMp3(key, blob);
            } else togetherRef.current?.onStage("file", 1);
            const t = studio.state.timeline!;
            const takeOver = t.tracks.map((_, i) => (i === 0 ? 0 : t.transitions[i - 1].bassSwap));
            let state = mix.state;
            if (state !== "sent" && state !== "approved") {
              const len = Math.max(1, Math.round(t.duration));
              const r = await actions.markPressed(mix.id, len, cuesFor(studio.state.positions, takeOver), t.transitions.map((x) => Math.min(len, Math.max(0, Math.round(x.start)))));
              if (!r.ok) return { error: r.error };
              state = "pressed";
            }
            return { blob, state, minutes: Math.round(t.duration / 60), tracks: t.tracks.length };
          } catch (e) {
            const err = e as Error;
            return { error: err.name === "RangeError" || /memory|allocation/i.test(err.message) ? "memory" : "Something went wrong while pressing." };
          }
        })(),
      };
    }
    void job.current.p.then((r) => {
      if (!alive) return;
      if ("error" in r) { setFailed(r.error); return; }
      if (r.state === "pressed" && mix.state === "change_requested") setLink(null);
      setMixState(r.state);
      setMp3(r.blob);
      setStage("done");
      setProgress(1);
      if (logged.current !== run) { logged.current = run; log("mix_pressed", { tracks: r.tracks, minutes: r.minutes }); }
    });
    return () => { alive = false; };
  }, [run, studio, mix.id, mix.state, actions]);

  // Während Pressen oder WAV-Export: vor dem Neuladen fragen (AM-11f)
  useLeaveGuard(() => (!done && !failed) || wav !== null);

  const takeOver = useMemo(() => (tl ? tl.tracks.map((_, i) => (i === 0 ? 0 : tl.transitions[i - 1].bassSwap)) : []), [tl]);
  const list = useMemo(() => tracklist(tracks.map((t, i) => ({ title: t.title, artist: t.artist, at: takeOver[i] ?? 0 }))), [tracks, takeOver]);
  const sizes = fileSizes(duration);

  const download = (blob: Blob, ext: "mp3" | "wav") => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = fileName(title, ext);
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    setGot((g) => ({ ...g, [ext]: true }));
  };
  const downloadWav = async () => {
    if (wav !== null) return;
    setWav(0);
    try {
      const blob = await studio.press("wav", (st, f) => setWav(pressProgress(st, f)));
      download(blob, "wav");
    } catch {
      setFailed("memory");
    } finally {
      setWav(null);
    }
  };

  const sent = mixState === "sent" || mixState === "approved";
  // Together: Link rein, sofort live (send_mix gibt „approved“ zurück, Kofi bekommt die Live-Mail)
  const goLive = async () => {
    if (!link || link.status !== "ok" || going === "busy") return;
    setGoing("busy");
    const r = await actions.sendMix(mix.id, link.url, "");
    if (!r.ok) { setGoing(r.error); return; }
    setGoing("");
    setMixState("approved");
    log("mix_sent", { service: link.service, together: true });
    together?.onLive();
  };
  const approved = mixState === "approved";
  const paused = !!mix.paused;
  const canReshape = !together && !sent && !paused;
  // Avatare für die Statuszeile: pair ist „LUMA × KOFI“ in der Reihenfolge A, B
  const pairAvatars = pair.split(" × ").map((name, i) => ({ name, color: i ? colors.B : colors.A }));
  const mine = pairAvatars.find((a) => a.name.toLowerCase() !== other.toLowerCase()) ?? pairAvatars[0];
  const [copied, setCopied] = useState(false);
  const copy = async () => { try { await navigator.clipboard.writeText(selectionUrl(chainId)); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* gesperrt */ } };

  return (
    <div className="flex flex-1 flex-col bg-night-bg text-night-t1">
      <header className="mx-auto flex h-16 w-full max-w-[1100px] items-center justify-between border-b border-night-line px-9">
        <span className="text-[22px] font-extrabold tracking-[-0.04em]">Selectorz</span>
        <nav aria-label="Mix steps" className="flex gap-[22px] text-[13px] font-semibold text-night-t2">
          <button type="button" onClick={() => onStep(1)} className="link-hover">01 Records</button>
          <button type="button" onClick={() => onStep(2)} className="link-hover">02 First pass</button>
          <button type="button" onClick={() => onStep(3)} className="link-hover">03 Shape</button>
          <span aria-current="step" className="text-night-t1">04 Press it</span>
        </nav>
      </header>

      <main className="mx-auto grid w-full max-w-[1100px] grid-cols-[460px_minmax(0,450px)] items-start gap-[70px] px-[60px] pb-20 pt-[66px]" data-testid="press" data-stage={failed ? "error" : stage}>
        <Record progress={progress} done={done} title={title} pair={pair} count={tracks.length} colors={colors} />

        <div className="flex flex-col">
          {failed ? (
            <div className="flex flex-col gap-3.5" role="alert">
              <span className="text-[72px] font-extrabold leading-[0.86] tracking-[-0.06em]">{failed === "memory" ? "Out of breath." : "Didn't press."}</span>
              <span className="text-[15px] leading-[1.45] text-night-t2">
                {failed === "memory" ? "Your laptop is out of breath. Your blends are saved. Close a few tabs and press it again." : `${failed} Your blends are saved.`}
              </span>
              <button type="button" onClick={() => setRun((r) => r + 1)} className="mt-4 h-11 self-start rounded-full bg-night-t1 px-5 text-[14px] font-semibold text-ink">Press it again</button>
            </div>
          ) : !done ? (
            <>
              <div className="flex min-h-[150px] flex-col gap-3.5">
                <span className="text-[72px] font-extrabold leading-[0.86] tracking-[-0.06em]">Pressing.</span>
                <span className="text-[15px] leading-[1.45] text-night-t2">Right here in your browser. Your files never leave this computer.</span>
              </div>
              <ul className="mt-20" aria-label="Pressing steps">
                {([["beats", "Lining up beats"], ["blends", `Shaping ${numberWord(blends)} blend${blends === 1 ? "" : "s"}`], ["file", "Pressing the file · MP3 320"]] as const).map(([k, t], i) => {
                  const order = ["beats", "blends", "file", "done"];
                  const on = order.indexOf(stage) >= i;
                  return (
                    <li key={k} aria-current={stage === k ? "step" : undefined} className={`flex h-[50px] items-center gap-3.5 border-t border-night-line text-[16px] transition-opacity duration-300 ${on ? "opacity-100" : "opacity-30"}`}>
                      <span className="font-mono text-[10px] tracking-[0.12em] text-night-t2">{String(i + 1).padStart(2, "0")}</span>{t}
                      {stage === k && <span aria-hidden className="busy-dot ml-auto" />}
                    </li>
                  );
                })}
              </ul>
            </>
          ) : (
            <>
              <div className="appear flex min-h-[150px] flex-col gap-3.5">
                <span className="text-[72px] font-extrabold leading-[0.86] tracking-[-0.06em]">Fresh off the press.</span>
                <span className="text-[15px] text-night-t2">{pressedLine(title, duration, tracks.length, blends)}</span>
                {/* Bis zum Senden lässt sich der Mix noch ändern (Board PressActions11, 01–04) */}
                {canReshape && <button type="button" onClick={() => onStep(3)} className="self-start text-[15px] font-semibold text-night-t1 underline underline-offset-[3px]" data-testid="change-blend">Change a blend</button>}
              </div>
              {paused ? (
                <Status testid="press-paused" avatars={mix.paused_by_me ? [mine] : [{ name: other, color: otherColor ?? colors.B }]}>
                  <b className="font-semibold text-night-t1">{mix.paused_by_me ? `You took back the yes for ${title}.` : `${other} took back the yes for ${title}.`}</b> Keep mixing, your blends are saved. Sending opens again when you both say yes.
                </Status>
              ) : approved ? (
                <Status testid="press-approved" avatars={together ? pairAvatars : [{ name: other, color: otherColor ?? colors.B }]}>
                  <b className="font-semibold text-night-t1">{together ? "You both said ready." : `${other} approved.`}</b> {title} is live on both pages.
                </Status>
              ) : null}
              <div className={`appear ${approved || paused ? "mt-10" : canReshape ? "mt-8" : "mt-[50px]"}`}>
                <span className="block pb-3 font-mono text-[11px] tracking-[0.12em] text-night-t2">GET IT OUT THERE · STAYS HERE UNTIL YOU LEAVE</span>
                <ul data-testid="press-actions">
                  <Row title="Download" sub={`MP3 320 · ${sizes.mp3} MB, or WAV · ${sizes.wav} MB`} testid="row-download">
                    <span className="flex gap-1.5">
                      <Pill onClick={() => mp3 && download(mp3, "mp3")} done={got.mp3}>MP3</Pill>
                      <Pill onClick={() => void downloadWav()} done={got.wav} busy={wav !== null}>{wav !== null ? `WAV ${Math.round(wav * 100)} %` : "WAV"}</Pill>
                    </span>
                  </Row>
                  {approved && link ? (
                    <Row title={`Make it public on ${SERVICE_NAME[link.service]}`} sub="It’s still private there. Flip it so plays count" testid="row-public">
                      <a href={link.service === "soundcloud" ? "https://help.soundcloud.com/hc/en-us/articles/115003562388" : link.url} target="_blank" rel="noreferrer" className="flex h-10 items-center rounded-full border-[1.5px] border-ink-2 px-4 text-[15px] font-semibold">How</a>
                    </Row>
                  ) : <Row
                    title="Upload it privately"
                    testid="row-upload"
                    sub={!link ? "SoundCloud or Mixcloud, only people with the link hear it" : link.status === "ok" ? `${SERVICE_NAME[link.service]} · private link added` : `${SERVICE_NAME[link.service]} blocked the private upload`}
                  >
                    {!link ? <Primary onClick={() => setPanel("upload")}>Start</Primary>
                      : link.status === "ok" ? (
                        <span className="flex items-center gap-3">
                          <Done />
                          {!paused && <Pill onClick={() => setPanel("upload")}>Change</Pill>}
                        </span>
                      )
                      : <Pill onClick={() => setPanel("upload")}>Fix</Pill>}
                  </Row>}
                  {together ? (
                    <Row
                      title="Put it on both pages"
                      testid="row-send"
                      sub={paused ? "Paused · nothing goes public while it’s paused" : approved ? "Live on both pages" : going && going !== "busy" ? going : "You both said ready. No second approval"}
                      locked={!paused && !sent && link?.status !== "ok" ? "After the link" : undefined}
                    >
                      {paused ? <span className="flex items-center gap-1.5 text-[15px] text-night-t2"><Lock />Paused</span>
                        : approved ? <Done />
                        : link?.status === "ok" ? <Primary onClick={() => void goLive()}>{going === "busy" ? "Going live…" : "Put it live"}</Primary> : null}
                    </Row>
                  ) : (
                  <Row
                    title={`Send to ${other}`}
                    testid="row-send"
                    sub={paused ? "Paused · no reminder while it’s paused" : sent ? (mixState === "approved" ? "Approved · live on both pages" : `${sentLabel(sentAt)} · reminder in 3 days if ${other} hasn’t listened`) : "Listens on the private link, then says yes"}
                    locked={!paused && !sent && link?.status !== "ok" ? "After the link" : undefined}
                  >
                    {paused ? <span className="flex items-center gap-1.5 text-[15px] text-night-t2"><Lock />Paused</span>
                      : sent ? (mixState === "approved" ? <Done /> : <span className="text-[15px] text-night-t2">Waiting</span>)
                      : link?.status === "ok" ? <Primary onClick={() => setPanel("send")}>Send</Primary> : null}
                  </Row>
                  )}
                  <Row title="Make a story" sub={`Story card of the mix, @${other.toLowerCase()} tagged`} locked={approved && !paused ? undefined : together ? "After it’s live" : `After ${other} approves`} testid="row-story">
                    {/* neuer Tab: der gepresste Mix bleibt hier im Speicher */}
                    {approved && !paused && <a href={`/s/${chainId}?story=mix`} target="_blank" rel="noopener" className="flex h-10 items-center rounded-full border-[1.5px] border-ink-2 px-4 text-[15px] font-semibold">Open</a>}
                  </Row>
                  <Row title="Copy link" sub={selectionUrl(chainId).replace(/^https?:\/\//, "")} locked={approved && !paused ? undefined : together ? "After it’s live" : `After ${other} approves`} testid="row-copy">
                    {approved && !paused && <Pill onClick={() => void copy()} done={copied}>{copied ? "Copied" : "Copy"}</Pill>}
                  </Row>
                </ul>
              </div>
            </>
          )}
        </div>
      </main>

      {panel === "upload" && (
        <UploadPanel
          check={actions.checkMixLink}
          list={list}
          initial={link}
          other={other}
          onClose={() => setPanel(null)}
          onLink={(l) => { setLink(l); if (l.status === "ok") setPanel(together ? null : "send"); }}
        />
      )}
      {panel === "send" && link?.status === "ok" && (
        <SendPanel
          send={actions.sendMix}
          mixId={mix.id}
          link={link}
          other={other}
          onClose={() => setPanel(null)}
          onSent={(st) => { setMixState(st === "approved" ? "approved" : "sent"); setSentAt(new Date().toISOString()); setPanel(null); log("mix_sent", { service: link.service }); }}
        />
      )}
    </div>
  );
}

function sentLabel(at: string | null) {
  if (!at) return "Sent today";
  const d = new Date(at);
  const today = new Date();
  if (d.toDateString() === today.toDateString()) return "Sent today";
  return `Sent ${d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`;
}

// ───────── Platte mit Ring (Fortschritt), dreht sich beim Pressen und bleibt aufrecht stehen ─────────
function Record({ progress, done, title, pair, count, colors }: { progress: number; done: boolean; title: string; pair: string; count: number; colors: { A: string; B: string } }) {
  const disc = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = disc.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let angle = Number(el.dataset.angle ?? 0);
    let last = performance.now();
    let raf = 0;
    if (!done) {
      const loop = (now: number) => {
        angle = (angle + ((now - last) / 1800) * 360) % 360;
        last = now;
        el.style.transform = `rotate(${angle}deg)`;
        el.dataset.angle = String(angle);
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
    } else {
      // Auslaufen: noch gut eine Umdrehung, dann aufrecht (Label lesbar)
      const from = angle, to = 360 + 360, t0 = performance.now(), dur = 1600;
      const loop = (now: number) => {
        const x = Math.min(1, (now - t0) / dur);
        const e = 1 - (1 - x) ** 3;
        el.style.transform = `rotate(${from + (to - from) * e}deg)`;
        if (x < 1) raf = requestAnimationFrame(loop);
        else { el.style.transform = "rotate(0deg)"; el.dataset.angle = "0"; }
      };
      raf = requestAnimationFrame(loop);
    }
    return () => cancelAnimationFrame(raf);
  }, [done]);

  return (
    <div className="relative mt-5 h-[460px] w-[460px]" role="progressbar" aria-label="Pressing the mix" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
      <div className={`absolute inset-0 rounded-full ${done ? "press-glow" : ""}`} style={{ "--glow-a": colors.A, "--glow-b": colors.B } as React.CSSProperties}>
        <svg width="460" height="460" viewBox="0 0 460 460" className="absolute inset-0" aria-hidden>
          <defs><linearGradient id="press-ring"><stop offset="0" stopColor={colors.A} /><stop offset="1" stopColor={colors.B} /></linearGradient></defs>
          <circle cx="230" cy="230" r="200" fill="none" className="stroke-night-line" strokeWidth="5" />
          <circle
            cx="230" cy="230" r="200" fill="none" stroke="url(#press-ring)" strokeWidth="5" strokeLinecap="round"
            strokeDasharray={CIRC} strokeDashoffset={CIRC * (1 - progress)} transform="rotate(-90 230 230)"
            style={{ transition: "stroke-dashoffset 400ms var(--ease-out)" }}
          />
        </svg>
        <span ref={disc} className="press-disc absolute left-[50px] top-[50px] h-[360px] w-[360px] rounded-full">
          <span
            className="absolute left-1/2 top-1/2 -ml-[66px] -mt-[66px] flex h-[132px] w-[132px] flex-col items-center justify-center gap-1 rounded-full px-3 text-center"
            style={{ background: `linear-gradient(90deg, ${colors.A} 50%, ${colors.B} 50%)`, color: inkOn(colors.A) }}
          >
            <span className="font-mono text-[7px] tracking-[0.14em]">SELECTORZ · {count} TRACKS</span>
            <span className="line-clamp-2 text-[17px] font-extrabold leading-[0.9] tracking-[-0.04em]">{title}</span>
            <span className="h-[7px] w-[7px] rounded-full bg-night-bg" />
            <span className="font-mono text-[7px] tracking-[0.14em]">{pair}</span>
          </span>
          <span className="absolute left-1/2 top-7 -ml-[1.5px] h-12 w-[3px] rounded-sm bg-night-t1/25" />
        </span>
      </div>
    </div>
  );
}

// ───────── Zeilen von „Get it out there“ ─────────
function Row({ title, sub, locked, children, testid }: { title: string; sub: string; locked?: string; children?: React.ReactNode; testid?: string }) {
  return (
    <li className={`flex h-16 items-center gap-3.5 border-t border-night-line ${locked ? "opacity-50" : ""}`} data-testid={testid}>
      <span className="flex min-w-0 flex-1 flex-col gap-[3px]">
        <span className="text-[18px] font-semibold">{title}</span>
        <span className="truncate text-[14px] text-night-t2">{sub}</span>
      </span>
      {locked ? (
        <span className="flex flex-none items-center gap-1.5 text-[14px] text-night-t3"><Lock />{locked}</span>
      ) : children}
    </li>
  );
}
function Pill({ children, onClick, done, busy }: { children: React.ReactNode; onClick: () => void; done?: boolean; busy?: boolean }) {
  return (
    <button type="button" onClick={onClick} aria-busy={busy || undefined} className="flex h-10 items-center gap-1.5 rounded-full border-[1.5px] border-ink-2 px-4 text-[15px] font-semibold">
      {done && !busy && <Tick />}{children}{busy && <span aria-hidden className="busy-dot" />}
    </button>
  );
}
function Primary({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="press-cta flex h-[42px] items-center gap-2 rounded-full bg-night-t1 px-[18px] text-[15px] font-semibold text-ink">
      {children}<ArrowR />
    </button>
  );
}
const Done = () => <span className="flex items-center gap-1.5 text-[15px] text-night-t2"><Tick />Done</span>;
const Tick = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" className="stroke-ok" strokeWidth="3" aria-hidden><path d="M5 12l5 5 9-10" /></svg>;
const Lock = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" className="stroke-night-t3" strokeWidth="2.2" aria-hidden><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>;
const ArrowR = () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden><path d="M5 12h14" /><path d="M13 6l6 6-6 6" /></svg>;

// Statuszeile über der Liste: feiner Rahmen, Avatar, erster Satz hell (Board PressPaused2 / PressActions10 06)
function Status({ avatars, children, testid }: { avatars: { name: string; color: string }[]; children: React.ReactNode; testid: string }) {
  return (
    <span role="status" className="appear mt-10 flex items-start gap-3 rounded-[12px] border border-night-dot px-4 py-3 text-[15px] leading-[1.45] text-night-t2" data-testid={testid}>
      <span className="-mt-px flex flex-none">
        {avatars.map((a, i) => (
          <span key={a.name + i} aria-hidden className={`flex h-[26px] w-[26px] items-center justify-center rounded-full text-[12px] font-bold ${i ? "-ml-1.5 shadow-[0_0_0_2px_var(--color-night-bg)]" : ""}`} style={{ background: a.color, color: inkOn(a.color) }}>
            {a.name.slice(0, 1).toUpperCase()}
          </span>
        ))}
      </span>
      <span>{children}</span>
    </span>
  );
}

// ───────── Overlays von rechts (Upload, Send) ─────────
function Panel({ label, onClose, children, testid, head }: { label: string; onClose: () => void; children: React.ReactNode; testid: string; head?: { title: string; sub: string } }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>("input, textarea, button")?.focus();
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-40">
      <div className="scrim absolute inset-0 bg-black/55" onClick={onClose} aria-hidden />
      <aside ref={ref} role="dialog" aria-modal="true" aria-label={label} data-testid={testid}
        className={`sheet absolute bottom-0 right-0 top-0 flex max-w-full flex-col overflow-y-auto bg-bg text-ink shadow-[-30px_0_70px_rgba(0,0,0,0.5)] ${head ? "w-[440px] gap-2.5 px-6 py-[22px]" : "w-[420px] gap-3.5 p-7"}`}>
        {head ? (
          <span className="flex items-start justify-between gap-3 pb-1.5">
            <span className="flex flex-col gap-2">
              <span className="text-[30px] font-extrabold leading-[0.92] tracking-[-0.045em]">{head.title}</span>
              <span className="text-[15px] leading-[1.4] text-ink-2">{head.sub}</span>
            </span>
            <button type="button" onClick={onClose} aria-label="Close" className="flex h-[34px] w-[34px] flex-none items-center justify-center rounded-full text-[17px] shadow-[inset_0_0_0_1.5px_var(--color-chip-border)]">×</button>
          </span>
        ) : (
          <span className="flex items-center justify-between">
            <span className="font-mono text-[10px] tracking-[0.12em] text-ink-3">{label.toUpperCase()}</span>
            <button type="button" onClick={onClose} aria-label="Close" className="flex h-[34px] w-[34px] items-center justify-center rounded-full text-[17px] shadow-[inset_0_0_0_1.5px_var(--color-chip-border)]">×</button>
          </span>
        )}
        {children}
      </aside>
    </div>
  );
}

function UploadPanel({ check: checkLink, list, initial, other: otherName, onClose, onLink }: { check: PressActions["checkMixLink"]; list: string[]; initial: LinkState; other: string; onClose: () => void; onLink: (l: NonNullable<LinkState>) => void }) {
  const [service, setService] = useState<LinkService>(initial?.service ?? "soundcloud");
  const [value, setValue] = useState(initial?.url ?? "");
  const [state, setState] = useState<"idle" | "checking" | "format" | "blocked" | "address">(initial?.status === "blocked" ? "blocked" : "idle");
  const [blocked, setBlocked] = useState<LinkService | null>(initial?.status === "blocked" ? initial.service : null);
  const [copied, setCopied] = useState(false);
  const seq = useRef(0);

  const check = async (raw: string) => {
    const n = ++seq.current;
    if (!raw.trim()) { setState("idle"); return; }
    setState("checking");
    const r = await checkLink(raw);
    if (n !== seq.current) return;
    if (r.ok) { setValue(r.url); setState("idle"); setBlocked(null); onLink({ url: r.url, service: r.service, status: "ok" }); return; }
    if (r.reason === "format") { setState("format"); return; }
    // SoundCloud ohne /s-…: Adresse aus der Adressleiste, privat spielt sie nicht (Board PressActions11, 07)
    if (r.service === "soundcloud" && !/\/s-[A-Za-z0-9]+/.test(r.url)) { setState("address"); return; }
    setState("blocked");
    setBlocked(r.service);
    onLink({ url: r.url, service: r.service!, status: "blocked" });
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(list.join("\n")); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* Zwischenablage gesperrt */ }
  };
  const tryMixcloud = () => {
    setService("mixcloud"); setBlocked(null); setState("idle"); setValue("");
    window.open(UPLOAD_URL.mixcloud, "_blank", "noopener");
  };

  const input = (stepped: boolean) => (
      <input
        id="mix-link" value={value} inputMode="url" autoComplete="off" spellCheck={false}
        aria-label={stepped ? "Paste the private link" : undefined}
        placeholder={stepped ? PLACEHOLDER[service] : "soundcloud.com/… or mixcloud.com/…"}
        onChange={(e) => { setValue(e.target.value); if (state === "format") setState("idle"); }}
        onPaste={(e) => { const t = e.clipboardData.getData("text"); if (t) { e.preventDefault(); setValue(t); void check(t); } }}
        onBlur={() => void check(value)}
        onKeyDown={(e) => { if (e.key === "Enter") void check(value); }}
        aria-invalid={state === "format" || state === "blocked" || state === "address"}
        aria-describedby="mix-link-msg"
        className={`w-full rounded-lg border-[1.5px] px-3 font-mono text-[13px] text-ink-2 outline-none placeholder:text-ink-4 focus:border-ink ${stepped ? "h-[42px] border-chip-border bg-surface-sunken" : `h-11 bg-surface ${state === "blocked" || state === "address" ? "border-ink" : "border-field-border"}`}`}
      />
  );
  const msg = (
      <span id="mix-link-msg" aria-live="polite" className="-mt-1.5 min-h-[17px] text-[14px] leading-[1.4] empty:hidden">
        {state === "checking" && <span className="flex items-center gap-2 text-ink-3">Checking the link…<span aria-hidden className="busy-dot" /></span>}
        {state === "format" && <span className="text-error-text">That’s not a SoundCloud or Mixcloud link.</span>}
        {state === "blocked" && <span className="text-ink-2">This link doesn’t play. Try one of these:</span>}
        {state === "address" && <span className="text-ink-2">This one has no /s-… at the end.</span>}
      </span>
  );
  const field = (
    <>
      <label htmlFor="mix-link" className="text-[15px] font-semibold">Private link</label>
      {input(false)}
      {msg}
    </>
  );

  if (state === "address")
    return (
      <Panel label="Upload it privately" onClose={onClose} testid="panel-upload">
        <span className="text-[30px] font-extrabold leading-[0.92] tracking-[-0.045em]">That’s the address bar.</span>
        <span className="text-[15px] leading-[1.45] text-ink-2">Private tracks only play from their share link. On SoundCloud: Share → Copy link. It ends in /s-…</span>
        {field}
      </Panel>
    );

  if (blocked)
    return (
      <Panel label="Upload it privately" onClose={onClose} testid="panel-upload">
        <span className="text-[32px] font-extrabold leading-[0.92] tracking-[-0.045em]">{SERVICE_NAME[blocked]} blocked it.</span>
        <span className="text-[15px] leading-[1.45] text-ink-2">
          {blocked === "soundcloud"
            ? "SoundCloud checks every upload, private ones too, and blocked this mix for a track in it. No strike on your account."
            : "Mixcloud doesn’t let this link play. Check it’s set to private with a secret link, or paste another link."}
        </span>
        {field}
        <span className="mt-1.5 flex flex-col gap-2">
          {blocked === "soundcloud" && (
            <>
              <button type="button" onClick={tryMixcloud} className="flex h-12 items-center justify-between rounded-full bg-ink px-[18px] text-[15px] font-semibold text-bg">Try Mixcloud <ArrowR /></button>
              <span className="text-[14px] text-ink-3">Licensed for DJ mixes. Private links need Pro.</span>
            </>
          )}
        </span>
      </Panel>
    );

  // Vier Schritte in der Reihenfolge, in der man sie macht (Board PressActions10, Zustand 02)
  return (
    <Panel label="Upload it privately" onClose={onClose} testid="panel-upload" head={{ title: "Put it up, privately.", sub: `${otherName} listens on a private link. Selectorz never gets the file.` }}>
      <Step n={1} title="Where it goes">
        <div role="radiogroup" aria-label="Where it goes" className="flex gap-2">
          {([["soundcloud", "FREE"], ["mixcloud", "PRO"]] as const).map(([k, tag]) => {
            const on = service === k;
            return (
              <button key={k} type="button" role="radio" aria-checked={on} onClick={() => setService(k)}
                className={`flex h-10 flex-1 items-center gap-2 rounded-[10px] px-3 text-left ${on ? "shadow-[inset_0_0_0_2px_var(--color-ink)]" : "shadow-[inset_0_0_0_1.5px_var(--color-line)]"}`}>
                <span className={`h-3.5 w-3.5 flex-none rounded-full ${on ? "shadow-[inset_0_0_0_4.5px_var(--color-ink)]" : "shadow-[inset_0_0_0_1.5px_var(--color-ink-4)]"}`} />
                <span className="text-[15px] font-bold">{SERVICE_NAME[k]}</span>
                <span className="ml-auto font-mono text-[10px] tracking-[0.12em] text-ink-4">{tag}</span>
              </button>
            );
          })}
        </div>
      </Step>
      <Step n={2} title="Upload the MP3" body="The MP3 from Download. Set it to Private.">
        <a href={UPLOAD_URL[service]} target="_blank" rel="noopener noreferrer" className="flex h-[42px] items-center justify-between rounded-full bg-ink px-4 text-[15px] font-semibold text-bg">Open {SERVICE_NAME[service]} upload <ArrowR /></a>
      </Step>
      <Step n={3} title="Add the tracklist" body={`For the description there. ${list.length} ${list.length === 1 ? "track" : "tracks"}.`}
        right={<button type="button" onClick={() => void copy()} aria-label={copied ? "Tracklist copied" : "Copy tracklist"} className="flex h-8 flex-none items-center rounded-full px-3 text-[14px] font-semibold shadow-[inset_0_0_0_1.5px_var(--color-chip-border)]">{copied ? "Copied" : "Copy"}</button>} />
      <Step n={4} title="Paste the link back" body={`On ${SERVICE_NAME[service]}: Share → Copy link.${service === "soundcloud" ? " Not the address bar, that one stays private." : ""}`}>
        {input(true)}
        {msg}
      </Step>
    </Panel>
  );
}

function Step({ n, title, body, right, children }: { n: number; title: string; body?: string; right?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <section className="flex flex-none flex-col gap-2.5 rounded-[14px] bg-surface px-4 py-3.5 shadow-[0_0_0_1px_var(--color-line-soft)]" aria-label={`Step ${n}: ${title}`}>
      <span className="flex items-center gap-2.5">
        <span aria-hidden className="flex h-6 w-6 flex-none items-center justify-center rounded-full bg-ink font-mono text-[12px] font-semibold text-bg">{n}</span>
        <span className="flex-1 text-[16px] font-bold tracking-[-0.01em]">{title}</span>
        {right}
      </span>
      {body && <span className="-mt-1 text-[14px] leading-[1.4] text-ink-3">{body}</span>}
      {children}
    </section>
  );
}

function SendPanel({ send, mixId, link, other, onClose, onSent }: { send: PressActions["sendMix"]; mixId: string; link: NonNullable<LinkState>; other: string; onClose: () => void; onSent: (state: string) => void }) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async () => {
    if (busy) return;
    setBusy(true); setError("");
    const r = await send(mixId, link.url, note);
    setBusy(false);
    if (!r.ok) { setError(r.error); return; }
    onSent(r.state);
  };
  return (
    <Panel label={`Send to ${other}`} onClose={onClose} testid="panel-send">
      <span className="text-[32px] font-extrabold leading-[0.92] tracking-[-0.045em]">{other} listens first.</span>
      <span className="text-[15px] leading-[1.45] text-ink-2">{other} gets an email with the private link and hears it on Selectorz. Nothing goes public before {other} says yes.</span>
      <span className="text-[15px] font-semibold">Private link</span>
      <span className="flex h-11 items-center overflow-hidden whitespace-nowrap rounded-lg border-[1.5px] border-field-border bg-surface px-3 font-mono text-[13px] text-ink-2">{link.url.replace(/^https:\/\//, "")}</span>
      <span className="flex items-center gap-1.5 text-[14px] text-ok"><Tick />Private link · plays for {other}</span>
      <label htmlFor="mix-note" className="text-[15px] font-semibold">Note for {other} (optional)</label>
      <textarea id="mix-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={3}
        className="h-[84px] resize-none rounded-lg border border-field-border bg-surface p-3 text-[15px] text-ink-2 outline-none focus:border-ink" />
      {error && <span role="alert" className="text-[14px] text-error-text">{error}</span>}
      <span className="mt-auto flex flex-col gap-2">
        <button type="button" onClick={() => void submit()} aria-busy={busy || undefined} className="cta flex h-12 items-center justify-between rounded-full bg-ink px-[18px] text-[15px] font-semibold text-bg">Send to {other} <ArrowR /></button>
        <span className="text-center text-[14px] text-ink-3">Story and link unlock when {other} says yes.</span>
      </span>
    </Panel>
  );
}
