import { describe, expect, it } from "vitest";
import { mixMail } from "./mix-mail";

const d = { chain: { id: "c1", title: "Slow Sunday" }, other: "Kofi Mensah", me: "Luma Reyes" };

describe("Mix-Mails (Boards „Mail · Mix-Link an mich“, „Mail · Erinnerung an Kofis Tracks“)", () => {
  it("Link an mich: Betreff, ein Button auf die Mix-Seite, abschaltbar", () => {
    const m = mixMail("mix_link", d, "https://x.art");
    expect(m.subject).toBe("Your mix link for Slow Sunday");
    expect(m.html).toContain("Open this on<br>your laptop.");
    expect(m.html).toContain('href="https://x.art/mix/c1"');
    expect(m.html).toContain("Turn off mix emails");
    expect(m.html.match(/border-radius:999px/g)).toHaveLength(1);
    expect(m.text).toContain("Open on my laptop: https://x.art/mix/c1");
    expect(m.headers["List-Unsubscribe"]).toBe("<https://x.art/settings>");
  });
  it("Link an mich bei Together: eigener Text, Knopf „Join on my laptop“ (Board MailMixLinkTogether)", () => {
    const m = mixMail("mix_link", { ...d, me: "Kofi Mensah", other: "Luma Reyes", together: true }, "https://x.art");
    expect(m.subject).toBe("Your mix link for Slow Sunday");
    expect(m.html).toContain("MIXING LIVE WITH LUMA");
    expect(m.text).toContain("Drop in your three, they go straight to Luma’s laptop. Nothing gets uploaded.");
    expect(m.text).toContain("Join on my laptop: https://x.art/mix/c1");
    expect(m.text).not.toContain("sends");
  });
  it("Erinnerung: nennt die Tracks, Button auf die Anfrage, keine Adressen im Inhalt", () => {
    const m = mixMail("mix_tracks_reminder", { ...d, other: "Luma Reyes", me: "Kofi", tracks: [{ title: "Glass Floor" }, { title: "Harbour Lights" }, { title: "After <Hours> Choir" }] }, "https://x.art");
    expect(m.subject).toBe("Luma is still waiting for your tracks");
    expect(m.html).toContain("Luma needs<br>your three.");
    expect(m.html).toContain("After &lt;Hours&gt; Choir");
    expect(m.html).toContain('href="https://x.art/mix/c1/ask"');
    expect(m.text).not.toMatch(/@/);
  });
});

