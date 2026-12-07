-- Editor: veröffentlichte Akzentfarbe mitliefern. Runden und Ketten nutzen die veröffentlichte
-- Farbe (private.person_color); der Editor zeigt einen Hinweis, solange der Entwurf eine andere hat.
create or replace function private.edit_state(pid uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', p.id, 'handle', p.handle::text, 'status', p.status, 'published_at', p.published_at,
    'draft', private.draft_json(p.id),
    'changed', p.status = 'published' and private.draft_json(p.id) is distinct from d.last_published,
    'published_accent', case when p.status = 'published' then nullif(p.published->>'accent', '') end
  )
  from public.profiles p join public.profile_drafts d on d.profile_id = p.id
  where p.id = pid;
$$;
revoke all on function private.edit_state(uuid) from public, anon, authenticated;
