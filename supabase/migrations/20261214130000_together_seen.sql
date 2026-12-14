-- Rest aus PR 8b (Board M1cHomeRounds6_Together, HomeRoundsMixLuma3_Together): Home zeigt beim Einladenden
-- „· not here yet“, bis die eingeladene Person die gemeinsame Session nach der Einladung einmal geöffnet hat.
-- Kein Live-Status: Home läuft nicht live mit, gespeichert wird nur der Zeitpunkt des Öffnens.
alter table public.mixes add column together_seen_at timestamptz;

-- Die eingeladene Person (nicht die mixende) öffnet die Session: Zeitpunkt merken
create function public.mark_together_seen(p_mix uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.mixes;
begin
  select * into m from public.mixes where id = p_mix;
  if m.id is null or m.mode <> 'together' or m.mixer_id = (select auth.uid()) then return; end if;
  if not exists (select 1 from public.chain_participants p where p.chain_id = m.chain_id and p.account_id = (select auth.uid())) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  update public.mixes set together_seen_at = now() where id = p_mix;
end $$;
revoke all on function public.mark_together_seen(uuid) from public, anon;
grant execute on function public.mark_together_seen(uuid) to authenticated;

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
                                         -- Together: hat die andere Person die Session seit der letzten Einladung geöffnet?
                                         'other_here', m.mode = 'together' and m.together_seen_at is not null
                                           and m.together_seen_at >= coalesce((select max(n.created_at) from public.notification_events n where n.mix_id = m.id and n.kind = 'mix_together'), '-infinity'::timestamptz),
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
