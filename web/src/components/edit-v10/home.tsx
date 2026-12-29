"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { takeOffline } from "@/app/(build)/edit/actions";
import { discardV10, publishV10 } from "@/app/(build)/edit/v10-actions";
import { track } from "@/components/analytics";
import { OfflineDialog } from "@/components/edit/offline-dialog";
import { AREAS, changeCount, changeText, crateSub, crateSubShort, missing, statusLine, type V10State } from "@/lib/profile-v10/editor";
import { CTA_GLOW, EditHeader, Lbl, mono, PreviewPane, Thumb } from "./ui";

// Editor M2 (Boards M2Editor, M2MobEditor): Grunddaten-Karte, acht feste Bereiche, Veröffentlichen.
// In P1 ist nur „Your crate“ bearbeitbar; die anderen Bereiche stehen da und sind „Soon“.
const NEED_TEXT: Record<string, string> = {
  photo: "Add a photo first. Your page needs a photo and at least one record in your crate.",
  name: "Add your DJ name first. Your page needs a name, a photo and at least one record in your crate.",
  record: "Add a record first. Your page needs a photo and at least one record in your crate.",
};

export function EditorHome({ initial }: { initial: V10State }) {
  const [s, setS] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [pending, start] = useTransition();
  const b = s.draft.basics;
  const n = changeCount(s);
  const need = missing(s);
  const isError = !!error;
  const canPublish = !pending && (!s.live || n > 0);
  const status = statusLine(s, isError);
  const shown = s.draft.crate.length ? 1 : 0;
  const sub = [b.genres.join(" · "), b.city].filter(Boolean).join(" · ");

  const publish = () => {
    setNotice(null);
    if (need.length) return setError(NEED_TEXT[need[0]]);
    start(async () => {
      const r = await publishV10();
      if (!r.ok) return setError(r.code && NEED_TEXT[r.code.replace("needs_", "")] ? NEED_TEXT[r.code.replace("needs_", "")] : r.error);
      setError(null);
      track("profile_v10_published", { records: r.state.draft.crate.length });
      setS(r.state);
      setNotice(s.live ? "Published. Your page shows the new version." : "You're live. Your page is out there.");
    });
  };
  const discard = () =>
    start(async () => {
      const r = await discardV10();
      if (!r.ok) return setError(r.error);
      setError(null);
      setS(r.state);
    });
  const goOffline = () =>
    start(async () => {
      const r = await takeOffline();
      if (!r.ok) return setError(r.error);
      track("profile_withdrawn");
      setOffline(false);
      setS({ ...s, live: false, status: "withdrawn" });
      setNotice("Your page is offline. Publish again whenever you like.");
    });

  const rows = AREAS.map((a, i) => {
    const crate = a.k === "crate";
    const on = crate && s.draft.crate.length > 0;
    return { ...a, n: String(i + 1).padStart(2, "0"), crate, on, sub: crate ? crateSub(s.draft.crate) : a.soonSub, changed: crate && s.live && s.changed.crate };
  });

  const publishBlock = (mobile: boolean) => (
    <>
      {isError && (
        <p role="alert" className={`m-0 rounded-[8px] border-[1.5px] border-error-border bg-[#FBE9E4] font-semibold text-error-text ${mobile ? "px-3 py-2.5 text-[13px]" : "px-3.5 py-3 text-[14px]"}`} style={{ lineHeight: 1.4 }}>
          {error}
          {!mobile && s.live ? " Your public page stays as it is." : ""}
        </p>
      )}
      {!isError && notice && (
        <p role="status" className={`m-0 text-ink-2 ${mobile ? "text-[13px]" : "text-[14px]"}`}>{notice}</p>
      )}
      {!isError && !notice && s.live && n > 0 && (
        <p className={`m-0 text-ink-2 ${mobile ? "text-[13px]" : "text-[14px]"}`} style={{ lineHeight: 1.45 }}>
          <b className="text-ink">{changeText(n)}</b> only in your draft.{mobile ? "" : " Your public page still shows the old version."}
        </p>
      )}
      {!isError && !notice && s.live && n === 0 && <p className={`m-0 text-ink-2 ${mobile ? "text-[13px]" : "text-[14px]"}`}>Your public page is up to date.</p>}
      {!isError && !notice && !s.live && <p className={`m-0 text-ink-2 ${mobile ? "text-[13px]" : "text-[14px]"}`}>Nobody sees your page until you publish.</p>}
    </>
  );

  const cta = (
    <button
      type="button"
      onClick={publish}
      disabled={!canPublish}
      aria-busy={pending}
      className="cta flex h-[52px] flex-1 items-center justify-between rounded-full border-0 px-[22px] text-[16px] font-semibold text-bg md:h-14 md:px-6"
      style={{ background: canPublish && !isError ? "#111111" : "#8A8A86", boxShadow: canPublish && !isError ? CTA_GLOW : "none", cursor: canPublish ? "pointer" : "not-allowed" }}
    >
      {s.live ? "Publish changes" : "Publish my page"} <span aria-hidden="true">→</span>
    </button>
  );

  return (
    <div className="flex min-h-[calc(100dvh-32px)] flex-col bg-bg text-ink md:h-[calc(100dvh-32px)] md:min-h-0">
      <div className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col md:min-h-0">
        <EditHeader
          back="← Home"
          backHref="/home"
          right={
            <>
              <span className="flex h-7 items-center gap-[7px] rounded-full bg-line-soft px-2.5 text-[9px] tracking-[0.08em] md:h-[30px] md:gap-2 md:px-3 md:text-[10px]" style={mono} data-testid="v10-status">
                <span aria-hidden="true" className="h-[7px] w-[7px] rounded-full" style={{ background: status.dot }} />
                <span className="md:hidden">{status.short}</span>
                <span className="hidden md:inline">{status.text}</span>
              </span>
              <Lbl className="hidden text-ink-3 md:inline">Draft saved</Lbl>
            </>
          }
        />

        <main className="flex flex-1 flex-col md:grid md:min-h-0 md:grid-cols-[460px_minmax(0,1fr)] md:gap-10 md:px-10 md:pt-6">
          <div className="flex flex-col gap-3 px-4 pt-4 md:min-h-0 md:gap-3.5 md:overflow-y-auto md:px-0 md:pt-0">
            <section aria-label="Basics" className="flex items-center gap-3 rounded-[12px] border border-line bg-surface p-3 md:gap-3.5 md:p-3.5">
              <span className="md:hidden"><Thumb s={s} size={52} need={isError && need.includes("photo")} /></span>
              <span className="hidden md:inline"><Thumb s={s} size={64} need={isError && need.includes("photo")} /></span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5 md:gap-[3px]">
                <span className="text-[18px] font-extrabold tracking-[-0.03em] md:text-[20px]">{b.display_name || "Your DJ name"}</span>
                <span className="hidden text-[13px] text-ink-3 md:inline">selectorz.art/{s.handle}</span>
                <span className="flex items-center gap-2 truncate text-[12px] text-ink-3 md:text-ink-2">
                  <span aria-hidden="true" data-testid="basics-colour" data-accent={b.accent.toUpperCase()} className="hidden h-2.5 w-2.5 flex-none rounded-[2px] md:inline-block" style={{ background: b.accent }} />
                  <span className="hidden md:inline">Your colour{sub ? ` · ${sub}` : ""}</span>
                  <span className="truncate md:hidden">{sub}</span>
                </span>
              </span>
              <Link href="/edit/basics" className="flex h-11 items-center rounded-full border-[1.5px] border-ink px-3.5 text-[14px] font-semibold no-underline md:h-10 md:px-4">
                <span className="md:hidden">Edit</span>
                <span className="hidden md:inline">Edit basics</span>
              </Link>
            </section>

            <section aria-labelledby="pg" className="flex flex-col gap-2.5">
              <h2 id="pg" className="m-0 mt-1.5 flex items-baseline gap-2.5 border-t-2 border-ink pt-2.5 md:mt-0 md:pt-3">
                <span className="text-[20px] font-semibold leading-none tracking-[-0.02em] md:text-[22px]">Your page</span>
                <Lbl className="ml-auto text-[9px] text-ink-3 md:text-[10px]">{shown} of 8 showing</Lbl>
              </h2>
              <p className="m-0 -mt-1 text-[13px] text-ink-3 md:mt-0" style={{ lineHeight: 1.4 }}>
                Same order for every DJ. Empty parts stay hidden<span className="hidden md:inline">, so you only fill in what you have</span>.
              </p>
              <ol className="m-0 flex list-none flex-col gap-1.5 p-0">
                {rows.map((r) =>
                  r.crate ? (
                    <li key={r.k} className="flex items-center gap-2 rounded-[8px] border border-line py-1.5 pl-2.5 pr-1.5 md:gap-2.5 md:py-2 md:pl-2.5 md:pr-2" style={{ background: r.on ? "#FFFFFF" : "#F6F6F3" }}>
                      <Link href="/edit/crate" aria-label={`$Edit crate: ${r.title}`} className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 no-underline md:min-h-0">
                        <Num n={r.n} on={r.on} />
                        <span className="flex min-w-0 flex-col gap-0.5">
                          <span className="flex items-center gap-2 text-[15px] font-semibold" style={{ color: r.on ? "#111111" : "#57575A" }}>
                            {r.title}
                            {r.changed && <Lbl className="hidden rounded-full bg-lime px-1.5 py-0.5 text-[9px] text-ink md:inline">Changed</Lbl>}
                            {r.changed && <span aria-label="changed" className="h-[7px] w-[7px] rounded-full bg-ink md:hidden" style={{ boxShadow: "0 0 0 2px #E4F45A" }} />}
                          </span>
                          <span className="truncate text-[12px] text-ink-3">
                            <span className="md:hidden">{crateSubShort(s.draft.crate)}</span>
                            <span className="hidden md:inline">{r.sub}</span>
                          </span>
                        </span>
                        <span aria-hidden="true" className="ml-auto flex-none text-[16px] text-ink-3 md:hidden">›</span>
                      </Link>
                      <Lbl className="hidden flex-none text-[9px] md:inline" style={{ color: r.on ? "#111111" : "#8A8A86" }}>{r.on ? "On page" : "Empty"}</Lbl>
                      <Link href="/edit/crate" className="hidden h-8 flex-none items-center whitespace-nowrap rounded-full border-[1.2px] border-ink px-3 text-[12px] font-semibold no-underline md:flex">
                        Edit crate
                      </Link>
                      <span aria-hidden="true" className="hidden w-11 flex-none md:inline" />
                      <Lbl className="w-12 flex-none text-center text-[8px] text-ink-4 md:hidden">{r.on ? "Always" : "Empty"}</Lbl>
                    </li>
                  ) : (
                    <li key={r.k} className="flex items-center gap-2 rounded-[8px] border border-line bg-[#F6F6F3] py-1.5 pl-2.5 pr-1.5 md:gap-2.5 md:py-2 md:pr-2" data-testid={`area-${r.k}`}>
                      <span className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 md:min-h-0">
                        <Num n={r.n} on={false} />
                        <span className="flex min-w-0 flex-col gap-0.5">
                          <span className="text-[15px] font-semibold text-ink-3">{r.title}</span>
                          <span className="truncate text-[12px] text-ink-4">{r.sub}</span>
                        </span>
                      </span>
                      <Lbl className="flex-none rounded-full border border-line px-2 py-1 text-[9px] text-ink-4">Soon</Lbl>
                      <span aria-hidden="true" className="hidden w-11 flex-none md:inline" />
                    </li>
                  ),
                )}
              </ol>
              <Lbl className="mt-0.5 hidden text-[9px] text-ink-4 md:block">At the end of every page: “Make your own page” and the footer.</Lbl>
            </section>

            <Link href="/edit/preview" className="flex h-12 items-center justify-center rounded-full border-[1.5px] border-ink text-[15px] font-semibold no-underline md:hidden">
              Preview my page
            </Link>
            {s.live && (
              <button type="button" onClick={() => setOffline(true)} className="inline-flex min-h-11 items-center self-center border-0 bg-transparent p-0 text-[13px] font-semibold text-error-text underline underline-offset-4 md:hidden">
                Take page offline
              </button>
            )}

            {/* Desktop: Veröffentlichen unten in der linken Spalte */}
            <section className="mt-auto hidden flex-col gap-2.5 border-t-2 border-ink bg-bg pb-[22px] pt-3.5 md:sticky md:bottom-0 md:flex">
              {publishBlock(false)}
              <span className="flex items-center gap-3.5">
                {cta}
                {s.live && n > 0 && (
                  <button type="button" onClick={discard} disabled={pending} className="border-0 bg-transparent p-0 text-[13px] font-semibold text-ink-2 underline underline-offset-4">
                    Discard changes
                  </button>
                )}
              </span>
              {s.live && (
                <button type="button" onClick={() => setOffline(true)} className="self-start border-0 bg-transparent p-0 text-[13px] font-semibold text-error-text underline underline-offset-4">
                  Take my page offline
                </button>
              )}
            </section>
          </div>

          <PreviewPane s={s} kicker={`SELECTORZ.ART/${s.handle.toUpperCase()}`} right="PREVIEW OF YOUR DRAFT · SCROLL" />

          {/* Mobil: klebende Leiste unten */}
          <div className="sticky bottom-0 mt-auto flex flex-col gap-2 border-t-2 border-ink bg-bg px-4 pb-[18px] pt-3 md:hidden">
            {publishBlock(true)}
            <span className="flex">{cta}</span>
            {s.live && n > 0 && (
              <button type="button" onClick={discard} disabled={pending} className="self-center border-0 bg-transparent p-0 text-[13px] font-semibold text-ink-2 underline underline-offset-4">
                Discard changes
              </button>
            )}
          </div>
        </main>
      </div>
      {offline && <OfflineDialog handle={s.handle} pending={pending} onConfirm={goOffline} onClose={() => setOffline(false)} />}
    </div>
  );
}

function Num({ n, on }: { n: string; on: boolean }) {
  return (
    <span className="flex h-5 w-6 flex-none items-center justify-center rounded-full text-[9px] md:h-[22px] md:w-[26px] md:text-[10px]" style={{ ...mono, background: on ? "#111111" : "#D2D2CE", color: on ? "#EDEDEA" : "#57575A" }}>
      {n}
    </span>
  );
}
