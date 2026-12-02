// Dateien den Tracks der Selection zuordnen (Board „Fehler und Grenzfälle“ 01):
// eindeutige Treffer gehen direkt rein, nur Vermutungen fragen nach.

export type MatchTrack = { position: number; title: string; artist: string };
export type Match = { file: number; position: number | null; sure: boolean };

const NOISE = new Set([
  "original", "mix", "extended", "edit", "radio", "master", "mastered", "final", "remaster", "remastered", "copy",
  "wav", "aiff", "aif", "mp3", "flac", "m4a", "kbps", "320", "24bit", "16bit", "the", "a", "and", "feat", "ft",
]);

export function normalize(name: string): string {
  return tokens(name).join(" ");
}

function tokens(name: string): string[] {
  return name
    .replace(/\.[a-z0-9]{2,4}$/i, "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter((w, i) => w && !NOISE.has(w) && !/^v\d+$/.test(w) && !(i === 0 && /^\d{1,2}$/.test(w)));
}

function score(file: string[], t: MatchTrack): { s: number; sure: boolean } {
  const title = tokens(t.title);
  const artist = tokens(t.artist);
  if (!title.length) return { s: 0, sure: false };
  const fs = new Set(file);
  const hit = title.filter((w) => fs.has(w)).length;
  const artistHit = artist.filter((w) => fs.has(w)).length;
  // Initialen des Künstlers (z. B. „DP“ für Dalton Pike) als schwacher Hinweis
  const initials = artist.length > 1 && fs.has(artist.map((w) => w[0]).join("")) ? 1 : 0;
  const s = hit / title.length + 0.25 * (artist.length ? artistHit / artist.length : 0) + 0.15 * initials;
  return { s, sure: hit === title.length };
}

export function matchFiles(files: string[], tracks: MatchTrack[], taken: number[] = []): Match[] {
  const open = tracks.filter((t) => !taken.includes(t.position));
  const toks = files.map(tokens);
  const pairs: { f: number; p: number; s: number; sure: boolean }[] = [];
  toks.forEach((ft, f) => open.forEach((t) => {
    const r = score(ft, t);
    if (r.s >= 0.3) pairs.push({ f, p: t.position, ...r });
  }));
  pairs.sort((a, b) => b.s - a.s);
  const out = new Map<number, Match>();
  const used = new Set<number>();
  for (const x of pairs) {
    if (out.has(x.f) || used.has(x.p)) continue;
    // sicher nur, wenn der Titel ganz drin ist und kein anderer offener Track gleich gut passt
    const rival = pairs.some((y) => y.f === x.f && y.p !== x.p && !used.has(y.p) && y.s >= x.s - 0.05);
    out.set(x.f, { file: x.f, position: x.p, sure: x.sure && !rival });
    used.add(x.p);
  }
  return files.map((_, f) => out.get(f) ?? { file: f, position: null, sure: false });
}

/** Tracks, die Zeile k im Dropdown anbieten darf: offen und von keiner anderen Zeile vermutet (jeder Track nur eine Datei). */
export function pickableFor<T extends { position: number }>(open: T[], guesses: { position: number | null }[], k: number): T[] {
  return open.filter((e) => !guesses.some((o, j) => j !== k && o.position === e.position));
}