describe("Mix-Mails Schritt 6 (Boards MailMixPressed, MailMixReminder, MailMixApproved, MailMixChange, MailMixLinkBroken)", () => {
  const all = ["Ostkreuz Dub", "Glass Floor", "Slow Motor", "Harbour Lights", "Low Ceiling", "After Hours Choir"].map((t, i) => ({ position: i + 1, title: t, artist: "X" }));
  const mix = { length_s: 1872, note: "Blend 3 into 4 got long, tell me if you want it tighter.", link: "https://soundcloud.com/luma/slow-sunday/s-7Hq2Kx", blends: [302, 620, 930, 1247, 1562], changed_blends: [], sent_count: 1, all };
  const toKofi = { chain: { id: "c1", title: "Slow Sunday" }, other: "Luma Reyes", me: "Kofi Mensah", mix };
  const toLuma = { chain: { id: "c1", title: "Slow Sunday" }, other: "Kofi Mensah", me: "Luma Reyes", mix };
  it("Pressed: an Kofi, mit Notiz und Länge, Button auf seine Seite", () => {
    const m = mixMail("mix_sent", toKofi, "https://x.art");
    expect(m.subject).toBe("Luma pressed your chain into a mix");
    expect(m.html).toContain("Luma made a mix<br>of your chain.");
    expect(m.html).toContain("31:12");
    expect(m.html).toContain("Six tracks, five blends");
    expect(m.html).toContain("“Blend 3 into 4 got long, tell me if you want it tighter.”");
    expect(m.html).toContain('href="https://x.art/mix/c1/listen"');
    expect(m.html).toContain("Turn off mix emails");
  });
  it("Pressed nach Änderung: „Luma changed blend 3“", () => {
    const m = mixMail("mix_sent", { ...toKofi, mix: { ...mix, changed_blends: [3], sent_count: 2 } }, "https://x.art");
    expect(m.subject).toBe("Luma changed blend 3 in Slow Sunday");
    expect(m.html).toContain("BLEND 3 CHANGED");
  });
  it("Erinnerung an Kofi: genau einmal, Text vom Board", () => {
    const m = mixMail("mix_reminder", toKofi, "https://x.art");
    expect(m.subject).toBe("Luma’s mix is waiting for you");
    expect(m.html).toContain("This is the only reminder for this mix.");
  });
  it("Approved: an Luma, Button auf die Selection-Seite", () => {
    const m = mixMail("mix_approved", toLuma, "https://x.art");
    expect(m.subject).toBe("Kofi approved Slow Sunday");
    expect(m.html).toContain("Kofi said yes.<br>It’s out.");
    expect(m.html).toContain('href="https://x.art/s/c1"');
  });
  it("Änderung: Blend, Art, Tracks und Zeit, Button öffnet Automix bei Blend 3", () => {
    const m = mixMail("mix_change", { ...toLuma, mix: { ...mix, change: { blend: 3, kind: "shorter", note: "Yes, tighter. Start it after the vocal." } } }, "https://x.art");
    expect(m.subject).toBe("Kofi asked for one change");
    expect(m.html).toContain("Almost.<br>Blend 3, shorter.");
    expect(m.html).toContain("Blend 3 · Shorter");
    expect(m.html).toContain("Slow Motor into Harbour Lights · 15:30");
    expect(m.html).toContain("“Yes, tighter. Start it after the vocal.”");
    expect(m.html).toContain('href="https://x.art/mix/c1?fix=3"');
    expect(m.text).toContain("Fix blend 3: https://x.art/mix/c1?fix=3");
  });
  it("Link spielt nicht: an Luma, Button zum neuen Link", () => {
    const m = mixMail("mix_link_broken", toLuma, "https://x.art");
    expect(m.subject).toBe("Kofi says the link doesn’t play");
    expect(m.html).toContain("soundcloud.com/luma/slow-sunday/s-7Hq2Kx");
    expect(m.html).toContain('href="https://x.art/mix/c1?then=press"');
  });

  it("Pausiert: an die andere Person, neutral, Button zur Selection (PO 10.12.)", () => {
    const m = mixMail("mix_paused", toLuma, "https://x.art");
    expect(m.subject).toBe("Kofi took Slow Sunday off for now");
    expect(m.html).toContain("KOFI TOOK BACK THE YES");
    expect(m.html).toContain("Slow Sunday is off both pages");
    expect(m.text).toContain("an approved mix goes live right away");
    expect(m.html).toContain('href="https://x.art/chain/c1"');
  });

  it("Together: Einladung an Kofi, Link in die Session, ohne Länge (Board MailMixTogether)", () => {
    const m = mixMail("mix_together", { chain: { id: "c1", title: "Slow Sunday" }, other: "Luma Reyes", me: "Kofi Mensah" }, "https://x.art");
    expect(m.subject).toBe("Luma wants to mix Slow Sunday with you, live");
    expect(m.html).toContain("LUMA IS IN THE SESSION");
    expect(m.html).toContain("SLOW SUNDAY · SELECTION");
    expect(m.html).toContain("6 TRACKS");
    expect(m.html).toContain('href="https://x.art/mix/c1"');
    expect(m.text).toContain("Nothing is uploaded or saved.");
    expect(m.html).toContain("Turn off mix emails");
  });

  it("Together: live ohne zweite Freigabe (Board MailMixLive)", () => {
    const m = mixMail("mix_live", { chain: { id: "c1", title: "Slow Sunday" }, other: "Luma Reyes", me: "Kofi Mensah", mix: { length_s: 1872 } }, "https://x.art");
    expect(m.subject).toBe("Slow Sunday is live on both pages");
    expect(m.html).toContain("LUMA ADDED THE LINK");
    expect(m.html).toContain("31:12");
    expect(m.text).toContain("no second approval");
    expect(m.html).toContain("Share the mix");
  });
});
