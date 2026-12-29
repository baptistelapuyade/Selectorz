// Profil v10: die Kiste (Boards Kopf_v5e8_LookingFor, Kopf_Mobil_v2_SoundCloud, M2Crate_v3).
// Reine Logik ohne React, damit Seite, Editor und Tests dieselben Regeln nutzen.

export type Source = "youtube" | "bandcamp" | "soundcloud";
export type Moment = "doors" | "warmup" | "build" | "peak" | "breather" | "late" | "last" | "new";
export type Format = "vinyl" | "digital";

export type CrateRecord = {
  id: string;
  url: string;
  src: Source;
  embed?: string; // Bandcamp: fertige Adresse des offiziellen Players (beim Hinzufügen gelesen)
  title: string;
  artist: string;
  label: string;
  cat: string;
  year: string;
  fmt: Format;
  moment: Moment;
  cue: number; // Sekunden
  cue_note: string;
  note: string;
};

export const CRATE_MAX = 12;
export const NOTE_MAX = 40;
export const CUE_NOTE_MAX = 24;
export const NAME_MAX = 32;

// Acht Momente (PO 29.12., Variante A; Boards M2Crate_v5_Momente, Kopf_v5e9_Momente), in der Reihenfolge der Nacht
export const MOMENTS: { id: Moment; label: string; short: string; hint: string }[] = [
  { id: "doors", label: "Doors", short: "DOORS", hint: "early, slow" },
  { id: "warmup", label: "Warm-up", short: "WARM-UP", hint: "getting them moving" },
  { id: "build", label: "Build", short: "BUILD", hint: "the climb" },
  { id: "peak", label: "Peak", short: "PEAK", hint: "the middle" },
  { id: "breather", label: "Breather", short: "BREATHER", hint: "taking it down" },
  { id: "late", label: "Late", short: "LATE", hint: "deep hours" },
  { id: "last", label: "Lights on", short: "LIGHTS ON", hint: "the last ones" },
  { id: "new", label: "New", short: "NEW", hint: "just found" },
];
export const MOMENT_SHORT = Object.fromEntries(MOMENTS.map((m) => [m.id, m.short])) as Record<Moment, string>;
export const MOMENT_LABEL = Object.fromEntries(MOMENTS.map((m) => [m.id, m.label])) as Record<Moment, string>;
export const SOURCE_NAME: Record<Source, string> = { youtube: "YouTube", bandcamp: "Bandcamp", soundcloud: "SoundCloud" };

export type Filter = "all" | Moment;
export const FILTERS: { id: Filter; label: string }[] = [{ id: "all", label: "Whole crate" }, ...MOMENTS.map((m) => ({ id: m.id, label: m.label }))];

// Filter im Kopf: nur Momente, die in der Kiste vorkommen (PO 29.12.)
export function usedFilters(crate: CrateRecord[]) {
  return FILTERS.filter((f) => f.id === "all" || crate.some((r) => r.moment === f.id));
}

// Momente, die in der Kiste vorkommen, in der Reihenfolge der Nacht
export function usedMoments(crate: CrateRecord[]) {
  return MOMENTS.filter((m) => crate.some((r) => r.moment === m.id));
}

export function filterCrate(crate: CrateRecord[], f: Filter) {
  return f === "all" ? crate : crate.filter((r) => r.moment === f);
}

export function filterCount(crate: CrateRecord[], f: Filter) {
  return filterCrate(crate, f).length;
}

// Welche Quelle hat ein Link? Nur die drei, die in der Kiste spielen.
export function sourceOf(url: string): Source | null {
  try {
    const h = new URL(url).hostname.toLowerCase().replace(/^(www\.|m\.)/, "");
    if (h === "youtube.com" || h === "youtu.be" || h === "music.youtube.com") return "youtube";
    if (h === "bandcamp.com" || h.endsWith(".bandcamp.com")) return "bandcamp";
    if (h === "soundcloud.com" || h === "on.soundcloud.com") return "soundcloud";
  } catch {}
  return null;
}

