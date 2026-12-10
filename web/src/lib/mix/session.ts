"use client";
// Die Dateien der Mix-Session leben nur im Browser (Seitenwechsel innerhalb der App behalten sie, Neuladen nicht).
// Selectorz lädt nie Audio hoch: Dekodieren, Spitzenwerte und Analyse laufen hier und in Workern.
import { useSyncExternalStore } from "react";
import type { Analyzer } from "../../../engine-types";
import { loadEngine, type TrackAnalysis } from "./engine";
import { matchFiles, type MatchTrack } from "./match";
import { wavePeaks } from "./wave";

export type SlotStatus = "empty" | "reading" | "ready" | "error";
export type Slot = {
  position: number;
  file?: File;
  status: SlotStatus;
  /** 0..1 */
  progress: number;
  peaks?: number[];
  analysis?: TrackAnalysis;
  /** Von der Analyse erkannte BPM, solange der DJ das Tempo von Hand gesetzt hat */
  detectedBpm?: number;
  error?: "unreadable" | "memory" | "browser";
};
export type Guess = { file: File; position: number | null };
export type SessionState = { slots: Record<number, Slot>; guesses: Guess[] };

const ANALYSIS_RATE = 22050;

class MixSession {
  state: SessionState;
  private listeners = new Set<() => void>();
  private queue: Promise<void> = Promise.resolve();
  private analyzer: Analyzer | null = null;

  constructor(positions: number[]) {
    this.state = { slots: Object.fromEntries(positions.map((p) => [p, { position: p, status: "empty", progress: 0 } as Slot])), guesses: [] };
  }

  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  private set(next: Partial<SessionState>) {
    this.state = { ...this.state, ...next };
    this.listeners.forEach((l) => l());
  }
  private patch(position: number, p: Partial<Slot>) {
    this.set({ slots: { ...this.state.slots, [position]: { ...this.state.slots[position], ...p } } });
  }

  /**
   * Viele Dateien auf einmal (Board MixMatch8): sichere Treffer direkt in ihren Slot.
   * Vermutungen kommen ebenfalls sofort in ihren Slot und stehen zusätzlich in der Liste zum Prüfen;
   * Dateien ohne Treffer stehen dort mit „Which track is it?“.
   */
  drop(files: File[], tracks: MatchTrack[], allowed: number[]) {
    const taken = Object.values(this.state.slots).filter((s) => s.file && s.status !== "error").map((s) => s.position);
    const open = tracks.filter((t) => allowed.includes(t.position));
    const m = matchFiles(files.map((f) => f.name), open, taken);
    const guesses: Guess[] = [...this.state.guesses];
    for (const x of m) {
      if (x.position !== null) this.put(x.position, files[x.file]);
      if (!x.sure || x.position === null) guesses.push({ file: files[x.file], position: x.position });
    }
    this.set({ guesses });
  }

  /**
   * Dropdown in der Liste: Datei auf einen Track legen. Hat der Track schon eine Datei, tauschen die beiden
   * (die andere bekommt den bisherigen Platz, oder steht ohne Track in der Liste). Fertige Analysen ziehen mit um.
   */
  assign(file: File, to: number) {
    const slots = { ...this.state.slots };
    const from = Object.values(slots).find((x) => x.file === file)?.position ?? null;
    if (from === to) return;
    const target = slots[to];
    const other = target.file && target.file !== file ? target.file : null;
    const carry = (x: Slot | undefined) => x && x.file && (x.status === "ready" || x.status === "error") ? x : null;
    const mine = from !== null ? carry(slots[from]) : null;
    const theirs = carry(target);
    const empty = (p: number): Slot => ({ position: p, status: "empty", progress: 0 });
    // Ziel bekommt diese Datei
    slots[to] = mine ? { ...mine, position: to } : empty(to);
    // Herkunft bekommt die andere Datei (oder wird frei)
    if (from !== null) slots[from] = other && theirs ? { ...theirs, position: from } : empty(from);
    let guesses = this.state.guesses.map((g) => (g.file === file ? { ...g, position: to } : g.file === other ? { ...g, position: from } : g));
    if (!guesses.some((g) => g.file === file)) guesses = [...guesses, { file, position: to }];
    if (other && !guesses.some((g) => g.file === other)) guesses = [...guesses, { file: other, position: from }];
    this.set({ slots, guesses });
    // Noch nicht fertig gelesene Dateien neu lesen (Analyse kommt aus dem Cache, wenn schon da)
    if (!mine) this.put(to, file);
    if (from !== null && other && !theirs) this.put(from, other);
  }

  /** Eine Datei für einen bestimmten Platz (Ablegen auf der Zeile, „Choose another file“) */
  /** „Fix the tempo“: genaues BPM für einen gelesenen Track */
  async setBpm(position: number, bpm: number) {
    const slot = this.state.slots[position];
    if (!slot?.analysis || !slot.file || !(bpm >= 60 && bpm <= 200)) return;
    // Von Hand gesetzt gilt nur für diesen Mix und diese Datei, nicht im Cache (sichtbar als „set by you“)
    const detected = slot.detectedBpm ?? slot.analysis.bpm;
    const back = Math.abs(bpm - detected) < 0.005;
    this.patch(position, { analysis: withBpm(slot.analysis, back ? detected : bpm), detectedBpm: back ? undefined : detected });
  }

