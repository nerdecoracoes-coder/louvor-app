-- =====================================================================
-- SOMOS — Bloqueio de datas POR TIME e bloqueio total na escala
--  * A pessoa marca a indisponibilidade dentro de um time e ela vale só para aquele time.
--  * Bloqueios que já existem (sem time) continuam valendo para todos os times da pessoa: nenhum dado é alterado.
--  * Quem está bloqueado no dia não pode ser escalado: o servidor recusa (participant_unavailable). Se a pessoa remover o bloqueio, volta a poder.
--  Aditivo e reversível: ver o fim do arquivo.
-- =====================================================================

alter table public.unavailability add column if not exists team_id uuid references public.teams(id) on delete cascade;
create index if not exists unavailability_team_idx on public.unavailability (team_id, start_date) where team_id is not null;

-- a pessoa só marca bloqueio em time do qual faz parte
drop policy if exists un_insert on public.unavailability;
create policy un_insert on public.unavailability for insert to authenticated
  with check (user_id = auth.uid() and public.in_org(org_id)
              and (team_id is null or exists (select 1 from public.team_members tm where tm.team_id = unavailability.team_id and tm.user_id = auth.uid() and tm.org_id = unavailability.org_id)));
drop policy if exists un_update on public.unavailability;
create policy un_update on public.unavailability for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.in_org(org_id)
              and (team_id is null or exists (select 1 from public.team_members tm where tm.team_id = unavailability.team_id and tm.user_id = auth.uid() and tm.org_id = unavailability.org_id)));

-- a pessoa está bloqueada neste horário para este time? (uso interno; não é chamada pelo app)
create or replace function public.is_unavailable(p_user uuid, p_org uuid, p_team uuid, p_starts timestamptz, p_ends timestamptz default null)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from unavailability u
     where u.user_id = p_user and u.org_id = p_org and (u.team_id is null or u.team_id = p_team)
       and (p_starts at time zone 'America/Sao_Paulo')::date between u.start_date and u.end_date
       and (u.all_day or (((p_starts at time zone 'America/Sao_Paulo')::date + u.start_time) at time zone 'America/Sao_Paulo' < coalesce(p_ends, p_starts + interval '2 hours')
                          and ((p_starts at time zone 'America/Sao_Paulo')::date + u.end_time) at time zone 'America/Sao_Paulo' > p_starts)))
$$;
revoke all on function public.is_unavailable(uuid, uuid, uuid, timestamptz, timestamptz) from public, anon, authenticated;

-- candidatos da escala: considera só o bloqueio do time
create or replace function public.schedule_candidates(p_team uuid, p_starts timestamp with time zone, p_ends timestamp with time zone DEFAULT NULL::timestamp with time zone, p_exclude_schedule uuid DEFAULT NULL::uuid)
 RETURNS TABLE(user_id uuid, role_id uuid, display_name text, available boolean, unavailable_note text, month_count integer, monthly_limit integer, same_day_count integer, avoid_with uuid[])
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_org uuid := team_org(p_team); v_end timestamptz := coalesce(p_ends, p_starts + interval '2 hours');
        v_day date := (p_starts at time zone 'America/Sao_Paulo')::date;
begin
  if not can_manage_team(p_team) then raise exception 'forbidden'; end if;
  -- modo auditoria: o desenvolvedor não lê nomes nem indisponibilidades de times em que não está de verdade
  if public.is_developer() and not public.real_team_access(p_team) then raise exception 'forbidden'; end if;
  return query
  select tm.user_id, r.role_id,
         coalesce(om.display_name, p.full_name),
         not public.is_unavailable(tm.user_id, v_org, p_team, p_starts, p_ends),   -- só vale o bloqueio deste time (ou o antigo, sem time, que vale para todos)
         (select string_agg(coalesce(u.note, 'Indisponível'), '; ') from unavailability u
           where u.user_id = tm.user_id and u.org_id = v_org and (u.team_id is null or u.team_id = p_team) and v_day between u.start_date and u.end_date),
         (select count(distinct a.schedule_id)::int from schedule_assignments a join schedules s on s.id = a.schedule_id
           where a.user_id = tm.user_id and s.org_id = v_org and s.id is distinct from p_exclude_schedule
             and date_trunc('month', s.starts_at at time zone 'America/Sao_Paulo') = date_trunc('month', p_starts at time zone 'America/Sao_Paulo')),
         tm.monthly_limit,
         (select count(distinct a.schedule_id)::int from schedule_assignments a join schedules s on s.id = a.schedule_id
           where a.user_id = tm.user_id and s.org_id = v_org and s.id is distinct from p_exclude_schedule
             and s.starts_at < v_end and coalesce(s.ends_at, s.starts_at + interval '2 hours') > p_starts),   -- mesmo culto/horário (sobrepõe), não o dia inteiro
         tm.avoid_with
  from team_members tm
  join team_member_roles r on r.team_id = tm.team_id and r.user_id = tm.user_id
  join org_members om on om.org_id = v_org and om.user_id = tm.user_id
  join profiles p on p.id = tm.user_id
  where tm.team_id = p_team;
end $function$;

-- bloqueio total: não entra na escala quem está bloqueado no dia (vale para quem é adicionado ou trocado; quem já estava escalado não é mexido)
create or replace function public.t_assignment_block() returns trigger language plpgsql security definer set search_path = public as $$
declare s record;
begin
  select org_id, team_id, starts_at, ends_at into s from schedules where id = new.schedule_id;
  if found and public.is_unavailable(new.user_id, s.org_id, s.team_id, s.starts_at, s.ends_at) then
    raise exception 'participant_unavailable';
  end if;
  return new;
end $$;
drop trigger if exists t_assignment_block on public.schedule_assignments;
create trigger t_assignment_block before insert or update of user_id, schedule_id on public.schedule_assignments
  for each row execute function public.t_assignment_block();

notify pgrst, 'reload schema';

-- verificação:
-- select exists (select 1 from information_schema.columns where table_name='unavailability' and column_name='team_id') as coluna,
--        exists (select 1 from pg_trigger where tgname='t_assignment_block') as bloqueio_total;
-- Para desfazer: drop trigger t_assignment_block on public.schedule_assignments; reaplicar schedule_candidates da migração 20261123000002;
--   a coluna team_id pode ficar (sem ela as linhas novas passam a valer para todos os times).
