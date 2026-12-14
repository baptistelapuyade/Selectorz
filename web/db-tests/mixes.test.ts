import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { admin, as, expectError, newUser, pool, track } from "./db";

// Automix: Datenmodell und Rechte (Plan „Automix Alpha“ v0.1, AM-13 bis AM-24).
afterAll(() => pool.end());

async function publishedProfile(user: string, name: string) {
  const h = `dj${randomUUID().replace(/-/g, "").slice(0, 10)}`;
  await as(user, (q) =>
    q("select public.create_and_publish_profile($1, $2, '{House}', '{}', 'Berlin', 'day', $3, $4)", [
      h, name, `${user}/avatar.png`,
      JSON.stringify({ kind: "mix", title: "My sound", content: { mixes: [{ ...track(9), provider: "soundcloud" }] } }),
    ]),
  );
  return h;
}

async function fullChain(a: string, b: string) {
  const t1 = track(1);
  const { rows } = await as(a, (q) => q("select * from public.start_chain('Slow Sunday', $1, $2, $3, '', $4)", [t1.url, t1.title, t1.artist, randomUUID()]));
  const { chain_id, invite_token } = rows[0];
  const t2 = track(2);
  await as(b, (q) => q("select public.join_chain($1, $2, $3, $4, '', $5)", [invite_token, t2.url, t2.title, t2.artist, randomUUID()]));
  for (let pos = 3; pos <= 6; pos++) {
    const t = track(pos);
    await as(pos % 2 ? a : b, (q) => q("select * from public.add_track($1, $2, $3, $4, $5, '', $6)", [chain_id, pos, t.url, t.title, t.artist, randomUUID()]));
  }
  return chain_id as string;
}
const approveSel = (u: string, c: string) => as(u, (q) => q("select public.set_chain_approval($1, true)", [c]));

async function setup(public_ = true) {
  const a = await newUser("Luma");
  const b = await newUser("Kofi");
  const ha = await publishedProfile(a, "Luma Reyes");
  const hb = await publishedProfile(b, "Kofi Mensah");
  const c = await fullChain(a, b);
  if (public_) { await approveSel(a, c); await approveSel(b, c); }
  return { a, b, c, ha, hb };
}

const rpc = (u: string | null, sql: string, params: unknown[]) => as(u, (q) => q(sql, params)).then((r) => r.rows[0]);
const start = (u: string, c: string, mode = "one") => rpc(u, "select public.start_mix($1, $2::public.mix_mode) as id", [c, mode]).then((r) => r.id as string);
const view = (u: string, c: string) => rpc(u, "select public.mix_view($1) as v", [c]).then((r) => r.v);
const save = (u: string, m: string, recipe: object, v: number) => rpc(u, "select public.save_recipe($1, $2, $3) as v", [m, JSON.stringify(recipe), v]).then((r) => r.v as number);
const press = (u: string, m: string) => rpc(u, "select public.mark_pressed($1, 1872, '{0,310,632,948,1265,1580}')", [m]);
const SC = "https://soundcloud.com/lumareyes/slow-sunday/s-7Hq2Kx";
const send = (u: string, m: string, link = SC, note: string | null = "Blend 3 into 4 got long.") => rpc(u, "select public.send_mix($1, $2, $3) as s", [m, link, note]).then((r) => r.s as string);
const pub = (c: string) => rpc(null, "select public.selection_mix($1) as v", [c]).then((r) => r.v);
const onProfile = (h: string) => rpc(null, "select public.profile_mixes($1) as v", [h]).then((r) => r.v as { id: string }[]);
const events = (m: string) => admin((q) => q("select kind, recipient_id, status from public.notification_events where mix_id = $1 order by created_at", [m])).then((r) => r.rows);
type Ev = { kind: string; to: string; mix: { id: string; link: string; note: string; change: { blend: number } | null } | null };
const claim = (m: string) => admin((q) => q("select public.claim_notifications(10000) as e")).then((r) => (r.rows[0].e as Ev[]).filter((e) => e.mix?.id === m));

