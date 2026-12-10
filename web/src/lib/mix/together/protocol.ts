// Together (Back to back): Nachrichten zwischen den zwei Browsern über den direkten Datenkanal (WebRTC).
// Lumas Browser (Host) hält alle Dateien und rechnet; Kofis Browser (Gast) schickt die eigenen Dateien,
// spiegelt den Zustand des Mixes und schickt Änderungen, wenn er die Decks hat. Nichts davon läuft über Selectorz.
import type { MixRecipe, Timeline, TrackAnalysis, TransitionPatch } from "../../../../engine-types";

export type Who = "host" | "guest";

/** Spiegel des Studios beim Gast (ohne Audio) */
export type Mirror = {
  phase: "idle" | "planning" | "stretching" | "ready" | "error";
  timeline: Timeline | null;
  positions: number[];
  playing: boolean;
  loop: number | null;
  busy: boolean;
  version: number;
};

export type Cmd =
  | { op: "edit"; index: number; patch: TransitionPatch }
  | { op: "loop"; index: number }
  | { op: "play" }
  | { op: "pause" }
  | { op: "playFrom"; t: number };

export type Msg =
  /**
   * Gast → Host: Datei kommt. Danach Stücke als ArrayBuffer: zuerst `meta` Bytes Analyse und Spitzen (JSON,
   * kann größer sein als eine Nachricht), dann `size` Bytes Datei; zum Schluss file-end.
   */
  | { t: "file"; position: number; name: string; type: string; size: number; meta: number }
  | { t: "file-end"; position: number }
  /** Host → Gast: welche Positionen schon da sind (nach Verbindung) */
  | { t: "have"; positions: number[] }
  /** Host → Gast: Fortschritt beim Ankommen (0..1) */
  | { t: "got"; position: number; progress: number }
  /** Gast → Host: Datei-Fortschritt im eigenen Browser (Lesen/Analyse), damit Luma es sieht */
  | { t: "reading"; position: number; progress: number; name: string }
  | { t: "state"; mirror: Mirror }
  | { t: "pos"; pos: number }
  | { t: "cmd"; id: number; cmd: Cmd }
  | { t: "res"; id: number; note: string | null }
  /** Host → Gast: Rezept speichern, wenn der Gast die Decks hat (nur der Halter darf speichern) */
  | { t: "save"; id: number; recipe: MixRecipe; version: number }
  | { t: "saved"; id: number; ok: boolean; version?: number; code?: string }
  /** „What just happened“ */
  | { t: "log"; entry: LogEntry }
  /** Mix-Zustand in der Datenbank hat sich geändert (Decks, Ready, Pressen): beide laden neu */
  | { t: "view" }
  | { t: "press"; stage: "press" | "upload" | "live"; progress: number };

export type LogEvent = { k: "edit"; index: number; patch: TransitionPatch } | { k: "pass" } | { k: "handover" } | { k: "took" } | { k: "ready" };
export type LogEntry = { who: Who; at: number; e: LogEvent };

export const CHUNK = 16 * 1024;

/** Datei in Stücke für den Datenkanal teilen */
export function chunks(buf: ArrayBuffer, size = CHUNK): ArrayBuffer[] {
  const out: ArrayBuffer[] = [];
  for (let o = 0; o < buf.byteLength; o += size) out.push(buf.slice(o, Math.min(buf.byteLength, o + size)));
  return out;
}

export type FileMeta = { analysis: TrackAnalysis; peaks: number[] };

/** Analyse (mit Float32Array/Uint8Array in `raw`) und Spitzen als Bytes */
export function encodeMeta(m: FileMeta): Uint8Array {
  const json = JSON.stringify(m, (_k, v) => (v instanceof Float32Array ? { __t: "f32", d: Array.from(v) } : v instanceof Uint8Array ? { __t: "u8", d: Array.from(v) } : v));
  return new TextEncoder().encode(json);
}
export function decodeMeta(b: Uint8Array): FileMeta {
  return JSON.parse(new TextDecoder().decode(b), (_k, v) => (v && typeof v === "object" && v.__t === "f32" ? Float32Array.from(v.d) : v && typeof v === "object" && v.__t === "u8" ? Uint8Array.from(v.d) : v));
}