export function youtubeId(url: string): string | null {
  try {
    const u = new URL(url);
    const h = u.hostname.replace(/^(www\.|m\.|music\.)/, "");
    let id: string | null = null;
    if (h === "youtu.be") id = u.pathname.slice(1).split("/")[0];
    else if (u.pathname === "/watch") id = u.searchParams.get("v");
    else {
      const m = u.pathname.match(/^\/(?:embed|shorts|live)\/([^/]+)/);
      id = m?.[1] ?? null;
    }
    return id && /^[A-Za-z0-9_-]{6,20}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

// Startpunkt: „1:12“ → 72. Leer → 0 (spielt von vorn). Sonst null (Fehler „Use minutes and seconds, like 1:12.“).
export function parseCue(input: string): number | null {
  const s = input.trim();
  if (!s) return 0;
  const m = s.match(/^(\d{1,3}):([0-5]\d)$/);
  if (!m) return null;
  const v = Number(m[1]) * 60 + Number(m[2]);
  return v <= 21600 ? v : null;
}

export function formatTime(sec: number) {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

// „Label · cat no.“ ist ein Feld im Editor (M2Crate_v3), gespeichert getrennt
export function joinLabelCat(label: string, cat: string) {
  return [label, cat].filter(Boolean).join(" · ");
}
export function splitLabelCat(s: string): { label: string; cat: string } {
  const i = s.lastIndexOf("·");
  if (i < 0) return { label: s.trim().slice(0, 80), cat: "" };
  return { label: s.slice(0, i).trim().slice(0, 80), cat: s.slice(i + 1).trim().slice(0, 40) };
}

function seedOf(id: string) {
  let seed = 0;
  for (let k = 0; k < id.length; k++) seed = (seed * 31 + id.charCodeAt(k)) % 9973;
  return seed;
}

// Hüllenfarben wie auf dem Board; fest pro Platte, damit sie beim Umsortieren gleich bleiben
const SLEEVES: { bg: string; fg: string }[] = [
  { bg: "#F2F2F0", fg: "#111111" },
  { bg: "#E6E4DD", fg: "#111111" },
  { bg: "#F0532A", fg: "#111111" },
  { bg: "#1A1A1D", fg: "#F2F2F0" },
  { bg: "#E4F45A", fg: "#111111" },
  { bg: "#7FD9C4", fg: "#111111" },
  { bg: "#C9C6BE", fg: "#111111" },
  { bg: "#F2A3C7", fg: "#111111" },
];
export function sleeveOf(id: string) {
  // FNV-1a, damit sich die Farben gut verteilen
  let h = 0x811c9dc5;
  for (let k = 0; k < id.length; k++) h = Math.imul(h ^ id.charCodeAt(k), 0x01000193) >>> 0;
  return SLEEVES[h % SLEEVES.length];
}

// Zwei Buchstaben für die Hülle: Anfangsbuchstaben der Wörter im Titel
export function markOf(title: string) {
  return title
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0])
    .join("")
    .slice(0, 2);
}

// Wellenform auf digitalen Hüllen (nur Deko, aus der ID berechnet)
export function waveOf(id: string): number[] {
  let seed = seedOf(id);
  const out: number[] = [];
  for (let k = 0; k < 30; k++) {
    seed = (seed * 9301 + 49297) % 233280;
    const env = 0.45 + 0.55 * Math.sin((k / 29) * Math.PI);
    out.push(Math.round(8 + (seed / 233280) * 48 * env));
  }
  return out;
}

// Reihe in der Kiste: erste Hälfte, die DJ-Hülle in der Mitte, dann der Rest
export type Slot = { dj: true } | { dj: false; rec: CrateRecord };
export function crateSlots(list: CrateRecord[]): { slots: Slot[]; djIndex: number } {
  const half = Math.ceil(list.length / 2);
  const slots: Slot[] = [
    ...list.slice(0, half).map((rec) => ({ dj: false as const, rec })),
    { dj: true as const },
    ...list.slice(half).map((rec) => ({ dj: false as const, rec })),
  ];
  return { slots, djIndex: half };
}

// Name im Kopf: wird kleiner, wenn er länger ist, nie abgeschnitten
export function nameSizeDesk(name: string) {
  const n = name.length;
  return n <= 8 ? "clamp(110px, 13vw, 190px)" : n <= 16 ? "clamp(72px, 8vw, 120px)" : "clamp(56px, 6.4vw, 96px)";
}
export function nameSizeMobile(name: string) {
  const n = name.length;
  return n <= 8 ? "84px" : n <= 12 ? "64px" : n <= 18 ? "52px" : "42px";
}

// Band unter der Kiste: Genres, Stadt (und ab P2 „Looking for …“)
export function bandItems(genres: string[], city: string, lookingFor?: string | null) {
  return [...genres, city, lookingFor ?? ""].map((s) => s.trim().toUpperCase()).filter(Boolean);
}

// Neue Platte aus einem gelesenen Link (Moment „New“, wie auf dem Board)
export function newRecord(id: string, src: Source, url: string, meta: { title: string; artist: string; embed?: string } | null): CrateRecord {
  return {
    id,
    url,
    src,
    ...(meta?.embed ? { embed: meta.embed } : {}),
    title: (meta?.title ?? "").slice(0, 120),
    artist: (meta?.artist ?? "").slice(0, 120),
    label: "",
    cat: "",
    year: "",
    fmt: "vinyl",
    moment: "new",
    cue: 0,
    cue_note: "",
    note: "",
  };
}

// Vollständig genug zum Speichern? Titel und Artist sind Pflicht (Datenbank prüft dasselbe)
export function recordComplete(r: CrateRecord) {
  return r.title.trim().length > 0 && r.artist.trim().length > 0 && /^(\d{4})?$/.test(r.year);
}

export type PublicV10 = {
  v: 10;
  handle: string;
  display_name: string;
  accent: string;
  photo_path: string | null;
  photo_style: "dots" | "bw";
  genres: string[];
  city: string;
  crate: CrateRecord[];
};
