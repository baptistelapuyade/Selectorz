-- Acht Momente in der Kiste (PO 29.12.2026, Variante A; Boards M2Crate_v5_Momente, Kopf_v5e9_Momente).
-- Doors · Warm-up · Build · Peak · Breather · Late · Lights on · New. Die bisherigen vier IDs bleiben gültig.
create or replace function private.crate_item_ok(t jsonb) returns boolean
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
     and coalesce(t->>'moment', '') in ('doors', 'warmup', 'build', 'peak', 'breather', 'late', 'last', 'new')
     and jsonb_typeof(coalesce(t->'cue', '0')) = 'number' and (t->>'cue')::numeric between 0 and 21600
     and char_length(coalesce(t->>'cue_note', '')) <= 24
     and char_length(coalesce(t->>'note', '')) <= 40;
$$;
