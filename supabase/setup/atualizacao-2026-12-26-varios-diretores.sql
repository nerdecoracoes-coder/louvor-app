-- Vários diretores por culto: tabela nova (copia o diretor atual de cada culto; o campo antigo continua) e as regras
-- do roteiro passam a reconhecer qualquer diretor escolhido. Nada é apagado.
create table if not exists public.church_event_directors (
  event_id uuid not null references public.church_events(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  org_id uuid not null references public.organizations(id) on delete cascade,
  primary key (event_id, user_id)
);
create index if not exists ced_user on public.church_event_directors (user_id);
alter table public.church_event_directors enable row level security;
revoke all on public.church_event_directors from anon;
drop policy if exists ced_select on public.church_event_directors;
create policy ced_select on public.church_event_directors for select to authenticated using (public.is_org_member(org_id));
drop policy if exists ced_write on public.church_event_directors;
create policy ced_write on public.church_event_directors for all to authenticated
  using (public.can_edit_agenda(org_id)) with check (public.can_edit_agenda(org_id));

insert into public.church_event_directors (event_id, user_id, org_id)
  select id, director_id, org_id from public.church_events where director_id is not null
  on conflict do nothing;

create or replace function public.is_event_director(p_event uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from church_event_directors where event_id = p_event and user_id = auth.uid())
      or exists (select 1 from church_events where id = p_event and director_id = auth.uid())
$$;

drop policy if exists cec_director on public.church_event_cues;
create policy cec_director on public.church_event_cues for all to authenticated
  using (public.is_event_director(event_id))
  with check (public.is_event_director(event_id) and exists (select 1 from public.church_events e where e.id = event_id and e.org_id = church_event_cues.org_id));
drop policy if exists cer_director on public.church_event_roteiro;
create policy cer_director on public.church_event_roteiro for all to authenticated
  using (public.is_event_director(event_id))
  with check (public.is_event_director(event_id) and exists (select 1 from public.church_events e where e.id = event_id and e.org_id = church_event_roteiro.org_id));

-- Quem deve receber a arte do roteiro do culto: escalados (escalas publicadas do dia, de todos os ministérios),
-- pastores (líder geral) e líderes de ministério. Só leitura; só o diretor escolhido do culto consegue consultar.
create or replace function public.roteiro_destinatarios(p_event uuid)
returns table (user_id uuid, nome text, telefone text, detalhe text)
language plpgsql stable security definer set search_path = public as $$
declare e church_events%rowtype;
begin
  select * into e from church_events where id = p_event;
  if not found or not public.is_event_director(p_event) then return; end if;
  return query
  with w as (
    select a.user_id, 'Escalado: ' || t.name as d
      from schedule_assignments a
      join schedules s on s.id = a.schedule_id and s.status = 'published' and s.org_id = e.org_id
      join teams t on t.id = a.team_id
     where s.church_event_id = e.id
        or (s.church_event_id is null and (s.starts_at at time zone 'America/Sao_Paulo')::date = (e.starts_at at time zone 'America/Sao_Paulo')::date)
    union
    select m.user_id, 'Líder: ' || t.name from team_members m join teams t on t.id = m.team_id
     where t.org_id = e.org_id and m.is_leader
    union
    select g.user_id, 'Pastor' from access_grants g where g.org_id = e.org_id and g.role_key = 'general_leader'
  )
  select w.user_id, coalesce(nullif(p.full_name, ''), 'Sem nome'), p.phone, string_agg(distinct w.d, ' · ' order by w.d)
    from w left join profiles p on p.id = w.user_id
   group by w.user_id, p.full_name, p.phone
   order by 2;
end $$;
revoke execute on function public.roteiro_destinatarios(uuid) from public, anon;
grant execute on function public.roteiro_destinatarios(uuid) to authenticated;
