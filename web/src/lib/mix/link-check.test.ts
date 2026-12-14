import { describe, expect, it } from "vitest";
import { checkLink, resolveShort } from "./link-check";

const answer = (status: number, type = "application/json") => (async () => new Response("{}", { status, headers: { "content-type": type } })) as unknown as typeof fetch;

describe("Link-Prüfung über oEmbed", () => {
  const sc = "https://soundcloud.com/lumareyes/slow-sunday/s-7Hq2Kx";
  it("spielt: ok", async () => expect(await checkLink(sc, answer(200))).toEqual({ ok: true, service: "soundcloud", url: sc }));
  it("gesperrt oder gelöscht: blocked", async () => {
    for (const s of [401, 403, 404]) expect(await checkLink(sc, answer(s))).toEqual({ ok: false, reason: "blocked", service: "soundcloud", url: sc });
  });
  it("403 als HTML-Seite ist eine Bot-Sperre, kein Urteil: durchlassen (Handtest 14.12.)", async () => {
    expect((await checkLink(sc, answer(403, "text/html"))).ok).toBe(true);
  });
  it("Kurzlink on.soundcloud.com wird zur vollen Adresse aufgelöst, oEmbed fragt die volle (Handtest 14.12.)", async () => {
    const asked: string[] = [];
    const f = (async (u: string) => {
      asked.push(u);
      if (u.startsWith("https://on.soundcloud.com/")) return new Response(null, { status: 302, headers: { location: "https://soundcloud.com/lumareyes/slow-sunday/s-7Hq2Kx?si=abc&utm_source=clipboard&utm_medium=text" } });
      return new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
    }) as unknown as typeof fetch;
    const r = await checkLink("https://on.soundcloud.com/AbC123", f);
    expect(r).toEqual({ ok: true, service: "soundcloud", url: sc });
    expect(decodeURIComponent(asked[1])).toContain("url=" + sc);
  });
  it("Kurzlink, der nicht auflöst, bleibt", async () => {
    expect(await resolveShort("https://on.soundcloud.com/AbC123", answer(404))).toBe("https://on.soundcloud.com/AbC123");
  });
  it("Störung bei der Plattform oder kein Netz: durchlassen", async () => {
    expect((await checkLink(sc, answer(503))).ok).toBe(true);
    expect((await checkLink(sc, (async () => { throw new Error("offline"); }) as unknown as typeof fetch)).ok).toBe(true);
  });
  it("fremder Link: format, ohne Anfrage", async () => {
    let called = false;
    const r = await checkLink("https://youtube.com/watch?v=1", (async () => { called = true; return new Response(); }) as unknown as typeof fetch);
    expect(r).toEqual({ ok: false, reason: "format", service: null });
    expect(called).toBe(false);
  });
  it("fragt die richtige Plattform", async () => {
    let asked = "";
    await checkLink("https://www.mixcloud.com/luma/slow-sunday/", (async (u: string) => { asked = u; return new Response("{}"); }) as unknown as typeof fetch);
    expect(asked.startsWith("https://www.mixcloud.com/oembed/")).toBe(true);
  });
});
