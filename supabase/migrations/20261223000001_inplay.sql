-- Família Somos: produtos contratados pela igreja + vínculo do In Play com times de louvor por código.
-- Só leitura para o In Play (nada de escrita nas músicas/multitracks). Nenhuma igreja é ligada aqui:
-- ligar um produto é um passo manual (workflow "Produto da igreja").

-- 1) Produtos contratados (inplay, insound, ... qualquer app da família Somos)
create table if not exists public.org_products (
  org_id uuid not null references public.organizations(id) on delete cascade,
  product text not null check (product ~ '^[a-z0-9_-]{2,40}$'),
  status text not null default 'active' check (status in ('active','trial','canceled')),
  valid_until date,
  created_at timestamptz not null default now(),
  unique (org_id, product)
);
alter table public.org_products enable row level security;
drop policy if exists org_products_select on public.org_products;
create policy org_products_select on public.org_products for select to authenticated using (public.is_org_member(org_id));

create or replace function public.org_product_active(p_org uuid, p_product text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from org_products
    where org_id = p_org and product = p_product and status in ('active','trial')
      and (valid_until is null or valid_until >= (now() at time zone 'America/Sao_Paulo')::date))
$$;

-- 2) Código do In Play de cada time de louvor (sem acesso direto: só pelas funções)
create table if not exists public.inplay_team_codes (
  team_id uuid primary key references public.teams(id) on delete cascade,
  org_id uuid not null references public.organizations(id) on delete cascade,
  code text not null unique check (code ~ '^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$'),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  rotated_at timestamptz
);
alter table public.inplay_team_codes enable row level security;

-- 3) Vínculos
create table if not exists public.inplay_links (
  user_id uuid not null references auth.users(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  org_id uuid not null references public.organizations(id) on delete cascade,
  linked_at timestamptz not null default now(),
  primary key (user_id, team_id)
);
create index if not exists inplay_links_org_idx on public.inplay_links (org_id, user_id);
alter table public.inplay_links enable row level security;
create or replace function public.inplay_is_leader(p_team uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from team_members where team_id = p_team and user_id = auth.uid() and is_leader)
      or exists (select 1 from teams t where t.id = p_team and public.is_org_admin(t.org_id))
$$;
drop policy if exists inplay_links_select on public.inplay_links;
create policy inplay_links_select on public.inplay_links for select to authenticated
  using (user_id = auth.uid() or public.inplay_is_leader(team_id));

-- tentativas erradas (limite contra adivinhação de códigos)
create table if not exists public.inplay_attempts (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  at timestamptz not null default now()
);
create index if not exists inplay_attempts_idx on public.inplay_attempts (user_id, at);
alter table public.inplay_attempts enable row level security;

-- 4) Funções ------------------------------------------------------------------------------------
create or replace function public.inplay_norm(p text) returns text language sql immutable as $$
  select upper(regexp_replace(coalesce(p, ''), '[^A-Za-z0-9]', '', 'g'))
$$;
create or replace function public.inplay_fmt(p text) returns text language sql immutable as $$
  select substr(p, 1, 4) || '-' || substr(p, 5, 4)
$$;
create or replace function public.inplay_new_code() returns text language plpgsql volatile as $$
declare alpha constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; b bytea; r text; i int;
begin
  loop
    r := ''; b := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
    for i in 0..7 loop r := r || substr(alpha, 1 + (get_byte(b, i) % 31), 1); end loop;
    exit when not exists (select 1 from inplay_team_codes where code = r);
  end loop;
  return r;
end $$;

-- confere time de louvor, líder/admin e produto ativo; devolve a org
create or replace function public.inplay_check_team(p_team uuid) returns uuid
language plpgsql stable security definer set search_path = public as $$
declare v_org uuid; v_type text;
begin
  if auth.uid() is null then raise exception 'Entre na sua conta'; end if;
  select org_id, team_type into v_org, v_type from teams where id = p_team;
  if v_org is null or v_type is distinct from 'louvor' then raise exception 'Este time não é de louvor'; end if;
  if not public.inplay_is_leader(p_team) then raise exception 'Só líderes e administradores veem o código'; end if;
  if not public.org_product_active(v_org, 'inplay') then raise exception 'Esta igreja não tem o In Play ativo'; end if;
  return v_org;