describe("Automix: Mix anlegen und laden", () => {
  it("X1: nur für fertige Selections und nur für Beteiligte; zweiter Start gibt denselben Mix", async () => {
    const { a, b, c } = await setup(false);
    // Noch nicht fertig: nur zwei Tracks
    const t1 = track(1), t2 = track(2);
    const { rows } = await as(a, (q) => q("select * from public.start_chain('Half', $1, $2, $3, '', $4)", [t1.url, t1.title, t1.artist, randomUUID()]));
    await as(b, (q) => q("select public.join_chain($1, $2, $3, $4, '', $5)", [rows[0].invite_token, t2.url, t2.title, t2.artist, randomUUID()]));
    await expectError(start(a, rows[0].chain_id), /not_ready/);
    // Fertig, aber noch nicht von beiden freigegeben: noch kein Mix (Weg 1, 10.12.)
    const outsider = await newUser("Mara");
    await expectError(start(outsider, c), /not_allowed/);
    await expectError(start(a, c), /not_public/);
    await approveSel(a, c);
    await expectError(start(b, c), /not_public/);
    await approveSel(b, c);
    const m = await start(a, c);
    expect(await start(a, c)).toBe(m);
    expect(await start(b, c)).toBe(m);
    const v = await view(a, c);
    expect(v).toMatchObject({ id: m, mode: "one", state: "draft", i_mix: true, recipe_version: 0, paused: false });
    await press(a, m); await send(a, m); await rpc(b, "select public.approve_mix($1)", [m]);
    expect(await pub(c)).toMatchObject({ id: m });
    expect((await view(b, c)).i_mix).toBe(false);
    expect(await view(outsider, c)).toBeNull();
    // Direkt in die Tabelle: Außenstehende sehen nichts, niemand schreibt
    expect((await as(outsider, (q) => q("select id from public.mixes where id = $1", [m]))).rows).toHaveLength(0);
    await expectError(as(a, (q) => q("update public.mixes set state = 'approved' where id = $1", [m])), /permission denied/);
  });

  it("X2: Ask Kofi, „I've sent them“ mit Undo, Rollen tauschen nur solange nichts gepresst ist", async () => {
    const { a, b, c } = await setup();
    const m = await start(a, c);
    await expectError(rpc(b, "select public.ask_tracks($1)", [m]), /not_allowed/);
    await rpc(a, "select public.ask_tracks($1)", [m]);
    expect((await view(b, c)).tracks_asked).toBe(true);
    await expectError(rpc(a, "select public.mark_tracks_sent($1, true)", [m]), /not_allowed/);
    await rpc(b, "select public.mark_tracks_sent($1, true)", [m]);
    expect((await view(a, c)).tracks_sent).toBe(true);
    await rpc(b, "select public.mark_tracks_sent($1, false)", [m]);
    expect((await view(a, c)).tracks_sent).toBe(false);
    await rpc(b, "select public.swap_mixer($1)", [m]);
    expect((await view(b, c)).i_mix).toBe(true);
    await save(b, m, { blends: [] }, (await view(b, c)).recipe_version);
    await press(b, m);
    await expectError(rpc(a, "select public.swap_mixer($1)", [m]), /locked/);
  });
});

describe("Automix: Erinnerung an Kofis Tracks (Board „Fehler und Grenzfälle“ 03)", () => {
  it("X13: frühestens nach drei Tagen, genau einmal, nur solange Kofi nichts geschickt hat; Mail mit seinen Tracks", async () => {
    const { a, b, c } = await setup();
    const m = await start(a, c);
    await expectError(rpc(a, "select public.remind_tracks($1)", [m]), /too_early/);
    await rpc(a, "select public.ask_tracks($1)", [m]);
    await expectError(rpc(a, "select public.remind_tracks($1)", [m]), /too_early/);
    await admin((q) => q("update public.mixes set tracks_asked_at = now() - interval '4 days' where id = $1", [m]));
    expect((await view(a, c)).tracks_remind_ok).toBe(true);
    await expectError(rpc(b, "select public.remind_tracks($1)", [m]), /not_allowed/);
    await rpc(a, "select public.remind_tracks($1)", [m]);
    expect((await view(a, c)).tracks_remind_ok).toBe(false);
    await expectError(rpc(a, "select public.remind_tracks($1)", [m]), /already_reminded/);
    expect((await view(a, c)).tracks_reminded).toBe(true);
    const ev = await claim(m);
    expect(ev).toHaveLength(1);
    expect(ev[0]).toMatchObject({ kind: "mix_tracks_reminder", to: `${b}@example.com` });
    expect((ev[0].mix as unknown as { tracks: { position: number }[] }).tracks.map((t) => t.position)).toEqual([2, 4, 6]);
  });

  it("X14: Erinnerung entfällt, wenn Kofi inzwischen „I've sent them“ getippt hat", async () => {
    const { a, b, c } = await setup();
    const m = await start(a, c);
    await rpc(a, "select public.ask_tracks($1)", [m]);
    await admin((q) => q("update public.mixes set tracks_asked_at = now() - interval '4 days' where id = $1", [m]));
    await rpc(a, "select public.remind_tracks($1)", [m]);
    await rpc(b, "select public.mark_tracks_sent($1, true)", [m]);
    expect(await claim(m)).toHaveLength(0);
    await expectError(rpc(a, "select public.remind_tracks($1)", [m]), /too_early|already_reminded/);
  });
});

