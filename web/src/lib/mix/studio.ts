"use client";
// Der Mix im Browser: Rezept planen bzw. laden, Zeitleiste ableiten, Tracks strecken, abspielen,
// Blends formen und das Rezept speichern. Audio bleibt im Browser (AM-03), gespeichert wird nur das Rezept.
import { useSyncExternalStore } from "react";
import type { LivePlayer, MixRecipe, StretchPool, StretchedTrack, Timeline, TrackAnalysis, TransitionPatch } from "../../../engine-types";
import { track as log } from "@/components/analytics";
import { loadEngine } from "./engine";
import { acceptEdit, clampGain, lengthCandidates, lengthMovedNote, oneShiftBeats, patchTransition, storedRecipeFits, withNudge } from "./firstpass";
import { getSession, withBpm } from "./session";

/** Wartet, bis der Browser einmal gezeichnet hat, damit ein Ladezustand sichtbar ist, bevor gerechnet wird. */
const nextPaint = () => new Promise<void>((r) => { if (typeof requestAnimationFrame === "undefined") return r(); requestAnimationFrame(() => setTimeout(r, 0)); });

export type StudioPhase = "idle" | "planning" | "stretching" | "ready" | "error";
export type StudioState = {
  phase: StudioPhase;
  recipe: MixRecipe | null;
  timeline: Timeline | null;
  /** Analysen in Rezept-Reihenfolge (id = Position) */
  analyses: TrackAnalysis[];
  /** Je Track: erkannte BPM, wenn der DJ das Tempo von Hand gesetzt hat (sonst null) */
  detected: (number | null)[];
  /** Positionen in Rezept-Reihenfolge */
  positions: number[];
  /** Fortschritt beim Strecken: fertig / gesamt */
  stretched: number;
  stretchTotal: number;
  /** Rechnet gerade nach (Strecken nach einer Änderung), Mix ist schon gebaut */
  busy: boolean;
  playing: boolean;
  /** Schleife um einen Blend (Index) oder null */
  loop: number | null;
  version: number;
  /** Speichern: idle | saving | saved | Fehlercode */
  save: "idle" | "saving" | "saved" | "stale" | "locked" | "error";
  error: string | null;
};

export type SaveFn = (recipe: MixRecipe, version: number) => Promise<{ ok: true; version: number } | { ok: false; code?: string }>;

const LOOP_PAD_BARS = 8;

class Studio {
  state: StudioState = {
    phase: "idle", recipe: null, timeline: null, analyses: [], detected: [], positions: [], stretched: 0, stretchTotal: 0, busy: false,
    playing: false, loop: null, version: 0, save: "idle", error: null,
  };
  /** Ausgangsrezept der Automatik („Reset to auto“) */
  private auto: MixRecipe | null = null;
  private media = new Map<string, StretchedTrack>();
  private pool: StretchPool | null = null;
  private player: LivePlayer | null = null;
  private listeners = new Set<() => void>();
  private tick: ReturnType<typeof setInterval> | null = null;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private prepToken = 0;
  private lastPos = 0;

  /** Together: Ausgang des Mixes zusätzlich als Audiostrom (Variante A, PO 10.12.) */
  private tap: MediaStreamAudioDestinationNode | null = null;

  constructor(readonly mixId: string, private saver: SaveFn) {}

  /** Together (Host): Audiospur des laufenden Mixes für den anderen Browser */
  async streamTrack(): Promise<MediaStreamTrack> {
    const p = await this.ensurePlayer();
    this.tap ??= p.ctx.createMediaStreamDestination();
    return this.tap.stream.getAudioTracks()[0];
  }

  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  private set(p: Partial<StudioState>) { this.state = { ...this.state, ...p }; this.listeners.forEach((l) => l()); }
  setSaver(s: SaveFn) { this.saver = s; }

  /** Aktuelle Wiedergabe-Position (Sekunden im Mix) */
  get position() { return this.player ? this.player.position : this.lastPos; }

