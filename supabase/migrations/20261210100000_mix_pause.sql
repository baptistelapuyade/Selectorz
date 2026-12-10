-- Automix PR 8a (PO 10.12.): Mixen erst nach beiden Ja; zieht jemand die Selection zurück, pausiert der Mix.
-- Pause = Selection nicht (mehr) öffentlich. Senden, Freigabe, Änderungswunsch und „Tell …“ gehen dann nicht,
-- keine Erinnerung. Formen und Pressen gehen weiter. Nach beiden Ja geht es dort weiter, wo es stand; ein
-- freigegebener Mix ist sofort wieder öffentlich (selection_mix und profile_mixes prüfen chain_is_public schon).
-- Die andere Person bekommt beim Zurückziehen genau eine Mail (mix_paused).

create or replace function public.start_mix(p_chain uuid, p_mode public.mix_mode default 'one') returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); m public.mixes; other uuid;
begin
  if me is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  if not exists (select 1 from public.chain_participants where chain_id = p_chain and account_id = me) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if not exists (select 1 from public.chains where id = p_chain and state = 'completed') then
    raise exception 'not_ready' using errcode = '22023';
  end if;
  -- AM-01: erst nach beiden Ja (ein bestehender Mix bleibt erreichbar, er ist dann pausiert)
  if not private.chain_is_public(p_chain) and not exists (select 1 from public.mixes where chain_id = p_chain) then
    raise exception 'not_public' using errcode = '22023';
  end if;
  select account_id into other from public.chain_participants where chain_id = p_chain and account_id <> me;
  if private.blocked_between(me, other) then raise exception 'not_allowed' using errcode = '42501'; end if;

  insert into public.mixes (chain_id, mixer_id, mode, decks_holder)
  values (p_chain, me, p_mode, case when p_mode = 'together' then me end)
  on conflict (chain_id) do nothing
  returning * into m;

  if not found then
    select * into m from public.mixes where chain_id = p_chain for update;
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

