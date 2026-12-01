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
  it("Erinnerung: nennt die Tracks, Button auf die Anfrage, keine Adressen im Inhalt", () => {
    const m = mixMail("mix_tracks_reminder", { ...d, other: "Luma Reyes", me: "Kofi", tracks: [{ title: "Glass Floor" }, { title: "Harbour Lights" }, { title: "After <Hours> Choir" }] }, "https://x.art");
    expect(m.subject).toBe("Luma is still waiting for your tracks");
    expect(m.html).toContain("Luma needs<br>your three.");
    expect(m.html).toContain("After &lt;Hours&gt; Choir");
    expect(m.html).toContain('href="https://x.art/mix/c1/ask"');
    expect(m.text).not.toMatch(/@/);
  });
});