  /** „Build the mix“: aus den fertigen Slots (Reihenfolge der Kette) planen oder das gespeicherte Rezept nehmen. */
  async build(positions: number[], stored: unknown, version: number) {
    const session = getSession(this.mixId, positions);
    const ready = positions.filter((p) => session.state.slots[p]?.status === "ready" && session.state.slots[p]?.analysis);
    if (ready.length < 2) { this.set({ phase: "error", error: "Add at least two tracks to build a mix." }); return; }
    const ids = ready.map(String);
    // Analysen tragen die Position als Id (Cache kann eine andere Id mitbringen)
    const analyses = ready.map((p) => ({ ...session.state.slots[p]!.analysis!, id: String(p) }));
    const detected = ready.map((p) => session.state.slots[p]!.detectedBpm ?? null);
    this.set({ phase: "planning", error: null, positions: ready, analyses, detected, version });
    await nextPaint(); // Ladezustand erst zeichnen, dann rechnet die Engine (blockiert kurz)
    const E = await loadEngine();
    this.auto = E.plan(analyses);
    let recipe = this.auto;
    // Gespeichertes Rezept übernehmen, wenn es zu den Tracks passt und nicht schlechter ist als die Automatik
    if (storedRecipeFits(stored, ids) && acceptEdit(E.validateRecipe(this.auto, analyses), E.validateRecipe(stored, analyses))) recipe = stored;
    // Tempo kommt immer aus der aktuellen Analyse (z. B. nach „Fix the tempo“)
    const fresh = recipe === this.auto;
    const tempoChanged = recipe.tracks.some((t, i) => t.bpm !== analyses[i].bpm);
    if (tempoChanged) recipe = { ...recipe, tracks: recipe.tracks.map((t, i) => ({ ...t, bpm: analyses[i].bpm })) };
    await this.apply(recipe, { save: (fresh && version === 0) || tempoChanged });
  }

  /** Neues Rezept übernehmen: Zeitleiste neu, fehlende Streckungen nachziehen, ggf. weiter abspielen. */
  private async apply(recipe: MixRecipe, o: { save: boolean }) {
    const E = await loadEngine();
    const timeline = E.resolveTimeline(recipe, this.state.analyses);
    const wasPlaying = this.state.playing;
    const at = this.position;
    this.set({ recipe, timeline });
    if (o.save) this.queueSave();
    const token = ++this.prepToken;
    const session = getSession(this.mixId, this.state.positions);
    const files = new Map<string, Blob>(this.state.positions.map((p) => [String(p), session.state.slots[p]!.file!]));
    const todo = timeline.tracks.filter((t) => { const m = this.media.get(t.id); return !m || m.stretch !== t.stretch || m.coverStart > t.sourceStart || m.coverEnd < t.sourceEnd; }).length;
    if (todo) this.set({ phase: this.state.phase === "ready" ? "ready" : "stretching", stretched: timeline.tracks.length - todo, stretchTotal: timeline.tracks.length, busy: true });
    try {
      this.pool ??= new E.StretchPool();
      const done = new Set<string>();
      const { media } = await E.prepareStretched(timeline, this.state.analyses, files, this.pool, {
        existing: this.media,
        onTrack: (id, stage) => { if (stage === "done" && token === this.prepToken) { done.add(id); this.set({ stretched: timeline.tracks.length - todo + done.size }); } },
      });
      if (token !== this.prepToken) return;
      this.media = media;
      this.set({ phase: "ready", busy: false });
      // Läuft der Mix noch, nahtlos an der aktuellen Stelle weiter (kein Stopp beim Ändern)
      if (wasPlaying && this.state.playing) {
        const now = this.position;
        await this.playAt(this.state.loop !== null ? Math.max(this.loopRange()![0], Math.min(now, this.loopRange()![1])) : now, true);
      } else if (wasPlaying) await this.playAt(at);
    } catch (e) {
      if (token !== this.prepToken) return;
      const err = e as Error;
      const memory = err.name === "RangeError" || /memory|allocation/i.test(err.message);
      this.set({ phase: "error", busy: false, error: memory ? "memory" : "Something went wrong while building the mix. Reload and drop the files in again." });
    }
  }

  // ───────── Abspielen ─────────
  private async ensurePlayer() {
    const E = await loadEngine();
    this.player ??= new E.LivePlayer(E.MIX_SAMPLE_RATE);
    return this.player;
  }

  private loopRange(): [number, number] | null {
    const tl = this.state.timeline;
    const x = this.state.loop !== null ? tl?.transitions[this.state.loop] : null;
    if (!tl || !x) return null;
    return [Math.max(0, x.start - LOOP_PAD_BARS * tl.barSeconds), Math.min(tl.duration, x.end + LOOP_PAD_BARS * tl.barSeconds)];
  }

