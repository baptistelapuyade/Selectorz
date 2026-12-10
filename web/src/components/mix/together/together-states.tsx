"use client";
// Together 04 und Störungen: „Both say ready“ (MixTogetherPress2), Kofi wartet (MixTogetherPressKofi),
// Verbindung weg (MixTogetherReconnect), keine direkte Verbindung (MixTogetherNoDirect).
import type { ReactNode } from "react";
import { Check, Cta, Ghost, H1, Kicker, Layout, Note, Pills, SectionHead, Waiting, type PillPerson } from "./parts";

const clock = (s: number) => { const t = Math.max(0, Math.round(s)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`; };

/** Dunkle Karte „SLOW SUNDAY · THE MIX 30:40“ */
export function MixCard({ title, duration, bpm, blends, tweaked }: { title: string; duration: number; bpm: number; blends: number; tweaked: number }) {
  return (
    <div className="rounded-[14px] border border-line bg-surface p-1.5">
      <div className="flex flex-col gap-3 rounded-[9px] bg-ink p-5 text-bg">
        <span className="font-mono text-[10px] tracking-[0.1em] text-[#A6A6AC]">{title.toUpperCase()} · THE MIX</span>
        <span className="text-[64px] font-extrabold leading-[0.85] tracking-[-0.055em]">{clock(duration)}</span>
        <span className="flex gap-[18px] font-mono text-[10px] tracking-[0.1em] text-[#C4C4C8]"><span>{Math.round(bpm)} BPM</span><span>{blends} BLENDS</span><span>{tweaked} TWEAKED</span></span>
      </div>
    </div>
  );
}

type Row = { title: string; sub: string; tag: ReactNode; kind: "done" | "ping" | "wait"; avatar?: { initials: string; color: string } };

function Rows({ rows }: { rows: Row[] }) {
  return (
    <ol>
      {rows.map((r, i) => (
        <li key={i} className="flex items-center gap-3.5 border-t border-line py-[18px]" data-testid={`state-row-${i + 1}`} data-kind={r.kind}>
          {r.avatar ? <span className="flex h-11 w-11 flex-none items-center justify-center rounded-full font-mono text-[12px] font-semibold" style={{ background: r.avatar.color }}>{r.avatar.initials}</span>
            : <span aria-hidden className={`box-border h-3 w-3 flex-none rounded-full ${r.kind === "done" ? "bg-ink" : "border-[1.5px] border-dashed border-ink-3"}`} />}
          <span className="flex flex-1 flex-col gap-0.5"><span className="text-[20px] font-extrabold tracking-[-0.03em]">{r.title}</span><span className="text-[13px] text-ink-3">{r.sub}</span></span>
          {r.kind === "done" ? <span className="flex h-[30px] items-center gap-1.5 rounded-full bg-ink px-3 font-mono text-[10px] tracking-[0.1em] text-bg"><Check />{r.tag}</span>
            : <span className={`font-mono text-[10px] tracking-[0.1em] ${r.kind === "ping" ? "ping" : "text-ink-3"}`}>{r.tag}</span>}
        </li>
      ))}
    </ol>
  );
}

function Steps({ items }: { items: [string, string][] }) {
  return (
    <ol className="grid grid-cols-3 gap-6">
      {items.map(([t, d], i) => (
        <li key={i} className="flex flex-col gap-1.5 pt-3">
          <span className="font-mono text-[11px] text-ink-3">{String(i + 1).padStart(2, "0")}</span>
          <span className="text-[18px] font-extrabold tracking-[-0.02em]">{t}</span>
          <span className="text-[14px] leading-[1.45] text-ink-3">{d}</span>
        </li>
      ))}
    </ol>
  );
}

/** „Both say ready, then it presses.“ (MixTogetherPress2) */
export function TogetherReady({ people, me, other, host, readyMe, readyOther, readySince, card, busy, onBack, onPress }: {
  people: PillPerson[];
  me: { name: string; initials: string; color: string }; other: { name: string; first: string; initials: string; color: string };
  /** Name der Person, deren Laptop presst */
  host: string;
  readyMe: boolean; readyOther: boolean; readySince: string;
  card: ReactNode; busy: boolean; onBack: () => void; onPress?: () => void;
}) {
  const n = Number(readyMe) + Number(readyOther);
  return (
    <Layout testid="together-ready"
      left={<>
        <Kicker>STEP 04 · PRESS IT · TOGETHER</Kicker>
        <H1>Both say ready,<br />then it presses.</H1>
        <Pills people={people} />
        <section className="mt-12 flex flex-col gap-3.5">
          <SectionHead n="01" title="Ready?" right={`${n} OF 2`} />
          <Rows rows={[
            { title: `${me.name} · you`, sub: readyMe ? `Said it’s ready ${readySince}` : "Hasn’t said yet", tag: "READY", kind: readyMe ? "done" : "wait", avatar: { initials: me.initials, color: me.color } },
            { title: other.name, sub: readyOther ? "Said it’s ready" : "Hasn’t said yet", tag: readyOther ? "READY" : "LISTENING ONE MORE TIME…", kind: readyOther ? "done" : "ping", avatar: { initials: other.initials, color: other.color } },
          ]} />
        </section>
        <section className="mt-10 flex flex-col gap-3">
          <SectionHead n="02" title="What happens next" right="" />
          <Steps items={[[`${host === me.name.split(" ")[0] ? "Your" : `${host}’s`} laptop presses it`, `${host === me.name.split(" ")[0] ? `${other.first}’s` : "Your"} tracks are already there. Keep both tabs open until it’s done.`], ["Upload it privately", "Same as always: SoundCloud or Mixcloud, private link back here."], ["It goes on both pages", "Saying ready together counts as both your yes. No second approval."]]} />
        </section>
      </>}
      right={<>
        {card}
        <span className="h-2" />
        {n === 2 && onPress ? <Cta onClick={onPress} testid="press-together">Press it</Cta> : <Waiting tag={readyOther ? "PRESSING…" : `WAITING FOR ${other.first.toUpperCase()}`} testid="press-waiting">Press it</Waiting>}
        <Note>Changed your mind? <button type="button" disabled={busy} onClick={onBack} className="underline underline-offset-[3px]">Back to shaping</button>. That takes back your ready.</Note>
      </>}
    />
  );
}

/** Gast: „Luma’s laptop is pressing it.“ (MixTogetherPressKofi) */
export function TogetherPressGuest({ host, people, card, stage, progress }: { host: string; people: PillPerson[]; card: ReactNode; stage: "press" | "upload" | "live"; progress: number }) {
  return (
    <Layout testid="together-press-guest" extra={{ "data-stage": stage }}
      left={<>
        <Kicker>STEP 04 · PRESS IT · TOGETHER</Kicker>
        <H1>{host}’s laptop<br />is pressing it.</H1>
        <Pills people={people} />
        <section className="mt-12 flex flex-col gap-3.5">
          <SectionHead n="01" title="Where it is" right={`${stage === "press" ? 1 : stage === "upload" ? 2 : 3} OF 3`} />
          <Rows rows={[
            { title: `Pressed on ${host}’s laptop`, sub: "You both said ready. Your three tracks are already there.", tag: stage === "press" ? `PRESSING · ${Math.round(progress * 100)} %` : "PRESSED", kind: stage === "press" ? "ping" : "done" },
            { title: "Uploaded privately", sub: `${host} puts it on SoundCloud or Mixcloud and adds the private link.`, tag: stage === "upload" ? `${host.toUpperCase()} UPLOADS` : stage === "live" ? "DONE" : "NEXT", kind: stage === "upload" ? "ping" : stage === "live" ? "done" : "wait" },
            { title: "On both pages", sub: "Saying ready together counts as both your yes. No second approval.", tag: stage === "live" ? "LIVE" : "THEN", kind: stage === "live" ? "done" : "wait" },
          ]} />
        </section>
      </>}
      right={<>
        {card}
        <span className="h-2" />
        <Waiting tag={`${host.toUpperCase()} UPLOADS`}>Waiting for the link</Waiting>
        <Note>You can close this tab now. We email you when it’s live.</Note>
      </>}
    />
  );
}

/** Verbindung weg (MixTogetherReconnect), aus Sicht beider */
export function TogetherReconnect({ other, people, host, busy, onRetry, onSwitch }: { other: string; people: PillPerson[]; host: boolean; busy: boolean; onRetry: () => void; onSwitch: () => void }) {
  return (
    <Layout testid="together-reconnect"
      left={<>
        <Kicker>STEP 03 · BACK TO BACK</Kicker>
        <H1>{other} dropped<br />out.</H1>
        <Pills people={people} />
        <section className="mt-12 flex flex-col gap-3.5">
          <SectionHead n="01" title="What’s kept" />
          <Rows rows={host ? [
            { title: "Your blends", sub: "Every change up to now is saved.", tag: "SAVED", kind: "done" },
            { title: "Your three tracks", sub: "Still in this tab.", tag: "STILL HERE", kind: "done" },
            { title: `${other}’s three tracks`, sub: `They only lived in this tab. They come over again when ${other}’s back.`, tag: "COME OVER AGAIN", kind: "wait" },
          ] : [
            { title: "Your blends", sub: "Every change up to now is saved.", tag: "SAVED", kind: "done" },
            { title: "Your three tracks", sub: `Still in this tab. They go over again when ${other}’s back.`, tag: "STILL HERE", kind: "done" },
          ]} />
        </section>
      </>}
      right={<>
        <Cta onClick={onRetry} busy={busy} testid="reconnect">Reconnect</Cta>
        <Note>We keep trying by ourselves. {host ? `${other} gets back in with the same link.` : "You get back in with the same link."}</Note>
        <span className="h-2" />
        <Note>{other} not coming back? <button type="button" onClick={onSwitch} className="underline underline-offset-[3px]">Switch to One of you mixes</button>. Your blends stay.</Note>
      </>}
    />
  );
}

/** Keine direkte Verbindung (MixTogetherNoDirect) */
export function TogetherNoDirect({ other, people, onRetry, onSwitch, kicker }: { other: string; people: PillPerson[]; onRetry: () => void; onSwitch: () => void; kicker: string }) {
  return (
    <Layout testid="together-nodirect"
      left={<>
        <Kicker>{kicker}</Kicker>
        <H1>We can’t connect<br />you two.</H1>
        <Pills people={people} />
        <section className="mt-12 flex flex-col gap-3.5">
          <SectionHead n="01" title="Why this happens" />
          <p className="max-w-[640px] text-[17px] leading-[1.5]">Your network blocks direct connections between laptops. That happens on office Wi‑Fi and some phone hotspots. Selectorz never sends your tracks through a server, so without a direct line, mixing together can’t work.</p>
        </section>
        <section className="mt-10 flex flex-col gap-3.5">
          <SectionHead n="02" title="What you can do" />
          <Steps items={[["Try another network", "Home Wi‑Fi usually works. Switch, then try again."], ["One of you mixes", `${other} sends you the three tracks, you mix here, ${other} listens and approves.`], ["Nothing is lost", "Your blends stay, whichever way you go."]]} />
        </section>
      </>}
      right={<>
        <Cta onClick={onRetry} testid="try-again">Try again</Cta>
        <Ghost onClick={onSwitch}>One of you mixes</Ghost>
        <Note>Both of you are online. Only the direct line fails.</Note>
      </>}
    />
  );
}
