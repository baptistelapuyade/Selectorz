"use client";
// Together (Back to back): Zustand beider Browser.
// Host (wer eingeladen hat, mixer): hält alle sechs Dateien, rechnet, presst, schickt Zustand und Audiostrom.
// Gast: liest die eigenen drei Dateien, schickt sie direkt zum Host, spiegelt den Mix und schickt Änderungen,
// solange er die Decks hat. Decks und Ready stehen in der Datenbank (take_decks, set_mix_ready, X8–X10).
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { TransitionPatch } from "../../../../engine-types";
import { answerDecks, markTogetherSeen, mixView, passDecks, saveRecipe, setMixReady, takeDecks } from "@/app/(build)/mix/actions";
import { track as log } from "@/components/analytics";
import type { Chain } from "@/lib/chains";
import { getSession } from "@/lib/mix/session";
import { getStudio, type SaveFn } from "@/lib/mix/studio";
import type { MixView } from "@/lib/mix/types";
import { dbg, TogetherLink } from "./link";
import { chunks, encodeMeta, FileAssembler, mirrorOf, type Cmd, type LogEntry, type LogEvent, type Mirror, type Msg, type Who } from "./protocol";

/** Was die Decks-Ansicht braucht, gleich für Host (echtes Studio) und Gast (Spiegel) */
export type DeckCtl = {
  s: Mirror;
  position: () => number;
  play: () => void;
  pause: () => void;
  playFrom: (t: number) => void;
  toggleLoop: (i: number) => void;
  edit: (i: number, patch: TransitionPatch) => Promise<string | null>;
};

const EMPTY: Mirror = { phase: "idle", timeline: null, positions: [], playing: false, loop: null, busy: false, version: 0 };
const POLL_MS = 4000;
const AUTO_SWITCH_MS = 10_500;

