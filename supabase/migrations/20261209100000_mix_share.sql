-- Automix PR 7: Mix auf Selection-Seite und Home.
-- selection_mix gibt zusätzlich Blend-Zeiten und die Rolle der mixenden Person zurück (Punkte-Raster, „Mixed by …“).
-- my_rounds bekommt den Stand des Mixes pro Runde (Home: Mixing, Waiting, Needs a yes, Change asked, Mixed).

create or replace function public.selection_mix(p_chain uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', m.id, 'link', m.link, 'length_s', m.length_s, 'cues', to_jsonb(m.cues), 'blends', to_jsonb(m.blends),
                            'approved_at', m.approved_at,
                            'mixer_role', (select p.role from public.chain_participants p where p.chain_id = m.chain_id and p.account_id = m.mixer_id))
  from public.mixes m
  where m.chain_id = p_chain and m.state = 'approved' and m.link is not null and private.chain_is_public(m.chain_id);
$$;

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