  /** „Back to detected“ */
  resetBpm(position: number) {
    const slot = this.state.slots[position];
    if (!slot?.analysis || slot.detectedBpm === undefined) return;
    this.patch(position, { analysis: withBpm(slot.analysis, slot.detectedBpm), detectedBpm: undefined });
  }

  put(position: number, file: File) {
    this.patch(position, { file, status: "reading", progress: 0, peaks: undefined, analysis: undefined, detectedBpm: undefined, error: undefined });
    this.queue = this.queue.then(() => this.read(position, file)).catch(() => {});
  }

  private async read(position: number, file: File) {
    const still = () => this.state.slots[position]?.file === file;
    try {
      const E = await loadEngine();
      if (typeof Worker === "undefined" || typeof OfflineAudioContext === "undefined") throw Object.assign(new Error("browser"), { kind: "browser" });
      const t0 = performance.now();
      const pcm = await E.decodeFile(file, ANALYSIS_RATE);
      const mono = E.toMono(pcm);
      if (!still()) return;
      this.patch(position, { peaks: wavePeaks(mono), progress: 0.1 });
      // „|auto“: nur erkannte Werte; ältere Einträge konnten von Hand gesetzte BPM enthalten
      const key = `${E.analysisKey(file, "small")}|auto`;
      const cached = await E.getCachedAnalysis(key);
      if (cached) {
        if (still()) this.patch(position, { analysis: cached, status: "ready", progress: 1 });
        return;
      }
      this.analyzer ??= new E.Analyzer();
      const a = await this.analyzer.analyze(
        { id: String(position), title: file.name, pcm: mono, decodeMs: performance.now() - t0, model: "small", ep: "auto" },
        (_stage, done, total) => { if (still() && total) this.patch(position, { progress: 0.1 + 0.9 * (done / total) }); },
      );
      void E.putCachedAnalysis(key, a);
      if (still()) this.patch(position, { analysis: a, status: "ready", progress: 1 });
    } catch (e) {
      if (!still()) return;
      const err = e as Error & { kind?: string; name?: string };
      const error = err.kind === "browser" ? "browser" : err.name === "DecodeError" || /decode|unsupported|format/i.test(err.message) ? "unreadable"
        : err.name === "RangeError" || /memory|allocation/i.test(err.message) ? "memory" : "unreadable";
      this.patch(position, { status: "error", error, progress: 0 });
    }
  }

  /** Together: Datei kommt fertig gelesen aus dem anderen Browser (Analyse und Spitzen kommen mit) */
  putReady(position: number, file: File, analysis: TrackAnalysis, peaks: number[]) {
    this.patch(position, { file, analysis: { ...analysis, id: String(position) }, peaks, status: "ready", progress: 1, detectedBpm: undefined, error: undefined });
  }

  /** Together: Fortschritt einer Datei, die gerade aus dem anderen Browser kommt */
  arriving(position: number, progress: number, name?: string) {
    const cur = this.state.slots[position];
    if (cur?.status === "ready") return;
    this.patch(position, { status: "reading", progress, file: name ? new File([], name) : cur?.file });
  }

  clear(position: number) {
    this.patch(position, { file: undefined, status: "empty", progress: 0, peaks: undefined, analysis: undefined, error: undefined });
  }
}

const sessions = new Map<string, MixSession>();
/** Tempo von Hand korrigieren: Raster mit genauer Periode, erste Eins bleibt. Auch im Cache, damit es ein Neuladen übersteht. */
export function withBpm(a: TrackAnalysis, bpm: number): TrackAnalysis {
  const period = 60 / bpm;
  const barCount = Math.max(1, Math.floor((a.duration - a.grid.t0) / (4 * period) + 1e-6));
  return {
    ...a,
    bpm,
    grid: { ...a.grid, period, barCount },
    introEndBar: Math.min(a.introEndBar, barCount),
    outroStartBar: Math.min(a.outroStartBar, barCount),
  };
}

export function getSession(mixId: string, positions: number[]) {
  let s = sessions.get(mixId);
  if (!s) { s = new MixSession(positions); sessions.set(mixId, s); }
  return s;
}

export function useSession(mixId: string, positions: number[]) {
  const s = getSession(mixId, positions);
  const state = useSyncExternalStore(s.subscribe, () => s.state, () => s.state);
  return { session: s, state };
}

/** Grid sicher? (Board „Fehler und Grenzfälle“ 05: sonst „CHECK THE GRID“) */
// Gleiche Grenzen wie die Planung der Engine (plan.ts): Raster und erster Schlag
export const gridOk = (a: TrackAnalysis) => !(a.grid.residualMs > 15) && a.grid.inlierShare >= 0.8 && a.grid.downbeatConfidence >= 0.6;
