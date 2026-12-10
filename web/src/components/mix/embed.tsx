"use client";
// Player der Plattform (SoundCloud, Mixcloud): lädt erst nach dem Tippen (Einwilligung), springt zu Zeiten im Mix.
import { useEffect, useRef, useState } from "react";
import { track as log } from "@/components/analytics";
import { soundcloudApi } from "@/components/profile/player";
import { embedSrc, providerOf } from "@/lib/profile";

// ───────── Player: lädt das Widget erst nach dem Tippen (Einwilligung), springt zu Blends ─────────
export function useEmbed(link: string | null) {
  const [on, setOn] = useState(false);
  const [start, setStart] = useState(0);
  const frame = useRef<HTMLIFrameElement>(null);
  const sc = link ? providerOf(link) === "soundcloud" : false;
  const seek = (sec: number) => {
    if (!on) { setStart(sec); setOn(true); log("media_opened", { provider: link ? providerOf(link) : "none" }); return; }
    if (!sc) { setStart(sec); return; } // Mixcloud: neu laden ab dieser Stelle
    if (frame.current) void soundcloudApi().then((SC) => { if (SC && frame.current) SC.Widget(frame.current).seekTo(sec * 1000); }).catch(() => {});
  };
  useEffect(() => {
    if (!on || !sc || !start || !frame.current) return;
    const el = frame.current;
    let gone = false;
    void soundcloudApi().then((SC) => {
      if (gone || !SC) return;
      const w = SC.Widget(el);
      let done = false;
      const jump = () => { if (!done) { done = true; w.seekTo(start * 1000); } };
      w.bind(SC.Widget.Events.READY, () => w.seekTo(start * 1000));
      w.bind(SC.Widget.Events.PLAY, jump);
      w.bind(SC.Widget.Events.PLAY_PROGRESS, jump);
    }).catch(() => {});
    return () => { gone = true; };
  }, [on, sc, start]);
  const iframe = on && link ? (
    <iframe ref={frame} title="Mix player" src={embedSrc(link, start) ?? undefined} allow="autoplay" className="h-[120px] w-full rounded-lg border-0" data-testid="mix-embed" />
  ) : null;
  return { on, seek, iframe };
}

