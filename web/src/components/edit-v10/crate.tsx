"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { readRecordLink, saveCrateV10 } from "@/app/(build)/edit/v10-actions";
import { track } from "@/components/analytics";
import { cleanTrackUrl } from "@/lib/build/links";
import {
  CRATE_MAX,
  CUE_NOTE_MAX,
  formatTime,
  joinLabelCat,
  MOMENTS,
  MOMENT_LABEL,
  newRecord,
  NOTE_MAX,
  parseCue,
  recordComplete,
  sleeveOf,
  SOURCE_NAME,
  splitLabelCat,
  type CrateRecord,
} from "@/lib/profile-v10/crate";
import type { V10State } from "@/lib/profile-v10/editor";
import { EditHeader, FIELD, FIELD_ERR, Lbl, mono, Msg, PreviewPane } from "./ui";

// Kiste bearbeiten (Boards M2Crate_v3, M2MobCrate_v2, Zustände M2Crate_v4_Zustaende).
// Jede Änderung landet nach kurzer Pause im Entwurf; Platten ohne Titel oder Artist bleiben bis dahin nur hier.
type AddState = { kind: "idle" } | { kind: "busy" } | { kind: "error"; msg: string };

export function CrateEditor({ initial }: { initial: V10State }) {
  const [s, setS] = useState(initial);
  const [crate, setCrate] = useState<CrateRecord[]>(initial.draft.crate);
  const [open, setOpen] = useState<string | null>(null);
  const [unread, setUnread] = useState<Set<string>>(new Set());
  const [addVal, setAddVal] = useState("");
  const [add, setAdd] = useState<AddState>({ kind: "idle" });
  const [saved, setSaved] = useState<"saved" | "saving" | "error">("saved");
  const first = useRef(true);
  const full = crate.length >= CRATE_MAX;

  // Automatisch speichern (nur vollständige Platten)
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setSaved("saving");
    const t = setTimeout(async () => {
      const r = await saveCrateV10(crate.filter(recordComplete));
      if (!r.ok) return setSaved("error");
      setS(r.state);
      setSaved("saved");
    }, 500);
    return () => clearTimeout(t);
  }, [crate]);

  const set = (id: string, patch: Partial<CrateRecord>) => setCrate((c) => c.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const move = (i: number, d: number) =>
    setCrate((c) => {
      const j = i + d;
      if (j < 0 || j >= c.length) return c;
      const a = c.slice();
      [a[i], a[j]] = [a[j], a[i]];
      return a;
    });

  const addLink = async () => {
    if (full || add.kind === "busy") return;
    const clean = cleanTrackUrl(addVal);
    if (!clean) return setAdd({ kind: "error", msg: "That link doesn’t play here. Use YouTube, Bandcamp or SoundCloud." });
    if (crate.some((r) => r.url === clean.url)) return setAdd({ kind: "error", msg: "That one’s already in your crate." });
    setAdd({ kind: "busy" });
    const r = await readRecordLink(addVal);
    if (!r.ok) {
      return setAdd({ kind: "error", msg: r.reason === "profile" ? "That’s a profile link. Open a track and copy its link." : "That link doesn’t play here. Use YouTube, Bandcamp or SoundCloud." });
    }
    if (crate.some((x) => x.url === r.url)) return setAdd({ kind: "error", msg: "That one’s already in your crate." });
    const id = `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const rec = newRecord(id, r.src, r.url, r.meta);
    setCrate((c) => [...c, rec]);
    if (!r.meta?.title || !r.meta?.artist) setUnread((u) => new Set(u).add(id));
    setOpen(id);
    setAddVal("");
    setAdd({ kind: "idle" });
    track("crate_record_added", { src: r.src, read: !!r.meta?.title });
  };

  const complete = crate.filter(recordComplete).length;
  const savedText = saved === "saving" ? "Saving…" : saved === "error" ? "Not saved · check your connection" : `Draft saved · ${complete} of ${CRATE_MAX} records`;

  return (
    <div className="flex min-h-[calc(100dvh-32px)] flex-col bg-bg text-ink md:h-[calc(100dvh-32px)] md:min-h-0">
      <div className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col md:min-h-0">
        <EditHeader back="← Your page" backHref="/edit" right={
            <Lbl className="text-ink-3" style={{ color: saved === "error" ? "#8E2412" : undefined }} data-testid="crate-saved" data-state={saved} data-records={s.draft.crate.length}>
              <span className="md:hidden">{saved === "saved" ? "Draft saved" : savedText}</span>
              <span className="hidden md:inline">{savedText}</span>
            </Lbl>
          } />
        <main className="flex-1 px-4 pt-5 md:grid md:min-h-0 md:grid-cols-[560px_minmax(0,1fr)] md:gap-10 md:px-10 md:pt-6">
          <section aria-labelledby="ct" className="flex flex-col gap-3.5 pb-6 md:min-h-0 md:overflow-y-auto [scrollbar-width:thin]">
            <div className="flex items-start gap-4">
              <div className="flex-1">
                <Lbl className="text-ink-3">01 · Top of your page</Lbl>
                <h1 id="ct" className="m-0 mt-1.5 text-[32px] font-extrabold leading-none tracking-[-0.045em] md:text-[40px]">Your crate</h1>
                <p className="m-0 mt-2.5 text-[15px] text-ink-2" style={{ lineHeight: 1.45 }}>
                  The records people dig through first. Up to 12. Give each one a moment of your night, and a line for the back of the sleeve.
                </p>
              </div>
              <Link href="/edit" className="hidden h-10 flex-none items-center rounded-full bg-ink px-4 text-[14px] font-semibold text-bg no-underline md:flex">Done</Link>
            </div>

            <div role="group" aria-label="Moments" className="flex flex-wrap gap-1.5">
              {MOMENTS.map((m) => (
                <span key={m.id} className="flex h-7 items-center gap-[7px] rounded-full border border-line bg-surface px-2.5 text-[12px] font-semibold">
                  <Lbl className="text-[9px]">{m.label}</Lbl>
                  <span className="font-medium text-ink-3">{m.hint}</span>
                  <Lbl className="text-[9px] text-ink-3">{crate.filter((r) => r.moment === m.id).length}</Lbl>
                </span>
              ))}
            </div>

            <ol className="m-0 flex list-none flex-col gap-1.5 p-0">
              {crate.map((r, i) => (
                <RecordRow
                  key={r.id}
                  r={r}
                  i={i}
                  last={i === crate.length - 1}
                  open={open === r.id}
                  unread={unread.has(r.id)}
                  onToggle={() => setOpen(open === r.id ? null : r.id)}
                  set={(patch) => set(r.id, patch)}
                  move={(d) => move(i, d)}
                  remove={() => {
                    setCrate((c) => c.filter((x) => x.id !== r.id));
                    setOpen(null);
                  }}
                />
              ))}
            </ol>

            <div className="flex flex-col gap-2.5 rounded-[10px] border border-dashed border-[#9A9A96] p-3.5" style={{ opacity: full ? 0.5 : 1 }}>
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void addLink();
                }}
              >
                <input
                  className={`${FIELD} ${add.kind === "error" ? FIELD_ERR : ""}`}
                  aria-label="Link to a record"
                  placeholder={full ? "Your crate is full. Remove one to add another." : "Paste a YouTube, Bandcamp or SoundCloud link"}
                  value={addVal}
                  disabled={full || add.kind === "busy"}
                  onChange={(e) => {
                    setAddVal(e.target.value);
                    if (add.kind === "error") setAdd({ kind: "idle" });
                  }}
                />
                <button type="submit" disabled={full || add.kind === "busy" || !addVal.trim()} className="h-[42px] flex-none rounded-full border-0 px-[18px] text-[14px] font-semibold text-bg" style={{ background: add.kind === "busy" ? "#8A8A86" : "#111111", cursor: full ? "not-allowed" : "pointer" }}>
                  {add.kind === "busy" ? "Adding…" : "Add"}
                </button>
              </form>
              {add.kind === "error" ? (
                <Msg>{add.msg}</Msg>
              ) : (
                <span className="text-[12px] text-ink-3" style={{ lineHeight: 1.45 }}>
                  {add.kind === "busy"
                    ? "Reading the link…"
                    : "Works with YouTube, Bandcamp and SoundCloud. Records play in the official player on your page. SoundCloud tracks by other artists open on SoundCloud for now."}
                </span>
              )}
            </div>
          </section>

          <PreviewPane s={{ ...s, draft: { ...s.draft, crate: crate.filter(recordComplete) } }} kicker="PREVIEW · TOP OF YOUR PAGE" right="CHANGES SHOW HERE" />
        </main>
        <div className="sticky bottom-0 mt-auto flex gap-2.5 border-t border-line bg-bg px-4 pb-[18px] pt-3 md:hidden">
          <Link href="/edit/preview" className="flex h-[50px] flex-1 items-center justify-center rounded-full border border-ink text-[15px] font-semibold no-underline">Preview</Link>
          <Link href="/edit" className="flex h-[50px] flex-1 items-center justify-center rounded-full bg-ink text-[15px] font-semibold text-bg no-underline">Done</Link>
        </div>
      </div>
    </div>
  );
}

function RecordRow({
  r,
  i,
  last,
  open,
  unread,
  onToggle,
  set,
  move,
  remove,
}: {
  r: CrateRecord;
  i: number;
  last: boolean;
  open: boolean;
  unread: boolean;
  onToggle: () => void;
  set: (p: Partial<CrateRecord>) => void;
  move: (d: number) => void;
  remove: () => void;
}) {
  const [cueText, setCueText] = useState(r.cue ? formatTime(r.cue) : "");
  const [cueErr, setCueErr] = useState(false);
  const [labelCat, setLabelCat] = useState(joinLabelCat(r.label, r.cat));
  const linkOut = r.src === "soundcloud" || (r.src === "bandcamp" && !r.embed);
  const missingTitle = !r.title.trim();
  const missingArtist = !r.artist.trim();
  const yearErr = !/^(\d{4})?$/.test(r.year);
  const shortUrl = r.url.replace(/^https:\/\/(www\.)?/, "");
  return (
    <li className="overflow-hidden rounded-[10px] border bg-surface" style={{ borderColor: open ? "#111111" : "#D2D2CE" }} data-testid="crate-record">
      <div className="flex items-center gap-2.5 py-1.5 pl-2 pr-1.5">
        <span aria-hidden="true" className="flex h-10 w-[18px] flex-none items-center justify-center text-ink-4">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><circle cx="9" cy="6" r="1.6" /><circle cx="15" cy="6" r="1.6" /><circle cx="9" cy="12" r="1.6" /><circle cx="15" cy="12" r="1.6" /><circle cx="9" cy="18" r="1.6" /><circle cx="15" cy="18" r="1.6" /></svg>
        </span>
        <span aria-hidden="true" className="h-10 w-10 flex-none rounded-[2px]" style={{ background: sleeveOf(r.id).bg, boxShadow: "inset 0 0 0 1px rgba(17,17,17,0.08)" }} />
        <button type="button" aria-expanded={open} onClick={onToggle} className="flex min-h-11 min-w-0 flex-1 cursor-pointer flex-col justify-center gap-0.5 border-0 bg-transparent p-0 text-left text-ink">
          <span className="truncate text-[15px] font-bold tracking-[-0.01em]">{r.title || "Untitled"}</span>
          <span className="truncate text-[12px] text-ink-3">
            {[r.artist || "Artist missing", `${SOURCE_NAME[r.src]}${linkOut ? " ↗" : ""}`, `${r.fmt === "vinyl" ? "Vinyl" : "Digital"}${r.cue ? ` · cue ${formatTime(r.cue)}` : ""}`].join(" · ")}
          </span>
        </button>
        <Lbl className="flex h-6 flex-none items-center rounded-full bg-ink px-2 text-[9px] text-bg">{MOMENT_LABEL[r.moment]}</Lbl>
        <button type="button" aria-label={`Move ${r.title} up`} onClick={() => move(-1)} disabled={i === 0} className="h-8 w-8 flex-none cursor-pointer rounded-full border-0 bg-transparent text-ink" style={{ opacity: i === 0 ? 0.25 : 1 }}>↑</button>
        <button type="button" aria-label={`Move ${r.title} down`} onClick={() => move(1)} disabled={last} className="h-8 w-8 flex-none cursor-pointer rounded-full border-0 bg-transparent text-ink" style={{ opacity: last ? 0.25 : 1 }}>↓</button>
      </div>
      {open && (
        <div className="flex flex-col border-t border-[#E3E0D8] bg-[#FAF9F6] px-4 pb-4 pt-1">
          <div className="flex flex-col gap-2.5 pb-[18px] pt-4">
            <div>
              <div className="flex items-center justify-between gap-2.5">
                <h3 className="m-0 text-[15px] font-bold tracking-[-0.01em]">The record</h3>
                <span className="inline-flex h-6 items-center gap-[5px] rounded-full border border-[#E3E0D8] bg-surface px-[9px] text-[12px] font-semibold">✓ {SOURCE_NAME[r.src]}</span>
              </div>
              {unread ? (
                <p role="alert" className="m-0 mt-0.5 text-[12px] text-error-text" style={{ lineHeight: 1.45 }}>We couldn’t read this link. Add title and artist yourself, it still plays.</p>
              ) : (
                <p className="m-0 mt-0.5 text-[12px] text-ink-3" style={{ lineHeight: 1.45 }}>Filled in from the link. Fix anything that’s off.</p>
              )}
            </div>
            <span className="truncate text-[12px] text-ink-4">{shortUrl}</span>
            {linkOut && (
              <p className="m-0 rounded-[8px] border border-[#E3E0D8] bg-surface px-3 py-2.5 text-[12px] text-ink-2" style={{ lineHeight: 1.45 }}>
                {r.src === "soundcloud"
                  ? "On your page this opens on SoundCloud for now (“Listen on SoundCloud ↗”). It plays right in your crate once SoundCloud says yes to us. Your own uploads play right away."
                  : "On your page this opens on Bandcamp (“Listen and buy on Bandcamp ↗”). We couldn’t find its player."}
              </p>
            )}
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <label className="flex flex-col gap-1.5">
                <span className="text-[13px] font-semibold">Title</span>
                <input className={`${FIELD} ${missingTitle ? FIELD_ERR : ""}`} maxLength={120} value={r.title} onChange={(e) => set({ title: e.target.value })} />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="text-[13px] font-semibold">Artist</span>
                <input className={`${FIELD} ${missingArtist ? FIELD_ERR : ""}`} maxLength={120} value={r.artist} onChange={(e) => set({ artist: e.target.value })} />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="text-[13px] font-semibold">Label · cat no.</span>
                <input
                  className={FIELD}
                  maxLength={124}
                  value={labelCat}
                  onChange={(e) => {
                    setLabelCat(e.target.value);
                    set(splitLabelCat(e.target.value));
                  }}
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="text-[13px] font-semibold">Year</span>
                <input className={`${FIELD} ${yearErr ? FIELD_ERR : ""}`} inputMode="numeric" maxLength={4} value={r.year} onChange={(e) => set({ year: e.target.value.replace(/\D/g, "") })} />
              </label>
            </div>
          </div>

          <div className="flex flex-col gap-2.5 border-t border-[#E3E0D8] py-[18px]">
            <div>
              <h3 className="m-0 text-[15px] font-bold tracking-[-0.01em]">When do you play it?</h3>
              <p className="m-0 mt-0.5 text-[12px] text-ink-3" style={{ lineHeight: 1.45 }}>The same four moments for every DJ. People filter your crate by them. “New” is a record you just found.</p>
            </div>
            <div role="radiogroup" aria-label="Moment of your night" className="grid grid-cols-2 gap-1 rounded-[12px] p-1 md:grid-cols-4" style={{ background: "rgba(17,17,17,0.08)" }}>
              {MOMENTS.map((m) => {
                const on = r.moment === m.id;
                return (
                  <button key={m.id} type="button" role="radio" aria-checked={on} onClick={() => set({ moment: m.id })} className="flex h-[52px] cursor-pointer flex-col items-center justify-center gap-0.5 rounded-[9px] border-0" style={{ background: on ? "#111111" : "transparent", color: on ? "#EDEDEA" : "#111111" }}>
                    <span className="text-[14px] font-bold">{m.label}</span>
                    <span className="text-[11px] opacity-70">{m.hint}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-2.5 border-t border-[#E3E0D8] py-[18px]">
            <div>
              <h3 className="m-0 text-[15px] font-bold tracking-[-0.01em]">You play it from</h3>
              <p className="m-0 mt-0.5 text-[12px] text-ink-3" style={{ lineHeight: 1.45 }}>
                {r.fmt === "vinyl" ? "On your page a black record slides out of the sleeve." : "On your page a CDJ jogwheel comes out instead of a record."}
              </p>
            </div>
            <div role="radiogroup" aria-label="Format" className="grid max-w-[300px] grid-cols-2 gap-1 rounded-full p-1" style={{ background: "rgba(17,17,17,0.08)" }}>
              {(["vinyl", "digital"] as const).map((f) => {
                const on = r.fmt === f;
                return (
                  <button key={f} type="button" role="radio" aria-checked={on} onClick={() => set({ fmt: f })} className="h-10 cursor-pointer rounded-full border-0 text-[14px] font-semibold" style={{ background: on ? "#111111" : "transparent", color: on ? "#EDEDEA" : "#111111" }}>
                    {f === "vinyl" ? "Vinyl" : "Digital"}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-2.5 border-t border-[#E3E0D8] py-[18px]">
            <div>
              <h3 className="m-0 text-[15px] font-bold tracking-[-0.01em]">Where it starts playing</h3>
              <p className="m-0 mt-0.5 text-[12px] text-ink-3" style={{ lineHeight: 1.45 }}>Pick the part that hooks people, not the intro.</p>
            </div>
            <div className="grid grid-cols-[120px_1fr] gap-3">
              <label className="flex flex-col gap-1.5">
                <span className="text-[13px] font-semibold">Cue</span>
                <input
                  className={`${FIELD} max-w-[140px] ${cueErr ? FIELD_ERR : ""}`}
                  style={mono}
                  inputMode="numeric"
                  placeholder="0:00"
                  value={cueText}
                  onChange={(e) => {
                    setCueText(e.target.value);
                    if (cueErr && parseCue(e.target.value) !== null) setCueErr(false);
                  }}
                  onBlur={() => {
                    const v = parseCue(cueText);
                    if (v === null) return setCueErr(true);
                    setCueErr(false);
                    set({ cue: v });
                  }}
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="flex justify-between">
                  <span className="text-[13px] font-semibold">What happens there</span>
                  <span className="text-[12px] text-ink-4">optional</span>
                </span>
                <input className={FIELD} maxLength={CUE_NOTE_MAX} value={r.cue_note} placeholder="Bassline drops" onChange={(e) => set({ cue_note: e.target.value })} />
              </label>
            </div>
            {cueErr && <Msg>Use minutes and seconds, like 1:12.</Msg>}
            {cueErr && <span className="text-[12px] text-ink-3">Empty means it plays from the start.</span>}
          </div>

          <div className="flex flex-col gap-2.5 border-t border-[#E3E0D8] py-[18px]">
            <div>
              <div className="flex items-baseline justify-between">
                <h3 className="m-0 text-[15px] font-bold tracking-[-0.01em]">Back of the sleeve</h3>
                <span className="text-[12px] text-ink-4">{r.note.length} / {NOTE_MAX}</span>
              </div>
              <p className="m-0 mt-0.5 text-[12px] text-ink-3" style={{ lineHeight: 1.45 }}>One line: why this record.</p>
            </div>
            <input className={FIELD} aria-label="Back of the sleeve" maxLength={NOTE_MAX} value={r.note} placeholder="Why this one?" onChange={(e) => set({ note: e.target.value })} />
          </div>

          <div className="flex items-center justify-between gap-3 border-t border-[#E3E0D8] pt-4">
            <button type="button" onClick={remove} className="min-h-11 cursor-pointer border-0 bg-transparent p-0 text-[14px] font-semibold text-error-text underline underline-offset-4">Remove from crate</button>
            <button type="button" onClick={onToggle} className="h-11 cursor-pointer rounded-full border border-ink bg-transparent px-[18px] text-[14px] font-semibold">Close</button>
          </div>
        </div>
      )}
    </li>
  );
}