  private async playAt(t: number, seamless = false) {
    const tl = this.state.timeline;
    if (!tl || this.state.phase !== "ready") return;
    const p = await this.ensurePlayer();
    await p.play(tl, this.media, Math.max(0, Math.min(t, tl.duration - 0.05)), this.tap ?? undefined, { seamless: seamless && p.playing });
    this.set({ playing: true });
    this.tick ??= setInterval(() => this.onTick(), 80);
  }

  private onTick() {
    const tl = this.state.timeline;
    if (!this.player || !tl) return;
    const pos = this.player.position;
    const r = this.loopRange();
    if (this.state.playing && r && pos >= r[1]) { void this.playAt(r[0]); return; }
    if (this.state.playing && pos >= tl.duration) { this.pause(); this.lastPos = 0; }
  }

  async play() { await this.playAt(this.position >= (this.state.timeline?.duration ?? 0) ? 0 : this.position); }
  pause() {
    this.lastPos = this.position;
    this.player?.stop();
    this.set({ playing: false });
  }
  async seek(t: number) {
    this.lastPos = t;
    if (this.state.playing) await this.playAt(t);
  }

  /** Klick in eine Spur: ab dieser Stelle abspielen (eine laufende Schleife bleibt bestehen). */
  async playFrom(t: number) {
    this.lastPos = t;
    await this.playAt(t);
  }

  /** „Listen to this blend“ / „Stop listening“ */
  async toggleLoop(index: number) {
    if (this.state.loop === index && this.state.playing) { this.pause(); this.set({ loop: null }); return; }
    this.set({ loop: index });
    const r = this.loopRange();
    if (r) await this.playAt(r[0]);
  }
  stopLoop() { if (this.state.loop !== null) { this.pause(); this.set({ loop: null }); } }

  // ───────── Blends formen ─────────
  async edit(index: number, patch: TransitionPatch): Promise<string | null> {
    const E = await loadEngine();
    if (!this.state.recipe) return null;
    const cur = this.state.recipe;
    const before = E.validateRecipe(cur, this.state.analyses);
    // Neue Länge passt nicht? Dann Out- bzw. In-Punkt so weit früher, dass sie passt (mit Hinweis).
    const tries = patch.bars !== undefined && patch.bars !== cur.transitions[index].bars ? lengthCandidates(patch.bars) : [{ outBarDelta: 0, inBarDelta: 0 }];
    for (const d of tries) {
      const next = patchTransition(cur, index, { ...patch, outBarDelta: (patch.outBarDelta ?? 0) + d.outBarDelta, inBarDelta: (patch.inBarDelta ?? 0) + d.inBarDelta });
      if (!acceptEdit(before, E.validateRecipe(next, this.state.analyses))) continue;
      await this.apply(next, { save: true });
      log("blend_shaped", { kind: Object.keys(patch).join("+") });
      return patch.bars !== undefined ? lengthMovedNote(patch.bars, d) || null : null;
    }
    if (patch.bars !== undefined) return `${patch.bars} bars don't fit between these two tracks. Try a shorter length.`;
    return "That's as far as it goes.";
  }

  /** „Reset to auto“: Blend wie von der Automatik (bei aktuellem Tempo) */
  async reset(index: number): Promise<string | null> {
    const E = await loadEngine();
    const cur = this.state.recipe;
    if (!cur) return null;
    const auto = E.plan(this.state.analyses.map((a, i) => ({ ...a, grid: { ...a.grid, t0: a.grid.t0 + cur.tracks[i].gridShiftBeats * a.grid.period } })), { masterTempo: cur.masterBpm });
    const t = auto.transitions[index];
    if (!t) return null;
    const next: MixRecipe = { ...cur, transitions: cur.transitions.map((x, i) => (i === index ? { ...t, edited: false } : x)) };
    if (!acceptEdit(E.validateRecipe(cur, this.state.analyses), E.validateRecipe(next, this.state.analyses))) return "The blends around it are in the way. Move them first.";
    await this.apply(next, { save: true });
    return null;
  }

