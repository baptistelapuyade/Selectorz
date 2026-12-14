import { expect, test, type Page } from "@playwright/test";
import { wav } from "./fixtures/wav";
import { asUser, completedChain, db, fresh, liveProfileUser, login, userId } from "./helpers";
import { waitForMail } from "./mailpit";

// Die Mix-Abläufe sind unabhängig (jeder legt eigene Konten und Ketten an): in der CI auf die drei Jobs verteilbar
test.describe.configure({ mode: "parallel" });

// Automix Schritt 3: Platten laden, Ask Kofi, Handy-Einstieg (Plan „Automix Alpha“, AM-01 bis AM-06).
test.use({ video: "on" });

const ctx = (info: { project: { use: Record<string, unknown> } }) => {
  const u = info.project.use;
  return { baseURL: u.baseURL as string, viewport: u.viewport as { width: number; height: number }, isMobile: u.isMobile as boolean, hasTouch: u.hasTouch as boolean, userAgent: u.userAgent as string, deviceScaleFactor: u.deviceScaleFactor as number };
};
const shot = (page: Page, name: string) => page.screenshot({ path: `test-results/abnahme/${test.info().project.name}-${name}.png`, fullPage: true });
const file = (name: string, bpm: number, seed: number) => ({ name, mimeType: "audio/wav", buffer: wav(bpm, 24, seed) });

async function setup(page: Page, browser: import("@playwright/test").Browser, info: Parameters<typeof ctx>[0], yes = true) {
  const luma = await liveProfileUser(page, "Luma Reyes");
  const kofiCtx = await browser.newContext(ctx(info));
  const kofi = await kofiCtx.newPage();
  const kofiMail = fresh("kofi");
  await login(kofi, kofiMail);
  const kofiId = await userId(kofiMail);
  await asUser(kofiId, (q) => q("update public.accounts set display_name = 'Kofi Mensah' where id = $1", [kofiId]));
  const chain = await completedChain(luma.uid, kofiId);
  // Mixen erst, wenn beide Ja zur Selection gesagt haben (PR 8a)
  if (yes) for (const u of [luma.uid, kofiId]) await asUser(u, (q) => q("select public.set_chain_approval($1, true)", [chain]));
  return { luma, kofi, kofiMail, kofiId, chain };
}

