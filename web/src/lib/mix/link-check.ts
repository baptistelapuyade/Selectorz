// Spielt ein privater SoundCloud- oder Mixcloud-Link ohne Login? (Board PressActions6 Nr. 04)
// Nur auf dem Server: fragt die oEmbed-Schnittstelle der Plattform. Nur Text-Metadaten, kein Audio.
import { linkService, type LinkService } from "./press";

export type LinkCheck = ({ ok: true; service: LinkService } | { ok: false; reason: "format" | "blocked"; service: LinkService | null }) & { url?: string };

const OEMBED: Record<LinkService, (u: string) => string> = {
  soundcloud: (u) => `https://soundcloud.com/oembed?format=json&url=${encodeURIComponent(u)}`,
  mixcloud: (u) => `https://www.mixcloud.com/oembed/?format=json&url=${encodeURIComponent(u)}`,
};
// Manche Plattformen sperren Anfragen ohne Browser-Kennung von Server-Adressen (Handtest 14.12.)
const HEADERS = { accept: "application/json", "user-agent": "Mozilla/5.0 (compatible; Selectorz/1.0; +https://selectorz.art)" };
const SHORT = /^https:\/\/on\.soundcloud\.com\//;

/**
 * „Share → Copy link“ bei SoundCloud gibt einen Kurzlink (on.soundcloud.com/…). oEmbed und der eingebettete
 * Player kennen ihn nicht: erst zur vollen Adresse auflösen. Gelingt das nicht, bleibt der Kurzlink.
 */
export async function resolveShort(url: string, fetcher: typeof fetch = fetch): Promise<string> {
  if (!SHORT.test(url)) return url;
  try {
    const res = await fetcher(url, { redirect: "manual", signal: AbortSignal.timeout(5000), headers: HEADERS, cache: "no-store" });
    const to = res.headers.get("location");
    if (!to) return url;
    const full = new URL(to, url);
    // Nachverfolgungs-Parameter weg, der Secret-Token steht im Pfad (/s-…)
    for (const k of [...full.searchParams.keys()]) if (/^(utm_|si$|ref$)/.test(k)) full.searchParams.delete(k);
    const out = full.toString().replace(/\?$/, "");
    return linkService(out) === "soundcloud" && !SHORT.test(out) ? out : url;
  } catch { return url; }
}

/**
 * 200: spielt. 401/404, oder 403 mit JSON-Antwort: gesperrt, gelöscht oder privat ohne Secret-Link.
 * 403 als HTML-Seite ist eine Bot-Sperre der Plattform, kein Urteil über den Link: durchlassen.
 * Alles andere (Netzfehler, Zeitüberschreitung, 5xx): wir wissen es nicht und lassen den Link durch,
 * damit eine Störung bei SoundCloud niemanden blockiert. Kofi kann später „Link doesn't play“ melden.
 */
export async function checkLink(raw: string, fetcher: typeof fetch = fetch): Promise<LinkCheck> {
  const first = linkService(raw);
  if (!first) return { ok: false, reason: "format", service: null };
  const url = first === "soundcloud" ? await resolveShort(raw, fetcher) : raw;
  const service = linkService(url) ?? first;
  try {
    const res = await fetcher(OEMBED[service](url), { signal: AbortSignal.timeout(5000), headers: HEADERS, cache: "no-store" });
    const json = (res.headers.get("content-type") ?? "").includes("json");
    // Nur Dienst, Status und Art der Antwort ins Log, nie der Link (der Secret-Token ist privat)
    console.info(`[mix-link] ${service} ${res.status} ${json ? "json" : "other"}${url !== raw ? " short-resolved" : ""}`);
    if (res.status === 401 || res.status === 404 || (res.status === 403 && json)) return { ok: false, reason: "blocked", service, url };
    return { ok: true, service, url };
  } catch (e) {
    console.info(`[mix-link] ${service} error ${(e as Error).name}`);
    return { ok: true, service, url };
  }
}
