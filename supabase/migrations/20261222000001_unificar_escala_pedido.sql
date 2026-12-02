-- Escala do time no mesmo dia e horário do pedido da igreja só atende o pedido depois que o líder unifica
-- (a escala fica ligada ao evento). Em outro horário do mesmo dia continua valendo como antes.
create or replace function public.event_has_schedule(p_event uuid, p_team uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from schedules s, church_events e
    where e.id = p_event and s.team_id = p_team
      and (s.church_event_id = e.id
           or (s.church_event_id is null and s.starts_at <> e.starts_at
               and (s.starts_at at time zone 'America/Sao_Paulo')::date = (e.starts_at at time zone 'America/Sao_Paulo')::date))
      and (exists (select 1 from schedule_assignments a where a.schedule_id = s.id)
           or exists (select 1 from schedule_songs x where x.schedule_id = s.id)))
$$;
revoke execute on function public.event_has_schedule(uuid, uuid) from public, anon;