  /** Lautstärke eines Tracks (dB, ganze Schritte) */
  async setGain(trackIndex: number, db: number) {
    const cur = this.state.recipe;
    if (!cur) return;
    // Nur der Pegel: Zeitleiste neu (billig), live nachregeln, kein Neustart und kein Strecken
    const gainDb = clampGain(db);
    const recipe = { ...cur, tracks: cur.tracks.map((t, i) => (i === trackIndex ? { ...t, gainDb } : t)) };
    const E = await loadEngine();
    this.set({ recipe, timeline: E.resolveTimeline(recipe, this.state.analyses) });
    this.queueSave();
    this.player?.setTrackGain(recipe.tracks[trackIndex].id, gainDb);
    log("blend_shaped", { kind: "gain" });
  }

  /** Tempo eines Tracks von Hand (aus der DJ-Software): Raster neu, Track neu strecken, Rezept speichern. */
  async setTrackBpm(trackIndex: number, bpm: number) {
    const cur = this.state.recipe;
    if (!cur || !(bpm >= 60 && bpm <= 200)) return;
    const position = this.state.positions[trackIndex];
    const session = getSession(this.mixId, this.state.positions);
    await session.setBpm(position, bpm);
    await this.retempo(trackIndex, session.state.slots[position]?.detectedBpm ?? null, bpm);
  }

  /** „Back to detected“ */
  async resetTrackBpm(trackIndex: number) {
    const detected = this.state.detected[trackIndex];
    if (detected === null || detected === undefined) return;
    getSession(this.mixId, this.state.positions).resetBpm(this.state.positions[trackIndex]);
    await this.retempo(trackIndex, null, detected);
  }

  private async retempo(trackIndex: number, detected: number | null, bpm: number) {
    const cur = this.state.recipe;
    if (!cur) return;
    const analyses = this.state.analyses.map((a, i) => (i === trackIndex ? withBpm(a, bpm) : a));
    this.media.delete(String(this.state.positions[trackIndex]));
    this.set({ analyses, detected: this.state.detected.map((d, i) => (i === trackIndex ? detected : d)) });
    await this.apply({ ...cur, tracks: cur.tracks.map((t, i) => (i === trackIndex ? { ...t, bpm } : t)) }, { save: true });
  }

  /** „Try 117 BPM for the whole mix“ */
  async setTempo(bpm: number) {
    const cur = this.state.recipe;
    if (!cur) return;
    await this.apply({ ...cur, masterBpm: bpm, masterTempoMode: "manual" }, { save: true });
  }

  /** Raster eines Tracks um ms verschieben (Board MixEditor10, Feld GRID). Positiv = Track klingt später. */
  async setNudge(trackIndex: number, ms: number): Promise<string | null> {
    const cur = this.state.recipe;
    const a = this.state.analyses[trackIndex];
    if (!cur || !a) return null;
    const gridShiftBeats = withNudge(cur.tracks[trackIndex].gridShiftBeats, a.grid.period, ms);
    if (gridShiftBeats === cur.tracks[trackIndex].gridShiftBeats) return null;
    // Takt 0 darf dabei knapp vor dem Dateianfang liegen (Track beginnt mit der Kick): die Zeitleiste
    // startet dann am Dateianfang. Nur Blends, die danach nicht mehr in den Track passen, sind tabu.
    const next: MixRecipe = { ...cur, tracks: cur.tracks.map((t, i) => (i === trackIndex ? { ...t, gridShiftBeats } : t)) };
    const E = await loadEngine();
    if (!acceptEdit(E.validateRecipe(cur, this.state.analyses), E.validateRecipe(next, this.state.analyses))) return "That's as far as it goes.";
    await this.apply(next, { save: true });
    log("blend_shaped", { kind: "nudge" });
    return null;
  }

  /** „Set the one here“: der Beat an der aktuellen Stelle im Track wird zur Eins. */
  async setOne(trackIndex: number): Promise<string | null> {
    const E = await loadEngine();
    const { recipe, timeline: tl, analyses } = this.state;
    if (!recipe || !tl) return null;
    const tr = tl.tracks[trackIndex];
    const a = analyses[trackIndex];
    const t = this.position;
    if (t < tr.mixStart || t >= tr.mixEnd) return "Play the blend and tap while this track is playing.";
    const src = tr.sourceStart + (t - tr.mixStart) / tr.stretch;
    const beats = oneShiftBeats(src, a.grid.t0 + recipe.tracks[trackIndex].gridShiftBeats * a.grid.period, a.grid.period);
    if (!beats) return null;
    const r = E.shiftGrid(recipe, analyses, trackIndex, beats);
    if (!r.ok) {
      const next = { ...recipe, tracks: recipe.tracks.map((t, i) => (i === trackIndex ? { ...t, gridShiftBeats: t.gridShiftBeats + beats } : t)) };
      if (a.grid.t0 + next.tracks[trackIndex].gridShiftBeats * a.grid.period < 0 || !acceptEdit(E.validateRecipe(recipe, analyses), E.validateRecipe(next, analyses))) return "That's as far as it goes.";
      await this.apply(next, { save: true });
      return null;
    }
    await this.apply(r.recipe, { save: true });
    return null;
  }

