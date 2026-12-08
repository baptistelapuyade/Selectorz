import { describe, expect, it } from "vitest";
import { checkLink } from "./link-check";

const answer = (status: number) => (async () => new Response("{}", { status })) as unknown as typeof fetch;

describe("Link-Prüfung über oEmbed", () => {
  const sc = "https://soundcloud.com/lumareyes/slow-sunday/s-7Hq2Kx";
  it("spielt: ok", async () => expect(await checkLink(sc, answer(200))).toEqual({ ok: true, service: "soundcloud" }));
  it("gesperrt oder gelöscht: blocked", async () => {
    for (const s of [401, 403, 404]) expect(await checkLink(sc, answer(s))).toEqual({ ok: false, reason: "blocked", service: "soundcloud" });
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
