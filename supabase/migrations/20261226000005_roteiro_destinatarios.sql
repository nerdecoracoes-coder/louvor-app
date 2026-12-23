-- Quem deve receber a arte do roteiro do culto: escalados (escalas publicadas do dia, de todos os ministérios),
-- pastores (líder geral) e líderes de ministério. Só leitura; só o diretor escolhido do culto consegue consultar.
create or replace function public.roteiro_destinatarios(p_event uuid)
returns table (user_id uuid, nome text, telefone text, detalhe text)
language plpgsql stable security definer set search_path = public as $$
declare e church_events%rowtype;
begin
  select * into e from church_events where id = p_event;
  if not found or e.director_id is distinct from auth.uid() then return; end if;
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
