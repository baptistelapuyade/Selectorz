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

// Bandcamp hat kein oEmbed: Titel, Artist und Player-ID stehen in den Meta-Angaben der Seite
export function parseBandcamp(html: string): { title: string; artist: string; embed?: string } | null {
  const meta = (name: string) => {
    const m = html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${name}["'][^>]+content=["']([^"']*)["']`, "i"));
    return m ? decode(m[1]) : "";
  };
  const props = html.match(/<meta[^>]+name=["']bc-page-properties["'][^>]+content=["']([^"']*)["']/i);
  let embed: string | undefined;
  if (props) {
    try {
      const p = JSON.parse(decode(props[1])) as { item_type?: string; item_id?: number };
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
    if (src === "bandcamp") {
      const res = await fetch(url, { ...opts, headers: { accept: "text/html", "user-agent": "Mozilla/5.0 (compatible; Selectorz/1.0; +https://selectorz.art)" } });
      if (!res.ok) return { ok: true, url, src, meta: null };
      const html = (await res.text()).slice(0, 400_000);
      return { ok: true, url, src, meta: parseBandcamp(html) };
    }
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
