-- =====================================================================
-- Versão leve resiliente (20/12/2026)
-- Aditivo: nada é apagado. Erro passageiro do Drive (limite por minuto, 429, 5xx, rede) não conta tentativa
-- e volta para a fila em ~5 min; erro de verdade segue com a espera de 1 h, 2 h, 4 h... (até 5 tentativas).
-- Relógio próprio (pg_cron, a cada 10 min): dispara a light.yml se houver fila e avisa o administrador
-- quando uma faixa de música de escala das próximas 48 h fica mais de 30 min sem versão leve.
-- =====================================================================

alter table public.light_audio add column if not exists transient boolean not null default false;

-- Fila do conversor: igual à anterior (prioridade para as próximas escalas), com UMA regra nova: erro passageiro volta após 5 min.
create or replace function public.light_queue(p_limit int default 40)
returns table (org_id uuid, drive_file_id text, src text, name text, size bigint, format jsonb, song_title text)
language sql stable security definer set search_path = public as $$
  select q.org_id, q.drive_file_id, q.src, q.name, q.size, q.format, q.title from (
    select distinct on (pm.drive_file_id, coalesce(pm.md5, 's' || pm.size))
      pm.org_id, pm.drive_file_id, coalesce(pm.md5, 's' || pm.size) as src, pm.name, pm.size, pm.format, s.title, s.last_synced_at,
      (select min(sc.starts_at) from schedule_songs ss join schedules sc on sc.id = ss.schedule_id
        where ss.song_id = s.id and sc.starts_at >= now() - interval '1 day') as next_use
    from project_media pm
    join multitrack_projects p on p.id = pm.project_id and p.is_current
    join songs s on s.id = p.song_id and s.status = 'ready'
    left join light_audio la on la.drive_file_id = pm.drive_file_id and la.src = coalesce(pm.md5, 's' || pm.size)
    where la.drive_file_id is null
       or (la.key is null and la.transient and la.updated_at < now() - interval '5 minutes')
       or (la.key is null and not la.transient and la.attempts < 5 and la.updated_at < now() - interval '1 hour' * power(2, la.attempts))
    order by pm.drive_file_id, coalesce(pm.md5, 's' || pm.size), s.last_synced_at desc nulls last
  ) q
  order by q.next_use asc nulls last, q.last_synced_at desc nulls last
  limit greatest(1, least(p_limit, 500))
$$;
revoke all on function public.light_queue(int) from public, anon, authenticated;
grant execute on function public.light_queue(int) to service_role;

-- Libera faixas que ficaram presas por erro passageiro (só quem ainda não tem versão leve; erro de verdade não é tocado).
update public.light_audio
   set transient = true, attempts = 0, updated_at = now() - interval '10 minutes'
 where key is null and not transient
   and (error ~* 'quota exceeded|rate ?limit|too many requests|units per minute|total query cost|Google Drive (429|500|502|503|504)\y|timed out|timeout|ECONNRESET|ETIMEDOUT|fetch failed');

-- Um aviso por música a cada 6 h (evita repetir)
create table if not exists public.light_alerts (
  song_id uuid primary key references public.songs(id) on delete cascade,
  notified_at timestamptz not null default now()
);
alter table public.light_alerts enable row level security;
revoke all on public.light_alerts from anon, authenticated;

-- Avisa os administradores: faixa de música de escala publicada nas próximas 48 h (ou iniciada há menos de 2 h)
-- ainda sem versão leve 30 min depois da importação.
create or replace function public.light_watch() returns int
language plpgsql security definer set search_path = public as $$
declare r record; a uuid; n int := 0;
begin
  for r in
    select s.id as song_id, s.org_id, s.title, min(sc.starts_at) as quando, count(distinct pm.drive_file_id) as faltam
      from songs s
      join multitrack_projects p on p.song_id = s.id and p.is_current
      join project_media pm on pm.project_id = p.id
      left join light_audio la on la.drive_file_id = pm.drive_file_id and la.src = coalesce(pm.md5, 's' || pm.size) and la.key is not null
      join schedule_songs ss on ss.song_id = s.id
      join schedules sc on sc.id = ss.schedule_id and sc.status = 'published'
                       and sc.starts_at >= now() - interval '2 hours' and sc.starts_at <= now() + interval '48 hours'
     where s.status = 'ready' and la.drive_file_id is null and s.last_synced_at < now() - interval '30 minutes'
       and not exists (select 1 from light_alerts x where x.song_id = s.id and x.notified_at > now() - interval '6 hours')
     group by s.id, s.org_id, s.title
  loop
    for a in select user_id from org_members where org_id = r.org_id and role = 'admin' loop
      perform public.notify_user(a, r.org_id, 'light', 'Música sem versão leve: ' || r.title,
        r.faltam || ' faixa(s) ainda não têm a versão leve (escala em ' || to_char(r.quando at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI') || '). Estão sendo tentadas de novo automaticamente.',
        '#/musica/' || r.song_id, jsonb_build_object('song_id', r.song_id));
    end loop;
    insert into light_alerts (song_id, notified_at) values (r.song_id, now())
      on conflict (song_id) do update set notified_at = excluded.notified_at;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.light_watch() from public, anon, authenticated;

-- Chama a função drive-sync?mode=light-kick (mesmo endereço-base e segredo do push imediato). A função confere a fila e o GitHub.
create or replace function public.light_kick() returns void
language plpgsql security definer set search_path = public as $$
declare v_url text; v_secret text;
begin
  select value into v_url from push_cfg where key = 'url';
  select value into v_secret from push_cfg where key = 'secret';
  if v_url is null or v_secret is null then return; end if;
  perform net.http_post(url := regexp_replace(v_url, '/push-send$', '/drive-sync') || '?mode=light-kick',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secret), body := '{}'::jsonb, timeout_milliseconds := 8000);
end $$;
revoke execute on function public.light_kick() from public, anon, authenticated;

create or replace function public.light_tick() returns void
language plpgsql security definer set search_path = public as $$
begin
  begin perform public.light_kick(); exception when others then null; end;
  begin perform public.light_watch(); exception when others then null; end;
end $$;
revoke execute on function public.light_tick() from public, anon, authenticated;

do $$ begin
  create extension if not exists pg_cron;
  perform cron.unschedule('somos-light-tick') where exists (select 1 from cron.job where jobname = 'somos-light-tick');
  perform cron.schedule('somos-light-tick', '*/10 * * * *', 'select public.light_tick()');
exception when others then raise notice 'pg_cron indisponível: %', sqlerrm;
end $$;

-- Verificação (deve retornar true)
select exists (select 1 from information_schema.columns where table_name = 'light_audio' and column_name = 'transient')
   and to_regclass('public.light_alerts') is not null
   and to_regprocedure('public.light_tick()') is not null
   and exists (select 1 from cron.job where jobname = 'somos-light-tick') as light_resiliente_ok;