describe("Automix: Rezept", () => {
  it("X3: nur wer mixt speichert; veraltete Version wird abgelehnt; zu groß wird abgelehnt", async () => {
    const { a, b, c } = await setup();
    const m = await start(a, c);
    await expectError(save(b, m, { x: 1 }, 0), /not_allowed/);
    expect(await save(a, m, { blends: [{ len: 32 }] }, 0)).toBe(1);
    await expectError(save(a, m, { blends: [{ len: 16 }] }, 0), /stale/);
    expect((await view(b, c)).recipe).toEqual({ blends: [{ len: 32 }] });
    await expectError(save(a, m, { big: "x".repeat(70_000) }, 1), /too_big|recipe_check/);
    await expectError(save(a, m, [] as unknown as object, 1), /bad_recipe/);
  });

  it("X15: ein echtes Rezept für sechs Tracks passt unter 64 KB und kommt unverändert zurück (AM-11)", async () => {
    const { plan } = await import("../../mix-engine/src/engine/plan/plan");
    const tracks = [122, 124, 113, 124, 123, 125].map((bpm, i) => {
      const period = 60 / bpm;
      return { id: String(i + 1), title: `Track ${i + 1} with a rather long title (Extended Mix)`, bpm, duration: 1 + 192 * 4 * period,
        grid: { t0: 1, period, beatsPerBar: 4 as const, barCount: 192, residualMs: 3, inlierShare: 0.98, downbeatConfidence: 0.9, phaseShiftMs: 0, phaseAmbiguity: 0 },
        phraseBars: 8, phraseOffset: 0, introEndBar: 32, outroStartBar: 160, loudness: -10 };
    });
    const recipe = plan(tracks);
    const { a, c } = await setup();
    const m = await start(a, c);
    expect(await save(a, m, recipe, 0)).toBe(1);
    expect((await view(a, c)).recipe).toEqual(JSON.parse(JSON.stringify(recipe)));
  });
});

