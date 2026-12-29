-- Profil v10, P1 (Bauplan 14.12.2026): Kiste mit Momenten, Grunddaten, eigener Entwurf und eigene öffentliche Fassung.
-- Die alte Seite (sections, published) bleibt unverändert, bis P5 umschaltet. Ohne Übernahme alter Daten (PO 14.12.).

-- Farben aus M2Basics_v3 (Lilac, Orange, Mint, Lime, Pink) zusätzlich zur alten Day-Palette erlauben
create or replace function private.accent_ok(look text, accent text) returns boolean
language sql immutable set search_path = '' as $$
  select upper(accent) = any (case look
    when 'night' then array['#F0532A', '#FF5C5C', '#FF5FD2', '#8C93FF', '#3FD0E0', '#4FE0A0', '#E4F45A', '#FFB020']
    else array['#8C93FF', '#6EC1FF', '#5ED6A8', '#FFC845', '#FF9F4A', '#FF8A6B', '#FF9BD2', '#C9B8FF',
               '#F0532A', '#7FD9C4', '#E4F45A', '#F2A3C7']
  end);
$$;

-- Eine Platte in der Kiste (M2Crate_v3): Quelle, Moment, Format, Startpunkt, Rückseite
create function private.crate_item_ok(t jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select jsonb_typeof(t) = 'object'
     and coalesce(t->>'id', '') ~ '^[A-Za-z0-9_-]{1,40}$'
     and coalesce(t->>'url', '') ~ '^https://[^\s]+$' and char_length(t->>'url') <= 500
     and coalesce(t->>'src', '') in ('youtube', 'bandcamp', 'soundcloud')
     and (t->>'embed' is null or (t->>'embed') ~ '^https://bandcamp\.com/EmbeddedPlayer/[A-Za-z0-9=/_.-]{1,200}$')
     and char_length(btrim(coalesce(t->>'title', ''))) between 1 and 120
     and char_length(btrim(coalesce(t->>'artist', ''))) between 1 and 120
     and char_length(coalesce(t->>'label', '')) <= 80
     and char_length(coalesce(t->>'cat', '')) <= 40
     and coalesce(t->>'year', '') ~ '^([0-9]{4})?$'
     and coalesce(t->>'fmt', '') in ('vinyl', 'digital')
     and coalesce(t->>'moment', '') in ('doors', 'peak', 'last', 'new')
     and jsonb_typeof(coalesce(t->'cue', '0')) = 'number' and (t->>'cue')::numeric between 0 and 21600
     and char_length(coalesce(t->>'cue_note', '')) <= 24
     and char_length(coalesce(t->>'note', '')) <= 40;
$$;

create function private.crate_ok(c jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
declare t jsonb;
begin
  if c is null or jsonb_typeof(c) <> 'array' or jsonb_array_length(c) > 12 then return false; end if;
  for t in select * from jsonb_array_elements(c) loop
    if not private.crate_item_ok(t) then return false; end if;
  end loop;
  -- dieselbe Platte (gleicher Link) nur einmal
  if (select count(distinct x->>'url') from jsonb_array_elements(c) x) <> jsonb_array_length(c) then return false; end if;
  return true;
end $$;

alter table public.profile_drafts
  add column crate jsonb not null default '[]' check (private.crate_ok(crate)),
  add column v10_last_published jsonb;
alter table public.profiles add column published_v10 jsonb;

-- Entwurf v10 als JSON (Grundlage für „Changed“, Änderungszähler und „Discard“)
create function private.v10_draft(pid uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'basics', jsonb_build_object('display_name', d.display_name, 'accent', d.accent,
                                 'photo_path', d.photo_path, 'photo_style', d.photo_style,
                                 'genres', to_jsonb(d.genres), 'city', d.city),
    'crate', d.crate)
  from public.profile_drafts d where d.profile_id = pid;
$$;
revoke all on function private.v10_draft(uuid) from public, anon, authenticated;

create function private.v10_state(pid uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', p.id, 'handle', p.handle::text, 'status', p.status, 'live', p.published_v10 is not null and p.status = 'published',
    'draft', private.v10_draft(p.id),
    'changed', jsonb_build_object(
      'basics', d.v10_last_published is null or private.v10_draft(p.id)->'basics' is distinct from d.v10_last_published->'basics',
      'crate', d.v10_last_published is null or private.v10_draft(p.id)->'crate' is distinct from d.v10_last_published->'crate'),
    'published_accent', nullif(p.published->>'accent', '')
  )
  from public.profiles p join public.profile_drafts d on d.profile_id = p.id
  where p.id = pid;
$$;
revoke all on function private.v10_state(uuid) from public, anon, authenticated;

create function public.my_profile_v10() returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.v10_state(p.id) from public.profiles p where p.account_id = (select auth.uid());
$$;
revoke all on function public.my_profile_v10() from public, anon;
grant execute on function public.my_profile_v10() to authenticated;

-- Grunddaten speichern (M2Basics_v3). Die Adresse ändert change_handle, sofort und ohne Veröffentlichen.
create function public.save_basics_v10(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  pr public.profiles;
  v_photo text := nullif(p->>'photo_path', '');
begin
  if me is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  select * into pr from public.profiles where account_id = me for update;
  if not found then raise exception 'no_profile' using errcode = 'P0002'; end if;
  if pr.status = 'suspended' then raise exception 'suspended' using errcode = '42501'; end if;
  if jsonb_typeof(p) <> 'object' then raise exception 'invalid_draft' using errcode = '22023'; end if;
  if v_photo is not null and v_photo !~ ('^' || me::text || '/[A-Za-z0-9_-]{1,64}\.(png|webp)$') then
    raise exception 'invalid_photo' using errcode = '22023';
  end if;
  if coalesce(p->>'photo_style', 'dots') not in ('dots', 'bw') then raise exception 'invalid_photo' using errcode = '22023'; end if;
  if not private.accent_ok('day', coalesce(p->>'accent', '')) then raise exception 'invalid_accent' using errcode = '22023'; end if;
  if jsonb_typeof(coalesce(p->'genres', '[]')) <> 'array' or jsonb_array_length(coalesce(p->'genres', '[]')) > 3 then
    raise exception 'too_many_genres' using errcode = '23514';
  end if;
  update public.profile_drafts set
    display_name = btrim(coalesce(p->>'display_name', '')),
    city = btrim(coalesce(p->>'city', '')),
    genres = coalesce((select array_agg(btrim(x)) from jsonb_array_elements_text(p->'genres') x where btrim(x) <> ''), '{}'),
    look = 'day',
    accent = upper(p->>'accent'),
    photo_path = v_photo,
    photo_style = coalesce(p->>'photo_style', 'dots'),
    updated_at = now()
  where profile_id = pr.id;
  return private.v10_state(pr.id);
end $$;
revoke all on function public.save_basics_v10(jsonb) from public, anon;
grant execute on function public.save_basics_v10(jsonb) to authenticated;

-- Kiste speichern (Reihenfolge = Reihenfolge in der Kiste)
create function public.save_crate(p_crate jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); pr public.profiles;
begin
  if me is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  select * into pr from public.profiles where account_id = me for update;
  if not found then raise exception 'no_profile' using errcode = 'P0002'; end if;
  if pr.status = 'suspended' then raise exception 'suspended' using errcode = '42501'; end if;
  if jsonb_typeof(p_crate) = 'array' and jsonb_array_length(p_crate) > 12 then raise exception 'crate_full' using errcode = '23514'; end if;
  if not private.crate_ok(p_crate) then raise exception 'invalid_crate' using errcode = '22023'; end if;
  update public.profile_drafts set crate = p_crate, updated_at = now() where profile_id = pr.id;
  return private.v10_state(pr.id);
end $$;
revoke all on function public.save_crate(jsonb) from public, anon;
grant execute on function public.save_crate(jsonb) to authenticated;

-- Veröffentlichen v10 (M2Editor): Pflicht Foto, Name, mindestens eine Platte in der Kiste
create function public.publish_profile_v10() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  pr public.profiles;
  d public.profile_drafts;
  snap jsonb;
begin
  if me is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  select * into pr from public.profiles where account_id = me for update;
  if not found then raise exception 'no_profile' using errcode = 'P0002'; end if;
  if pr.status = 'suspended' then raise exception 'suspended' using errcode = '42501'; end if;
  select * into d from public.profile_drafts where profile_id = pr.id;
  if d.photo_path is null then raise exception 'needs_photo' using errcode = '23514'; end if;
  if btrim(d.display_name) = '' then raise exception 'needs_name' using errcode = '23514'; end if;
  if jsonb_array_length(d.crate) = 0 then raise exception 'needs_record' using errcode = '23514'; end if;
  snap := jsonb_build_object(
    'v', 10, 'handle', pr.handle::text, 'display_name', d.display_name, 'accent', d.accent,
    'photo_path', d.photo_path, 'photo_style', d.photo_style, 'genres', to_jsonb(d.genres), 'city', d.city,
    'crate', d.crate);
  -- Die alte Fassung trägt Name, Foto und Farbe mit (Runden und Selections lesen sie dort)
  update public.profiles set
    published_v10 = snap,
    published = coalesce(published, jsonb_build_object('handle', pr.handle::text, 'look', 'day', 'links', '[]'::jsonb, 'sections', '[]'::jsonb,
                                                        'bio', '', 'plays', '[]'::jsonb))
                || jsonb_build_object('display_name', d.display_name, 'accent', d.accent, 'photo_path', d.photo_path,
                                      'photo_style', d.photo_style, 'genres', to_jsonb(d.genres), 'city', d.city),
    status = 'published', published_at = now()
  where id = pr.id;
  update public.profile_drafts set v10_last_published = private.v10_draft(pr.id) where profile_id = pr.id;
  return private.v10_state(pr.id);
end $$;
revoke all on function public.publish_profile_v10() from public, anon;
grant execute on function public.publish_profile_v10() to authenticated;

-- „Discard changes“: Entwurf v10 auf den zuletzt veröffentlichten Stand
create function public.discard_profile_v10() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); pr public.profiles; lp jsonb;
begin
  if me is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  select * into pr from public.profiles where account_id = me for update;
  if not found then raise exception 'no_profile' using errcode = 'P0002'; end if;
  select v10_last_published into lp from public.profile_drafts where profile_id = pr.id;
  if lp is null then raise exception 'nothing_to_discard' using errcode = 'P0002'; end if;
  update public.profile_drafts set
    display_name = lp->'basics'->>'display_name', city = coalesce(lp->'basics'->>'city', ''),
    genres = coalesce((select array_agg(x) from jsonb_array_elements_text(lp->'basics'->'genres') x), '{}'),
    look = 'day', accent = lp->'basics'->>'accent', photo_path = lp->'basics'->>'photo_path',
    photo_style = coalesce(lp->'basics'->>'photo_style', 'dots'), crate = coalesce(lp->'crate', '[]'), updated_at = now()
  where profile_id = pr.id;
  return private.v10_state(pr.id);
end $$;
revoke all on function public.discard_profile_v10() from public, anon;
grant execute on function public.discard_profile_v10() to authenticated;

-- Adresse ändern (M2Basics_v3: „If you change it, your old link stops working.“). Bisher war sie nach dem
-- Veröffentlichen gesperrt; das Board erlaubt den Wechsel. Die alte Adresse zeigt danach „No page here“.
create function public.change_handle(p_handle text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); pr public.profiles; h text := lower(btrim(coalesce(p_handle, '')));
begin
  if me is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  select * into pr from public.profiles where account_id = me for update;
  if not found then raise exception 'no_profile' using errcode = 'P0002'; end if;
  if pr.status = 'suspended' then raise exception 'suspended' using errcode = '42501'; end if;
  if not private.handle_ok(h) then raise exception 'invalid_handle' using errcode = '22023'; end if;
  if h = pr.handle::text then return private.v10_state(pr.id); end if;
  if exists (select 1 from public.profiles where handle = h::extensions.citext) then
    raise exception 'handle_taken' using errcode = '23505';
  end if;
  update public.profiles set handle = h,
    published = case when published is null then null else published || jsonb_build_object('handle', h) end,
    published_v10 = case when published_v10 is null then null else published_v10 || jsonb_build_object('handle', h) end
  where id = pr.id;
  return private.v10_state(pr.id);
end $$;
revoke all on function public.change_handle(text) from public, anon;
grant execute on function public.change_handle(text) to authenticated;
