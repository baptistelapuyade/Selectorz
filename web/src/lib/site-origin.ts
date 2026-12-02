import { headers } from "next/headers";

const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? "https://www.selectorz.art";

// Basis für Links, die wir verschicken (Mix-Anfrage, Mix-Link-Mail).
// In Vercel-Vorschauen die Adresse der Vorschau selbst, sonst führte der Link auf die
// Produktion, wo Automix noch aus ist. Nur dort; in Produktion immer die feste Adresse.
export function originFor(env: string | undefined, host: string | null, proto: string | null): string {
  if (env !== "preview" || !host || !/^([a-z0-9-]+\.vercel\.app|preview\.selectorz\.art)$/i.test(host)) return SITE;
  return `${proto === "http" ? "http" : "https"}://${host}`;
}

export async function siteOrigin(): Promise<string> {
  const h = await headers();
  return originFor(process.env.VERCEL_ENV, h.get("x-forwarded-host") ?? h.get("host"), h.get("x-forwarded-proto"));
}
