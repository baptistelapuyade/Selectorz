import { describe, expect, it } from "vitest";
import { originFor } from "./site-origin";

const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? "https://www.selectorz.art";

describe("originFor", () => {
  it("nimmt in der Vorschau die Vorschau-Adresse", () => {
    expect(originFor("preview", "selectorz-git-x-team.vercel.app", "https")).toBe("https://selectorz-git-x-team.vercel.app");
  });
  it("nimmt die feste Test-Adresse", () => {
    expect(originFor("preview", "preview.selectorz.art", "https")).toBe("https://preview.selectorz.art");
    expect(originFor("preview", "x.preview.selectorz.art", "https")).toBe(SITE);
  });
  it("bleibt in Produktion bei der festen Adresse", () => {
    expect(originFor("production", "selectorz-git-x-team.vercel.app", "https")).toBe(SITE);
    expect(originFor(undefined, "localhost:3000", "http")).toBe(SITE);
  });
  it("folgt keinem fremden Host", () => {
    expect(originFor("preview", "evil.example.com", "https")).toBe(SITE);
    expect(originFor("preview", "a.vercel.app.evil.com", "https")).toBe(SITE);
    expect(originFor("preview", null, null)).toBe(SITE);
  });
});
