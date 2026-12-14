"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { youtubeId, type CrateRecord, type Source } from "@/lib/profile-v10/crate";

// Player der Kiste (Kopf_v5e8, Kopf_Mobil_v2): offizielle Player, erst nach Einwilligung pro Anbieter.
// YouTube wird über die IFrame-API per postMessage gesteuert (Start, Pause, Sprung zum Startpunkt), der Player bleibt sichtbar.
// Bandcamp lässt sich nicht steuern; SoundCloud-Tracks anderer Artists öffnen auf SoundCloud („Listen ↗“).

const YT_ORIGIN = "https://www.youtube-nocookie.com";

export type PlayKind = "youtube" | "bandcamp" | "link";

export function playKind(r: CrateRecord): PlayKind {
  if (r.src === "youtube" && youtubeId(r.url)) return "youtube";
  if (r.src === "bandcamp" && r.embed) return "bandcamp";
  return "link";
}

export function embedUrl(r: CrateRecord): string | null {
  const k = playKind(r);
  if (k === "youtube") {
    const origin = typeof window === "undefined" ? "" : `&origin=${encodeURIComponent(window.location.origin)}`;
    return `${YT_ORIGIN}/embed/${youtubeId(r.url)}?enablejsapi=1&autoplay=1&playsinline=1&rel=0&start=${Math.floor(r.cue)}${origin}`;
  }
  if (k === "bandcamp") return `${r.embed}size=large/bgcol=ffffff/linkcol=111111/tracklist=false/artwork=none/transparent=true/`;
  return null;
}

export type Player = ReturnType<typeof usePlayer>;

export function usePlayer(crate: CrateRecord[]) {
  const [loadedId, setLoadedId] = useState<string | null>(null);
  const [consent, setConsent] = useState<Partial<Record<Source, boolean>>>({});
  const [ask, setAsk] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [t, setT] = useState(0);
  const [duration, setDuration] = useState(0);
  const frame = useRef<HTMLIFrameElement | null>(null);
  const loaded = crate.find((r) => r.id === loadedId) ?? null;
  const kind = loaded ? playKind(loaded) : null;
  const allowed = !!loaded && kind !== "link" && !!consent[loaded.src];

  const send = useCallback((func: string, args: unknown[] = []) => {
    frame.current?.contentWindow?.postMessage(JSON.stringify({ event: "command", func, args }), YT_ORIGIN);
  }, []);

  // Meldungen des YouTube-Players: Zeit, Länge, Zustand
  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (e.origin !== YT_ORIGIN || e.source !== frame.current?.contentWindow) return;
      let d: { event?: string; info?: { currentTime?: number; duration?: number; playerState?: number } } | null = null;
      try {
        d = typeof e.data === "string" ? JSON.parse(e.data) : e.data;
      } catch {
        return;
      }
      const info = d?.info;
      if (!info || typeof info !== "object") return;
      if (typeof info.currentTime === "number") setT(info.currentTime);
      if (typeof info.duration === "number" && info.duration > 0) setDuration(info.duration);
      if (typeof info.playerState === "number") {
        if (info.playerState === 1) setPlaying(true);
        else if (info.playerState === 2 || info.playerState === 0) setPlaying(false);
      }
    };
    window.addEventListener("message", on);
    return () => window.removeEventListener("message", on);
  }, []);

  const onFrameLoad = useCallback(() => {
    frame.current?.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), YT_ORIGIN);
  }, []);

  const putOn = useCallback(
    (r: CrateRecord) => {
      setLoadedId(r.id);
      setT(r.cue || 0);
      setDuration(0);
      const k = playKind(r);
      if (k === "link") {
        setAsk(false);
        setPlaying(false);
        return;
      }
      if (!consent[r.src]) {
        setAsk(true);
        setPlaying(false);
        return;
      }
      setAsk(false);
      setPlaying(k === "youtube");
    },
    [consent],
  );

  const allow = useCallback(() => {
    if (!loaded) return;
    setConsent((c) => ({ ...c, [loaded.src]: true }));
    setAsk(false);
    setPlaying(playKind(loaded) === "youtube");
  }, [loaded]);

  const toggle = useCallback(() => {
    if (!loaded || kind === "link") return;
    if (!consent[loaded.src]) return setAsk(true);
    if (kind !== "youtube") return;
    if (playing) send("pauseVideo");
    else send("playVideo");
    setPlaying(!playing);
  }, [loaded, kind, consent, playing, send]);

  const seek = useCallback(
    (sec: number) => {
      if (kind !== "youtube" || !allowed) return;
      const s = Math.max(0, duration ? Math.min(duration, sec) : sec);
      send("seekTo", [s, true]);
      setT(s);
    },
    [kind, allowed, duration, send],
  );

  return {
    loaded,
    kind,
    allowed,
    consent,
    ask: ask && !!loaded && !consent[loaded.src] && kind !== "link",
    playing,
    t,
    duration,
    frame,
    onFrameLoad,
    putOn,
    allow,
    notNow: () => setAsk(false),
    toggle,
    seek,
    pause: () => {
      if (kind === "youtube" && playing) send("pauseVideo");
      setPlaying(false);
    },
  };
}
