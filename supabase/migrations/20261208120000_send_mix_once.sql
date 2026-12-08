-- „Send to Kofi“ aus zwei Tabs (oder Doppelklick): derselbe Link mit derselben Notiz geht nur einmal raus.
-- Ein neuer Link (z. B. nach „link doesn't play“) oder eine neue Notiz wird weiterhin wieder gesendet.
create or replace function public.send_mix(p_mix uuid, p_link text, p_note text default null) returns public.mix_state
language plpgsql security definer set search_path = '' as $$
declare m public.mixes := private.mix_lock(p_mix); u text := btrim(coalesce(p_link, '')); n text; other uuid; s public.mix_state;
begin
  if m.mixer_id <> (select auth.uid()) then raise exception 'not_allowed' using errcode = '42501'; end if;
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
