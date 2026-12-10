"use client";

import { useEffect, useState } from "react";
import { track } from "@/components/analytics";
import { useClosable } from "@/components/use-closable";
import { firstName } from "@/lib/chains";
import { selectionUrl, type SelEntry, type SelPerson } from "@/lib/selection";
import { isTouchDevice } from "@/lib/touch";
import { drawMixStory } from "./mix-story";
import { drawSelectionStory, type StoryFormat } from "./selection-story";
import { copyText } from "@/lib/copy";

type Props = { id: string; title: string; people: SelPerson[]; entries: SelEntry[]; me: "A" | "B" | null; onClose: () => void; mix?: { length: number; blends: number } | null };

async function copy(text: string) {
  try {
    if (!(await copyText(text))) throw new Error("copy");
    return true;
  } catch {
    return false;
  }
}

const FORMATS: { id: StoryFormat; label: string }[] = [
  { id: "bands", label: "Bands" },
  { id: "poster", label: "Poster" },
  { id: "flyer", label: "Flyer" },
];

// Teilen-Screen der Selection (Board ShareStory, SHARE-11/12): Format wählen, Link kopieren, @-Erwähnung.
// Mit Mix (Board ShareStoryMix2): ein Format, die Platte; kein Umschalter.
export function SelectionStoryDialog({ id, title, people, entries, me, onClose, mix = null }: Props) {
  const { closing, close } = useClosable(onClose);
  const [format, setFormat] = useState<StoryFormat>("bands");
  const [card, setCard] = useState<{ src: string; blob: Blob } | null>(null);
  const [failed, setFailed] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const url = `https://${selectionUrl(id)}`;
  const other = people.find((p) => p.role !== me) ?? null;
  const tag = me && other?.instagram ? `@${other.instagram}` : null;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);

  useEffect(() => {
    let gone = false;
    (mix ? drawMixStory({ title, people, tracks: entries.length, blends: mix.blends, length: mix.length }) : drawSelectionStory({ format, id, title, people, entries }))
      .then((c) => new Promise<Blob | null>((r) => c.toBlob(r, "image/png")))
      .then((blob) => {
        if (gone) return;
        if (!blob) return setFailed(true);
        setCard((old) => {
          if (old) URL.revokeObjectURL(old.src);
          return { src: URL.createObjectURL(blob), blob };
        });
      })
      .catch(() => !gone && setFailed(true));
    return () => {
      gone = true;
    };
  }, [format, id, title, people, entries, mix]);

  const share = async (imageOnly = false) => {
    if (!card) return;
    const copied = imageOnly ? false : await copy(url);
    const file = new File([card.blob], mix ? "selectorz-mix.png" : `selectorz-selection-${format}.png`, { type: "image/png" });
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    try {
      if (isTouchDevice() && nav.canShare?.({ files: [file] })) {
        await nav.share({ files: [file] });
        track("story_card_shared", { kind: mix ? "mix" : "selection", format: mix ? "record" : format, via: "share" });
      } else {
        const a = document.createElement("a");
        a.href = card.src;
        a.download = file.name;
        a.click();
        track("story_card_shared", { kind: mix ? "mix" : "selection", format: mix ? "record" : format, via: "download" });
      }
      if (!imageOnly) setNote(copied ? "Link copied. Add it as a link sticker next to the arrow." : `Add a link sticker with ${selectionUrl(id)}.`);
    } catch {
      // Teilen abgebrochen
    }
  };

  return (
    <div className={`fixed inset-0 z-[60] flex items-end justify-center text-ink md:items-center ${closing ? "closing" : ""}`}>
      <button aria-label="Close" onClick={close} className="scrim absolute inset-0 bg-[rgba(17,17,17,0.6)] active:scale-100" />
      <section role="dialog" aria-modal="true" aria-labelledby="ss-title" className="sheet relative grid max-h-[100dvh] w-full max-w-[880px] grid-cols-1 gap-6 overflow-y-auto rounded-t-[22px] bg-bg p-5 md:grid-cols-[405px_minmax(0,1fr)] md:gap-9 md:rounded-[22px] md:p-8 md:shadow-modal">
        <figure className="m-0 mx-auto aspect-[9/16] w-full max-w-[300px] overflow-hidden rounded-[14px] bg-line-soft shadow-[0_0_0_1px_#D2D2CE] md:max-w-none">
          {card ? (
            // eslint-disable-next-line @next/next/no-img-element -- erzeugtes Bild im Browser
            <img src={card.src} alt={mix ? "Your mix story, the record" : `Your selection story, ${format}`} className="h-full w-full object-cover" />
          ) : (
            <span className="flex h-full items-center justify-center text-[13px] text-ink-3">{failed ? "The story couldn't be made. Try again." : "Making your story…"}</span>
          )}
        </figure>
        <div className="flex min-w-0 flex-col md:p-1">
          <span className="flex justify-end">
            <button type="button" onClick={close} className="h-[38px] rounded-full border-[1.5px] border-ink px-4 text-[13px] font-semibold">Close ✕</button>
          </span>
          <span className="mt-4 flex flex-col gap-5 md:mt-7">
            <span className="label-mono text-ink-3">Story · 1080 × 1920</span>
            {!mix && <span role="tablist" aria-label="Story format" className="flex self-start rounded-full bg-[rgba(17,17,17,0.08)] p-1">
              {FORMATS.map((f) => (
                <button key={f.id} type="button" role="tab" aria-selected={format === f.id} onClick={() => setFormat(f.id)} className={`h-9 rounded-full px-4 text-[13px] font-semibold ${format === f.id ? "bg-ink text-night-t1" : ""}`}>
                  {f.label}
                </button>
              ))}
            </span>}
            <h2 id="ss-title" className="text-[34px] font-extrabold leading-[0.95] tracking-[-0.045em] md:text-[44px]">{mix ? "Share the mix." : "Share your selection."}</h2>
            {mix && <p className="-mt-2 text-[15px] leading-[1.4] text-ink-2">One story for the mix: the record you pressed together.</p>}
            <ol className="flex flex-col gap-3.5 text-[15px] leading-[1.45] text-ink-2">
              <li className="flex gap-3"><span className="flex h-[26px] w-[26px] flex-none items-center justify-center rounded-full bg-ink font-mono text-[11px] text-night-t1">1</span><span>{mix ? "We copy the link to the mix for you. It opens the selection page with the player on top." : "We copy the link to this selection for you."}</span></li>
              <li className="flex gap-3"><span className="flex h-[26px] w-[26px] flex-none items-center justify-center rounded-full bg-ink font-mono text-[11px] text-night-t1">2</span><span>In Instagram, add a <b className="text-ink">link sticker</b> and drop it next to the arrow.</span></li>
            </ol>
            {tag && other && (
              <span className="flex flex-wrap items-center gap-3 rounded-[14px] border border-line bg-surface px-4 py-3 text-[14px]">
                <span className="min-w-0 flex-1">Tag {firstName(other.name)} so they can share it too: <b>{tag}</b></span>
                <button type="button" onClick={async () => setNote((await copy(tag)) ? `${tag} copied.` : tag)} className="h-9 rounded-full border-[1.5px] border-ink px-3.5 text-[13px] font-semibold">Copy {tag}</button>
              </span>
            )}
          </span>
          <span className="mt-8 flex flex-col gap-2.5 md:mt-auto">
            {note && <p role="status" className="text-[13px] leading-[1.4] text-ok">{note}</p>}
            <button type="button" onClick={() => share()} disabled={!card} className="cta flex h-[58px] items-center justify-between rounded-full bg-ink px-6 text-[16px] font-semibold text-night-t1 shadow-cta disabled:bg-field-border disabled:shadow-none">
              Copy link and share story <span aria-hidden className="cta-arrow">→</span>
            </button>
            <button type="button" onClick={() => share(true)} disabled={!card} className="h-[52px] rounded-full border-[1.5px] border-ink text-[15px] font-semibold hover:bg-ink hover:text-night-t1">
              Save image only
            </button>
            <span className="text-center text-[13px] text-ink-3">On a laptop, the story is saved as an image.</span>
          </span>
        </div>
      </section>
    </div>
  );
}