export function useTogether(chain: Chain, initial: MixView) {
  const who: Who = initial.i_mix ? "host" : "guest";
  const me = chain.participants.find((p) => p.me)!;
  const positions = useMemo(() => chain.entries.map((e) => e.position), [chain.entries]);
  const hostRole = who === "host" ? me.role : me.role === "A" ? "B" : "A";
  /** Positionen der Tracks, die der Gast mitbringt */
  const guestPositions = useMemo(() => chain.entries.filter((e) => e.role !== hostRole).map((e) => e.position), [chain.entries, hostRole]);
  const minePositions = useMemo(() => chain.entries.filter((e) => e.role === me.role).map((e) => e.position), [chain.entries, me.role]);

  const link = useMemo(() => new TogetherLink(initial.id, who), [initial.id, who]);
  const linkState = useSyncExternalStore(link.subscribe, () => link.state, () => link.state);
  const stream = useSyncExternalStore(link.subscribe, () => link.stream, () => null);

  const [view, setView] = useState<MixView>(initial);
  const viewRef = useRef(view);
  useEffect(() => { viewRef.current = view; }, [view]);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [mirror, setMirror] = useState<Mirror>(EMPTY);
  const pos = useRef({ at: 0, t: 0, playing: false });
  const [press, setPress] = useState<Extract<Msg, { t: "press" }> | null>(null);
  const [sent, setSent] = useState<Record<number, number>>({});
  const [busyRpc, setBusyRpc] = useState(false);

  // ───────── Mix-Zustand (Decks, Ready) ─────────
  const refresh = useCallback(async (): Promise<MixView | null> => {
    const r = await mixView(chain.id);
    if (r.ok && r.view) { setView(r.view as MixView); return r.view as MixView; }
    return null;
  }, [chain.id]);
  const changed = useCallback(async () => { await refresh(); link.send({ t: "view" }); }, [refresh, link]);
  const addLog = useCallback((e: LogEvent, by: Who = who, send = true) => {
    const entry: LogEntry = { who: by, at: Date.now(), e };
    setLogs((l) => [entry, ...l].slice(0, 8));
    if (send) link.send({ t: "log", entry });
  }, [who, link]);

  useEffect(() => {
    void link.start();
    const id = setInterval(() => void refresh(), POLL_MS);
    return () => { clearInterval(id); link.close(); };
  }, [link, refresh]);

  // Ohne Antwort wechseln die Decks nach 10 s (AM-22): wer gefragt hat, fragt dann noch einmal
  useEffect(() => {
    if (!view.decks_asked_by_me || !view.decks_ask_at) return;
    const wait = Math.max(500, new Date(view.decks_ask_at).getTime() + AUTO_SWITCH_MS - Date.now());
    const id = setTimeout(async () => {
      const r = await takeDecks(view.id);
      if (r.ok && r.mine) addLog({ k: "took" });
      await changed();
    }, wait);
    return () => clearTimeout(id);
  }, [view.decks_asked_by_me, view.decks_ask_at, view.id, addLog, changed]);

  // ───────── Host: Studio, Dateien empfangen, Zustand und Audio schicken ─────────
  const pendingSaves = useRef(new Map<number, (r: { ok: true; version: number } | { ok: false; code?: string }) => void>());
  const seq = useRef(1);
  const saver = useCallback<SaveFn>(async (recipe, version) => {
    if (viewRef.current.decks_mine) {
      const r = await saveRecipe(initial.id, recipe, version);
      void changed();
      return r.ok ? { ok: true, version: r.version } : { ok: false, code: r.code };
    }
    // Gast hat die Decks: nur er darf speichern (save_recipe prüft das)
    if (!link.open) return { ok: false, code: "error" };
    const id = seq.current++;
    return new Promise((resolve) => {
      pendingSaves.current.set(id, resolve);
      link.send({ t: "save", id, recipe, version });
      setTimeout(() => { if (pendingSaves.current.delete(id)) resolve({ ok: false, code: "error" }); }, 8000);
    });
  }, [initial.id, link, changed]);
  const studio = useMemo(() => (who === "host" ? getStudio(initial.id, NOSAVE) : null), [who, initial.id]);
  useEffect(() => { studio?.setSaver(saver); }, [studio, saver]);
  const studioState = useSyncExternalStore(studio?.subscribe ?? NOOP, () => studio?.state ?? null, () => null);
  const session = getSession(initial.id, positions);
  const sessionState = useSyncExternalStore(session.subscribe, () => session.state, () => session.state);
  // Eingeladene Person am Laptop in der Session: Home des Einladenden zeigt kein „not here yet“ mehr
  useEffect(() => {
    if (who === "guest" && window.matchMedia("(min-width: 768px)").matches) void markTogetherSeen(initial.id);
  }, [who, initial.id]);
  // Eigene Dateien von diesem Laptop zurückholen; die der anderen Person kommen über die Verbindung (PR 9, AM-11h)
  useEffect(() => {
    if (initial.state === "approved") void session.keeper.forget();
    else void session.restore();
  }, [session, initial.state]);

  useEffect(() => {
    if (who !== "host" || !studio) return;
    const asm = new FileAssembler();
    let lastGot = 0;
    const offMsg = link.message((m) => {
      if (m.t === "file") { asm.begin(m); session.arriving(m.position, 0, m.name); }
      else if (m.t === "file-end") {
        const done = asm.end(m.position);
        if (done) { session.putReady(m.position, done.file, done.meta.analysis, done.meta.peaks); link.send({ t: "got", position: m.position, progress: 1 }); }
        else session.clear(m.position);
      } else if (m.t === "cmd") void runCmd(m.id, m.cmd);
      else if (m.t === "saved") { const f = pendingSaves.current.get(m.id); pendingSaves.current.delete(m.id); f?.(m.ok ? { ok: true, version: m.version ?? 0 } : { ok: false, code: m.code }); }
      else if (m.t === "log") setLogs((l) => [m.entry, ...l].slice(0, 8));
      else if (m.t === "view") void refresh();
    });
    const offBin = link.binary((b) => {
      const p = asm.part(b);
      if (p && Date.now() - lastGot > 150) { lastGot = Date.now(); session.arriving(p.position, p.progress); link.send({ t: "got", position: p.position, progress: p.progress }); }
    });
    const runCmd = async (id: number, c: Cmd) => {
      if (viewRef.current.decks_mine && c.op === "edit") { link.send({ t: "res", id, note: "The decks just switched." }); return; }
      let note: string | null = null;
      if (c.op === "edit") { note = await studio.edit(c.index, c.patch); if (!note || !/don't fit|as far/.test(note)) addLog({ k: "edit", index: c.index, patch: c.patch }, "guest"); }
      else if (c.op === "loop") await studio.toggleLoop(c.index);
      else if (c.op === "play") await studio.play();
      else if (c.op === "pause") studio.pause();
      else if (c.op === "playFrom") await studio.playFrom(c.t);
      link.send({ t: "res", id, note });
    };
    return () => { offMsg(); offBin(); };
  }, [who, studio, link, session, refresh, addLog]);

  // Zustand an den Gast (gedrosselt) und die Position, solange es läuft
  useEffect(() => {
    if (who !== "host" || !studio) return;
    let t: ReturnType<typeof setTimeout> | null = null;
    const push = () => { t = null; link.send({ t: "state", mirror: mirrorOf(studio.state as never) }); };
    const off = studio.subscribe(() => { t ??= setTimeout(push, 120); });
    const tick = setInterval(() => { if (studio.state.playing) link.send({ t: "pos", pos: studio.position }); }, 250);
    return () => { off(); clearInterval(tick); if (t) clearTimeout(t); };
  }, [who, studio, link]);

  // Verbindung offen: Host sagt, was schon da ist, schickt Zustand und hängt den Audiostrom an
  useEffect(() => {
    if (linkState.conn !== "open") return;
    if (who === "host" && studio) {
      link.send({ t: "have", positions: guestPositions.filter((p) => session.state.slots[p]?.status === "ready") });
      link.send({ t: "state", mirror: mirrorOf(studio.state as never) });
      void studio.streamTrack().then((tr) => link.setAudio(tr)).catch(() => {});
      log("mix_together_connected", { role: "host" });
    }
  }, [linkState.conn, who, studio, link, guestPositions, session]);

  // Abbruch: Kofis Dateien lebten nur in diesem Tab, sie kommen beim Wiederverbinden neu (Board Reconnect)
  useEffect(() => {
    if (who !== "host" || !studio) return;
    // Ist der Mix schon live, geht Kofi auf seine Seite: das ist kein Abbruch, Luma bleibt auf „Press it“
    if (linkState.conn === "lost" && view.state !== "approved") { studio.pause(); for (const p of guestPositions) session.clear(p); studio.invalidate(); }
    if (linkState.conn === "failed") log("mix_together_failed", {});
  }, [linkState.conn, who, studio, session, guestPositions, view.state]);

  // ───────── Gast: eigene Dateien schicken, Spiegel und Befehle ─────────
  const have = useRef<Set<number> | null>(null);
  const sending = useRef(false);
  const pendingRes = useRef(new Map<number, (n: string | null) => void>());
  const sendFiles = useCallback(async () => {
    if (who !== "guest" || sending.current || !link.open || !have.current) { dbg("guest", "sendFiles skip", { sending: sending.current, open: link.open, have: !!have.current }); return; }
    sending.current = true;
    try {
      for (const p of minePositions) {
        const slot = session.state.slots[p];
        if (have.current.has(p) || slot?.status !== "ready" || !slot.file || !slot.analysis) { dbg("guest", "skip", p, slot?.status); continue; }
        dbg("guest", "sending", p);
        const buf = await slot.file.arrayBuffer();
        // Analyse geht mit (Lumas Browser muss nicht neu rechnen); als Bytes, weil sie größer als eine Nachricht sein kann
        const meta = encodeMeta({ analysis: slot.analysis, peaks: slot.peaks ?? [] });
        const all = new Uint8Array(meta.byteLength + buf.byteLength);
        all.set(meta); all.set(new Uint8Array(buf), meta.byteLength);
        link.send({ t: "file", position: p, name: slot.file.name, type: slot.file.type, size: buf.byteLength, meta: meta.byteLength });
        const parts = chunks(all.buffer);
        for (let i = 0; i < parts.length; i++) {
          await link.sendBinary(parts[i]);
          if (i % 16 === 0) setSent((s) => ({ ...s, [p]: i / parts.length }));
        }
        link.send({ t: "file-end", position: p });
        have.current.add(p);
        setSent((s) => ({ ...s, [p]: 1 }));
      }
    } catch (e) { console.warn("[together] sending stopped", e); /* Verbindung weg: beim Wiederverbinden noch einmal */ } finally { sending.current = false; }
  }, [who, link, minePositions, session]);

  useEffect(() => {
    if (who !== "guest") return;
    const off = link.message((m) => {
      if (m.t === "have") { have.current = new Set(m.positions); setSent(Object.fromEntries(m.positions.map((p) => [p, 1]))); void sendFiles(); }
      else if (m.t === "state") { setMirror(m.mirror); pos.current = { ...pos.current, playing: m.mirror.playing }; }
      else if (m.t === "pos") pos.current = { at: performance.now(), t: m.pos, playing: true };
      else if (m.t === "res") { const f = pendingRes.current.get(m.id); pendingRes.current.delete(m.id); f?.(m.note); }
      else if (m.t === "save") void (async () => {
        const r = await saveRecipe(initial.id, m.recipe, m.version);
        link.send(r.ok ? { t: "saved", id: m.id, ok: true, version: r.version } : { t: "saved", id: m.id, ok: false, code: r.code });
        void changed();
      })();
      else if (m.t === "log") setLogs((l) => [m.entry, ...l].slice(0, 8));
      else if (m.t === "view") void refresh();
      else if (m.t === "press") setPress(m);
    });
    return off;
  }, [who, link, sendFiles, initial.id, changed, refresh]);

  useEffect(() => { if (linkState.conn !== "open") have.current = null; else if (who === "guest") log("mix_together_connected", { role: "guest" }); }, [linkState.conn, who]);
  // Neue fertige Datei, während die Verbindung steht
  useEffect(() => (who === "guest" ? session.subscribe(() => void sendFiles()) : undefined), [who, session, sendFiles]);
  // … und sobald der Kanal offen ist (die Liste „have“ kann vor dem Öffnen-Ereignis ankommen)
  useEffect(() => (who === "guest" ? link.subscribe(() => { if (link.open) void sendFiles(); }) : undefined), [who, link, sendFiles]);

  const remote = useCallback((cmd: Cmd) => new Promise<string | null>((resolve) => {
    if (!link.open) return resolve(null);
    const id = seq.current++;
    pendingRes.current.set(id, resolve);
    link.send({ t: "cmd", id, cmd });
    setTimeout(() => { if (pendingRes.current.delete(id)) resolve(null); }, 15_000);
  }), [link]);

  const ctl: DeckCtl = who === "host" && studio && studioState
    ? {
      s: mirrorOf(studioState as never),
      position: () => studio.position,
      play: () => void studio.play(),
      pause: () => studio.pause(),
      playFrom: (t) => void studio.playFrom(t),
      toggleLoop: (i) => void studio.toggleLoop(i),
      edit: async (i, patch) => { const n = await studio.edit(i, patch); if (!n || !/don't fit|as far/.test(n)) addLog({ k: "edit", index: i, patch }); return n; },
    }
    : {
      s: mirror,
      position: () => { const p = pos.current; return mirror.playing && p.at ? p.t + (performance.now() - p.at) / 1000 : p.t; },
      play: () => void remote({ op: "play" }),
      pause: () => void remote({ op: "pause" }),
      playFrom: (t) => void remote({ op: "playFrom", t }),
      toggleLoop: (i) => void remote({ op: "loop", index: i }),
      edit: async (i, patch) => remote({ op: "edit", index: i, patch }),
    };

  // ───────── Decks und Ready ─────────
  const rpc = useCallback(async (f: () => Promise<unknown>) => { setBusyRpc(true); try { await f(); await changed(); } finally { setBusyRpc(false); } }, [changed]);
  const decks = {
    take: () => rpc(async () => { const r = await takeDecks(view.id); if (r.ok && r.mine) addLog({ k: "took" }); }),
    answer: (handOver: boolean) => rpc(async () => { const r = await answerDecks(view.id, handOver); if (r.ok && handOver) addLog({ k: "handover" }); }),
    pass: () => rpc(async () => { const r = await passDecks(view.id); if (r.ok) addLog({ k: "pass" }); }),
    ready: (v: boolean) => rpc(async () => { const r = await setMixReady(view.id, v); if (r.ok && v) addLog({ k: "ready" }); }),
  };

  /** Host: Fortschritt beim Pressen an den Gast (Board PressKofi) */
  const sendPress = useCallback((stage: Extract<Msg, { t: "press" }>["stage"], progress: number) => link.send({ t: "press", stage, progress }), [link]);

  return { who, link, linkState, stream, view, refresh, changed, logs, ctl, studio, studioState, session, sessionState, guestPositions, minePositions, sent: linkState.conn === "open" ? sent : {}, press, sendPress, decks, busyRpc };
}

const NOOP = () => () => {};
const NOSAVE: SaveFn = async () => ({ ok: false, code: "error" });
