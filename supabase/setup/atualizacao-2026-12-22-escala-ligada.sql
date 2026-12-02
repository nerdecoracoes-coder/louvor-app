-- Escala ligada ao pedido da igreja (criada a partir dele ou unificada pelo líder) já atende o pedido,
-- mesmo antes de ter gente ou música. Escala solta no mesmo dia (outro horário) só conta depois de começada.
create or replace function public.event_has_schedule(p_event uuid, p_team uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from schedules s, church_events e
    where e.id = p_event and s.team_id = p_team
      and (s.church_event_id = e.id
           or (s.church_event_id is null and s.starts_at <> e.starts_at
               and (s.starts_at at time zone 'America/Sao_Paulo')::date = (e.starts_at at time zone 'America/Sao_Paulo')::date
               and (exists (select 1 from schedule_assignments a where a.schedule_id = s.id)
                    or exists (select 1 from schedule_songs x where x.schedule_id = s.id)))))
$$;
revoke execute on function public.event_has_schedule(uuid, uuid) from public, anon;
