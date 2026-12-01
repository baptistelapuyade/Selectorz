-- Automix in der App (Plan „Automix Alpha“ v0.1, freigegeben 27.11.2026; Together als Back to back, 1.12.2026).
-- Selectorz speichert kein Audio: nur das Rezept des Mixes, den privaten Link (SoundCloud/Mixcloud) und die Freigaben.
-- Ein Mix pro fertiger, öffentlicher Selection. Schreiben nur über SECURITY-DEFINER-Funktionen.

create type public.mix_mode as enum ('one', 'together');
create type public.mix_state as enum ('draft', 'pressed', 'sent', 'change_requested', 'approved');

create table public.mixes (
  id uuid primary key default gen_random_uuid(),
  chain_id uuid not null unique references public.chains (id) on delete cascade,
  mixer_id uuid not null references public.accounts (id) on delete cascade,
  mode public.mix_mode not null default 'one',
  state public.mix_state not null default 'draft',
  recipe jsonb not null default '{}'::jsonb check (pg_column_size(recipe) <= 65536),
  recipe_version int not null default 0,
  length_s int check (length_s between 1 and 14400),
  cues int[] check (cardinality(cues) <= 6),
  link text check (char_length(link) <= 300),
  note text check (char_length(note) <= 500),
  pressed_count int not null default 0,
  sent_count int not null default 0,
  changed_blends int[] not null default '{}',
  tracks_asked_at timestamptz,
  tracks_sent_at timestamptz,
  decks_holder uuid references public.accounts (id) on delete set null,
  decks_ask uuid references public.accounts (id) on delete set null,
  decks_ask_at timestamptz,
  ready uuid[] not null default '{}',
  hidden_for uuid[] not null default '{}',
  sent_at timestamptz,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index mixes_mixer_idx on public.mixes (mixer_id);
create index mixes_sent_idx on public.mixes (sent_at) where state = 'sent';

create table public.mix_changes (
  id uuid primary key default gen_random_uuid(),
  mix_id uuid not null references public.mixes (id) on delete cascade,
  author_id uuid references public.accounts (id) on delete set null,
  blend int not null check (blend between 1 and 5),
  kind text check (kind in ('shorter', 'longer', 'later', 'earlier')),
  note text check (char_length(note) <= 500),
  created_at timestamptz not null default now()
);
create index mix_changes_mix_idx on public.mix_changes (mix_id, created_at desc);

alter table public.mixes enable row level security;
alter table public.mix_changes enable row level security;
create policy mixes_read on public.mixes for select to authenticated using ((select private.is_participant(chain_id)));
create policy mix_changes_read on public.mix_changes for select to authenticated
  using (exists (select 1 from public.mixes m where m.id = mix_id and (select private.is_participant(m.chain_id))));
-- Keine Schreib-Policies und keine Schreibrechte: nur über die Funktionen unten.
revoke insert, update, delete, truncate on public.mixes, public.mix_changes from anon, authenticated;

-- Mails zum Mix lassen sich getrennt abschalten („Turn off mix emails“)
alter table public.accounts add column notify_mix boolean not null default true;
grant update (notify_mix) on public.accounts to authenticated;

alter table public.notification_events add column mix_id uuid references public.mixes (id) on delete cascade;
create index notification_events_mix_idx on public.notification_events (mix_id);

-- ---------------------------------------------------------------------------
-- Hilfen
-- ---------------------------------------------------------------------------
create function private.mix_notify(kind text, recipient uuid, m uuid, dedupe text) returns void
language sql security definer set search_path = '' as $$
  insert into public.notification_events (kind, recipient_id, chain_id, mix_id, dedupe_key)
  select kind, recipient, x.chain_id, m, dedupe from public.mixes x where x.id = m
  on conflict (dedupe_key) do nothing;
$$;

create function private.mix_partner(m public.mixes) returns uuid
language sql stable security definer set search_path = '' as $$
  select p.account_id from public.chain_participants p where p.chain_id = m.chain_id and p.account_id <> m.mixer_id;
$$;

-- Zeile sperren und Rechte prüfen. Gibt die Zeile zurück; Fehler mit festen Codes für die Oberfläche.
create function private.mix_lock(p_mix uuid) returns public.mixes
language plpgsql security definer set search_path = '' as $$
declare m public.mixes; me uuid := (select auth.uid());
begin
  if me is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  select * into m from public.mixes where id = p_mix for update;
  if not found or not exists (select 1 from public.chain_participants where chain_id = m.chain_id and account_id = me) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return m;
end $$;

-- Nur private Links der zwei Plattformen, die einen Mix abspielen (Plan 1.2/1.3)
create function private.valid_mix_link(u text) returns boolean
language sql immutable set search_path = '' as $$
  select u ~ '^https://((www|m)\.)?soundcloud\.com/[A-Za-z0-9_-]+/[A-Za-z0-9_-]+(/s-[A-Za-z0-9]+)?/?(\?[^\s]*)?$'
      or u ~ '^https://on\.soundcloud\.com/[A-Za-z0-9]+/?$'
      or u ~ '^https://(www\.)?mixcloud\.com/[A-Za-z0-9_-]+/[A-Za-z0-9_-]+/?(\?[^\s]*)?$';
$$;

revoke all on function private.mix_notify(text, uuid, uuid, text), private.mix_partner(public.mixes),
  private.mix_lock(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Ansicht für Beteiligte
-- ---------------------------------------------------------------------------
create function public.mix_view(p_chain uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', m.id, 'chain_id', m.chain_id, 'mode', m.mode, 'state', m.state,
    'mixer', private.person_json(m.mixer_id, (select role from public.chain_participants where chain_id = m.chain_id and account_id = m.mixer_id)),
    'i_mix', m.mixer_id = (select auth.uid()),
    'recipe', m.recipe, 'recipe_version', m.recipe_version, 'length_s', m.length_s, 'cues', to_jsonb(m.cues),
    'link', m.link, 'note', m.note, 'pressed_count', m.pressed_count, 'changed_blends', to_jsonb(m.changed_blends),
    'tracks_asked', m.tracks_asked_at is not null, 'tracks_sent', m.tracks_sent_at is not null,
    'decks_mine', m.decks_holder = (select auth.uid()),
    'decks_holder', m.decks_holder is not null and m.decks_holder <> (select auth.uid()),
    'decks_asked_by_me', m.decks_ask = (select auth.uid()),
    'decks_asked_by_other', m.decks_ask is not null and m.decks_ask <> (select auth.uid()),
    'decks_ask_at', m.decks_ask_at,
    'ready_me', (select auth.uid()) = any (m.ready), 'ready_count', cardinality(m.ready),
    'hidden_for_me', (select auth.uid()) = any (m.hidden_for),
    'last_change', (select jsonb_build_object('blend', c.blend, 'kind', c.kind, 'note', c.note, 'created_at', c.created_at)
                    from public.mix_changes c where c.mix_id = m.id order by c.created_at desc limit 1),
    'sent_at', m.sent_at, 'approved_at', m.approved_at, 'updated_at', m.updated_at
  )
  from public.mixes m
  where m.chain_id = p_chain and private.is_participant(m.chain_id);
$$;

-- ---------------------------------------------------------------------------
-- 01 Laden
-- ---------------------------------------------------------------------------
-- Startet den Mix (oder gibt den bestehenden zurück). Nur fertige Selections mit beiden Freigaben.
create function public.start_mix(p_chain uuid, p_mode public.mix_mode default 'one') returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); m public.mixes; other uuid;
begin
  if me is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  if not exists (select 1 from public.chain_participants where chain_id = p_chain and account_id = me) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if not private.chain_is_public(p_chain) then raise exception 'not_ready' using errcode = '22023'; end if;
  select account_id into other from public.chain_participants where chain_id = p_chain and account_id <> me;
  if private.blocked_between(me, other) then raise exception 'not_allowed' using errcode = '42501'; end if;

  insert into public.mixes (chain_id, mixer_id, mode, decks_holder)
  values (p_chain, me, p_mode, case when p_mode = 'together' then me end)
  on conflict (chain_id) do nothing
  returning * into m;

  if not found then
    select * into m from public.mixes where chain_id = p_chain for update;
    -- Modus wechseln nur, solange noch nichts gepresst ist
    if m.mode <> p_mode and m.state = 'draft' then
      update public.mixes set mode = p_mode, mixer_id = me, ready = '{}',
        decks_holder = case when p_mode = 'together' then me end, decks_ask = null, decks_ask_at = null, updated_at = now()
        where id = m.id returning * into m;
    end if;
  end if;

  if m.mode = 'together' and m.mixer_id = me then
    perform private.mix_notify('mix_together', other, m.id, 'mix_together:' || m.id);
  end if;
  return m.id;
end $$;

-- „Ask Kofi for his tracks“: die Nachricht schickt Luma selbst; hier nur der Status
create function public.ask_tracks(p_mix uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.mixes := private.mix_lock(p_mix);
begin
  if m.mixer_id <> (select auth.uid()) or m.mode <> 'one' then raise exception 'not_allowed' using errcode = '42501'; end if;
  update public.mixes set tracks_asked_at = coalesce(tracks_asked_at, now()), updated_at = now() where id = p_mix;
end $$;

-- Kofi: „I've sent them“ (und „Undo“)
create function public.mark_tracks_sent(p_mix uuid, p_sent boolean default true) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.mixes := private.mix_lock(p_mix);
begin
  if m.mixer_id = (select auth.uid()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  update public.mixes set tracks_sent_at = case when p_sent then coalesce(tracks_sent_at, now()) end, updated_at = now() where id = p_mix;
end $$;

-- Kofi: „I'd rather mix it myself“ (Rollen tauschen, solange nichts gepresst ist)
create function public.swap_mixer(p_mix uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.mixes := private.mix_lock(p_mix); me uuid := (select auth.uid());
begin
  if m.mixer_id = me or m.mode <> 'one' then raise exception 'not_allowed' using errcode = '42501'; end if;
  if m.state <> 'draft' then raise exception 'locked' using errcode = '22023'; end if;
  update public.mixes set mixer_id = me, recipe = '{}'::jsonb, recipe_version = recipe_version + 1,
    tracks_asked_at = null, tracks_sent_at = null, updated_at = now() where id = p_mix;
end $$;

-- ---------------------------------------------------------------------------
-- 02/03 Rezept speichern (Erster Durchlauf, Blend-Labor)
-- ---------------------------------------------------------------------------
-- Optimistisch: p_version muss die zuletzt gelesene sein, sonst 'stale'. Together: nur wer die Decks hat.
create function public.save_recipe(p_mix uuid, p_recipe jsonb, p_version int) returns int
language plpgsql security definer set search_path = '' as $$
declare m public.mixes := private.mix_lock(p_mix); me uuid := (select auth.uid());
begin
  if m.mode = 'one' and m.mixer_id <> me then raise exception 'not_allowed' using errcode = '42501'; end if;
  if m.mode = 'together' and m.decks_holder is distinct from me then raise exception 'not_your_decks' using errcode = '42501'; end if;
  if m.state in ('sent', 'approved') then raise exception 'locked' using errcode = '22023'; end if;
  if jsonb_typeof(p_recipe) <> 'object' then raise exception 'bad_recipe' using errcode = '22023'; end if;
  if pg_column_size(p_recipe) > 65536 then raise exception 'too_big' using errcode = '22023'; end if;
  if p_version <> m.recipe_version then raise exception 'stale' using errcode = '40001'; end if;
  update public.mixes set recipe = p_recipe, recipe_version = recipe_version + 1, ready = '{}', updated_at = now()
    where id = p_mix;
  return m.recipe_version + 1;
end $$;

-- ---------------------------------------------------------------------------
-- Together: Decks und Ready (Back to back)
-- ---------------------------------------------------------------------------
-- Nach den Decks fragen. Ist die Frage älter als 10 s und unbeantwortet, wechseln die Decks beim nächsten Aufruf.
create function public.take_decks(p_mix uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare m public.mixes := private.mix_lock(p_mix); me uuid := (select auth.uid());
begin
  if m.mode <> 'together' then raise exception 'not_allowed' using errcode = '42501'; end if;
  if m.decks_holder = me then return true; end if;
  if m.decks_holder is null
     or (m.decks_ask = me and m.decks_ask_at < now() - interval '10 seconds') then
    update public.mixes set decks_holder = me, decks_ask = null, decks_ask_at = null, updated_at = now() where id = p_mix;
    return true;
  end if;
  if m.decks_ask is distinct from me then
    update public.mixes set decks_ask = me, decks_ask_at = now(), updated_at = now() where id = p_mix;
  end if;
  return false;
end $$;

-- Wer die Decks hat: „Hand over“ (true) oder „Keep them“ (false)
create function public.answer_decks(p_mix uuid, p_hand_over boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.mixes := private.mix_lock(p_mix);
begin
  if m.mode <> 'together' or m.decks_holder is distinct from (select auth.uid()) then raise exception 'not_your_decks' using errcode = '42501'; end if;
  if m.decks_ask is null then return; end if;
  update public.mixes set decks_holder = case when p_hand_over then m.decks_ask else decks_holder end,
    decks_ask = null, decks_ask_at = null, updated_at = now() where id = p_mix;
end $$;

-- „Pass the decks“ ohne Frage
create function public.pass_decks(p_mix uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.mixes := private.mix_lock(p_mix); me uuid := (select auth.uid());
begin
  if m.mode <> 'together' or m.decks_holder is distinct from me then raise exception 'not_your_decks' using errcode = '42501'; end if;
  update public.mixes set decks_holder = (select account_id from public.chain_participants where chain_id = m.chain_id and account_id <> me),
    decks_ask = null, decks_ask_at = null, updated_at = now() where id = p_mix;
end $$;

-- „Ready to press“ (und zurück). Jede Rezeptänderung nimmt beide Ready zurück.
create function public.set_mix_ready(p_mix uuid, p_ready boolean default true) returns int
language plpgsql security definer set search_path = '' as $$
declare m public.mixes := private.mix_lock(p_mix); me uuid := (select auth.uid()); n int;
begin
  if m.mode <> 'together' then raise exception 'not_allowed' using errcode = '42501'; end if;
  update public.mixes
    set ready = case when p_ready then (select array_agg(distinct x) from unnest(array_append(ready, me)) x) else array_remove(ready, me) end,
        updated_at = now()
    where id = p_mix returning cardinality(ready) into n;
  return n;
end $$;

-- ---------------------------------------------------------------------------
-- 04 Pressen, privater Link, Senden
-- ---------------------------------------------------------------------------
create function public.mark_pressed(p_mix uuid, p_length_s int, p_cues int[]) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.mixes := private.mix_lock(p_mix);
begin
  if m.mixer_id <> (select auth.uid()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if m.state in ('sent', 'approved') then raise exception 'locked' using errcode = '22023'; end if;
  if m.mode = 'together' and cardinality(m.ready) < 2 then raise exception 'not_ready' using errcode = '22023'; end if;
  if p_length_s is null or p_length_s < 1 or cardinality(p_cues) <> 6 then raise exception 'bad_press' using errcode = '22023'; end if;
  update public.mixes set state = 'pressed', length_s = p_length_s, cues = p_cues, pressed_count = pressed_count + 1,
    link = case when m.state = 'change_requested' then null else link end, updated_at = now()
    where id = p_mix;
end $$;

-- Privaten Link einfügen und an die andere Person schicken. Neuer Link ersetzt den alten (auch nach „link doesn't play“).
-- Together: beide haben „Ready“ gesagt, das zählt als Freigabe; der Mix geht mit dem Link direkt live.
create function public.send_mix(p_mix uuid, p_link text, p_note text default null) returns public.mix_state
language plpgsql security definer set search_path = '' as $$
declare m public.mixes := private.mix_lock(p_mix); u text := btrim(coalesce(p_link, '')); other uuid; s public.mix_state;
begin
  if m.mixer_id <> (select auth.uid()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if m.state not in ('pressed', 'sent') then raise exception 'not_pressed' using errcode = '22023'; end if;
  if not private.valid_mix_link(u) then raise exception 'bad_link' using errcode = '22023'; end if;
  other := private.mix_partner(m);
  s := case when m.mode = 'together' then 'approved'::public.mix_state else 'sent'::public.mix_state end;
  update public.mixes set link = u, note = nullif(left(btrim(coalesce(p_note, '')), 500), ''), state = s,
    sent_count = sent_count + 1, sent_at = now(), approved_at = case when s = 'approved' then now() end, updated_at = now()
    where id = p_mix;
  perform private.mix_notify(case when s = 'approved' then 'mix_live' else 'mix_sent' end, other, p_mix,
                             'mix_sent:' || p_mix || ':' || (m.sent_count + 1));
  return s;
end $$;

-- ---------------------------------------------------------------------------
-- Kofi: anhören, freigeben, Änderung wünschen, Link spielt nicht, von der eigenen Seite nehmen
-- ---------------------------------------------------------------------------
create function public.approve_mix(p_mix uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.mixes := private.mix_lock(p_mix);
begin
  if m.mixer_id = (select auth.uid()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if m.state <> 'sent' then raise exception 'not_sent' using errcode = '22023'; end if;
  update public.mixes set state = 'approved', approved_at = now(), changed_blends = '{}', updated_at = now() where id = p_mix;
  perform private.mix_notify('mix_approved', m.mixer_id, p_mix, 'mix_approved:' || p_mix || ':' || m.sent_count);
end $$;

create function public.request_mix_change(p_mix uuid, p_blend int, p_kind text default null, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.mixes := private.mix_lock(p_mix);
begin
  if m.mixer_id = (select auth.uid()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if m.state <> 'sent' then raise exception 'not_sent' using errcode = '22023'; end if;
  if p_blend is null or p_blend not between 1 and 5 then raise exception 'bad_blend' using errcode = '22023'; end if;
  if p_kind is not null and p_kind not in ('shorter', 'longer', 'later', 'earlier') then raise exception 'bad_kind' using errcode = '22023'; end if;
  insert into public.mix_changes (mix_id, author_id, blend, kind, note)
    values (p_mix, (select auth.uid()), p_blend, p_kind, nullif(left(btrim(coalesce(p_note, '')), 500), ''));
  update public.mixes set state = 'change_requested',
    changed_blends = (select array_agg(distinct x order by x) from unnest(array_append(changed_blends, p_blend)) x),
    updated_at = now() where id = p_mix;
  perform private.mix_notify('mix_change', m.mixer_id, p_mix, 'mix_change:' || p_mix || ':' || m.sent_count);
end $$;

-- Kofi: „Tell Luma“ – der private Link spielt nicht
create function public.report_mix_link(p_mix uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.mixes := private.mix_lock(p_mix);
begin
  if m.mixer_id = (select auth.uid()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if m.state <> 'sent' then raise exception 'not_sent' using errcode = '22023'; end if;
  perform private.mix_notify('mix_link_broken', m.mixer_id, p_mix, 'mix_link:' || p_mix || ':' || m.sent_count);
end $$;

-- „Take it off my page“ (und wieder zeigen). Auf der Seite der anderen Person bleibt der Mix.
create function public.hide_mix(p_mix uuid, p_hidden boolean default true) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.mixes := private.mix_lock(p_mix); me uuid := (select auth.uid());
begin
  update public.mixes set hidden_for = case when p_hidden then (select array_agg(distinct x) from unnest(array_append(hidden_for, me)) x)
                                            else array_remove(hidden_for, me) end,
    updated_at = now() where id = p_mix;
end $$;

-- ---------------------------------------------------------------------------
-- Öffentlich: erst nach Freigabe (Together: beide Ready plus Link)
-- ---------------------------------------------------------------------------
create function public.selection_mix(p_chain uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', m.id, 'link', m.link, 'length_s', m.length_s, 'cues', to_jsonb(m.cues), 'approved_at', m.approved_at)
  from public.mixes m
  where m.chain_id = p_chain and m.state = 'approved' and m.link is not null and private.chain_is_public(m.chain_id);
$$;

-- Mixe auf einem veröffentlichten Profil („Latest mix“), ohne die, die diese Person von ihrer Seite genommen hat
create function public.profile_mixes(p_handle text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', m.id, 'chain_id', ch.id, 'title', ch.title, 'link', m.link, 'length_s', m.length_s, 'cues', to_jsonb(m.cues),
           'approved_at', m.approved_at,
           'me', private.person_json(me.account_id, me.role),
           'other', private.person_json(o.account_id, o.role),
           'tracks', (select jsonb_agg(jsonb_build_object('title', e.title, 'artist', e.artist, 'role', pp.role) order by e.position)
                      from public.chain_entries e join public.chain_participants pp on pp.chain_id = e.chain_id and pp.account_id = e.author_id
                      where e.chain_id = ch.id)
         ) order by m.approved_at desc), '[]'::jsonb)
  from public.profiles pr
  join public.chain_participants me on me.account_id = pr.account_id
  join public.chain_participants o on o.chain_id = me.chain_id and o.account_id <> me.account_id
  join public.chains ch on ch.id = me.chain_id
  join public.mixes m on m.chain_id = ch.id
  where pr.handle = p_handle::extensions.citext and pr.status = 'published'
    and m.state = 'approved' and m.link is not null and not (pr.account_id = any (m.hidden_for))
    and private.chain_is_public(ch.id);
$$;

-- ---------------------------------------------------------------------------
-- Mails: Erinnerung nach drei Tagen, Abholen mit Mix-Daten
-- ---------------------------------------------------------------------------
create function public.queue_mix_reminders(p_after interval default interval '3 days') returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  insert into public.notification_events (kind, recipient_id, chain_id, mix_id, dedupe_key)
  select 'mix_reminder', p.account_id, m.chain_id, m.id, 'mix_remind:' || m.id || ':' || m.sent_count
  from public.mixes m join public.chain_participants p on p.chain_id = m.chain_id and p.account_id <> m.mixer_id
  where m.state = 'sent' and m.sent_at < now() - p_after
  on conflict (dedupe_key) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.claim_notifications(p_limit int default 20) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare out jsonb;
begin
  update public.notification_events set status = 'pending'
    where status = 'sending' and claimed_at < now() - interval '10 minutes' and attempts < 3;
  update public.notification_events set status = 'failed'
    where status = 'sending' and claimed_at < now() - interval '10 minutes' and attempts >= 3;

  update public.notification_events n set status = 'skipped'
  from public.chains ch, public.accounts a
  where n.status = 'pending' and ch.id = n.chain_id and a.id = n.recipient_id
    and (
      not a.notify_email
      or a.suspended_at is not null
      or (n.kind in ('your_turn', 'reminder') and (ch.state <> 'active' or ch.turn_account_id is distinct from n.recipient_id))
      or (n.kind = 'completed' and ch.state <> 'completed')
      or exists (select 1 from public.chain_participants o where o.chain_id = ch.id and o.account_id <> n.recipient_id
                 and private.blocked_between(o.account_id, n.recipient_id))
      -- Mix-Mails: abschaltbar, und nur solange sie noch passen
      or (n.kind like 'mix\_%' and (
            not a.notify_mix
            or not exists (select 1 from public.mixes m where m.id = n.mix_id and (
                 (n.kind in ('mix_sent', 'mix_reminder') and m.state = 'sent')
              or (n.kind in ('mix_approved', 'mix_live') and m.state = 'approved')
              or (n.kind = 'mix_change' and m.state = 'change_requested')
              or (n.kind = 'mix_link_broken' and m.state = 'sent')
              or (n.kind = 'mix_together' and m.mode = 'together' and m.state in ('draft', 'pressed'))))))
    );

  with picked as (
    select id from public.notification_events
    where status = 'pending' order by created_at limit p_limit
    for update skip locked
  ), upd as (
    update public.notification_events n set status = 'sending', claimed_at = now(), attempts = n.attempts + 1
    from picked where n.id = picked.id
    returning n.id, n.kind, n.recipient_id, n.chain_id, n.mix_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', u.id, 'kind', u.kind,
    'to', (select au.email from auth.users au where au.id = u.recipient_id),
    'chain', jsonb_build_object('id', ch.id, 'title', ch.title, 'target', ch.target,
      'count', (select count(*) from public.chain_entries e where e.chain_id = ch.id)),
    'other', (select jsonb_build_object('name', private.person_name(o.account_id))
              from public.chain_participants o where o.chain_id = ch.id and o.account_id <> u.recipient_id),
    'last', (select jsonb_build_object('title', e.title, 'artist', e.artist, 'comment', e.comment, 'mine', e.author_id = u.recipient_id,
                                       'at', e.created_at)
             from public.chain_entries e where e.chain_id = ch.id order by e.position desc limit 1),
    'mix', (select jsonb_build_object('id', m.id, 'mode', m.mode, 'state', m.state, 'length_s', m.length_s, 'note', m.note,
                                      'link', m.link, 'changed_blends', to_jsonb(m.changed_blends), 'sent_count', m.sent_count,
                                      'change', (select jsonb_build_object('blend', c.blend, 'kind', c.kind, 'note', c.note)
                                                 from public.mix_changes c where c.mix_id = m.id order by c.created_at desc limit 1))
            from public.mixes m where m.id = u.mix_id)
  )), '[]'::jsonb) into out
  from upd u join public.chains ch on ch.id = u.chain_id;
  return out;
end $$;

-- ---------------------------------------------------------------------------
-- Rechte
-- ---------------------------------------------------------------------------
revoke all on function public.mix_view(uuid), public.start_mix(uuid, public.mix_mode), public.ask_tracks(uuid),
  public.mark_tracks_sent(uuid, boolean), public.swap_mixer(uuid), public.save_recipe(uuid, jsonb, int),
  public.take_decks(uuid), public.answer_decks(uuid, boolean), public.pass_decks(uuid), public.set_mix_ready(uuid, boolean),
  public.mark_pressed(uuid, int, int[]), public.send_mix(uuid, text, text), public.approve_mix(uuid),
  public.request_mix_change(uuid, int, text, text), public.report_mix_link(uuid), public.hide_mix(uuid, boolean),
  public.selection_mix(uuid), public.profile_mixes(text), public.queue_mix_reminders(interval)
  from public, anon;
grant execute on function public.mix_view(uuid), public.start_mix(uuid, public.mix_mode), public.ask_tracks(uuid),
  public.mark_tracks_sent(uuid, boolean), public.swap_mixer(uuid), public.save_recipe(uuid, jsonb, int),
  public.take_decks(uuid), public.answer_decks(uuid, boolean), public.pass_decks(uuid), public.set_mix_ready(uuid, boolean),
  public.mark_pressed(uuid, int, int[]), public.send_mix(uuid, text, text), public.approve_mix(uuid),
  public.request_mix_change(uuid, int, text, text), public.report_mix_link(uuid), public.hide_mix(uuid, boolean)
  to authenticated;
grant execute on function public.selection_mix(uuid), public.profile_mixes(text) to anon, authenticated;
revoke all on function public.queue_mix_reminders(interval) from authenticated;
grant execute on function public.queue_mix_reminders(interval) to service_role;
revoke all on function private.valid_mix_link(text) from public, anon, authenticated;