create or replace function public.send_mix(p_mix uuid, p_link text, p_note text default null) returns public.mix_state
language plpgsql security definer set search_path = '' as $$
declare m public.mixes := private.mix_lock(p_mix); u text := btrim(coalesce(p_link, '')); n text; other uuid; s public.mix_state;
begin
  if m.mixer_id <> (select auth.uid()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if not private.chain_is_public(m.chain_id) then raise exception 'paused' using errcode = '22023'; end if;
  if m.state not in ('pressed', 'sent') then raise exception 'not_pressed' using errcode = '22023'; end if;
  if not private.valid_mix_link(u) then raise exception 'bad_link' using errcode = '22023'; end if;
  n := nullif(left(btrim(coalesce(p_note, '')), 500), '');
  if m.state = 'sent' and m.link = u and m.note is not distinct from n then return m.state; end if;
  other := private.mix_partner(m);
  s := case when m.mode = 'together' then 'approved'::public.mix_state else 'sent'::public.mix_state end;
  update public.mixes set link = u, note = n, state = s,
    sent_count = sent_count + 1, sent_at = now(), approved_at = case when s = 'approved' then now() end, updated_at = now()
    where id = p_mix;
  perform private.mix_notify(case when s = 'approved' then 'mix_live' else 'mix_sent' end, other, p_mix,
                             'mix_sent:' || p_mix || ':' || (m.sent_count + 1));
  return s;
end $$;

create or replace function public.approve_mix(p_mix uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.mixes := private.mix_lock(p_mix);
begin
  if m.mixer_id = (select auth.uid()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if not private.chain_is_public(m.chain_id) then raise exception 'paused' using errcode = '22023'; end if;
  if m.state <> 'sent' then raise exception 'not_sent' using errcode = '22023'; end if;
  update public.mixes set state = 'approved', approved_at = now(), changed_blends = '{}', updated_at = now() where id = p_mix;
  perform private.mix_notify('mix_approved', m.mixer_id, p_mix, 'mix_approved:' || p_mix || ':' || m.sent_count);
end $$;

create or replace function public.request_mix_change(p_mix uuid, p_blend int, p_kind text default null, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.mixes := private.mix_lock(p_mix);
begin
  if m.mixer_id = (select auth.uid()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if not private.chain_is_public(m.chain_id) then raise exception 'paused' using errcode = '22023'; end if;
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

create or replace function public.report_mix_link(p_mix uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.mixes := private.mix_lock(p_mix);
begin
  if m.mixer_id = (select auth.uid()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if not private.chain_is_public(m.chain_id) then raise exception 'paused' using errcode = '22023'; end if;
  if m.state <> 'sent' then raise exception 'not_sent' using errcode = '22023'; end if;
  perform private.mix_notify('mix_link_broken', m.mixer_id, p_mix, 'mix_link:' || p_mix || ':' || m.sent_count);
end $$;

create or replace function public.queue_mix_reminders(p_after interval default interval '3 days') returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  insert into public.notification_events (kind, recipient_id, chain_id, mix_id, dedupe_key)
  select 'mix_reminder', p.account_id, m.chain_id, m.id, 'mix_remind:' || m.id || ':' || m.sent_count
  from public.mixes m join public.chain_participants p on p.chain_id = m.chain_id and p.account_id <> m.mixer_id
  where m.state = 'sent' and m.sent_at < now() - p_after and private.chain_is_public(m.chain_id)
  on conflict (dedupe_key) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.set_chain_approval(p_chain uuid, p_approve boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare was boolean; me uuid := (select auth.uid()); mx uuid;
begin
  if not exists (select 1 from public.chains where id = p_chain and state = 'completed') then
    raise exception 'chain_not_completed' using errcode = '42501';
  end if;
  was := private.chain_is_public(p_chain);
  update public.chain_participants
    set approved_at = case when p_approve then coalesce(approved_at, now()) else null end
    where chain_id = p_chain and account_id = me;
  if not found then raise exception 'not_allowed' using errcode = '42501'; end if;
  -- Zurückgezogen, während es einen Mix gibt: die andere Person bekommt genau eine Mail pro Zurückziehen
  if was and not p_approve then
    select id into mx from public.mixes where chain_id = p_chain;
    if mx is not null then
      perform private.mix_notify('mix_paused', p.account_id, mx, 'mix_paused:' || mx || ':' || extract(epoch from clock_timestamp()))
      from public.chain_participants p where p.chain_id = p_chain and p.account_id <> me;
    end if;
  end if;
end $$;

create or replace function public.mix_view(p_chain uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', m.id, 'chain_id', m.chain_id, 'mode', m.mode, 'state', m.state,
    'mixer', private.person_json(m.mixer_id, (select role from public.chain_participants where chain_id = m.chain_id and account_id = m.mixer_id)),
    'i_mix', m.mixer_id = (select auth.uid()),
    'recipe', m.recipe, 'recipe_version', m.recipe_version, 'length_s', m.length_s, 'cues', to_jsonb(m.cues), 'blends', to_jsonb(m.blends),
    'link', m.link, 'note', m.note, 'pressed_count', m.pressed_count, 'changed_blends', to_jsonb(m.changed_blends),
    'tracks_asked', m.tracks_asked_at is not null, 'tracks_sent', m.tracks_sent_at is not null,
    'tracks_asked_at', m.tracks_asked_at, 'tracks_sent_at', m.tracks_sent_at, 'tracks_reminded', m.tracks_reminded_at is not null,
    'tracks_remind_ok', m.tracks_asked_at <= now() - interval '3 days' and m.tracks_sent_at is null and m.tracks_reminded_at is null,
    'decks_mine', m.decks_holder = (select auth.uid()),
    'decks_holder', m.decks_holder is not null and m.decks_holder <> (select auth.uid()),
    'decks_asked_by_me', m.decks_ask = (select auth.uid()),
    'decks_asked_by_other', m.decks_ask is not null and m.decks_ask <> (select auth.uid()),
    'decks_ask_at', m.decks_ask_at,
    'ready_me', (select auth.uid()) = any (m.ready), 'ready_count', cardinality(m.ready),
    'hidden_for_me', (select auth.uid()) = any (m.hidden_for),
    'last_change', (select jsonb_build_object('blend', c.blend, 'kind', c.kind, 'note', c.note, 'created_at', c.created_at)
                    from public.mix_changes c where c.mix_id = m.id order by c.created_at desc limit 1),
    'sent_at', m.sent_at, 'approved_at', m.approved_at, 'updated_at', m.updated_at,
    'paused', not private.chain_is_public(m.chain_id),
    'paused_by_me', not private.chain_is_public(m.chain_id) and exists (
      select 1 from public.chain_participants p where p.chain_id = m.chain_id and p.account_id = (select auth.uid()) and p.approved_at is null)
  )
  from public.mixes m
  where m.chain_id = p_chain and private.is_participant(m.chain_id);
$$;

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
                 (n.kind in ('mix_sent', 'mix_reminder') and m.state = 'sent' and private.chain_is_public(m.chain_id))
              or (n.kind in ('mix_approved', 'mix_live') and m.state = 'approved')
              or (n.kind = 'mix_change' and m.state = 'change_requested')
              or (n.kind = 'mix_link_broken' and m.state = 'sent')
              or (n.kind = 'mix_together' and m.mode = 'together' and m.state in ('draft', 'pressed'))
              or (n.kind = 'mix_tracks_reminder' and m.mode = 'one' and m.state = 'draft' and m.tracks_sent_at is null)
              -- Pause-Mail nur, solange die Selection noch zurückgezogen ist
              or (n.kind = 'mix_paused' and not private.chain_is_public(m.chain_id))))))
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
                                      'link', m.link, 'tracks', (select jsonb_agg(jsonb_build_object('position', e.position, 'title', e.title, 'artist', e.artist) order by e.position)
                                                 from public.chain_entries e where e.chain_id = m.chain_id and e.author_id = u.recipient_id),
                                      'changed_blends', to_jsonb(m.changed_blends), 'sent_count', m.sent_count,
                                      'blends', to_jsonb(m.blends), 'cues', to_jsonb(m.cues),
                                      'all', (select jsonb_agg(jsonb_build_object('position', e.position, 'title', e.title, 'artist', e.artist) order by e.position)
                                              from public.chain_entries e where e.chain_id = m.chain_id),
                                      'change', (select jsonb_build_object('blend', c.blend, 'kind', c.kind, 'note', c.note)
                                                 from public.mix_changes c where c.mix_id = m.id order by c.created_at desc limit 1))
            from public.mixes m where m.id = u.mix_id)
  )), '[]'::jsonb) into out
  from upd u join public.chains ch on ch.id = u.chain_id;
  return out;
end $$;