describe("Automix: Pressen, privater Link, Freigabe", () => {
  it("X4: Senden erst nach dem Pressen und nur mit SoundCloud- oder Mixcloud-Link; genau eine Mail pro Senden", async () => {
    const { a, b, c } = await setup();
    const m = await start(a, c);
    await expectError(send(a, m), /not_pressed/);
    await expectError(rpc(a, "select public.mark_pressed($1, 1872, '{0,1}')", [m]), /bad_press/);
    await press(a, m);
    for (const bad of ["https://example.com/mix", "http://soundcloud.com/a/b", "https://soundcloud.com/only", "javascript:alert(1)"]) {
      await expectError(send(a, m, bad), /bad_link/);
    }
    await expectError(send(b, m), /not_allowed/);
    expect(await send(a, m)).toBe("sent");
    const v = await view(b, c);
    expect(v).toMatchObject({ state: "sent", link: SC, note: "Blend 3 into 4 got long.", length_s: 1872, cues: [0, 310, 632, 948, 1265, 1580] });
    // Ein neuer Link (z. B. nach „link doesn't play“) ersetzt den alten und geht wieder an Kofi
    const mc = "https://www.mixcloud.com/lumareyes/slow-sunday/";
    expect(await send(a, m, mc, null)).toBe("sent");
    expect((await view(b, c)).link).toBe(mc);
    const ev = (await events(m)).filter((e) => e.kind === "mix_sent");
    expect(ev).toHaveLength(2);
    expect(ev.every((e) => e.recipient_id === b)).toBe(true);
    await expectError(save(a, m, { x: 1 }, (await view(a, c)).recipe_version), /locked/);
  });

  it("X16: „Send to Kofi“ aus zwei Tabs gleichzeitig: genau ein Versand, eine Mail (PR 5, Kriterium 5)", async () => {
    const { a, c } = await setup();
    const m = await start(a, c);
    await press(a, m);
    const r = await Promise.all([send(a, m), send(a, m)]);
    expect(r).toEqual(["sent", "sent"]);
    expect((await events(m)).filter((e) => e.kind === "mix_sent")).toHaveLength(1);
    expect((await view(a, c)).sent_at).toBeTruthy();
  });

  it("X5: vor Kofis Ja nirgends öffentlich; danach auf Selection-Seite und beiden Profilen (AM-15, AM-16)", async () => {
    const { a, b, c, ha, hb } = await setup();
    const m = await start(a, c);
    await press(a, m);
    expect(await pub(c)).toBeNull();
    await send(a, m);
    expect(await pub(c)).toBeNull();
    expect(await onProfile(ha)).toEqual([]);
    expect(await onProfile(hb)).toEqual([]);
    await expectError(rpc(a, "select public.approve_mix($1)", [m]), /not_allowed/);
    await rpc(b, "select public.approve_mix($1)", [m]);
    expect(await pub(c)).toMatchObject({ id: m, link: SC, length_s: 1872 });
    const la = await onProfile(ha);
    expect(la.map((x) => x.id)).toEqual([m]);
    expect(la[0]).toMatchObject({ title: "Slow Sunday", other: { name: "Kofi Mensah" } });
    expect((await onProfile(hb)).map((x) => x.id)).toEqual([m]);
    const ev = await events(m);
    expect(ev.find((e) => e.kind === "mix_approved")).toMatchObject({ recipient_id: a });
    // Nach der Freigabe nichts mehr zu ändern
    await expectError(rpc(b, "select public.approve_mix($1)", [m]), /not_sent/);
    await expectError(press(a, m), /locked/);
  });

  it("X6: Änderungswunsch bei Blend 3; neu pressen löscht den alten Link; wieder senden zeigt „Blend 3 changed“", async () => {
    const { a, b, c } = await setup();
    const m = await start(a, c);
    await press(a, m); await send(a, m);
    await expectError(rpc(b, "select public.request_mix_change($1, 6, null, null)", [m]), /bad_blend/);
    await expectError(rpc(b, "select public.request_mix_change($1, 3, 'faster', null)", [m]), /bad_kind/);
    await rpc(b, "select public.request_mix_change($1, 3, 'shorter', 'Start it after the vocal.')", [m]);
    let v = await view(a, c);
    expect(v).toMatchObject({ state: "change_requested", changed_blends: [3], last_change: { blend: 3, kind: "shorter", note: "Start it after the vocal." } });
    const ev = await claim(m);
    expect(ev.map((e) => e.kind)).toContain("mix_change");
    expect(ev.find((e) => e.kind === "mix_change")?.mix?.change).toMatchObject({ blend: 3 });
    expect(await pub(c)).toBeNull();
    await save(a, m, { blends: [{}, {}, { len: 16 }] }, v.recipe_version);
    await press(a, m);
    v = await view(a, c);
    expect(v).toMatchObject({ state: "pressed", link: null, pressed_count: 2 });
    await send(a, m, "https://soundcloud.com/lumareyes/slow-sunday-v2/s-AbC123");
    expect((await view(b, c)).changed_blends).toEqual([3]);
    await rpc(b, "select public.approve_mix($1)", [m]);
    expect((await view(b, c)).changed_blends).toEqual([]);
  });

  it("X7: „Take it off my page“ nimmt den Mix nur von Kofis Profil; „Tell Luma“ geht als Mail an Luma", async () => {
    const { a, b, c, ha, hb } = await setup();
    const m = await start(a, c);
    await press(a, m); await send(a, m);
    await rpc(b, "select public.report_mix_link($1)", [m]);
    expect((await events(m)).find((e) => e.kind === "mix_link_broken")).toMatchObject({ recipient_id: a });
    await rpc(b, "select public.approve_mix($1)", [m]);
    await rpc(b, "select public.hide_mix($1, true)", [m]);
    expect(await onProfile(hb)).toEqual([]);
    expect((await onProfile(ha)).map((x) => x.id)).toEqual([m]);
    expect(await pub(c)).not.toBeNull();
    await rpc(b, "select public.hide_mix($1, false)", [m]);
    expect((await onProfile(hb)).map((x) => x.id)).toEqual([m]);
  });
});