end $$;

create or replace function public.inplay_team_code(p_team uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v_org uuid := public.inplay_check_team(p_team); v_code text;
begin
  select code into v_code from inplay_team_codes where team_id = p_team;
  if v_code is null then
    v_code := public.inplay_new_code();
    insert into inplay_team_codes (team_id, org_id, code, created_by) values (p_team, v_org, v_code, auth.uid())
      on conflict (team_id) do nothing;
    select code into v_code from inplay_team_codes where team_id = p_team;
  end if;
  return public.inplay_fmt(v_code);
end $$;

create or replace function public.inplay_rotate_code(p_team uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v_org uuid := public.inplay_check_team(p_team); v_code text := public.inplay_new_code();
begin
  insert into inplay_team_codes (team_id, org_id, code, created_by) values (p_team, v_org, v_code, auth.uid())
    on conflict (team_id) do update set code = excluded.code, rotated_at = now();
  return public.inplay_fmt(v_code);
end $$;

-- Devolve sempre json: {ok:true, team_id, ...} ou {ok:false, error:"..."} (assim a tentativa errada fica registrada)
create or replace function public.inplay_redeem(p_code text) returns json
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_norm text := public.inplay_norm(p_code); v_team uuid; v_org uuid; r record;
begin
  if v_uid is null then raise exception 'Entre na sua conta'; end if;
  if (select count(*) from inplay_attempts where user_id = v_uid and at > now() - interval '10 minutes') >= 10 then
    return json_build_object('ok', false, 'error', 'Muitas tentativas. Tente de novo em alguns minutos.');
  end if;
  select c.team_id, c.org_id into v_team, v_org from inplay_team_codes c join teams t on t.id = c.team_id
    where c.code = v_norm and t.team_type = 'louvor';
  if v_team is null then
    insert into inplay_attempts (user_id) values (v_uid);
    return json_build_object('ok', false, 'error', 'Código inválido');
  end if;
  if not public.org_product_active(v_org, 'inplay') then
    return json_build_object('ok', false, 'error', 'Esta igreja não tem o In Play ativo');
  end if;
  insert into inplay_links (user_id, team_id, org_id) values (v_uid, v_team, v_org) on conflict do nothing;
  select t.id as team_id, t.name as team_name, o.id as org_id, o.name as org_name, t.logo_url, t.accent_color into r
    from teams t join organizations o on o.id = t.org_id where t.id = v_team;
  return json_build_object('ok', true, 'team_id', r.team_id, 'team_name', r.team_name, 'org_id', r.org_id, 'org_name', r.org_name,
    'team_logo_url', r.logo_url, 'team_accent_color', r.accent_color);
end $$;

create or replace function public.inplay_my_teams()
returns table (team_id uuid, team_name text, org_id uuid, org_name text, team_logo_url text, team_accent_color text, linked_at timestamptz)
language sql stable security definer set search_path = public as $$
  select t.id, t.name, o.id, o.name, t.logo_url, t.accent_color, l.linked_at
  from inplay_links l join teams t on t.id = l.team_id join organizations o on o.id = t.org_id
  where l.user_id = auth.uid() and public.org_product_active(l.org_id, 'inplay')
  order by o.name, t.name
$$;

create or replace function public.inplay_unlink(p_team uuid) returns void
language sql security definer set search_path = public as $$
  delete from inplay_links where user_id = auth.uid() and team_id = p_team
$$;

create or replace function public.inplay_team_links(p_team uuid)
returns table (user_id uuid, display_name text, email text, linked_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.inplay_is_leader(p_team) then raise exception 'Só líderes e administradores'; end if;
  return query
    select l.user_id, coalesce(nullif(om.display_name, ''), nullif(p.full_name, ''), u.email::text), u.email::text, l.linked_at
    from inplay_links l join auth.users u on u.id = l.user_id
    left join profiles p on p.id = l.user_id
    left join org_members om on om.org_id = l.org_id and om.user_id = l.user_id
    where l.team_id = p_team order by l.linked_at desc;
end $$;

create or replace function public.inplay_revoke(p_team uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.inplay_is_leader(p_team) then raise exception 'Só líderes e administradores'; end if;
  delete from inplay_links where team_id = p_team and user_id = p_user;
end $$;

create or replace function public.inplay_schedules(p_team uuid, p_from timestamptz default now() - interval '12 hours') returns json
language plpgsql stable security definer set search_path = public as $$
declare v_org uuid;
begin
  if auth.uid() is null then raise exception 'Entre na sua conta'; end if;
  select org_id into v_org from teams where id = p_team;
  if v_org is null then return '[]'::json; end if;
  if not (exists (select 1 from inplay_links where user_id = auth.uid() and team_id = p_team)
          or public.is_team_member(p_team)) then
    raise exception 'Você não está vinculado a este time';
  end if;
  if not public.org_product_active(v_org, 'inplay') then raise exception 'Esta igreja não tem o In Play ativo'; end if;
  return coalesce((
    select json_agg(json_build_object(
      'id', s.id, 'title', s.title, 'starts_at', s.starts_at, 'location', s.location,
      'songs', coalesce((
        select json_agg(json_build_object(
          'position', ss.position, 'song_id', ss.song_id, 'title', ss.title_snapshot,
          'artist', coalesce(ss.artist_snapshot, so.artist), 'song_key', ss.song_key, 'bpm', so.bpm,
          'cover_url', so.cover_url, 'current_project_id', so.current_project_id, 'status', so.status) order by ss.position)
        from schedule_songs ss left join songs so on so.id = ss.song_id where ss.schedule_id = s.id), '[]'::json)
    ) order by s.starts_at)
    from schedules s where s.team_id = p_team and s.status = 'published' and s.starts_at >= p_from), '[]'::json);
end $$;

-- 5) Acesso de LEITURA às multitracks para quem tem vínculo In Play (igreja com In Play ativo)
create or replace function public.inplay_reader(p_org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and exists (select 1 from inplay_links where user_id = auth.uid() and org_id = p_org)
     and public.org_product_active(p_org, 'inplay')
$$;
drop policy if exists songs_select on public.songs;
create policy songs_select on public.songs for select to authenticated using (public.has_repertoire(org_id) or public.inplay_reader(org_id));
drop policy if exists mp_select on public.multitrack_projects;
drop policy if exists pt_select on public.project_tracks;
drop policy if exists pm_select on public.project_markers;
drop policy if exists pme_select on public.project_media;
create policy mp_select on public.multitrack_projects for select to authenticated using (public.has_repertoire(org_id) or public.inplay_reader(org_id));
create policy pt_select on public.project_tracks for select to authenticated using (public.has_repertoire(org_id) or public.inplay_reader(org_id));
create policy pm_select on public.project_markers for select to authenticated using (public.has_repertoire(org_id) or public.inplay_reader(org_id));
create policy pme_select on public.project_media for select to authenticated using (public.has_repertoire(org_id) or public.inplay_reader(org_id));
create or replace function public.can_read_drive_file(p_file_id text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from project_media pm where pm.drive_file_id = p_file_id
                 and (has_repertoire(pm.org_id) or public.inplay_reader(pm.org_id)))
$$;

-- permissões: só usuários logados (nada para anônimos)
revoke all on function public.inplay_is_leader(uuid), public.inplay_check_team(uuid), public.inplay_team_code(uuid), public.inplay_rotate_code(uuid),
  public.inplay_redeem(text), public.inplay_my_teams(), public.inplay_unlink(uuid), public.inplay_team_links(uuid), public.inplay_revoke(uuid, uuid),
  public.inplay_schedules(uuid, timestamptz), public.inplay_reader(uuid), public.org_product_active(uuid, text), public.inplay_new_code() from public, anon;
grant execute on function public.inplay_is_leader(uuid), public.inplay_team_code(uuid), public.inplay_rotate_code(uuid), public.inplay_redeem(text),
  public.inplay_my_teams(), public.inplay_unlink(uuid), public.inplay_team_links(uuid), public.inplay_revoke(uuid, uuid),
  public.inplay_schedules(uuid, timestamptz), public.org_product_active(uuid, text) to authenticated;
