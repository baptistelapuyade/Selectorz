-- PR 8b: Mix it together (Back to back, AM-20 bis AM-24)
-- Die zwei Browser finden sich über einen privaten Realtime-Kanal „mix:<id>“ (Anwesenheit und Vermittlung der
-- direkten Verbindung). Lesen und Schreiben dürfen nur die zwei Beteiligten eines Together-Mixes.
-- Audio und Dateien laufen nie über diesen Kanal, sondern direkt von Browser zu Browser (WebRTC).

create or replace function private.mix_topic_ok(p_topic text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare v_mix uuid;
begin
  if p_topic is null or p_topic !~ '^mix:[0-9a-fA-F-]{36}$' then return false; end if;
  v_mix := substring(p_topic from 5)::uuid;
  return exists (
    select 1 from public.mixes m
    join public.chain_participants p on p.chain_id = m.chain_id
    where m.id = v_mix and m.mode = 'together' and p.account_id = (select auth.uid())
  );
end $$;
revoke all on function private.mix_topic_ok(text) from public;
grant execute on function private.mix_topic_ok(text) to authenticated;

drop policy if exists mix_topic_read on realtime.messages;
drop policy if exists mix_topic_write on realtime.messages;
create policy mix_topic_read on realtime.messages for select to authenticated
  using ((select private.mix_topic_ok(realtime.topic())) and extension in ('broadcast', 'presence'));
create policy mix_topic_write on realtime.messages for insert to authenticated
  with check ((select private.mix_topic_ok(realtime.topic())) and extension in ('broadcast', 'presence'));

-- Home: Together-Zeilen („Invited Kofi 20 min ago“, „Ines invited you to mix together“) brauchen Modus und Einladungszeit
create or replace function public.my_rounds() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(r.j order by r.at desc), '[]'::jsonb)
  from (
    select greatest(ch.created_at, coalesce(ch.completed_at, ch.created_at), coalesce(ch.ended_at, ch.created_at),
                    coalesce((select max(e.created_at) from public.chain_entries e where e.chain_id = ch.id), ch.created_at),
                    coalesce((select m.updated_at from public.mixes m where m.chain_id = ch.id), ch.created_at)) as at,
           jsonb_build_object(
             'id', ch.id, 'title', ch.title, 'state', ch.state, 'target', ch.target,
             'count', (select count(*) from public.chain_entries e where e.chain_id = ch.id),
             'my_role', me.role,
             'my_color', private.person_color(me.account_id),
             'my_turn', coalesce(ch.turn_account_id = me.account_id, false),
             'my_yes', me.approved_at is not null,
             'other_yes', coalesce((select o.approved_at is not null from public.chain_participants o
                                    where o.chain_id = ch.id and o.account_id <> me.account_id), false),
             'public', private.chain_is_public(ch.id),
             'other', (select jsonb_build_object('name', private.person_name(o.account_id), 'handle', private.person_handle(o.account_id),
                                          'color', private.person_color(o.account_id))
                       from public.chain_participants o where o.chain_id = ch.id and o.account_id <> me.account_id),
             'last', (select jsonb_build_object('title', e.title, 'artist', e.artist, 'mine', e.author_id = me.account_id,
                                          'position', e.position, 'url', e.url, 'comment', e.comment)
                      from public.chain_entries e where e.chain_id = ch.id order by e.position desc limit 1),
             'mix', (select jsonb_build_object('state', m.state, 'i_mix', m.mixer_id = me.account_id, 'sent_at', m.sent_at,
                                         'hidden', me.account_id = any (m.hidden_for), 'length_s', m.length_s,
                                         'mode', m.mode,
                                         'invited_at', (select max(n.created_at) from public.notification_events n where n.mix_id = m.id and n.kind = 'mix_together'),
                                         'change', (select jsonb_build_object('blend', c.blend, 'kind', c.kind, 'note', c.note)
                                                    from public.mix_changes c where c.mix_id = m.id order by c.created_at desc limit 1))
                     from public.mixes m where m.chain_id = ch.id),
             'updated_at', greatest(ch.created_at, coalesce(ch.completed_at, ch.created_at), coalesce(ch.ended_at, ch.created_at),
                                    coalesce((select max(e.created_at) from public.chain_entries e where e.chain_id = ch.id), ch.created_at),
                                    coalesce((select m.updated_at from public.mixes m where m.chain_id = ch.id), ch.created_at))
           ) as j
    from public.chains ch
    join public.chain_participants me on me.chain_id = ch.id and me.account_id = (select auth.uid())
  ) r;
$$;
