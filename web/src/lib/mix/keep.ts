"use client";
// Dateien bleiben auf diesem Laptop (Plan PR 9, AM-11a–h): eine Kopie im Speicher des Browsers
// (Origin Private File System), nie auf dem Server. Nach dem Neuladen kommen sie von hier zurück.
// Ordner selectorz-mix/<mixId>/ mit index.json, Dateien unter ihrem Schlüssel und der gepressten MP3.

export const KEEP_DAYS = 14;
const DAY = 86_400_000;

export type KeptTrack = { position: number; key: string; name: string; size: number; lastModified: number; type: string; bpm?: number };
export type KeepIndex = { v: 1; usedAt: number; tracks: KeptTrack[]; mp3?: string };
export type Wanted = { position: number; file: File; bpm?: number };

// ───────── reine Logik (Vitest) ─────────

/** Schlüssel einer Datei: gleiche Datei → gleicher Schlüssel, so wird beim Tauschen nichts neu geschrieben */
export function fileKey(f: { name: string; size: number; lastModified: number }): string {
  return `f-${f.size}-${f.lastModified}-${hash(f.name)}`;
}

/** Kurzer, stabiler Hash (FNV-1a), z. B. für das Rezept der gepressten MP3 */
export function hash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36);
}

/** JSON mit sortierten Schlüsseln: das Rezept aus der Datenbank (jsonb) hat eine andere Reihenfolge als im Speicher */
export function stableJson(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stableJson).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v as object).filter((k) => (v as Record<string, unknown>)[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${stableJson((v as Record<string, unknown>)[k])}`).join(",")}}`;
  return JSON.stringify(v) ?? "null";
}

export function emptyIndex(now: number): KeepIndex { return { v: 1, usedAt: now, tracks: [] }; }

/** Abgelaufen: 14 Tage nicht benutzt */
export function expired(ix: Pick<KeepIndex, "usedAt">, now: number): boolean { return now - ix.usedAt > KEEP_DAYS * DAY; }

/** Neuer Index aus dem, was gerade in den Slots liegt; dazu die Schlüssel, die geschrieben bzw. gelöscht werden müssen */
export function plan(ix: KeepIndex, wanted: { position: number; name: string; size: number; lastModified: number; type: string; bpm?: number }[], now: number) {
  const tracks: KeptTrack[] = wanted
    .map((w) => ({ position: w.position, key: fileKey(w), name: w.name, size: w.size, lastModified: w.lastModified, type: w.type, ...(w.bpm !== undefined ? { bpm: w.bpm } : {}) }))
    .sort((a, b) => a.position - b.position);
  const had = new Set(ix.tracks.map((t) => t.key));
  const keep = new Set(tracks.map((t) => t.key));
  const write = [...new Set(tracks.filter((t) => !had.has(t.key)).map((t) => t.key))];
  const remove = [...had].filter((k) => !keep.has(k));
  return { next: { ...ix, usedAt: now, tracks } as KeepIndex, write, remove };
}

// ───────── Speicher ─────────

type Dir = FileSystemDirectoryHandle;
let rootP: Promise<Dir | null> | null = null;
function root(): Promise<Dir | null> {
  rootP ??= (async () => {
    try {
      if (typeof navigator === "undefined" || !navigator.storage?.getDirectory) return null;
      const r = await navigator.storage.getDirectory();
      return await r.getDirectoryHandle("selectorz-mix", { create: true });
    } catch { return null; }
  })();
  return rootP;
}
/** Nur für Tests: Speicher als nicht verfügbar behandeln (window.__selectorzNoKeep) */
const blocked = () => typeof window !== "undefined" && !!(window as unknown as { __selectorzNoKeep?: boolean }).__selectorzNoKeep;

async function readIndex(dir: Dir): Promise<KeepIndex | null> {
  try {
    const f = await (await dir.getFileHandle("index.json")).getFile();
    const ix = JSON.parse(await f.text()) as KeepIndex;
    return ix?.v === 1 && Array.isArray(ix.tracks) ? ix : null;
  } catch { return null; }
}
async function write(dir: Dir, name: string, data: Blob | string) {
  const h = await dir.getFileHandle(name, { create: true });
  const w = await h.createWritable();
  try { await w.write(data); await w.close(); } catch (e) { await w.abort().catch(() => {}); throw e; }
}
async function exists(dir: Dir, name: string) {
  try { await dir.getFileHandle(name); return true; } catch { return false; }
}

/** Ablage eines Mix. Alle Schreibvorgänge laufen nacheinander, damit sich der Index nicht überholt. */
export class Keeper {
  /** false, sobald Speichern einmal fehlschlug oder der Browser es nicht kann (dann fragt der Browser vor dem Verlassen) */
  ok = true;
  /** Nach „Forget them“: in diesem Tab nichts mehr ablegen */
  off = false;
  private chain: Promise<unknown> = Promise.resolve();

  constructor(readonly mixId: string) {}

  private async dir(create: boolean): Promise<Dir | null> {
    if (blocked()) return null;
    const r = await root();
    if (!r) return null;
    try { return await r.getDirectoryHandle(this.mixId, { create }); } catch { return null; }
  }
  private run<T>(fn: () => Promise<T>): Promise<T> {
    const p = this.chain.then(fn, fn);
    this.chain = p.catch(() => {});
    return p;
  }

  /** Was die Slots gerade halten, in der Ablage spiegeln (fehlende Dateien schreiben, alte löschen) */
  sync(wanted: Wanted[]): Promise<void> {
    return this.run(async () => {
      if (this.off) return;
      const dir = await this.dir(true);
      if (!dir) { this.ok = false; return; }
      try {
        const ix = (await readIndex(dir)) ?? emptyIndex(Date.now());
        const { next, write: toWrite, remove } = plan(ix, wanted.map((w) => ({ position: w.position, name: w.file.name, size: w.file.size, lastModified: w.file.lastModified, type: w.file.type, bpm: w.bpm })), Date.now());
        for (const key of toWrite) {
          if (await exists(dir, key)) continue;
          const w = wanted.find((x) => fileKey(x.file) === key)!;
          await write(dir, key, w.file);
        }
        await write(dir, "index.json", JSON.stringify(next));
        for (const key of remove) await dir.removeEntry(key).catch(() => {});
        this.ok = true;
      } catch { this.ok = false; }
    });
  }

  /** Nach dem Neuladen: Dateien zurückholen (leere Liste, wenn nichts da ist) */
  load(): Promise<Wanted[]> {
    return this.run(async () => {
      const dir = await this.dir(false);
      if (!dir) return [];
      const ix = await readIndex(dir);
      if (!ix) return [];
      const out: Wanted[] = [];
      for (const t of ix.tracks) {
        try {
          const blob = await (await dir.getFileHandle(t.key)).getFile();
          out.push({ position: t.position, file: new File([blob], t.name, { type: t.type, lastModified: t.lastModified }), ...(t.bpm !== undefined ? { bpm: t.bpm } : {}) });
        } catch { /* fehlt: diese Datei wird neu abgelegt */ }
      }
      await write(dir, "index.json", JSON.stringify({ ...ix, usedAt: Date.now() })).catch(() => {});
      return out;
    });
  }

  /** Gepresste MP3 zum Rezept-Schlüssel */
  saveMp3(key: string, blob: Blob): Promise<void> {
    return this.run(async () => {
      if (this.off) return;
      const dir = await this.dir(true);
      if (!dir) return;
      try {
        await write(dir, "press.mp3", blob);
        const ix = (await readIndex(dir)) ?? emptyIndex(Date.now());
        await write(dir, "index.json", JSON.stringify({ ...ix, usedAt: Date.now(), mp3: key }));
      } catch { /* dann wird beim nächsten Mal neu gepresst */ }
    });
  }
  loadMp3(key: string): Promise<Blob | null> {
    return this.run(async () => {
      const dir = await this.dir(false);
      if (!dir) return null;
      const ix = await readIndex(dir);
      if (ix?.mp3 !== key) return null;
      try { const f = await (await dir.getFileHandle("press.mp3")).getFile(); return f.size ? f : null; } catch { return null; }
    });
  }

  /** „Forget them“, oder der Mix ist live */
  forget(stopKeeping = false): Promise<void> {
    if (stopKeeping) this.off = true;
    return this.run(async () => {
      const r = blocked() ? null : await root();
      await r?.removeEntry(this.mixId, { recursive: true }).catch(() => {});
    });
  }
}

const keepers = new Map<string, Keeper>();
export function getKeeper(mixId: string): Keeper {
  let k = keepers.get(mixId);
  if (!k) { k = new Keeper(mixId); keepers.set(mixId, k); }
  return k;
}

/** Aufräumen: Mixe, die 14 Tage nicht benutzt wurden, verschwinden aus dem Browser */
export async function sweep(now = Date.now()): Promise<void> {
  const r = blocked() ? null : await root();
  if (!r) return;
  try {
    for await (const [name, h] of (r as unknown as { entries(): AsyncIterable<[string, FileSystemHandle]> }).entries()) {
      if (h.kind !== "directory") continue;
      const ix = await readIndex(h as Dir);
      if (ix && expired(ix, now)) await r.removeEntry(name, { recursive: true }).catch(() => {});
    }
  } catch { /* Aufräumen ist nur ein Angebot */ }
}