test("A1: Laptop: Press it into a mix, Ask Kofi, Kofi tippt „I've sent them“, Dateien zuordnen und lesen, ohne Upload", async ({ page, browser }, info) => {
  test.skip(info.project.name !== "desktop", "Mixen nur am Laptop; das Handy hat A2");
  test.setTimeout(900_000);
  const { kofi, kofiMail, luma, chain } = await setup(page, browser, info);

  // Kein Audio verlässt den Browser: keine größere Anfrage an irgendeinen Server (AM-03)
  const big: string[] = [];
  page.on("request", (r) => { const n = r.postDataBuffer()?.length ?? 0; if (n > 100_000) big.push(`${r.method()} ${r.url()} ${n}`); });

  await page.goto(`/chain/${chain}`);
  await page.getByRole("button", { name: /press it into a mix/i }).click();
  await expect(page).toHaveURL(new RegExp(`/mix/${chain}$`));
  await expect(page.getByRole("heading", { name: "Bring your records." })).toBeVisible();
  await expect(page.getByTestId("mix-records")).toHaveAttribute("data-live", "1");
  await expect(page.getByTestId("ask-status")).toHaveText("YOURS 0 READY · KOFI'S 0 OF 3");
  await shot(page, "mix-01-start");

  await page.getByRole("button", { name: "Ask Kofi for the tracks" }).click();
  const msg = page.getByLabel(/your message to kofi/i);
  await expect(msg).toHaveValue(/02 · Halden – Glass Floor\n04 · Halden – Harbour Lights\n06 · Halden – Basement Weather/);
  await expect(msg).toHaveValue(new RegExp(`/mix/${chain}/ask$`));
  await expect(page.getByTestId("ask-status")).toHaveText("ASKED KOFI · WAITING FOR 3");

  // Kofi öffnet den Link aus der Nachricht
  await kofi.goto(`/mix/${chain}/ask`);
  await expect(kofi.getByRole("heading", { name: "Luma wants to mix your selection." })).toBeVisible();
  await expect(kofi.getByRole("listitem").filter({ hasText: "Basement Weather" })).toBeVisible();
  await kofi.getByRole("button", { name: "I’ve sent them" }).click();
  await expect(kofi.getByText("Done. Luma knows.")).toBeVisible();
  // Kofi auf der Mix-Seite landet bei seiner Anfrage
  await kofi.goto(`/mix/${chain}`);
  await expect(kofi).toHaveURL(new RegExp(`/mix/${chain}/ask$`));

  await page.reload();
  await expect(page.getByTestId("mix-records")).toHaveAttribute("data-live", "1");
  await expect(page.getByTestId("ask-status")).toHaveText(/^KOFI SENT THE TRACKS · /);
  await expect(page.getByTestId("slot-2")).toContainText("KOFI SENT IT · DROP IT HERE");

  // Datei, die der Browser nicht lesen kann (Board „Fehler und Grenzfälle“ 04)
  await page.getByLabel("File for Ostkreuz Dub").setInputFiles({ name: "OSTKREUZ.OGG", mimeType: "audio/ogg", buffer: Buffer.from("not audio at all") });
  await expect(page.getByTestId("slot-1")).toContainText("This file won’t open in your browser.", { timeout: 30_000 });

  // Alle auf einmal: klare Treffer gehen direkt rein, eine Vermutung fragt nach (Board 01)
  const six = [
    file("Halden - Ostkreuz Dub.wav", 122, 1), file("GLASS_FLOOR_MASTER.wav", 124, 2), file("Low Ceiling (Original Mix).wav", 120, 3),
    file("HARBOUR LIGHTS.wav", 124, 4), file("warm concrete ext.wav", 123, 5), file("basement_v2_final.wav", 125, 6),
  ];
  await page.getByTestId("files").setInputFiles(six);
  const guess = page.getByTestId("guess");
  await expect(guess).toContainText("basement_v2_final.wav");
  // Vermutung ist schon ausgewählt und liegt im Slot
  await expect(guess.getByRole("combobox")).toHaveValue("6");
  await expect(guess.getByRole("combobox").locator("option:checked")).toContainText("Basement Weather");
  await shot(page, "mix-01-matches");

  for (let p = 1; p <= 6; p++) await expect(page.getByTestId(`slot-${p}`)).toHaveAttribute("data-status", "ready", { timeout: 300_000 });
  await expect(page.getByTestId("slot-2")).toContainText("124.0BPM");
  await expect(page.getByRole("button", { name: "Build the mix" })).toBeEnabled();
  await shot(page, "mix-01-ready");

  // Tempo von Hand korrigieren (wenn die Beats auseinanderlaufen)
  await page.getByTestId("bpm-1").click();
  await page.getByTestId("tempo-fix").getByLabel("BPM").fill("126");
  await page.getByRole("button", { name: "Set tempo" }).click();
  await expect(page.getByTestId("bpm-1")).toHaveText("126.0BPM");
  // Von Hand gesetzt ist sichtbar und lässt sich zurücknehmen
  await expect(page.getByTestId("set-by-you-1")).toBeVisible();
  const back = page.getByTestId("back-1");
  await expect(back).toHaveText(/^Back to \d+\.\d$/);
  const detected = (await back.textContent())!.replace("Back to ", "");
  await back.click();
  await expect(page.getByTestId("bpm-1")).toHaveText(`${detected}BPM`);
  await expect(page.getByTestId("set-by-you-1")).toHaveCount(0);
  // wie bisher auf 122 setzen für den Rest des Ablaufs
  await page.getByTestId("bpm-1").click();
  await page.getByTestId("tempo-fix").getByLabel("BPM").fill("122");
  await page.getByRole("button", { name: "Set tempo" }).click();
  await expect(page.getByTestId("bpm-1")).toHaveText("122.0BPM");

  // 02 First pass (AM-07): Timeline, Kennzahlen, fünf Blends, Tracklist mit Zeiten
  // Ladezustand: der Knopf schaltet sofort um („Building the mix…“), bevor die Engine rechnet
  await page.evaluate(() => {
    const w = window as unknown as { sawBusy?: boolean };
    new MutationObserver(() => { if (document.querySelector('[data-testid="build"][aria-busy="true"]')?.textContent?.includes("Building the mix…")) w.sawBusy = true; })
      .observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
  });
  await page.getByRole("button", { name: "Build the mix" }).click();
  await expect(page).toHaveURL(/\?step=pass$/);
  expect(await page.evaluate(() => (window as unknown as { sawBusy?: boolean }).sawBusy)).toBe(true);
  await expect(page.getByTestId("first-pass")).toHaveAttribute("data-phase", "ready", { timeout: 300_000 });
  await expect(page.getByText("STEP 02 · BUILT FROM YOUR SIX TRACKS")).toBeVisible();
  await expect(page.getByTestId("stat-0")).toHaveText(/^\d\d:\d\d$/);
  await expect(page.getByTestId("stat-1")).toHaveText(/^1\d\dBPM$/);
  await expect(page.getByTestId("stat-2")).toHaveText("5AUTO");
  await expect(page.getByTestId("tracklist").getByRole("listitem")).toHaveCount(6);
  await expect(page.getByTestId("tracklist").getByRole("listitem").first()).toContainText("00:00");
  await page.getByTestId("pass-play").click();
  await expect(page.getByTestId("now-line")).toHaveText(/^NOW · /);
  await page.getByTestId("pass-play").click();
  // Klick in die Mix-Spur spielt ab dort
  const lane = page.getByTestId("first-pass").locator("canvas").nth(2);
  const box = (await lane.boundingBox())!;
  await page.mouse.click(box.x + box.width * 0.5, box.y + box.height / 2);
  await expect(page.getByTestId("pass-play")).toHaveText("Pause");
  await page.getByTestId("pass-play").click();
  await shot(page, "mix-02-first-pass");

  // 03 Shape (AM-08): Blend 1 auf 8 Takte, Stil, Hören, gespeichert
  // Mix läuft weiter, wenn man in einen Blend geht: der Knopf zeigt Pause (PO 7.12.)
  await page.getByTestId("pass-play").click();
  await expect(page.getByTestId("pass-play")).toHaveText("Pause");
  await page.getByTestId("blend-1").click();
  await expect(page).toHaveURL(/step=shape&blend=1$/);
  await expect(page.getByTestId("listen")).toHaveText("Pause the mix");
  await page.getByTestId("listen").click();
  await expect(page.getByTestId("listen")).toHaveText("Listen to this blend");
  await expect(page.getByTestId("shape-chip")).toHaveText("AUTO");
  // Länge, die nicht passt: nie stumm, immer ein Hinweis (verschoben oder „don't fit“)
  await page.getByRole("button", { name: "32", exact: true }).click();
  await expect(page.getByTestId("shape-msg")).toHaveText(/32 bars (fit|don’t fit|don't fit)/);
  // Level and tempo: zu Beginn eingeklappt, Werte trotzdem sichtbar
  const levels = page.getByTestId("levels");
  await expect(levels.getByTestId("gain-2")).toHaveCount(0);
  await expect(levels.getByTestId("level-sum-2")).toContainText("BPM");
  await levels.getByRole("button", { name: /Level and tempo/ }).click();
  await levels.getByRole("button", { name: "Fix tempo" }).first().click();
  await expect(levels.getByTestId("tempo-fix")).toBeVisible();
  await levels.getByRole("button", { name: "Cancel" }).click();
  await expect(levels.getByTestId("tempo-fix")).toHaveCount(0);
  // Tempo von Hand im Blend-Labor: „set by you“ und zurück zur erkannten BPM
  await levels.getByRole("button", { name: "Fix tempo" }).nth(1).click();
  await levels.getByTestId("tempo-fix").getByLabel("BPM").fill("125");
  await levels.getByRole("button", { name: "Set tempo" }).click();
  await expect(levels.getByTestId("set-by-you-2")).toBeVisible();
  await expect(levels.getByTestId("level-sum-2")).toContainText("SET BY YOU");
  await levels.getByTestId("back-2").click();
  await expect(levels.getByTestId("set-by-you-2")).toHaveCount(0);
  await expect(page.getByTestId("shape-busy")).toHaveCount(0, { timeout: 60000 });
  // Pegel je Track (−1 dB)
  const levelIn = page.getByTestId("levels").getByTestId("gain-2");
  const before = await levelIn.textContent();
  await page.getByTestId("levels").getByRole("button", { name: /^Quieter / }).nth(1).click(); // leise Klick-Tracks stehen schon bei +6 dB
  await expect(levelIn).not.toHaveText(before ?? "");
  // Raster unsicher (Board MixEditor10): Testtrack 1 hat zu wenige Beats auf dem Raster (inlierShare < 0,8),
  // also Hinweis mit „Show nudge“ und CHECK BY EAR nur an Track 1
  await expect(page.getByTestId("grid-hint")).toContainText("Ostkreuz Dub has a broken beat, so its grid might be off.");
  await page.getByTestId("grid-hint").getByRole("button", { name: "Show nudge" }).click();
  await expect(levels.getByTestId("check-by-ear-1")).toBeVisible();
  await expect(levels.getByTestId("check-by-ear-2")).toHaveCount(0);
  // Nudgen: 5-ms-Schritte, Summe oben, „Back to auto“
  const nudgeIn = levels.getByTestId("nudge-2");
  await expect(nudgeIn).toHaveText("0 ms");
  await expect(levels.getByTestId("nudge-reset-2")).toHaveCount(0);
  await levels.getByRole("button", { name: /^Nudge .* later$/ }).nth(1).click();
  await expect(nudgeIn).toHaveText("+5 ms");
  await expect(levels.getByTestId("level-sum-2")).toContainText("GRID +5 ms");
  await levels.getByTestId("nudge-reset-2").click();
  await expect(nudgeIn).toHaveText("0 ms");
  await levels.getByRole("button", { name: /^Nudge .* earlier$/ }).nth(1).click();
  await levels.getByRole("button", { name: /^Nudge .* earlier$/ }).nth(1).click();
  await expect(nudgeIn).toHaveText("−10 ms");
  await expect(page.getByTestId("shape-busy")).toHaveCount(0, { timeout: 60000 });
  await page.getByRole("button", { name: "8", exact: true }).click();
  await expect(page.getByTestId("shape-stat-2")).toHaveText("8 bars");
  await expect(page.getByTestId("shape-chip")).toHaveText("EDITED BY YOU");
  await page.getByRole("button", { name: "Quick", exact: true }).click();
  await expect(page.getByRole("button", { name: "Quick", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Blend", exact: true }).click();
  await page.getByTestId("listen").click();
  await expect(page.getByTestId("listen")).toHaveText("Stop listening");
  await page.getByTestId("listen").click();
  await expect(page.getByTestId("save-state")).toHaveText("SAVED", { timeout: 15_000 });
  await shot(page, "mix-03-shape");
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByTestId("blend-1")).toContainText("8 BARS");
  await expect(page.getByTestId("blend-1")).toContainText("EDITED BY YOU");

  // AM-11 / AM-11a (PR 9): Neuladen auf dem First pass führt ohne erneutes Ablegen dorthin zurück, gleiches Rezept
  await expect(page).toHaveURL(/\?step=pass$/);
  await page.reload();
  await expect(page).toHaveURL(/\?step=pass$/, { timeout: 300_000 });
  await expect(page.getByTestId("first-pass")).toHaveAttribute("data-phase", "ready", { timeout: 300_000 });
  await expect(page.getByTestId("blend-1")).toContainText("8 BARS");
  await expect(page.getByTestId("blend-1")).toContainText("EDITED BY YOU");
  await expect(page.getByTestId("stat-2")).toHaveText("5EDITED");
  // Nudge ist im Rezept gespeichert
  await page.getByTestId("blend-1").click();
  await page.getByTestId("levels").getByRole("button", { name: /Level and tempo/ }).click();
  await expect(page.getByTestId("levels").getByTestId("nudge-2")).toHaveText("−10 ms");
  // AM-11a/c: Neuladen im Blend-Labor → wieder Blend 1, Tempo von Hand (122 an Track 1) bleibt
  await page.reload();
  await expect(page).toHaveURL(/step=shape&blend=1$/, { timeout: 300_000 });
  await page.getByTestId("levels").getByRole("button", { name: /Level and tempo/ }).click();
  await expect(page.getByTestId("levels").getByTestId("set-by-you-1")).toBeVisible();
  await expect(page.getByTestId("levels").getByTestId("nudge-2")).toHaveText("−10 ms");

  // 04 Press it (Boards SigPressDesk2, PressActions6): echter Fortschritt, MP3 sofort, Link, an Kofi senden
  await page.getByRole("button", { name: /All blends/ }).click();
  await page.getByRole("button", { name: /Press it/ }).click();
  await expect(page.getByTestId("press")).toBeVisible();
  await expect(page.getByTestId("press")).toHaveAttribute("data-stage", "done", { timeout: 300_000 });
  await expect(page.getByText("Fresh off the press.")).toBeVisible();
  await expect(page.getByText(/^Slow Sunday · \d+:\d\d · six tracks, five blends\.$/)).toBeVisible();
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("row-download").getByRole("button", { name: "MP3" }).click()]);
  expect(dl.suggestedFilename()).toBe("slow-sunday.mp3");
  const mp3 = await dl.path();
  expect((await import("node:fs")).statSync(mp3!).size).toBeGreaterThan(100_000);
  // AM-11b: Neuladen auf „Press it“ zeigt die gepresste MP3 sofort, ohne zweites Pressen
  await page.addInitScript(() => {
    const w = window as unknown as { stages?: string[] };
    w.stages = [];
    new MutationObserver(() => { const st = document.querySelector('[data-testid="press"]')?.getAttribute("data-stage"); if (st && w.stages!.at(-1) !== st) w.stages!.push(st); })
      .observe(document, { subtree: true, childList: true, attributes: true });
  });
  await page.reload();
  await expect(page).toHaveURL(/\?step=press$/, { timeout: 300_000 });
  await expect(page.getByTestId("press")).toHaveAttribute("data-stage", "done", { timeout: 300_000 });
  expect(await page.evaluate(() => (window as unknown as { stages: string[] }).stages)).not.toContain("blends");
  await expect(page.getByText("Fresh off the press.")).toBeVisible();
  await expect(page.getByTestId("row-send")).toContainText("After the link");
  // Handtest 14.12. (PressActions11): bis zum Senden zurück zu den Blends
  await expect(page.getByTestId("change-blend")).toBeVisible();
  await shot(page, "mix-04-pressed");
  await page.getByTestId("row-upload").getByRole("button", { name: /Start/ }).click();
  // Handtest 11.12.: vier Schritte in der Reihenfolge, das Feld kommt zuletzt (Board PressActions10)
  const upload = page.getByTestId("panel-upload");
  await expect(upload.getByRole("region")).toHaveText([/^1Where it goes/, /^2Upload the MP3/, /^3Add the tracklist.*6 tracks/, /^4Paste the link back/]);
  await expect(upload.getByRole("region", { name: /Step 4/ }).getByLabel(/private link/i)).toHaveAttribute("placeholder", "soundcloud.com/you/…/s-xxxx");
  await expect(upload).toContainText("On SoundCloud: Share → Copy link. Not the address bar, that one stays private.");
  await upload.getByRole("radio", { name: /Mixcloud/ }).click();
  await expect(upload.getByRole("link", { name: /Open Mixcloud upload/ })).toHaveAttribute("href", "https://www.mixcloud.com/upload/");
  await expect(upload).toContainText("On Mixcloud: Share → Copy link.");
  await upload.getByRole("radio", { name: /SoundCloud/ }).click();
  await shot(page, "mix-04-upload");
  const link = upload.getByLabel(/private link/i);
  await link.fill("https://youtube.com/watch?v=1");
  await link.press("Enter");
  await expect(page.getByText("That’s not a SoundCloud or Mixcloud link.")).toBeVisible();
  // PressActions11 Nr. 07: SoundCloud-Link ohne /s-… aus der Adressleiste
  await link.fill("https://soundcloud.com/lumareyes/slow-sunday-blocked");
  await link.press("Enter");
  await expect(upload).toContainText("That’s the address bar.");
  await expect(upload).toContainText("This one has no /s-… at the end.");
  await shot(page, "mix-04-address-bar");
  // Im Test fragt der Server SoundCloud nicht (OEMBED_FAKE): „blocked“ im Link spielt angeblich nicht (MixStates4 Nr. 09)
  await link.fill("https://soundcloud.com/lumareyes/slow-sunday-blocked/s-1");
  await link.press("Enter");
  await expect(page.getByTestId("panel-upload")).toContainText("SoundCloud blocked it.");
  await expect(page.getByTestId("panel-upload").getByRole("button", { name: /Try Mixcloud/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("row-upload")).toContainText("SoundCloud blocked the private upload");
  await expect(page.getByTestId("row-send")).toContainText("After the link");
  await page.getByTestId("row-upload").getByRole("button", { name: "Fix" }).click();
  await link.fill("soundcloud.com/lumareyes/slow-sunday/s-7Hq2Kx");
  await link.press("Enter");
  await expect(page.getByTestId("panel-send")).toBeVisible();
  await expect(page.getByTestId("panel-send")).toContainText("soundcloud.com/lumareyes/slow-sunday/s-7Hq2Kx");
  await page.getByLabel(/Note for/).fill("Blend 1 got short, tell me if you want it longer.");
  await shot(page, "mix-04-send");
  await page.getByTestId("panel-send").getByRole("button", { name: /^Send to/ }).click();
  await expect(page.getByTestId("panel-send")).toBeHidden();
  await expect(page.getByTestId("row-send")).toContainText("Sent today");
  await expect(page.getByTestId("row-send")).toContainText("Waiting");
  await expect(page.getByTestId("row-upload")).toContainText("SoundCloud · private link added");
  // Gesendet: kein „Change a blend“ mehr, der Link lässt sich aber tauschen (dann wird neu gesendet)
  await expect(page.getByTestId("change-blend")).toHaveCount(0);
  await page.getByTestId("row-upload").getByRole("button", { name: "Change" }).click();
  await expect(page.getByTestId("panel-upload")).toBeVisible();
  await page.keyboard.press("Escape");

  // PR 6: Kofi hört, wünscht eine Änderung bei Blend 3, Luma presst neu, Kofi gibt frei (Boards KofiApprove3 bis KofiLive2)
  const sentMail = await waitForMail(kofiMail, /^Luma pressed your chain into a mix$/);
  expect(sentMail.text).toContain(`/mix/${chain}/listen`);
  expect(sentMail.text).toContain("Blend 1 got short");
  await kofi.goto(`/mix/${chain}/listen`);
  await expect(kofi.getByRole("heading", { name: "Luma pressed your chain." })).toBeVisible();
  await expect(kofi.getByTestId("mix-list").filter({ visible: true })).toContainText("BLEND 3");
  await expect(kofi.getByTestId("mix-embed")).toHaveCount(0); // Player lädt erst nach dem Tippen
  await kofi.screenshot({ path: `test-results/abnahme/${info.project.name}-kofi-01-approve.png`, fullPage: true });
  await kofi.getByRole("button", { name: "Ask for a change" }).click();
  await expect(kofi.getByRole("heading", { name: "What should Luma change?" })).toBeVisible();
  await kofi.getByTestId("pick-blend-3").filter({ visible: true }).click();
  await kofi.getByRole("radio", { name: /Shorter/ }).click();
  await kofi.getByLabel(/^Note/).filter({ visible: true }).fill("Start it after the vocal.");
  await expect(kofi.getByText("Blend 3 · Shorter").filter({ visible: true }).first()).toBeVisible();
  await kofi.getByRole("button", { name: /^Send to Luma/ }).click();
  await expect(kofi.getByRole("heading", { name: "Sent to Luma." })).toBeVisible();
  await kofi.reload();
  await expect(kofi.getByRole("heading", { name: "Sent to Luma." })).toBeVisible();

  const changeMail = await waitForMail(luma.email, /^Kofi asked for one change$/);
  expect(changeMail.text).toContain(`/mix/${chain}?fix=3`);
  expect(changeMail.text).toContain("Start it after the vocal.");
  // PR 7: Home zeigt Luma den Wunsch oben in „Your turn“ (Board M1cHomeRounds4_Mix)
  await page.goto("/home");
  await expect(page.getByTestId("round-mix-turn").filter({ hasText: "Slow Sunday" })).toContainText("Blend 3 · Shorter");
  await expect(page.getByTestId("round-row").filter({ hasText: "Slow Sunday" })).toContainText("Kofi asked for a change");
  await page.goto(`/mix/${chain}?fix=3`);
  await expect(page.getByText("Kofi asked: Blend 3, shorter.")).toBeVisible();
  // Dateien kommen von diesem Laptop zurück (PR 9), kein erneutes Ablegen
  for (let p = 1; p <= 6; p++) await expect(page.getByTestId(`slot-${p}`)).toHaveAttribute("data-status", "ready", { timeout: 120_000 });
  await page.getByRole("button", { name: "Shape blend 3" }).click();
  await expect(page).toHaveURL(/step=shape&blend=3/, { timeout: 300_000 });
  await expect(page.getByText("Kofi asked: Blend 3, shorter.")).toBeVisible();
  await page.getByRole("button", { name: /All blends/ }).click();
  await page.getByRole("button", { name: /Press it/ }).click();
  await expect(page.getByTestId("press")).toHaveAttribute("data-stage", "done", { timeout: 300_000 });
  await page.getByTestId("row-upload").getByRole("button", { name: /Start/ }).click();
  await page.getByTestId("panel-upload").getByLabel(/private link/i).fill("https://soundcloud.com/lumareyes/slow-sunday-v2/s-AbC123");
  await page.getByTestId("panel-upload").getByLabel(/private link/i).press("Enter");
  await page.getByTestId("panel-send").getByRole("button", { name: /^Send to/ }).click();
  await expect(page.getByTestId("row-send")).toContainText("Sent today");

  const againMail = await waitForMail(kofiMail, /^Luma changed blend 3 in Slow Sunday$/);
  expect(againMail.text).toContain(`/mix/${chain}/listen`);
  await kofi.goto(`/mix/${chain}/listen`);
  await expect(kofi.getByRole("heading", { name: "Luma changed blend 3." })).toBeVisible();
  await expect(kofi.getByTestId("blend-row-3").filter({ visible: true }).first()).toContainText("CHANGED");
  await kofi.getByTestId("approve").filter({ visible: true }).dblclick(); // Doppelklick ergibt eine Freigabe
  await expect(kofi.getByRole("heading", { name: "It’s out. On both pages." })).toBeVisible();
  await kofi.screenshot({ path: `test-results/abnahme/${info.project.name}-kofi-05-live.png`, fullPage: true });
  await kofi.getByRole("button", { name: "Take it off my page" }).click();
  await expect(kofi.getByRole("button", { name: "Put it back" })).toBeVisible();

  await waitForMail(luma.email, /^Kofi approved Slow Sunday$/);
  // Genau eine Freigabe-Mail trotz Doppelklick
  expect((await (await import("./mailpit")).mailsTo(luma.email)).filter((m) => /approved/.test(m.Subject))).toHaveLength(1);

  // PR 7: Selection-Seite ausgeloggt mit Mix (Punkte-Raster); der Player lädt erst nach Play (AM-15/16)
  const anonCtx = await browser.newContext(ctx(info));
  const visitor = await anonCtx.newPage();
  await visitor.goto(`/s/${chain}`);
  const block = visitor.getByTestId("selection-mix");
  await expect(block).toContainText("as one mix.");
  await expect(block).toContainText("MIXED BY LUMA · APPROVED BY KOFI");
  await expect(visitor.getByTestId("mix-embed")).toHaveCount(0);
  await block.getByTestId("mix-play").filter({ visible: true }).click();
  await expect(visitor.getByTestId("mix-embed")).toHaveCount(1);
  await visitor.screenshot({ path: `test-results/abnahme/${info.project.name}-selection-mix.png`, fullPage: true });
  await anonCtx.close();

  // Kofi: Home zeigt „Mixed“, „Share the mix“ öffnet die Story der Platte (StoryMixRecord2, 1080 × 1920)
  await kofi.goto("/home");
  await expect(kofi.getByTestId("round-row").filter({ hasText: "Slow Sunday" })).toContainText("Mixed");
  await kofi.goto(`/mix/${chain}/listen`);
  await kofi.getByRole("link", { name: /Share the mix/ }).filter({ visible: true }).click();
  const dialog = kofi.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Share the mix." })).toBeVisible();
  const img = dialog.getByRole("img", { name: "Your mix story, the record" });
  await expect(img).toBeVisible();
  expect(await img.evaluate((el: HTMLImageElement) => [el.naturalWidth, el.naturalHeight])).toEqual([1080, 1920]);
  await expect(dialog.getByRole("tab")).toHaveCount(0);
  if (info.project.name === "desktop") {
    const download = kofi.waitForEvent("download");
    await dialog.getByRole("button", { name: "Save image only" }).click();
    expect((await download).suggestedFilename()).toBe("selectorz-mix.png");
  }

  expect(big).toEqual([]);
});

test("A2: Handy: Mix it on your laptop, Link per Mail an mich, Kofi am Handy mit Undo und „I'd rather mix it myself“", async ({ page, browser }, info) => {
  test.skip(info.project.name !== "mobile", "Handy-Einstieg");
  test.setTimeout(150_000);
  const { luma, kofi, chain } = await setup(page, browser, info);

  await page.goto(`/chain/${chain}`);
  await expect(page.getByText("Best on a laptop. We email you the link.")).toBeVisible();
  await page.getByRole("button", { name: /press it into a mix/i }).click();
  await expect(page.getByRole("heading", { name: "Mix it on your laptop." })).toBeVisible();
  await expect(page.getByText(luma.email)).toBeVisible();
  await shot(page, "mix-mobile");
  await page.getByRole("button", { name: "Email me the link" }).click();
  await expect(page.getByRole("button", { name: /sent\. check your inbox/i })).toBeVisible();
  const mail = await waitForMail(luma.email, /^Your mix link for Slow Sunday$/);
  expect(mail.html).toContain(`/mix/${chain}`);
  expect(mail.html).toContain("Turn off mix emails");

  await kofi.goto(`/mix/${chain}/ask`);
  await kofi.getByRole("button", { name: "I’ve sent them" }).click();
  await kofi.getByRole("button", { name: "Not sent yet? Undo" }).click();
  await expect(kofi.getByRole("button", { name: "I’ve sent them" })).toBeVisible();
  await kofi.reload();
  await expect(kofi.getByTestId("kofi-ask")).toHaveAttribute("data-sent", "0");
  await shot(kofi, "mix-kofi-ask");
  await kofi.getByRole("button", { name: "I’d rather mix it myself" }).click();
  await expect(kofi).toHaveURL(new RegExp(`/mix/${chain}$`));
  await expect(kofi.getByRole("heading", { name: "Mix it on your laptop." })).toBeVisible();
  // Luma ist jetzt die, die gefragt wird
  await page.goto(`/mix/${chain}`);
  await expect(page).toHaveURL(new RegExp(`/mix/${chain}/ask$`));
  await expect(page.getByRole("heading", { name: "Kofi wants to mix your selection." })).toBeVisible();
});

test("A3: Ja zurückziehen pausiert den Mix: Sperre bei beiden, eine Mail, nach beiden Ja wieder live (PR 8a)", async ({ page, browser }, info) => {
  test.skip(info.project.name !== "desktop", "Ablauf mit zwei Konten am Laptop; Handy-Ansichten über die Board-Vergleiche");
  test.setTimeout(180_000);
  const { luma, kofi, kofiId, chain } = await setup(page, browser, info, false);

  // Vor beiden Ja: Automix-Karte gesperrt
  await page.goto(`/chain/${chain}`);
  await expect(page.getByTestId("mix-needs-yes")).toContainText("Opens when you both say yes.");
  await expect(page.getByRole("button", { name: /press it into a mix/i })).toBeDisabled();
  await shot(page, "pause-01-needs-yes");
  for (const u of [luma.uid, kofiId]) await asUser(u, (q) => q("select public.set_chain_approval($1, true)", [chain]));
  await page.reload();
  await expect(page.getByTestId("mix-needs-yes")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /press it into a mix/i })).toBeEnabled();

  // Luma hat gepresst, gesendet, Kofi hat freigegeben: Mix ist öffentlich
  const m = await asUser(luma.uid, (q) => q("select public.start_mix($1, 'one') as id", [chain])).then((r) => r.rows[0].id as string);
  await asUser(luma.uid, (q) => q("select public.mark_pressed($1, 1872, '{0,310,632,948,1265,1580}')", [m]));
  await asUser(luma.uid, (q) => q("select public.send_mix($1, 'https://soundcloud.com/lumareyes/slow-sunday/s-7Hq2Kx', null)", [m]));
  await asUser(kofiId, (q) => q("select public.approve_mix($1)", [m]));
  const anonCtx = await browser.newContext(ctx(info));
  const visitor = await anonCtx.newPage();
  await visitor.goto(`/s/${chain}`);
  await expect(visitor.getByTestId("selection-mix")).toBeVisible();

  // Kofi nimmt das Ja zurück
  await kofi.goto(`/chain/${chain}`);
  await kofi.getByRole("button", { name: "Take back my yes" }).click();
  await expect(kofi.getByTestId("mix-needs-yes")).toBeVisible();

  // Luma bekommt genau eine Mail
  const mail = await waitForMail(luma.email, /^Kofi took Slow Sunday off for now$/);
  expect(mail.html).toContain(`/chain/${chain}`);
  expect(mail.html).toContain("Turn off mix emails");

  // Nichts mehr öffentlich
  await visitor.goto(`/s/${chain}`);
  await expect(visitor.getByTestId("selection-mix")).toHaveCount(0);

  // Kofi: Mix pausiert, Freigabe gesperrt
  await kofi.goto(`/mix/${chain}/listen`);
  await expect(kofi.getByRole("heading", { name: "This mix is paused." })).toBeVisible();
  await expect(kofi.getByText("You took back the yes for Slow Sunday.").filter({ visible: true }).first()).toBeVisible();
  await expect(kofi.getByTestId("approve").filter({ visible: true }).first()).toBeDisabled();
  await shot(kofi, "pause-02-kofi");

  // Luma: Home „Paused“ (die Press-Seite braucht geladene Audiodateien, ihr Hinweis ist im Board-Vergleich geprüft)
  await page.goto("/home");
  const row = page.getByTestId("round-row").filter({ hasText: "Slow Sunday" });
  await expect(row).toContainText("Paused");
  await expect(row).toContainText("Kofi took back the yes");
  await shot(page, "pause-04-home");

  // Beide wieder Ja: Mix sofort wieder öffentlich, ohne neue Freigabe
  await kofi.goto(`/chain/${chain}`);
  await kofi.getByRole("button", { name: /Approve and make a story/ }).click();
  await expect(kofi.getByRole("dialog")).toBeVisible();
  await visitor.goto(`/s/${chain}`);
  await expect(visitor.getByTestId("selection-mix")).toContainText("MIXED BY LUMA · APPROVED BY KOFI");
  await kofi.goto(`/mix/${chain}/listen`);
  await expect(kofi.getByRole("heading", { name: "This mix is paused." })).toHaveCount(0);
  await anonCtx.close();
  expect((await (await import("./mailpit")).mailsTo(luma.email)).filter((x) => /off for now/.test(x.Subject))).toHaveLength(1);
});

test("A4: Mix it together: einladen, Kofis Tracks kommen direkt an, Decks wechseln, Abbruch, Ready, live ohne zweite Freigabe (PR 8b)", async ({ page, browser }, info) => {
  test.skip(info.project.name !== "desktop", "Together nur am Laptop; das Handy zeigt „Join on your laptop“ (A5)");
  test.setTimeout(900_000);
  const { luma, kofi, kofiMail, chain } = await setup(page, browser, info);
  const lumas = [file("Halden - Ostkreuz Dub.wav", 122, 1), file("Low Ceiling (Original Mix).wav", 120, 3), file("warm concrete ext.wav", 123, 5)];
  const kofis = [file("GLASS_FLOOR_MASTER.wav", 124, 2), file("HARBOUR LIGHTS.wav", 124, 4), file("basement_v2_final.wav", 125, 6)];
  const big: string[] = [];
  for (const p of [page, kofi]) p.on("request", (r) => { const n = r.postDataBuffer()?.length ?? 0; if (n > 100_000) big.push(`${r.method()} ${r.url()} ${n}`); });

  // Luma wählt Together und lädt ein (Board MixLoad2 → MixTogetherInvite3)
  await page.goto(`/chain/${chain}`);
  await page.getByRole("button", { name: /press it into a mix/i }).click();
  await expect(page).toHaveURL(new RegExp(`/mix/${chain}$`));
  await page.getByRole("radio", { name: "Together" }).click();
  await page.getByTestId("invite-together").click();
  await expect(page.getByTestId("together-records")).toHaveAttribute("data-role", "host");
  await expect(page.getByRole("heading", { name: "Mix it together." })).toBeVisible();
  await expect(page.getByTestId("together-pills")).toContainText("NOT HERE YET");
  await expect(page.getByLabel(/your message to kofi/i)).toHaveValue(new RegExp(`/mix/${chain}$`));
  await page.getByTestId("files").setInputFiles(lumas);
  for (const p of [1, 3, 5]) await expect(page.getByTestId(`slot-${p}`)).toHaveAttribute("data-status", "ready", { timeout: 300_000 });
  await expect(page.getByTestId("build-waiting")).toContainText("WAITING FOR KOFI");
  await shot(page, "together-01-invite");

  // Kofi bekommt genau eine Einladung
  const invite = await waitForMail(kofiMail, /^Luma wants to mix Slow Sunday with you, live$/);
  expect(invite.html).toContain(`/mix/${chain}`);
  expect(invite.html).toContain("Turn off mix emails");

  // Kofi kommt dazu (Board MixTogetherJoin3), Luma sieht Kofi online
  await kofi.goto(`/mix/${chain}`);
  await expect(kofi.getByTestId("together-records")).toHaveAttribute("data-role", "guest");
  await expect(kofi.getByRole("heading", { name: /Luma is here\./ })).toBeVisible();
  await expect(kofi.getByTestId("together")).toHaveAttribute("data-conn", "open", { timeout: 30_000 });
  await expect(page.getByRole("heading", { name: /Kofi’s in\./ })).toBeVisible();
  await kofi.getByTestId("files").setInputFiles(kofis);
  await shot(kofi, "together-02-join");
  // Kofis Tracks kommen direkt in Lumas Browser (AM-21), ohne Upload
  for (const p of [2, 4, 6]) await expect(page.getByTestId(`slot-${p}`)).toHaveAttribute("data-status", "ready", { timeout: 300_000 });
  await shot(page, "together-03-arrived");

  // Luma baut den Mix und hat die Decks (Board Decks3), Kofi hört mit (Board Listen3)
  await page.getByTestId("build").click();
  await expect(page.getByTestId("together-decks")).toHaveAttribute("data-mine", "1", { timeout: 300_000 });
  await expect(kofi.getByTestId("together-decks")).toHaveAttribute("data-mine", "0", { timeout: 30_000 });
  await expect(kofi.getByRole("heading", { name: /Luma has/ })).toBeVisible();
  await expect(kofi.getByTestId("decks-controls").getByRole("button", { name: "Quick" })).toBeDisabled();

  // Jede Änderung sieht Kofi sofort (AM-22)
  // Testtracks sind kurz (24 s) und die Planung wählt die Längen selbst: ein Schnitt passt immer
  await page.getByTestId("decks-controls").getByRole("button", { name: "Cut", exact: true }).click();
  // Kofi sieht die Änderung sofort an der Blend-Karte (AM-22: unter 1 s); die Zeile im Verlauf kommt,
  // sobald Lumas Browser fertig gerechnet hat
  await expect(kofi.getByTestId("blend-chip-1")).toContainText("CUT", { timeout: 1_500 });
  await expect(page.getByTestId("decks-log")).toContainText("You set blend 1 to Cut", { timeout: 120_000 });
  await expect(kofi.getByTestId("decks-log")).toContainText("Luma set blend 1 to Cut", { timeout: 5_000 });
  await shot(page, "together-04-decks");
  await shot(kofi, "together-05-listen");

  // Take the decks: „Keep them“, dann ohne Antwort nach 10 s (AM-22)
  await kofi.getByTestId("take-decks").click();
  await expect(page.getByTestId("decks-ask")).toContainText("Kofi wants the decks.");
  await page.getByRole("button", { name: "Keep them" }).click();
  await expect(page.getByTestId("decks-ask")).toHaveCount(0);
  await expect(kofi.getByTestId("together-decks")).toHaveAttribute("data-mine", "0");
  await kofi.getByTestId("take-decks").click();
  await expect(page.getByTestId("decks-ask")).toBeVisible();
  await expect(kofi.getByTestId("together-decks")).toHaveAttribute("data-mine", "1", { timeout: 20_000 });
  await expect(page.getByTestId("together-decks")).toHaveAttribute("data-mine", "0", { timeout: 10_000 });

  // Kofi formt; Lumas Browser rechnet, Kofi speichert (nur wer die Decks hat)
  await kofi.getByTestId("blend-chip-2").click();
  await kofi.getByTestId("decks-controls").getByRole("button", { name: "Cut", exact: true }).click();
  await expect(page.getByTestId("blend-chip-2")).toContainText("CUT", { timeout: 10_000 });
  await expect(page.getByTestId("decks-log")).toContainText("Kofi set blend 2 to Cut", { timeout: 120_000 });
  await kofi.getByTestId("pass-decks").click();
  await expect(page.getByTestId("together-decks")).toHaveAttribute("data-mine", "1", { timeout: 10_000 });
  await expect(page.getByTestId("decks-log")).toContainText("Kofi passed the decks to you");

  // Abbruch: Kofi schließt den Tab (Board MixTogetherReconnect), kommt mit demselben Link zurück
  await kofi.close();
  await expect(page.getByTestId("together-reconnect")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("together-reconnect")).toContainText("Kofi dropped");
  await shot(page, "together-06-reconnect");
  const kofi2 = await kofi.context().newPage();
  for (const [n, p] of [["luma", page], ["kofi2", kofi2]] as const) p.on("console", (m) => { if (m.text().startsWith("[together]")) console.log(n, m.text()); });
  await page.evaluate(() => history.replaceState(null, "", location.pathname + "?debug=together"));
  await kofi2.goto(`/mix/${chain}?debug=together`);
  // PR 9 (AM-11h): Kofis eigene Dateien kommen von seinem Laptop zurück, kein erneutes Ablegen
  await expect(page.getByTestId("together-decks")).toBeVisible({ timeout: 300_000 });
  await expect(page.getByTestId("blend-chip-2")).toContainText("CUT");
  await expect(kofi2.getByTestId("together-decks")).toBeVisible({ timeout: 60_000 });

  // Beide sagen Ready (Board MixTogetherPress2), Lumas Laptop presst, Kofi wartet (Board PressKofi)
  await kofi2.getByTestId("ready").click();
  await expect(kofi2.getByTestId("together-ready")).toBeVisible();
  await expect(kofi2.getByTestId("press-waiting")).toContainText("WAITING FOR LUMA");
  await shot(kofi2, "together-07-ready");
  await page.getByTestId("ready").click();
  await expect(page.getByTestId("press")).toHaveAttribute("data-stage", "done", { timeout: 300_000 });
  await expect(kofi2.getByTestId("together-press-guest")).toBeVisible({ timeout: 30_000 });
  await shot(kofi2, "together-08-pressing");
  await expect(page.getByTestId("row-send")).toContainText("Put it on both pages");
  await page.getByTestId("row-upload").getByRole("button", { name: /Start/ }).click();
  const link = page.getByTestId("panel-upload").getByLabel(/private link/i);
  await link.fill("soundcloud.com/lumareyes/slow-sunday/s-7Hq2Kx");
  await link.press("Enter");
  await expect(page.getByTestId("panel-upload")).toBeHidden();
  await page.getByTestId("row-send").getByRole("button", { name: "Put it live" }).click();
  await expect(page.getByTestId("press-approved")).toContainText("You both said ready.");
  await shot(page, "together-09-live");

  // Ohne zweite Freigabe live: Kofi bekommt die Live-Mail und landet auf seiner Seite (AM-23)
  // Genau ein Live-Ereignis für Kofi, und es geht raus
  const liveEv = async () => (await db.query("select n.kind, n.status, n.attempts, a.notify_mix, a.notify_email, m.state from public.notification_events n join public.accounts a on a.id = n.recipient_id join public.mixes m on m.id = n.mix_id where n.chain_id = $1 and n.kind = 'mix_live'", [chain])).rows;
  await expect.poll(async () => JSON.stringify(await liveEv()), { timeout: 30_000 }).toContain('"status":"sent"');
  const liveMail = await waitForMail(kofiMail, /^Slow Sunday is live on both pages$/);
  expect(liveMail.html).toContain("LUMA ADDED THE LINK");
  await expect(kofi2).toHaveURL(new RegExp(`/mix/${chain}/listen$`), { timeout: 15_000 });
  const anon = await (await browser.newContext(ctx(info))).newPage();
  await anon.goto(`/s/${chain}`);
  await expect(anon.getByTestId("selection-mix")).toBeVisible();
  expect((await (await import("./mailpit")).mailsTo(kofiMail)).filter((x) => /wants to mix/.test(x.Subject))).toHaveLength(1);
  // Keine Audiodatei ging an einen Server (nur direkt von Browser zu Browser)
  expect(big).toEqual([]);
  void luma;
});

test("A5: Together am Handy: Kofi sieht „Join on your laptop“ und mailt sich den Link (Board MixTogetherJoinMobil)", async ({ page, browser }, info) => {
  test.skip(info.project.name !== "mobile", "Handy-Ansicht");
  test.setTimeout(120_000);
  const { luma, kofi, kofiMail, chain } = await setup(page, browser, info);
  await asUser(luma.uid, (q) => q("select public.start_mix($1, 'together')", [chain]));
  await kofi.goto(`/mix/${chain}`);
  await expect(kofi.getByTestId("together-mobile")).toBeVisible();
  await expect(kofi.getByRole("heading", { name: "Join on your laptop." })).toBeVisible();
  await expect(kofi.getByText("Glass Floor, Harbour Lights, Basement Weather. MP3, WAV or AIFF.")).toBeVisible();
  await shot(kofi, "together-mobile");
  await kofi.getByRole("button", { name: "Email me the link" }).click();
  await expect(kofi.getByRole("button", { name: /Sent\. Check your inbox/ })).toBeVisible();
  const m = await waitForMail(kofiMail, /^Your mix link for Slow Sunday$/);
  expect(m.html).toContain(`/mix/${chain}`);
  // Together-Text (Board MailMixLinkTogether), nicht der vom Einzelmodus
  expect(m.html).toContain("MIXING LIVE WITH LUMA");
  expect(m.text).toContain("Join on my laptop");
  // Kofi war nur am Handy: Luma sieht auf Home weiter „not here yet“ (Board HomeRoundsMixLuma3_Together)
  await page.goto("/home");
  await expect(page.getByTestId("round-row").filter({ hasText: "Slow Sunday" })).toContainText("not here yet");
});

test("A6: Dateien bleiben auf diesem Laptop: „Forget them“, danach fragt der Browser vor dem Neuladen und Build führt an die alte Stelle (PR 9)", async ({ page, browser }, info) => {
  test.skip(info.project.name !== "desktop", "Mixen nur am Laptop");
  test.setTimeout(600_000);
  const { chain } = await setup(page, browser, info);
  const big: string[] = [];
  page.on("request", (r) => { const n = r.postDataBuffer()?.length ?? 0; if (n > 100_000) big.push(`${r.method()} ${r.url()} ${n}`); });
  const six = [
    file("Halden - Ostkreuz Dub.wav", 122, 1), file("GLASS_FLOOR_MASTER.wav", 124, 2), file("Low Ceiling (Original Mix).wav", 120, 3),
    file("HARBOUR LIGHTS.wav", 124, 4), file("warm concrete ext.wav", 123, 5), file("basement_v2_final.wav", 125, 6),
  ];
  const ready = async () => { for (let p = 1; p <= 6; p++) await expect(page.getByTestId(`slot-${p}`)).toHaveAttribute("data-status", "ready", { timeout: 300_000 }); };

  // Mix entsteht über „Press it into a mix“ auf der Kettenseite
  await page.goto(`/chain/${chain}`);
  await page.getByRole("button", { name: /press it into a mix/i }).click();
  await expect(page).toHaveURL(new RegExp(`/mix/${chain}$`));
  await page.getByTestId("files").setInputFiles(six);
  await ready();
  // Board MixLoad7: „Saved on this laptop · Forget them“
  await expect(page.getByTestId("kept")).toContainText("SAVED ON THIS LAPTOP");
  await shot(page, "mix-01-kept");
  await page.getByTestId("kept").getByRole("button", { name: "Forget them" }).click();
  await expect(page.getByTestId("kept")).toHaveCount(0);

  await page.getByRole("button", { name: "Build the mix" }).click();
  await expect(page.getByTestId("first-pass")).toHaveAttribute("data-phase", "ready", { timeout: 300_000 });
  await page.getByTestId("blend-3").click();
  await expect(page).toHaveURL(/step=shape&blend=3$/);

  // AM-11d/f: nichts mehr abgelegt → der Browser fragt vor dem Neuladen, danach Hinweis wie bisher
  const dialogs: string[] = [];
  page.on("dialog", (d) => { dialogs.push(d.type()); void d.accept(); });
  await page.reload();
  expect(dialogs).toContain("beforeunload");
  await expect(page.getByText("Your files only live in this tab. Drop them in again, your blends are saved.")).toBeVisible({ timeout: 60_000 });
  await expect(page).toHaveURL(/\?fix=3$/);
  // Nach erneutem Ablegen führt Build zurück zu Blend 3, nicht zum First pass
  await page.getByTestId("files").setInputFiles(six);
  await ready();
  await page.getByRole("button", { name: "Build the mix" }).click();
  await expect(page).toHaveURL(/step=shape&blend=3$/, { timeout: 300_000 });
  // AM-03: kein Audio verlässt den Browser
  expect(big).toEqual([]);
});
