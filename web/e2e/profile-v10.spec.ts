import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { liveProfileUser } from "./helpers";

// Abnahme Profil v10, P1 (Bauplan 14.12.2026): Editor M2 → Kiste → veröffentlichen → öffentliche Seite.
// Der Schalter ist in der CI pro Test über ein Cookie an (PROFILE_V10_TEST=1).
test.describe.configure({ mode: "parallel" });

const v10 = (ctx: BrowserContext) => ctx.addCookies([{ name: "sz-v10", value: "1", url: "http://localhost:3000" }]);
// Entwurf gespeichert mit N vollständigen Platten (Kopfzeile M2Crate_v3: „Draft saved · N of 12 records“)
const savedRecords = async (page: Page, n: number) => {
  const l = page.getByTestId("crate-saved");
  await expect(l).toHaveAttribute("data-state", "saved");
  await expect(l).toHaveAttribute("data-records", String(n));
};
// Meldungen im Inhalt (Next.js hat einen eigenen, leeren role=alert für Seitenwechsel)
const alert = (page: Page) => page.locator("main").getByRole("alert");
const status = (page: Page) => page.getByTestId("v10-status").locator("visible=true");

async function addRecord(page: Page, url: string) {
  await page.getByLabel("Link to a record").fill(url);
  await page.getByRole("button", { name: "Add", exact: true }).click();
}

async function crateWithOneRecord(page: Page) {
  await page.goto("/edit/crate");
  await addRecord(page, "https://www.youtube.com/watch?v=abcdefghijk");
  const rec = page.getByTestId("crate-record").first();
  await expect(rec.getByLabel("Title")).toHaveValue("Video abcdefghijk");
  await expect(rec.getByRole("radiogroup", { name: "Moment of your night" }).getByRole("radio")).toHaveCount(8);
  await rec.getByRole("radio", { name: /^Build/ }).click();
  await rec.getByRole("radio", { name: /^Peak/ }).click();
  await rec.getByLabel("Cue").fill("1:12");
  await rec.getByLabel("What happens there").fill("Bassline drops");
  await rec.getByLabel("Back of the sleeve").fill("Always at the peak.");
  await page.waitForTimeout(700);
  await savedRecords(page, 1);
}

test("V10-1: Ohne Platte kein Veröffentlichen; Platte mit Moment und Startpunkt landet im Kopf", async ({ page, context }) => {
  await v10(context);
  const { handle } = await liveProfileUser(page, "Luma");
  await page.goto("/edit");
  await expect(status(page)).toContainText("NOT LIVE YET");
  // Bereiche, die später kommen, stehen schon da
  await expect(page.getByTestId("area-gigs")).toContainText("Soon");

  await page.getByRole("button", { name: /Publish my page/ }).locator("visible=true").click();
  await expect(alert(page).locator("visible=true").first()).toContainText("Add a record first. Your page needs a photo and at least one record in your crate.");

  await crateWithOneRecord(page);
  await page.getByRole("link", { name: "← Your page" }).click();
  await expect(page).toHaveURL(/\/edit$/);
  await page.getByRole("button", { name: /Publish my page/ }).locator("visible=true").click();
  await expect(status(page)).toContainText("LIVE · UP TO DATE");

  // Öffentliche Seite, ausgeloggt (eigener Kontext mit Schalter)
  const other = await page.context().browser()!.newContext({ viewport: { width: 1440, height: 1000 } });
  await v10(other);
  const pub = await other.newPage();
  const thirdParty: string[] = [];
  pub.on("request", (r) => /youtube|bandcamp|soundcloud/.test(new URL(r.url()).hostname) && thirdParty.push(r.url()));
  await pub.goto(`/${handle}`);
  await expect(pub.getByTestId("profile-v10")).toBeVisible();
  await expect(pub.getByRole("heading", { level: 1, name: "Luma" }).first()).toBeVisible();
  // Filter nach Moment
  const filters = pub.getByRole("group", { name: "Filter the crate" });
  await expect(filters.getByRole("button", { name: /Peak/ })).toContainText("1");
  // Nur Momente, die in der Kiste vorkommen (PO 29.12.)
  await expect(filters.getByRole("button")).toHaveCount(2);
  await expect(filters.getByRole("button", { name: /Doors/ })).toHaveCount(0);
  await filters.getByRole("button", { name: /Peak/ }).click();
  await expect(pub.getByRole("button", { name: /Video abcdefghijk by Some Artist/ })).toHaveCount(1);
  await filters.getByRole("button", { name: /Whole crate/ }).click();
  await expect(pub.getByRole("button", { name: /Video abcdefghijk by Some Artist/ })).toHaveCount(1);
  // Melden bleibt erreichbar
  await expect(pub.getByRole("button", { name: "REPORT" })).toBeVisible();

  // Player: erst nach Einwilligung, startet beim Startpunkt
  await pub.getByRole("button", { name: "Play Video abcdefghijk" }).click();
  await expect(pub.getByText("This loads the YouTube player. YouTube may set cookies. Nothing loads before you allow it.")).toBeVisible();
  await expect(pub.getByTestId("official-player")).toHaveCount(0);
  expect(thirdParty).toEqual([]);
  await pub.getByRole("button", { name: "Allow and load the player" }).click();
  const frame = pub.getByTestId("official-player");
  await expect(frame).toHaveCount(1);
  await expect(frame).toHaveAttribute("src", /youtube-nocookie\.com\/embed\/abcdefghijk\?.*start=72/);
  await expect(pub.getByRole("button", { name: /CUE 1:12 · BASSLINE DROPS/ })).toBeVisible();
  await other.close();
});