  // ───────── Pressen (04, Board SigPressDesk2) ─────────
  /**
   * Rendert den ganzen Mix aus demselben Graphen wie die Vorschau (AM-09) in eine Datei. Abschnittsweise,
   * damit nie der ganze Mix als Float32 im Speicher liegt. Audio bleibt im Browser (AM-03).
   * onStage: beats (Strecken fertig werden lassen), blends (Abschnitte rendern), file (kodieren).
   */
  async press(format: "mp3" | "wav", onStage: (stage: "beats" | "blends" | "file", fraction: number) => void): Promise<Blob> {
    this.pause();
    this.stopLoop();
    if (this.saveTimer) { clearTimeout(this.saveTimer); await this.flush(); }
    // 01 Lining up beats: eventuell laufendes Strecken abwarten
    while (this.state.busy || this.state.phase === "stretching") {
      onStage("beats", this.state.stretchTotal ? this.state.stretched / this.state.stretchTotal : 0);
      await new Promise((r) => setTimeout(r, 120));
    }
    if (this.state.phase !== "ready" || !this.state.timeline) throw new Error(this.state.error ?? "not_ready");
    onStage("beats", 1);
    const E = await loadEngine();
    const tl = this.state.timeline;
    const sr = E.MIX_SAMPLE_RATE;
    const sink = format === "mp3" ? new E.Mp3Writer(sr, 2, 320) : new E.WavWriter(sr, 2, Math.round(tl.duration * sr));
    onStage("blends", 0);
    await E.renderMix(tl, this.media, {
      sampleRate: sr,
      sectionSec: 30,
      prerollSec: 2,
      onSection: async (chunk, k, count) => { await sink.push(chunk); onStage("blends", (k + 1) / count); },
    });
    onStage("file", 0);
    const blob = await sink.finish();
    onStage("file", 1);
    return blob;
  }

  // ───────── Speichern (gedrosselt) ─────────
  private queueSave() {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.set({ save: "saving" });
    this.saveTimer = setTimeout(() => void this.flush(), 700);
  }
  private async flush() {
    this.saveTimer = null;
    const r = this.state.recipe;
    if (!r) return;
    const res = await this.saver(r, this.state.version);
    if (res.ok) this.set({ version: res.version, save: "saved" });
    else this.set({ save: res.code === "stale" ? "stale" : res.code === "locked" ? "locked" : "error" });
  }

  /** Tracks haben sich geändert (z. B. Tempo korrigiert): neu bauen beim nächsten „Build the mix“, Rezept bleibt gespeichert. */
  invalidate(id?: string) {
    this.pause();
    if (id) this.media.delete(id); else this.media.clear();
    this.set({ phase: "idle", timeline: null, loop: null });
  }

  dispose() {
    this.pause();
    if (this.tick) clearInterval(this.tick);
    this.tick = null;
  }
}

const studios = new Map<string, Studio>();
export function getStudio(mixId: string, saver: SaveFn) {
  let s = studios.get(mixId);
  if (!s) { s = new Studio(mixId, saver); studios.set(mixId, s); }
  else s.setSaver(saver);
  return s;
}

export function useStudio(mixId: string, saver: SaveFn) {
  const s = getStudio(mixId, saver);
  const state = useSyncExternalStore(s.subscribe, () => s.state, () => s.state);
  return { studio: s, state };
}

/** Wiedergabe-Position für Playhead und Uhr (pro Bild abgefragt, ohne den Store zu fluten). */
export function usePosition(studio: Studio): number {
  return useSyncExternalStore(
    (fn) => { let id = 0; const loop = () => { fn(); id = requestAnimationFrame(loop); }; id = requestAnimationFrame(loop); return () => cancelAnimationFrame(id); },
    () => Math.round(studio.position * 20) / 20,
    () => 0,
  );
}
export type { Studio };