describe("Automix: Kofis Seite (PR 6)", () => {
  it("X17: Blend-Zeiten werden beim Pressen gespeichert und kommen in mix_view und der Mail zurück; ungültige abgelehnt", async () => {
    const { a, b, c } = await setup();
    const m = await start(a, c);
    await expectError(rpc(a, "select public.mark_pressed($1, 1872, '{0,310,632,948,1265,1580}', '{300,2000}')", [m]), /bad_press/);
    await rpc(a, "select public.mark_pressed($1, 1872, '{0,310,632,948,1265,1580}', '{298,620,935,1250,1566}')", [m]);
    expect(await view(b, c)).toMatchObject({ state: "pressed", blends: [298, 620, 935, 1250, 1566], cues: [0, 310, 632, 948, 1265, 1580] });
    await send(a, m);
    const e = (await claim(m)).find((x) => x.kind === "mix_sent") as unknown as { mix: { blends: number[]; cues: number[] } };
    expect(e.mix).toMatchObject({ blends: [298, 620, 935, 1250, 1566], cues: [0, 310, 632, 948, 1265, 1580] });
  });

  it("X18: Doppelklick auf „Approve the mix“ aus zwei Tabs: eine Freigabe, genau eine Mail an Luma", async () => {
    const { a, b, c } = await setup();
    const m = await start(a, c);
    await press(a, m); await send(a, m);
    const r = await Promise.allSettled([rpc(b, "select public.approve_mix($1)", [m]), rpc(b, "select public.approve_mix($1)", [m])]);
    expect(r.filter((x) => x.status === "fulfilled").length).toBeGreaterThanOrEqual(1);
    expect((await events(m)).filter((e) => e.kind === "mix_approved")).toHaveLength(1);
    expect((await view(b, c)).state).toBe("approved");
  });
});

describe("Automix: Mix auf Selection-Seite und Home (PR 7)", () => {
  const mixOf = async (u: string, c: string) =>
    ((await as(u, (q) => q("select public.my_rounds() as r"))).rows[0].r as { id: string; mix: Record<string, unknown> | null }[]).find((r) => r.id === c)?.mix ?? null;

  it("X19: Die Selection-Seite zeigt den Mix ausgeloggt erst nach Kofis Ja, mit Blend-Zeiten und wer gemixt hat (AM-15, AM-16)", async () => {
    const { a, b, c } = await setup();
    const m = await start(a, c);
    await rpc(a, "select public.mark_pressed($1, 1872, '{0,310,632,948,1265,1580}', '{298,620,935,1250,1566}')", [m]);
    expect(await pub(c)).toBeNull();
    await send(a, m);
    expect(await pub(c)).toBeNull();
    await rpc(b, "select public.request_mix_change($1, 3, 'shorter', 'Start it after the vocal.')", [m]);
    expect(await pub(c)).toBeNull();
    await rpc(a, "select public.mark_pressed($1, 1860, '{0,310,632,948,1265,1580}', '{298,620,920,1240,1556}')", [m]);
    await send(a, m, SC, null);
    await rpc(b, "select public.approve_mix($1)", [m]);
    expect(await pub(c)).toMatchObject({ id: m, link: SC, length_s: 1860, blends: [298, 620, 920, 1240, 1556], mixer_role: "A" });
  });

  it("X20: my_rounds zeigt beiden den Stand des Mixes: Mixing, gesendet, Änderungswunsch mit Blend, freigegeben, von der Seite genommen", async () => {
    const { a, b, c } = await setup();
    expect(await mixOf(a, c)).toBeNull();
    const m = await start(a, c);
    expect(await mixOf(a, c)).toMatchObject({ state: "draft", i_mix: true });
    expect(await mixOf(b, c)).toMatchObject({ state: "draft", i_mix: false });
    await press(a, m); await send(a, m);
    expect(await mixOf(b, c)).toMatchObject({ state: "sent", i_mix: false, change: null });
    expect((await mixOf(a, c))?.sent_at).toBeTruthy();
    await rpc(b, "select public.request_mix_change($1, 3, 'shorter', 'Start it after the vocal.')", [m]);
    expect(await mixOf(a, c)).toMatchObject({ state: "change_requested", i_mix: true, change: { blend: 3, kind: "shorter", note: "Start it after the vocal." } });
    await press(a, m); await send(a, m, SC, null);
    await rpc(b, "select public.approve_mix($1)", [m]);
    await rpc(b, "select public.hide_mix($1, true)", [m]);
    expect(await mixOf(b, c)).toMatchObject({ state: "approved", hidden: true });
    expect(await mixOf(a, c)).toMatchObject({ state: "approved", hidden: false });
  });
});