test("V10-2: Fehler in der Kiste (M2Crate_v4): fremder Link, doppelt, Startpunkt, nicht lesbar", async ({ page, context }) => {
  await v10(context);
  await liveProfileUser(page, "Kofi");
  await page.goto("/edit/crate");
  await addRecord(page, "https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC");
  await expect(alert(page)).toHaveText("That link doesn’t play here. Use YouTube, Bandcamp or SoundCloud.");

  await addRecord(page, "https://soundcloud.com/kofi/warm-concrete");
  const rec = page.getByTestId("crate-record").first();
  await expect(rec.getByLabel("Title")).toHaveValue("Warm Concrete");
  await expect(rec.getByText(/opens on SoundCloud for now/)).toBeVisible();

  await addRecord(page, "https://soundcloud.com/kofi/warm-concrete");
  await expect(alert(page)).toHaveText("That one’s already in your crate.");
  await page.getByLabel("Link to a record").fill("");

  await rec.getByLabel("Cue").fill("112");
  await rec.getByLabel("Cue").blur();
  await expect(rec.getByRole("alert")).toHaveText("Use minutes and seconds, like 1:12.");
  await expect(rec.getByText("Empty means it plays from the start.")).toBeVisible();
  await rec.getByLabel("Cue").fill("");
  await rec.getByLabel("Cue").blur();
  await expect(rec.getByRole("alert")).toHaveCount(0);

  // Link, der nichts liefert: Platte kommt rein, Titel und Artist von Hand
  await addRecord(page, "https://soundcloud.com/kofi/fail-track");
  const second = page.getByTestId("crate-record").nth(1);
  await expect(second.getByRole("alert")).toHaveText("We couldn’t read this link. Add title and artist yourself, it still plays.");
  await savedRecords(page, 1);
  await second.getByLabel("Title").fill("Fail Track");
  await second.getByLabel("Artist").fill("Kofi");
  await page.waitForTimeout(700);
  await savedRecords(page, 2);
});

test("V10-3: Grunddaten: Name und Farbe im Entwurf, vergebene Adresse wird abgelehnt", async ({ page, context, browser }) => {
  const taken = await (async () => {
    const ctx = await browser.newContext();
    const p = await ctx.newPage();
    const { handle } = await liveProfileUser(p, "Other");
    await ctx.close();
    return handle;
  })();
  await v10(context);
  await liveProfileUser(page, "Luma");
  await page.goto("/edit/basics");
  await page.getByLabel("DJ name").fill("Luma Reyes");
  await page.getByRole("radio", { name: "Orange" }).click();
  await expect(page.getByText("Draft saved", { exact: true })).toBeVisible();
  await page.waitForTimeout(1000);

  await page.getByLabel("Your address").fill(taken);
  await page.getByLabel("Your address").blur();
  await expect(alert(page)).toHaveText("Someone already has that address. Try another one.");

  await page.goto("/edit");
  await expect(page.getByText("Luma Reyes").first()).toBeVisible();

  // Handtest 29.12.: Farbe wählen und sofort „Done“ – die Farbe muss bleiben.
  // Ganz ohne Neuladen: /edit → Grunddaten → Done → /edit (besuchte Seiten bleiben erhalten, Cache Components)
  await expect(page.getByTestId("basics-colour")).toHaveAttribute("data-accent", "#F0532A");
  await page.getByRole("link", { name: /^Edit( basics)?$/ }).locator("visible=true").click();
  await expect(page).toHaveURL(/\/edit\/basics$/);
  await page.getByRole("radio", { name: "Pink" }).click();
  await page.getByRole("link", { name: "Done" }).locator("visible=true").click();
  await expect(page).toHaveURL(/\/edit$/);
  await expect(page.getByTestId("basics-colour")).toHaveAttribute("data-accent", "#F2A3C7");
  // und wieder hinein: Pink ist gewählt
  await page.getByRole("link", { name: /^Edit( basics)?$/ }).locator("visible=true").click();
  await expect(page.getByRole("radio", { name: "Pink" })).toHaveAttribute("aria-checked", "true");
});

test("V10-4: Mobil: Kiste wischen, Einwilligung „Allow and play“; ohne Schalter bleibt die alte Seite", async ({ page, context, browser }) => {
  await v10(context);
  const { handle } = await liveProfileUser(page, "Luma");
  await crateWithOneRecord(page);
  await page.goto("/edit");
  await page.getByRole("button", { name: /Publish my page/ }).locator("visible=true").click();
  await expect(status(page)).toContainText("LIVE · UP TO DATE");

  const mob = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  await v10(mob);
  const m = await mob.newPage();
  await m.goto(`/${handle}`);
  await expect(m.getByRole("region", { name: /crate/ })).toBeVisible();
  await m.getByRole("button", { name: "Play Video abcdefghijk" }).click();
  await expect(m.getByText("This loads the official YouTube player. YouTube may set cookies. Nothing loads before you allow it.")).toBeVisible();
  await m.getByRole("button", { name: "Allow and play" }).click();
  await expect(m.getByTestId("official-player")).toHaveCount(1);
  await mob.close();

  // Ohne Schalter: die bisherige Seite
  const off = await browser.newContext();
  const o = await off.newPage();
  await o.goto(`/${handle}`);
  await expect(o.getByTestId("profile-v10")).toHaveCount(0);
  await off.close();
});
