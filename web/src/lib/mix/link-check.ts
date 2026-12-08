// Spielt ein privater SoundCloud- oder Mixcloud-Link ohne Login? (Board PressActions6 Nr. 04)
// Nur auf dem Server: fragt die oEmbed-Schnittstelle der Plattform. Nur Text-Metadaten, kein Audio.
import { linkService, type LinkService } from "./press";

export type LinkCheck = { ok: true; service: LinkService } | { ok: false; reason: "format" | "blocked"; service: LinkService | null };

const OEMBED: Record<LinkService, (u: string) => string> = {
  soundcloud: (u) => `https://soundcloud.com/oembed?format=json&url=${encodeURIComponent(u)}`,
  mixcloud: (u) => `https://www.mixcloud.com/oembed/?format=json&url=${encodeURIComponent(u)}`,
};

/**
 * 200: spielt. 401/403/404: gesperrt, gelöscht oder privat ohne Secret-Link.
 * Alles andere (Netzfehler, Zeitüberschreitung, 5xx): wir wissen es nicht und lassen den Link durch,
 * damit eine Störung bei SoundCloud niemanden blockiert. Kofi kann später „Link doesn't play“ melden.
 */
export async function checkLink(url: string, fetcher: typeof fetch = fetch): Promise<LinkCheck> {
  const service = linkService(url);
  if (!service) return { ok: false, reason: "format", service: null };
  try {
    const res = await fetcher(OEMBED[service](url), { signal: AbortSignal.timeout(5000), headers: { accept: "application/json" }, cache: "no-store" });
    if (res.status === 401 || res.status === 403 || res.status === 404) return { ok: false, reason: "blocked", service };
    return { ok: true, service };
  } catch {
    return { ok: true, service };
  }
}
