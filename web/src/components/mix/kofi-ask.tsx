"use client";
// K1 · Die andere Person wird nach ihren Tracks gefragt (Board „K1 · Kofi wird gefragt v2“), Handy zuerst.
import Link from "next/link";
import { inkOn } from "@/lib/color";
import { useState, useTransition } from "react";
import { markTracksSent, swapMixer } from "@/app/(build)/mix/actions";
import { firstName, type Chain } from "@/lib/chains";
import type { MixView } from "@/lib/mix/types";
import { palette, selectionTitle } from "@/lib/selection";

const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";

export function KofiAsk({ chain, mix }: { chain: Chain; mix: MixView }) {
  const people = chain.participants;
  const me = people.find((p) => p.me)!;
  const mixer = people.find((p) => !p.me)!;
  const col = palette(people.map((p) => ({ role: p.role, color: p.color ?? null })));
  const l = firstName(mixer.name);
  const title = selectionTitle(chain, people.find((p) => p.role === "A")?.name ?? "", people.find((p) => p.role === "B")?.name ?? "");
  const mine = chain.entries.filter((e) => e.role === me.role);
  const n = mine.length === 3 ? "three" : String(mine.length);
  const [sent, setSent] = useState(mix.tracks_sent);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  const mark = (v: boolean) => {
    setSent(v);
    start(async () => { const r = await markTracksSent(mix.id, v); if (!r.ok) { setSent(!v); setError(r.error); } });
  };
  const swap = () => start(async () => { const r = await swapMixer(mix.id, chain.id); if (r && !r.ok) setError(r.error); });

  return (
    <main className="mx-auto flex w-full max-w-[560px] flex-1 flex-col" data-testid="kofi-ask" data-sent={sent ? "1" : "0"}>
      <header className="flex h-14 items-center justify-between px-4">
        <Link href="/home" className="text-[18px] font-extrabold tracking-[-0.03em]">Selectorz</Link>
        <span className="font-mono text-[10px] tracking-[0.1em] text-ink-3">MIX REQUEST</span>
      </header>
      <div className="mx-4 mt-1 flex flex-col gap-3.5 rounded-[14px] bg-ink px-4 py-[18px] text-bg">
        {/* Lange Namen: Pill bleibt einzeilig und kürzt; die Zeile rechts rutscht bei Bedarf darunter statt anzustoßen */}
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <span className="flex h-[30px] min-w-0 max-w-full items-center gap-2 rounded-full pl-1 pr-3 text-[13px] font-semibold" style={{ background: col[mixer.role], color: inkOn(col[mixer.role]) }}>
            <span aria-hidden className="flex h-[22px] w-[22px] flex-none items-center justify-center rounded-full bg-ink font-mono text-[9px] font-semibold" style={{ color: col[mixer.role] }}>{initials(mixer.name)}</span>
            <span className="truncate whitespace-nowrap">{mixer.name}</span>
          </span>
          <span className="min-w-0 font-mono text-[10px] tracking-[0.1em] text-[#A6A6AC] [overflow-wrap:anywhere]">{title.toUpperCase()} · {chain.entries.length}/{chain.target}</span>
        </div>
        <h1 className="text-[44px] font-extrabold leading-[0.9] tracking-[-0.055em]">{l} wants to mix your selection.</h1>
        <span className="text-[15px] leading-[1.4] text-[#C4C4C8]">{l} has {n === "three" ? "three" : "their"} tracks ready. The mix needs yours too.</span>
      </div>

      {!sent ? (
        <>
          <section className="mx-4 mt-6 flex flex-col gap-3">
            <h2 className="flex items-center gap-2.5 border-t-2 border-ink pt-3">
              <span className="text-[22px] font-semibold leading-none tracking-[-0.02em]">Send {l} these {n}</span>
              <span className="ml-auto font-mono text-[10px] tracking-[0.1em] text-ink-3">YOUR PICKS</span>
            </h2>
            <ol className="flex flex-col gap-1.5">
              {mine.map((e) => (
                <li key={e.position} className="flex h-14 items-center gap-3 rounded-[6px] border border-line bg-surface px-3">
                  <span aria-hidden className="flex h-6 w-9 flex-none items-center justify-center rounded-full font-mono text-[11px] font-semibold" style={{ background: col[me.role], color: inkOn(col[me.role]) }}>{String(e.position).padStart(2, "0")}</span>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="truncate text-[17px] font-extrabold leading-none tracking-[-0.02em]">{e.title}</span>
                    <span className="truncate text-[12px] text-ink-3">{e.artist}</span>
                  </span>
                </li>
              ))}
            </ol>
            <p className="text-[14px] leading-[1.45] text-ink-3">Send the files your usual way: AirDrop, WeTransfer or your messenger. Selectorz never touches them. WAV or AIFF is best, MP3 at 320 works too.</p>
          </section>
          <div className="mt-auto flex flex-col gap-3 px-4 pb-6 pt-5">
            <button type="button" disabled={pending} aria-busy={pending} onClick={() => mark(true)} className="cta flex h-[58px] items-center justify-between rounded-full border-2 border-ink bg-ink px-[22px] text-[16px] font-semibold text-bg shadow-cta">
              {pending ? "Saving…" : "I’ve sent them"}
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden className="cta-arrow"><path d="M5 12l5 5 9-10" /></svg>
            </button>
            <button type="button" disabled={pending} onClick={swap} className="flex h-12 items-center justify-center rounded-full border-[1.5px] border-ink text-[15px] font-semibold">I’d rather mix it myself</button>
            {error && <p role="alert" className="text-center text-[13px] text-error-text">{error}</p>}
          </div>
        </>
      ) : (
        <>
          <section className="mx-4 mt-6 flex flex-col gap-3.5">
            <h2 className="flex items-center gap-2.5 border-t-2 border-ink pt-3">
              <span className="text-[22px] font-semibold leading-none tracking-[-0.02em]">Done. {l} knows.</span>
              <span aria-hidden className="ml-auto flex h-6 w-6 items-center justify-center rounded-full bg-ink text-bg">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><path d="M5 12l5 5 9-10" /></svg>
              </span>
            </h2>
            <p className="text-[15px] leading-[1.45]">We’ll ping you when the mix is pressed. Nothing goes on your profile until you say yes.</p>
          </section>
          <div className="mt-auto flex flex-col gap-3 px-4 pb-6 pt-5">
            <button type="button" disabled={pending} onClick={() => mark(false)} className="h-10 text-[14px] font-semibold underline underline-offset-[3px]">Not sent yet? Undo</button>
            {error && <p role="alert" className="text-center text-[13px] text-error-text">{error}</p>}
          </div>
        </>
      )}
    </main>
  );
}
