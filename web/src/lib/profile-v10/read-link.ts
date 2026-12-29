import { cleanTrackUrl, isProfileLink } from "@/lib/build/links";
import { mapOembed } from "@/lib/build/oembed";
import { sourceOf, youtubeId, type Source } from "./crate";

// Link für die Kiste lesen (M2Crate_v4_Zustaende):
// - nicht YouTube/Bandcamp/SoundCloud → „That link doesn’t play here.“
// - gelesen, aber ohne Titel → Platte kommt trotzdem rein, Titel und Artist von Hand
export type ReadLink =
  | { ok: true; url: string; src: Source; meta: { title: string; artist: string; embed?: string } | null }
  | { ok: false; reason: "invalid" | "unsupported" | "profile" };

const clean = (s: string, max = 120) =>
  s
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);

const decode = (s: string) =>
  s
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");

// content einer <meta>-Angabe, egal ob in "…" oder '…' und in welcher Reihenfolge die Attribute stehen
function attr(html: string, name: string): string {
  const esc = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    if (!new RegExp(`(?:property|name)\\s*=\\s*["']${esc}["']`, "i").test(tag)) continue;
    const m = tag.match(/content\s*=\s*"([^"]*)"/i) ?? tag.match(/content\s*=\s*'([^']*)'/i);
    if (m) return decode(m[1]);
  }
  return "";
}

// Bandcamp hat kein oEmbed: Titel, Artist und Player-ID stehen in den Meta-Angaben der Seite
export function parseBandcamp(html: string): { title: string; artist: string; embed?: string } | null {
  const meta = (name: string) => {
    return attr(html, name);
  };
  const props = attr(html, "bc-page-properties");
  let embed: string | undefined;
  if (props) {
    try {
      const p = JSON.parse(props) as { item_type?: string; item_id?: number };
      const kind = p.item_type === "t" ? "track" : p.item_type === "a" ? "album" : null;
      if (kind && Number.isSafeInteger(p.item_id)) embed = `https://bandcamp.com/EmbeddedPlayer/${kind}=${p.item_id}/`;
    } catch {}
  }
  // og:title ist „Titel, by Artist“
  const og = meta("og:title");
  const m = og.match(/^(.*), by (.*)$/);
  const title = clean(m ? m[1] : og);
  const artist = clean(m ? m[2] : meta("og:site_name"));
  if (!title) return embed ? { title: "", artist: "", embed } : null;
  return { title, artist, ...(embed ? { embed } : {}) };
}

// Attrappe für Tests (OEMBED_FAKE=1): Titel aus dem letzten Pfadteil, Name aus dem ersten; „fail“ liest nichts
function fakeMeta(url: string, src: Source) {
  const u = new URL(url);
  if (url.includes("fail")) return null;
  const parts = u.pathname.split("/").filter(Boolean);
  const words = (s: string) => s.split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
  if (src === "youtube") return { title: `Video ${youtubeId(url) ?? ""}`.trim(), artist: "Some Artist" };
  const title = words(parts[parts.length - 1] ?? "Track");
  const artist = words(src === "bandcamp" ? u.hostname.split(".")[0] : (parts[0] ?? "Artist"));
  return { title, artist, ...(src === "bandcamp" ? { embed: "https://bandcamp.com/EmbeddedPlayer/track=1234567/" } : {}) };
}

// Titel aus dem Pfad: …/track/hand-clap-gospel → „Hand Clap Gospel“ (wenn die Seite nicht lesbar ist)
export function bandcampSlugTitle(url: string): string {
  try {
    const m = new URL(url).pathname.match(/^\/(?:track|album)\/([a-z0-9-]+)/i);
    if (!m) return "";
    return m[1]
      .split("-")
      .filter(Boolean)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(" ")
      .slice(0, 120);
  } catch {
    return "";
  }
}

const BC_HEADERS = {
  accept: "text/html,application/xhtml+xml",
  "accept-language": "en",
  "user-agent": "Mozilla/5.0 (compatible; Selectorz/1.0; +https://selectorz.art)",
};

// Bandcamp-Seite lesen. Weiterleitungen nur innerhalb von *.bandcamp.com (höchstens zwei).
// Im Log steht nur der Status, nie die Adresse.
async function readBandcamp(url: string): Promise<{ title: string; artist: string; embed?: string } | null> {
  const fallback = () => {
    const title = bandcampSlugTitle(url);
    return title ? { title, artist: "" } : null;
  };
  let next = url;
  for (let hop = 0; hop < 3; hop++) {
    let res: Response;
    try {
      res = await fetch(next, { redirect: "manual", signal: AbortSignal.timeout(5000), headers: BC_HEADERS });
    } catch (e) {
      console.warn("[bandcamp] fetch failed", e instanceof Error ? e.name : "error");
      return fallback();
    }
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      const to = loc ? new URL(loc, next) : null;
      if (!to || to.protocol !== "https:" || !(to.hostname === "bandcamp.com" || to.hostname.endsWith(".bandcamp.com"))) {
        console.warn("[bandcamp] redirect elsewhere", res.status);
        return fallback();
      }
      next = to.toString();
      continue;
    }
    if (!res.ok) {
      console.warn("[bandcamp] status", res.status, res.headers.get("server") ?? "");
      return fallback();
    }
    const html = (await res.text()).slice(0, 600_000);
    const meta = parseBandcamp(html);
    if (!meta?.title) console.warn("[bandcamp] page without meta", html.length);
    return meta?.title ? meta : meta?.embed ? { ...(fallback() ?? { title: "", artist: "" }), embed: meta.embed } : fallback();
  }
  console.warn("[bandcamp] too many redirects");
  return fallback();
}

export async function readLink(input: string): Promise<ReadLink> {
  const link = cleanTrackUrl(String(input ?? ""));
  if (!link) return { ok: false, reason: "invalid" };
  const src = sourceOf(link.url);
  if (!src) return { ok: false, reason: "unsupported" };
  if (src === "youtube" && !youtubeId(link.url)) return { ok: false, reason: "unsupported" };
  if (src !== "bandcamp" && isProfileLink(link.url, src)) return { ok: false, reason: "profile" };
  const url = link.url;
  if (process.env.OEMBED_FAKE === "1") return { ok: true, url, src, meta: fakeMeta(url, src) };
  try {
    // Feste Anbieter-Adressen, keine Weiterleitungen, kurze Wartezeit (TRUST-02)
    const opts = { redirect: "error" as const, signal: AbortSignal.timeout(4000) };
    if (src === "bandcamp") return { ok: true, url, src, meta: await readBandcamp(url) };
    const endpoint =
      src === "youtube"
        ? `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`
        : `https://soundcloud.com/oembed?format=json&url=${encodeURIComponent(url)}`;
    const res = await fetch(endpoint, { ...opts, headers: { accept: "application/json" } });
    if (!res.ok) return { ok: true, url, src, meta: null };
    const m = mapOembed(src, await res.json());
    return { ok: true, url, src, meta: m ? { title: clean(m.title), artist: clean(m.artist) } : null };
  } catch {
    return { ok: true, url, src, meta: null };
  }
}
