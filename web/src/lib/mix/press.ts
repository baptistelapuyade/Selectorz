// 04 Press it (Boards SigPressDesk2, PressActions6): reine Helfer, im Browser und in Tests.
import { numberWord } from "./firstpass";

export type LinkService = "soundcloud" | "mixcloud";

// Gleiche Regeln wie private.valid_mix_link in der Datenbank (Migration 20261201120000_mixes)
const SOUNDCLOUD = /^https:\/\/((www|m)\.)?soundcloud\.com\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+(\/s-[A-Za-z0-9]+)?\/?(\?\S*)?$/;
const SOUNDCLOUD_SHORT = /^https:\/\/on\.soundcloud\.com\/[A-Za-z0-9]+\/?$/;
const MIXCLOUD = /^https:\/\/(www\.)?mixcloud\.com\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+\/?(\?\S*)?$/;

/** Eingefügten Link aufräumen (Leerzeichen, fehlendes https://). */
export function tidyLink(raw: string): string {
  const s = raw.trim();
  if (!s) return "";
  return /^https?:\/\//i.test(s) ? s.replace(/^http:\/\//i, "https://") : `https://${s}`;
}

/** SoundCloud oder Mixcloud? Alles andere: null („That's not a SoundCloud or Mixcloud link.“). */
export function linkService(url: string): LinkService | null {
  if (SOUNDCLOUD.test(url) || SOUNDCLOUD_SHORT.test(url)) return "soundcloud";
  if (MIXCLOUD.test(url)) return "mixcloud";
  return null;
}

export const SERVICE_NAME: Record<LinkService, string> = { soundcloud: "SoundCloud", mixcloud: "Mixcloud" };
/** Beispiel im Feld „Paste the link back“, je Dienst */
export const PLACEHOLDER: Record<LinkService, string> = { soundcloud: "soundcloud.com/you/…/s-xxxx", mixcloud: "mixcloud.com/you/…" };
export const UPLOAD_URL: Record<LinkService, string> = { soundcloud: "https://soundcloud.com/upload", mixcloud: "https://www.mixcloud.com/upload/" };

/** 31:12 bzw. 1:02:05 */
export function clockLong(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}` : `${m}:${String(r).padStart(2, "0")}`;
}

/** „Slow Sunday · 31:12 · six tracks, five blends.“ */
export function pressedLine(title: string, sec: number, tracks: number, blends: number): string {
  const t = `${numberWord(tracks)} track${tracks === 1 ? "" : "s"}`;
  const b = `${numberWord(blends)} blend${blends === 1 ? "" : "s"}`;
  return `${title} · ${clockLong(sec)} · ${t}, ${b}.`;
}

/** Ungefähre Dateigrößen (MB): MP3 320 kbit/s, WAV 16 Bit Stereo. */
export function fileSizes(sec: number, sampleRate = 44100) {
  return { mp3: Math.round((320_000 / 8) * sec / 1e6), wav: Math.round((sampleRate * 2 * 2 * sec + 44) / 1e6) };
}

/** Dateiname aus dem Titel: „Slow Sunday“ → slow-sunday.mp3 */
export function fileName(title: string, ext: "mp3" | "wav"): string {
  const base = title.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  return `${base || "selectorz-mix"}.${ext}`;
}

/** Tracklist für die Beschreibung: „00:00 Halden – Ostkreuz Dub“ je Zeile. Zeit = wann der Track übernimmt. */
export function tracklist(tracks: { title: string; artist: string; at: number }[]): string[] {
  return tracks.map((t) => `${clockPad(t.at)} ${t.artist} – ${t.title}`);
}
function clockPad(sec: number) {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}` : `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

/**
 * Sprungmarken für mark_pressed: je Kettenposition 1–6 die Sekunde, ab der der Track trägt
 * (erster Track 0, sonst Bass swap des Blends in ihn hinein); fehlende Tracks −1.
 */
export function cuesFor(positions: number[], takeOver: number[], slots = 6): number[] {
  return Array.from({ length: slots }, (_, i) => {
    const k = positions.indexOf(i + 1);
    return k < 0 ? -1 : Math.max(0, Math.round(takeOver[k]));
  });
}

/**
 * Fortschritt beim Pressen (Ring = echter Fortschritt): Strecken 0–15 %, Abschnitte rendern 15–92 %,
 * Datei fertig kodieren 92–100 %.
 */
export type PressStage = "beats" | "blends" | "file" | "done";
export function pressProgress(stage: PressStage, fraction: number): number {
  const f = Math.max(0, Math.min(1, fraction));
  if (stage === "beats") return 0.15 * f;
  if (stage === "blends") return 0.15 + 0.77 * f;
  if (stage === "file") return 0.92 + 0.08 * f;
  return 1;
}
