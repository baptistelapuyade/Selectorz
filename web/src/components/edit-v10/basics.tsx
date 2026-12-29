"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { uploadPhoto } from "@/app/(build)/edit/actions";
import { changeHandleV10, saveBasicsV10 } from "@/app/(build)/edit/v10-actions";
import { GenreSheet } from "@/components/build/genre-sheet";
import { PhotoDialog } from "@/components/build/photo-dialog";
import type { DraftPhoto } from "@/lib/build/draft";
import { NAME_MAX } from "@/lib/profile-v10/crate";
import { V10_COLORS, type V10Basics, type V10State } from "@/lib/profile-v10/editor";
import { DjArt } from "@/components/profile-v10/sleeve";
import { EditHeader, FIELD, FIELD_ERR, Lbl, Msg, PreviewPane } from "./ui";

// Grunddaten (Boards M2Basics_v3, M2MobBasics_v2; Fehler „Adresse vergeben“ aus M2Crate_v4_Zustaende).
export function BasicsEditor({ initial }: { initial: V10State }) {
  const [s, setS] = useState(initial);
  const [b, setB] = useState<V10Basics>(initial.draft.basics);
  const [handle, setHandle] = useState(initial.handle);
  const [handleErr, setHandleErr] = useState<string | null>(null);
  const [saved, setSaved] = useState<"saved" | "saving" | "error">("saved");
  const [photo, setPhoto] = useState<null | "dots" | "bw">(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoErr, setPhotoErr] = useState<string | null>(null);
  const [genres, setGenres] = useState(false);
  const first = useRef(true);
  const set = (p: Partial<V10Basics>) => setB((x) => ({ ...x, ...p }));

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setSaved("saving");
    const t = setTimeout(async () => {
      const r = await saveBasicsV10(b);
      if (!r.ok) return setSaved("error");
      setS(r.state);
      setSaved("saved");
    }, 500);
    return () => clearTimeout(t);
  }, [b]);

  // Adresse: geprüft beim Verlassen des Felds, gilt sofort
  const commitHandle = async () => {
    const h = handle.trim().toLowerCase();
    if (h === s.handle) return setHandleErr(null);
    const r = await changeHandleV10(h, s.handle);
    if (!r.ok) return setHandleErr(r.error);
    setHandleErr(null);
    setS(r.state);
    setHandle(r.state.handle);
  };

  const applyPhoto = async (p: DraftPhoto) => {
    setPhotoBusy(true);
    setPhotoErr(null);
    const form = new FormData();
    const blob = async (url: string) => (await fetch(url)).blob();
    form.set("style", p.style);
    if (p.style === "bw") form.set("photo_bw", await blob(p.bw));
    else {
      form.set("photo_day", await blob(p.day));
      form.set("photo_night", await blob(p.night));
    }
    const r = await uploadPhoto(form);
    setPhotoBusy(false);
    if (!r.ok) return setPhotoErr(r.error);
    set({ photo_path: r.path, photo_style: r.style });
  };

  const unpub = s.live && !!s.published_accent && s.published_accent.toUpperCase() !== b.accent.toUpperCase();
  const savedText = saved === "saving" ? "Saving…" : saved === "error" ? "Not saved · check your connection" : "Draft saved";

  return (
    <div className="flex min-h-[calc(100dvh-32px)] flex-col bg-bg text-ink md:h-[calc(100dvh-32px)] md:min-h-0">
      <div className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col md:min-h-0">
        <EditHeader back="← Your page" backHref="/edit" right={<Lbl className="text-ink-3">{savedText}</Lbl>} />
        <main className="flex-1 px-4 pt-5 md:grid md:min-h-0 md:grid-cols-[560px_minmax(0,1fr)] md:gap-10 md:px-10 md:pt-6">
          <section aria-labelledby="pt" className="flex flex-col gap-4 pb-6 md:min-h-0 md:overflow-y-auto [scrollbar-width:thin]">
            <div className="flex items-start gap-4">
              <div className="flex-1">
                <Lbl className="text-ink-3">Basics</Lbl>
                <h1 id="pt" className="m-0 mt-1.5 text-[32px] font-extrabold leading-none tracking-[-0.045em] md:text-[40px]">About you</h1>
                <p className="m-0 mt-2.5 text-[15px] text-ink-2" style={{ lineHeight: 1.45 }}>Photo, name, address and colour. They shape the top of your page.</p>
              </div>
              <Link href="/edit" className="hidden h-10 flex-none items-center rounded-full bg-ink px-4 text-[14px] font-semibold text-bg no-underline md:flex">Done</Link>
            </div>

            <Card>
              <div className="flex items-center gap-4">
                <span aria-hidden="true" className={`relative h-24 w-24 flex-none overflow-hidden rounded-[3px] ${b.photo_path ? "" : "need"}`} style={{ background: b.accent, boxShadow: "-6px 0 18px rgba(140,147,255,0.35), 6px 0 18px rgba(240,83,42,0.25)" }}>
                  <DjArt accent={b.accent} photo={b.photo_path} style={b.photo_style} />
                  {b.display_name && <span className="absolute bottom-1.5 left-1.5 bg-ink px-[5px] py-px text-[11px] font-extrabold text-night-t1">{b.display_name}</span>}
                </span>
                <span className="flex flex-1 flex-col gap-2">
                  <span className="text-[14px] font-semibold">Photo</span>
                  <span className="text-[12px] text-ink-3" style={{ lineHeight: 1.45 }}>It becomes your sleeve at the front of your crate.</span>
                  <span className="flex gap-2">
                    <button type="button" onClick={() => setPhoto(b.photo_style)} disabled={photoBusy} className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-ink bg-ink px-3.5 text-[13px] font-semibold text-bg">
                      {photoBusy ? "Saving…" : b.photo_path ? "Change photo" : "Add a photo"}
                    </button>
                  </span>
                </span>
              </div>
              {photoErr && <Msg>{photoErr}</Msg>}
              <div role="radiogroup" aria-label="Photo style" className="grid grid-cols-2 gap-1 rounded-full p-1" style={{ background: "rgba(17,17,17,0.08)" }}>
                {(["dots", "bw"] as const).map((st) => {
                  const on = b.photo_style === st;
                  return (
                    <button key={st} type="button" role="radio" aria-checked={on} onClick={() => !on && setPhoto(st)} className="h-9 cursor-pointer rounded-full border-0 text-[13px] font-semibold" style={{ background: on ? "#111111" : "transparent", color: on ? "#EDEDEA" : "#111111" }}>
                      {st === "dots" ? "Dot matrix" : "Black & white"}
                    </button>
                  );
                })}
              </div>
            </Card>

            <Card>
              <label htmlFor="nm" className="flex items-baseline justify-between">
                <span className="text-[14px] font-semibold">DJ name</span>
                <Lbl className="text-[9px] text-ink-4">{b.display_name.length} / {NAME_MAX}</Lbl>
              </label>
              <input id="nm" className={`${FIELD} ${b.display_name.trim() ? "" : FIELD_ERR}`} maxLength={NAME_MAX} value={b.display_name} onChange={(e) => set({ display_name: e.target.value })} />
              <p className="m-0 text-[12px] text-ink-3" style={{ lineHeight: 1.45 }}>Long names get smaller on your page, they never get cut off.</p>
              <label htmlFor="hd" className="text-[14px] font-semibold">Your address</label>
              <div className={`flex h-[42px] items-center overflow-hidden rounded-[8px] border bg-surface ${handleErr ? "border-error-border" : "border-[#CFCBC1] focus-within:border-ink"}`}>
                <span className="pl-3 pr-1 text-[15px] text-ink-3">selectorz.art/</span>
                <input
                  id="hd"
                  value={handle}
                  maxLength={30}
                  autoCapitalize="none"
                  spellCheck={false}
                  onChange={(e) => setHandle(e.target.value.toLowerCase())}
                  onBlur={() => void commitHandle()}
                  onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
                  className="h-full min-w-0 flex-1 border-0 text-[15px] outline-none"
                />
              </div>
              {handleErr && <Msg>{handleErr}</Msg>}
              <p className="m-0 text-[12px] text-ink-3" style={{ lineHeight: 1.45 }}>If you change it, your old link stops working.</p>
            </Card>

            <Card>
              <span className="text-[14px] font-semibold">Your colour</span>
              <div role="radiogroup" aria-label="Your colour" className="flex gap-2.5">
                {V10_COLORS.map((c) => {
                  const on = b.accent.toUpperCase() === c.v;
                  return (
                    <button
                      key={c.v}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      aria-label={c.name}
                      onClick={() => set({ accent: c.v })}
                      className="h-11 w-11 cursor-pointer rounded-full border-0"
                      style={{ background: c.v, boxShadow: on ? "0 0 0 3px #EDEDEA, 0 0 0 5px #111111" : "inset 0 0 0 1px rgba(17,17,17,0.15)" }}
                    />
                  );
                })}
              </div>
              <p className="m-0 text-[12px] text-ink-3" style={{ lineHeight: 1.45 }}>Only your sleeve and the accents on your page use it. Records and clubs never get it.</p>
              {unpub && (
                <p className="m-0 flex items-center gap-2 text-[13px] font-semibold text-ink">
                  <span className="h-2 w-2 flex-none rounded-full" style={{ background: b.accent, boxShadow: "inset 0 0 0 1px rgba(17,17,17,0.15)" }} />
                  Your rounds use this colour after you publish.
                </p>
              )}
            </Card>

            <Card>
              <div>
                <span className="text-[14px] font-semibold">Moving strip under your crate</span>
                <p className="m-0 mt-1 text-[12px] text-ink-3" style={{ lineHeight: 1.45 }}>Your genres and city run along it.</p>
              </div>
              <span className="text-[13px] text-ink-2">Genres · up to 3</span>
              <div className="flex flex-wrap gap-1.5">
                {b.genres.map((g) => (
                  <span key={g} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-ink bg-ink px-3.5 text-[13px] font-semibold text-bg">
                    {g}
                    <button type="button" aria-label={`Remove ${g}`} onClick={() => set({ genres: b.genres.filter((x) => x !== g) })} className="cursor-pointer border-0 bg-transparent pl-1 text-[15px] text-bg">×</button>
                  </span>
                ))}
                {b.genres.length < 3 && (
                  <button type="button" onClick={() => setGenres(true)} className="inline-flex h-9 cursor-pointer items-center rounded-full border border-dashed border-ink bg-transparent px-3.5 text-[13px] font-semibold">
                    + Genre
                  </button>
                )}
              </div>
              <label htmlFor="ct" className="text-[13px] font-medium text-ink-2">City</label>
              <input id="ct" className={FIELD} maxLength={60} value={b.city} onChange={(e) => set({ city: e.target.value })} />
              <p className="m-0 rounded-[8px] border border-[#E3E0D8] bg-[#FAF9F6] px-3 py-2.5 text-[12px] text-ink-3" style={{ lineHeight: 1.45 }}>
                “Looking for B2B” in the strip comes from <b className="text-ink">Open for</b> in your liner notes. Liner notes come soon.
              </p>
            </Card>
          </section>
          <PreviewPane s={{ ...s, handle, draft: { ...s.draft, basics: b } }} kicker="PREVIEW · TOP OF YOUR PAGE" right="CHANGES SHOW HERE" />
        </main>
        <div className="sticky bottom-0 mt-auto flex gap-2.5 border-t border-line bg-bg px-4 pb-[18px] pt-3 md:hidden">
          <Link href="/edit/preview" className="flex h-[50px] flex-1 items-center justify-center rounded-full border border-ink text-[15px] font-semibold no-underline">Preview</Link>
          <Link href="/edit" className="flex h-[50px] flex-1 items-center justify-center rounded-full bg-ink text-[15px] font-semibold text-bg no-underline">Done</Link>
        </div>
      </div>
      {photo && <PhotoDialog look="day" tint={b.accent} dots="#111111" start={photo} onUse={(p) => void applyPhoto(p)} onClose={() => setPhoto(null)} />}
      {genres && <GenreSheet value={b.genres} onDone={(g) => set({ genres: g.slice(0, 3) })} onClose={() => setGenres(false)} />}
    </div>
  );
}

function Card({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-3.5 rounded-[12px] border border-line bg-surface p-4">{children}</div>;
}