describe("Automix: Together, back to back (AM-20 bis AM-24)", () => {
  it("X8: nur wer die Decks hat speichert; Frage, Hand over, Keep them, Pass the decks", async () => {
    const { a, b, c } = await setup();
    const m = await start(a, c, "together");
    expect((await events(m)).find((e) => e.kind === "mix_together")).toMatchObject({ recipient_id: b });
    expect((await view(a, c)).decks_mine).toBe(true);
    await expectError(save(b, m, { x: 1 }, 0), /not_your_decks/);
    expect(await save(a, m, { x: 1 }, 0)).toBe(1);

    expect((await rpc(b, "select public.take_decks($1) as ok", [m])).ok).toBe(false);
    expect((await view(a, c)).decks_asked_by_other).toBe(true);
    await expectError(rpc(b, "select public.answer_decks($1, true)", [m]), /not_your_decks/);
    await rpc(a, "select public.answer_decks($1, false)", [m]);
    expect((await view(a, c))).toMatchObject({ decks_mine: true, decks_asked_by_other: false });

    await rpc(b, "select public.take_decks($1)", [m]);
    await rpc(a, "select public.answer_decks($1, true)", [m]);
    expect((await view(b, c)).decks_mine).toBe(true);
    await expectError(save(a, m, { x: 2 }, 1), /not_your_decks/);
    expect(await save(b, m, { x: 2 }, 1)).toBe(2);
    await rpc(b, "select public.pass_decks($1)", [m]);
    expect((await view(a, c)).decks_mine).toBe(true);
  });

  it("X9: ohne Antwort wechseln die Decks nach 10 s; zwei gleichzeitige Fragen ergeben genau einen Halter", async () => {
    const { a, b, c } = await setup();
    const m = await start(a, c, "together");
    await rpc(b, "select public.take_decks($1)", [m]);
    expect((await rpc(b, "select public.take_decks($1) as ok", [m])).ok).toBe(false);
    await admin((q) => q("update public.mixes set decks_ask_at = now() - interval '11 seconds' where id = $1", [m]));
    expect((await rpc(b, "select public.take_decks($1) as ok", [m])).ok).toBe(true);
    expect((await view(b, c)).decks_mine).toBe(true);

    // Gleichzeitig: Luma fragt zurück, Kofi gibt ab. Danach hat genau eine Person die Decks.
    await Promise.allSettled([rpc(a, "select public.take_decks($1)", [m]), rpc(b, "select public.pass_decks($1)", [m])]);
    const [va, vb] = [await view(a, c), await view(b, c)];
    expect(Number(va.decks_mine) + Number(vb.decks_mine)).toBe(1);
  });

  it("X10: Pressen erst, wenn beide Ready sind; jede Änderung nimmt Ready zurück; mit Link direkt live, ohne zweite Freigabe", async () => {
    const { a, b, c, ha, hb } = await setup();
    const m = await start(a, c, "together");
    await rpc(a, "select public.set_mix_ready($1, true)", [m]);
    await expectError(press(a, m), /not_ready/);
    expect((await rpc(b, "select public.set_mix_ready($1, true) as n", [m])).n).toBe(2);
    await save(a, m, { x: 1 }, 0);
    expect((await view(a, c)).ready_count).toBe(0);
    await rpc(a, "select public.set_mix_ready($1, true)", [m]);
    await rpc(b, "select public.set_mix_ready($1, true)", [m]);
    await expectError(press(b, m), /not_allowed/);
    await press(a, m);
    expect(await pub(c)).toBeNull();
    expect(await send(a, m)).toBe("approved");
    expect(await pub(c)).toMatchObject({ link: SC });
    expect((await onProfile(ha)).length).toBe(1);
    expect((await onProfile(hb)).length).toBe(1);
    expect((await events(m)).find((e) => e.kind === "mix_live")).toMatchObject({ recipient_id: b });
    await expectError(rpc(b, "select public.approve_mix($1)", [m]), /not_sent/);
  });
});

describe("Automix: Mails", () => {
  it("X11: Erinnerung genau einmal nach drei Tagen; Mail-Inhalt mit Link und Notiz; abschaltbar mit „Turn off mix emails“", async () => {
    const { a, b, c } = await setup();
    const m = await start(a, c);
    await press(a, m); await send(a, m);
    let ev = await claim(m);
    expect(ev).toHaveLength(1);
    expect(ev[0]).toMatchObject({ kind: "mix_sent", to: `${b}@example.com`, mix: { link: SC, note: "Blend 3 into 4 got long." } });
    await admin((q) => q("update public.mixes set sent_at = now() - interval '4 days' where id = $1", [m]));
    await admin((q) => q("select public.queue_mix_reminders()"));
    await admin((q) => q("select public.queue_mix_reminders()"));
    expect((await events(m)).filter((e) => e.kind === "mix_reminder")).toHaveLength(1);
    await as(b, (q) => q("update public.accounts set notify_mix = false where id = $1", [b]));
    ev = await claim(m);
    expect(ev).toHaveLength(0);
    expect((await events(m)).find((e) => e.kind === "mix_reminder")?.status).toBe("skipped");
    await expectError(as(a, (q) => q("select public.queue_mix_reminders()")), /permission denied/);
  });

  it("X12: veraltete Mail wird übersprungen (Freigabe-Mail, obwohl Kofi schon eine Änderung wünscht)", async () => {
    const { a, b, c } = await setup();
    const m = await start(a, c);
    await press(a, m); await send(a, m);
    await rpc(b, "select public.request_mix_change($1, 2, null, null)", [m]);
    const ev = await claim(m);
    expect(ev.map((e) => e.kind)).toEqual(["mix_change"]);
    expect((await events(m)).find((e) => e.kind === "mix_sent")?.status).toBe("skipped");
  });
});