/** Setzt ankommende Dateien zusammen (Reihenfolge ist auf dem geordneten Kanal gesichert). */
export class FileAssembler {
  private cur: { head: Extract<Msg, { t: "file" }>; parts: ArrayBuffer[]; got: number } | null = null;

  /** Kopf einer neuen Datei */
  begin(head: Extract<Msg, { t: "file" }>) { this.cur = { head, parts: [], got: 0 }; }

  /** Ein Stück; gibt den Fortschritt 0..1 zurück (oder null, wenn keine Datei offen ist) */
  part(buf: ArrayBuffer): { position: number; progress: number } | null {
    if (!this.cur) return null;
    this.cur.parts.push(buf);
    this.cur.got += buf.byteLength;
    const total = this.cur.head.size + this.cur.head.meta;
    return { position: this.cur.head.position, progress: total ? Math.min(1, this.cur.got / total) : 1 };
  }

  /** Ende: fertige Datei samt Analyse, nur wenn die Größe stimmt */
  end(position: number): { file: File; meta: FileMeta } | null {
    const c = this.cur;
    this.cur = null;
    if (!c || c.head.position !== position || c.got !== c.head.size + c.head.meta) return null;
    const all = new Uint8Array(c.got);
    let o = 0;
    for (const p of c.parts) { all.set(new Uint8Array(p), o); o += p.byteLength; }
    try {
      const meta = decodeMeta(all.subarray(0, c.head.meta));
      return { file: new File([all.slice(c.head.meta)], c.head.name, { type: c.head.type }), meta };
    } catch { return null; }
  }
}

const WORD: Record<string, string> = { blend: "Blend", quick: "Quick", cut: "Cut" };
const bars = (n: number) => (Math.abs(n) === 1 ? "one bar" : Math.abs(n) === 8 ? "one phrase" : `${Math.abs(n)} bars`);

/** „Luma set blend 2 to Quick“ – für „What just happened“ (Boards Decks3 / Listen3) */
export function describeEdit(name: string, index: number, patch: TransitionPatch): string {
  const b = `blend ${index + 1}`;
  // „Quick“ schickt auch 8 Takte mit, eine Länge schickt „Blend“ mit: das Besondere gewinnt
  if (patch.style && patch.style !== "blend") return `${name} set ${b} to ${WORD[patch.style] ?? patch.style}`;
  if (patch.bars !== undefined) return `${name} set ${b} to ${patch.bars} bars`;
  if (patch.style) return `${name} set ${b} to ${WORD[patch.style]}`;
  const d = patch.outBarDelta ?? patch.inBarDelta ?? 0;
  const point = patch.outBarDelta !== undefined ? "out point" : "in point";
  return `${name} moved the ${point} of ${b} ${bars(d)} ${d > 0 ? "later" : "earlier"}`;
}

/**
 * Zeile für „What just happened“ aus Sicht von `me`: „You set blend 2 to Quick“, „Kofi passed the decks to you“.
 * names: Vornamen von Host und Gast.
 */
export function describeLog(l: LogEntry, me: Who, names: Record<Who, string>): string {
  const subj = l.who === me ? "You" : names[l.who];
  const other: Who = l.who === "host" ? "guest" : "host";
  const obj = other === me ? "you" : names[other];
  switch (l.e.k) {
    case "edit": return describeEdit(subj, l.e.index, l.e.patch);
    case "pass": return `${subj} passed the decks to ${obj}`;
    case "handover": return `${subj} handed the decks to ${obj}`;
    case "took": return `${subj} took the decks`;
    case "ready": return `${subj} said it’s ready`;
  }
}

/** „NOW“, „20 S“, „2 MIN“ */
export function agoShort(at: number, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 10) return "NOW";
  if (s < 60) return `${s} S`;
  const m = Math.round(s / 60);
  return m < 60 ? `${m} MIN` : `${Math.round(m / 60)} H`;
}

/** Studio-Zustand ohne Audio und ohne Analysen für den Gast (die Decks-Ansicht braucht nur die Zeitleiste) */
export function mirrorOf(s: Mirror & Record<string, unknown>): Mirror {
  return { phase: s.phase, timeline: s.timeline, positions: s.positions, playing: s.playing, loop: s.loop, busy: s.busy, version: s.version };
}

/** Kanal-Name für die Vermittlung (Realtime, privat) */
export const topicOf = (mixId: string) => `mix:${mixId}`;