describe("Automix: Ja zur Selection zurückziehen pausiert den Mix (PR 8a)", () => {
  const withdraw = (u: string, c: string) => as(u, (q) => q("select public.set_chain_approval($1, false)", [c]));

  it("X21: pausiert sperrt Senden, Freigeben, Änderungswunsch und „Tell“; Formen und Pressen gehen weiter", async () => {
    const { a, b, c } = await setup();
    const m = await start(a, c);
    await withdraw(b, c);
    expect(await view(a, c)).toMatchObject({ paused: true, paused_by_me: false });
    expect(await view(b, c)).toMatchObject({ paused: true, paused_by_me: true });
    // Ein bestehender Mix lässt sich weiter öffnen, formen und pressen
    expect(await start(a, c)).toBe(m);
    await save(a, m, { blends: [] }, (await view(a, c)).recipe_version);
    await press(a, m);
    await expectError(send(a, m), /paused/);
    await approveSel(b, c);
    await send(a, m);
    await withdraw(a, c);
    await expectError(rpc(b, "select public.approve_mix($1)", [m]), /paused/);
    await expectError(rpc(b, "select public.request_mix_change($1, 2, null, null)", [m]), /paused/);
    await expectError(rpc(b, "select public.report_mix_link($1)", [m]), /paused/);
    await approveSel(a, c);
    await rpc(b, "select public.approve_mix($1)", [m]);
    expect((await view(b, c)).state).toBe("approved");
  });

  it("X22: keine Erinnerung, solange pausiert; die schon wartende Senden-Mail wird übersprungen", async () => {
    const { a, b, c } = await setup();
    const m = await start(a, c);
    await press(a, m); await send(a, m);
    await withdraw(b, c);
    await admin((q) => q("update public.mixes set sent_at = now() - interval '4 days' where id = $1", [m]));
    await admin((q) => q("select public.queue_mix_reminders()"));
    expect((await events(m)).filter((e) => e.kind === "mix_reminder")).toHaveLength(0);
    const ev = await claim(m);
    expect(ev.map((e) => e.kind)).toEqual(["mix_paused"]);
    expect((await events(m)).find((e) => e.kind === "mix_sent")?.status).toBe("skipped");
    // Wieder beide Ja: Erinnerung kommt wieder in Frage
    await approveSel(b, c);
    await admin((q) => q("select public.queue_mix_reminders()"));
    expect((await events(m)).filter((e) => e.kind === "mix_reminder")).toHaveLength(1);
  });

  it("X23: genau eine Mail pro Zurückziehen an die andere Person; ohne Mix keine Mail", async () => {
    const { a, b, c } = await setup();
    // Ohne Mix: Zurückziehen schickt nichts
    await withdraw(b, c); await approveSel(b, c);
    const m = await start(a, c);
    await withdraw(b, c);
    await withdraw(b, c); // zweimal Nein ändert nichts
    let ev = await claim(m);
    expect(ev).toHaveLength(1);
    expect(ev[0]).toMatchObject({ kind: "mix_paused", to: `${a}@example.com` });
    // Wer selbst zurückzieht, bekommt keine Mail; ein zweites Zurückziehen später gibt eine zweite
    await approveSel(b, c);
    await withdraw(a, c);
    ev = await claim(m);
    expect(ev.map((e) => [e.kind, e.to])).toEqual([["mix_paused", `${b}@example.com`]]);
    // Veraltet: ist die Selection beim Versand schon wieder öffentlich, entfällt die Mail
    await approveSel(a, c);
    await withdraw(b, c);
    await approveSel(b, c);
    expect(await claim(m)).toHaveLength(0);
    expect((await events(m)).filter((e) => e.kind === "mix_paused").at(-1)?.status).toBe("skipped");
  });

  it("X24: ein freigegebener Mix verschwindet in der Pause von allen Seiten und kommt nach beiden Ja ohne neue Freigabe zurück", async () => {
    const { a, b, c, ha, hb } = await setup();
    const m = await start(a, c);
    await press(a, m); await send(a, m); await rpc(b, "select public.approve_mix($1)", [m]);
    expect(await pub(c)).toMatchObject({ id: m });
    await withdraw(a, c);
    expect(await pub(c)).toBeNull();
    expect(await onProfile(ha)).toEqual([]);
    expect(await onProfile(hb)).toEqual([]);
    expect((await view(b, c)).state).toBe("approved");
    await approveSel(a, c);
    expect(await pub(c)).toMatchObject({ id: m });
    expect((await onProfile(ha)).map((x) => x.id)).toEqual([m]);
    expect((await onProfile(hb)).map((x) => x.id)).toEqual([m]);
    expect((await events(m)).filter((e) => e.kind === "mix_approved")).toHaveLength(1);
  });
});

describe("Automix: Together, Verbindung und Einladung (PR 8b)", () => {
  const mixOf = (u: string, c: string) => rpc(u, "select public.my_rounds() as r", []).then((r) => (r.r as { id: string; mix: Record<string, unknown> | null }[]).find((x) => x.id === c)?.mix ?? null);
  const topicOk = (u: string, topic: string) => rpc(u, "select private.mix_topic_ok($1) as ok", [topic]).then((r) => r.ok as boolean);

  it("X25: den Realtime-Kanal eines Together-Mixes dürfen nur die zwei Beteiligten öffnen", async () => {
    const { a, b, c } = await setup();
    const m = await start(a, c);
    // Noch „One of you mixes“: kein Kanal
    expect(await topicOk(a, `mix:${m}`)).toBe(false);
    await start(a, c, "together");
    expect(await topicOk(a, `mix:${m}`)).toBe(true);
    expect(await topicOk(b, `mix:${m}`)).toBe(true);
    const outsider = await newUser("Mara");
    expect(await topicOk(outsider, `mix:${m}`)).toBe(false);
    expect(await topicOk(a, `mix:${randomUUID()}`)).toBe(false);
    expect(await topicOk(a, "mix:not-a-uuid")).toBe(false);
    expect(await topicOk(a, `chain:${c}`)).toBe(false);
    // Die Regeln hängen an realtime.messages (lesen und schreiben, nur Broadcast und Presence)
    const pol = await admin((q) => q("select policyname, cmd from pg_policies where schemaname = 'realtime' and tablename = 'messages' and policyname like 'mix_topic_%' order by 1"));
    expect(pol.rows).toEqual([{ policyname: "mix_topic_read", cmd: "SELECT" }, { policyname: "mix_topic_write", cmd: "INSERT" }]);
  });

  it("X26: Einladung genau einmal an die andere Person, mit Link in die Session; Home zeigt Modus und Einladungszeit", async () => {
    const { a, b, c } = await setup();
    const m = await start(a, c, "together");
    await start(a, c, "together");
    expect((await events(m)).filter((e) => e.kind === "mix_together")).toEqual([expect.objectContaining({ recipient_id: b })]);
    const ev = await claim(m);
    expect(ev.map((e) => [e.kind, e.to])).toEqual([["mix_together", `${b}@example.com`]]);
    expect(await mixOf(a, c)).toMatchObject({ mode: "together", i_mix: true });
    expect((await mixOf(a, c))?.invited_at).toBeTruthy();
    expect(await mixOf(b, c)).toMatchObject({ mode: "together", i_mix: false });
    // Zurück zu „One of you mixes“ und wieder Together: keine zweite Einladung (gleicher Schlüssel)
    await start(a, c, "one");
    await start(a, c, "together");
    expect((await events(m)).filter((e) => e.kind === "mix_together")).toHaveLength(1);
  });

  it("X27: „not here yet“: erst wenn die eingeladene Person die Session öffnet, sieht der Einladende other_here; der Einladende selbst zählt nicht", async () => {
    const { a, b, c } = await setup();
    const m = await start(a, c, "together");
    expect(await mixOf(a, c)).toMatchObject({ other_here: false });
    await rpc(a, "select public.mark_together_seen($1)", [m]);
    expect(await mixOf(a, c)).toMatchObject({ other_here: false });
    await rpc(b, "select public.mark_together_seen($1)", [m]);
    expect(await mixOf(a, c)).toMatchObject({ other_here: true });
    // Fremde dürfen nichts setzen
    const { a: x } = await setup();
    await expectError(rpc(x, "select public.mark_together_seen($1)", [m]), /not_allowed/);
  });
});
