-- Família Somos: vínculo do insound (código por time, espelho do In Play) + autorização do canal ao vivo In Play ↔ insound.
-- Não altera nada do In Play. Ligar o produto numa igreja é passo manual (workflow "Produto da igreja") ou pelo desenvolvedor no app.

-- Só o desenvolvedor grava produtos pelo app (o administrador da igreja apenas lê, regra já existente).
drop policy if exists org_products_dev_write on public.org_products;
create policy org_products_dev_write on public.org_products for all to authenticated
  using (public.is_developer()) with check (public.is_developer());
drop policy if exists org_products_dev_select on public.org_products;
create policy org_products_dev_select on public.org_products for select to authenticated using (public.is_developer());

create table if not exists public.insound_team_codes (
  team_id uuid primary key references public.teams(id) on delete cascade,
  org_id uuid not null references public.organizations(id) on delete cascade,
  code text not null unique check (code ~ '^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$'),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  rotated_at timestamptz
);
alter table public.insound_team_codes enable row level security;

create table if not exists public.insound_links (
  user_id uuid not null references auth.users(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  org_id uuid not null references public.organizations(id) on delete cascade,
  linked_at timestamptz not null default now(),
  primary key (user_id, team_id)
);
create index if not exists insound_links_org_idx on public.insound_links (org_id, user_id);
alter table public.insound_links enable row level security;
drop policy if exists insound_links_select on public.insound_links;
create policy insound_links_select on public.insound_links for select to authenticated
  using (user_id = auth.uid() or public.inplay_is_leader(team_id));

create table if not exists public.insound_attempts (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  at timestamptz not null default now()
);
create index if not exists insound_attempts_idx on public.insound_attempts (user_id, at);
alter table public.insound_attempts enable row level security;

create or replace function public.insound_new_code() returns text language plpgsql volatile as $$
declare alpha constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; b bytea; r text; i int;
begin
  loop
    r := ''; b := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
    for i in 0..7 loop r := r || substr(alpha, 1 + (get_byte(b, i) % 31), 1); end loop;
    exit when not exists (select 1 from insound_team_codes where code = r);
  end loop;
  return r;
end $$;

create or replace function public.insound_check_team(p_team uuid) returns uuid
language plpgsql stable security definer set search_path = public as $$
declare v_org uuid; v_type text;
begin
  if auth.uid() is null then raise exception 'Entre na sua conta'; end if;
  select org_id, team_type into v_org, v_type from teams where id = p_team;
  if v_org is null or v_type not in ('louvor', 'multimidia') then raise exception 'Este time não pode usar o insound'; end if;
  if not public.inplay_is_leader(p_team) then raise exception 'Só líderes e administradores veem o código'; end if;
  if not public.org_product_active(v_org, 'insound') then raise exception 'Esta igreja não tem o insound ativo'; end if;
  return v_org;
end $$;

create or replace function public.insound_team_code(p_team uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v_org uuid := public.insound_check_team(p_team); v_code text;
begin
  select code into v_code from insound_team_codes where team_id = p_team;
  if v_code is null then
    v_code := public.insound_new_code();
    insert into insound_team_codes (team_id, org_id, code, created_by) values (p_team, v_org, v_code, auth.uid()) on conflict (team_id) do nothing;
    select code into v_code from insound_team_codes where team_id = p_team;
  end if;
  return public.inplay_fmt(v_code);
end $$;

create or replace function public.insound_rotate_code(p_team uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v_org uuid := public.insound_check_team(p_team); v_code text := public.insound_new_code();
begin
  insert into insound_team_codes (team_id, org_id, code, created_by) values (p_team, v_org, v_code, auth.uid())
    on conflict (team_id) do update set code = excluded.code, rotated_at = now();
  return public.inplay_fmt(v_code);
end $$;

create or replace function public.insound_redeem(p_code text) returns json
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_norm text := public.inplay_norm(p_code); v_team uuid; v_org uuid; r record;
begin
  if v_uid is null then raise exception 'Entre na sua conta'; end if;
  if (select count(*) from insound_attempts where user_id = v_uid and at > now() - interval '10 minutes') >= 10 then
    return json_build_object('ok', false, 'error', 'Muitas tentativas. Tente de novo em alguns minutos.');
  end if;
  select c.team_id, c.org_id into v_team, v_org from insound_team_codes c join teams t on t.id = c.team_id
    where c.code = v_norm and t.team_type in ('louvor', 'multimidia');
  if v_team is null then
    insert into insound_attempts (user_id) values (v_uid);
    return json_build_object('ok', false, 'error', 'Código inválido');
  end if;
  if not public.org_product_active(v_org, 'insound') then
    return json_build_object('ok', false, 'error', 'Esta igreja não tem o insound ativo');
  end if;
  insert into insound_links (user_id, team_id, org_id) values (v_uid, v_team, v_org) on conflict do nothing;
  select t.id as team_id, t.name as team_name, o.id as org_id, o.name as org_name, t.logo_url, t.accent_color into r
    from teams t join organizations o on o.id = t.org_id where t.id = v_team;
  return json_build_object('ok', true, 'team_id', r.team_id, 'team_name', r.team_name, 'org_id', r.org_id, 'org_name', r.org_name,
    'team_logo_url', r.logo_url, 'team_accent_color', r.accent_color, 'has_inplay', public.org_product_active(r.org_id, 'inplay'));
end $$;

create or replace function public.insound_my_links()
returns table (team_id uuid, team_name text, org_id uuid, org_name text, team_logo_url text, team_accent_color text, linked_at timestamptz, has_inplay boolean)
language sql stable security definer set search_path = public as $$
  select t.id, t.name, o.id, o.name, t.logo_url, t.accent_color, l.linked_at, public.org_product_active(o.id, 'inplay')
  from insound_links l join teams t on t.id = l.team_id join organizations o on o.id = t.org_id
  where l.user_id = auth.uid() and public.org_product_active(l.org_id, 'insound')
  order by o.name, t.name
$$;

create or replace function public.insound_unlink(p_team uuid) returns void
language sql security definer set search_path = public as $$
  delete from insound_links where user_id = auth.uid() and team_id = p_team
$$;

create or replace function public.insound_team_links(p_team uuid)
returns table (user_id uuid, display_name text, email text, linked_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.inplay_is_leader(p_team) then raise exception 'Só líderes e administradores'; end if;
  return query
    select l.user_id, coalesce(nullif(om.display_name, ''), nullif(p.full_name, ''), u.email::text), u.email::text, l.linked_at
    from insound_links l join auth.users u on u.id = l.user_id
    left join profiles p on p.id = l.user_id
    left join org_members om on om.org_id = l.org_id and om.user_id = l.user_id
    where l.team_id = p_team order by l.linked_at desc;
end $$;

create or replace function public.insound_revoke(p_team uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.inplay_is_leader(p_team) then raise exception 'Só líderes e administradores'; end if;
  delete from insound_links where team_id = p_team and user_id = p_user;
end $$;

-- Canal ao vivo palco:<org_id> (In Play dispara, insound mixa). Só autoriza; nada é guardado.
create or replace function public.palco_can_join(p_topic text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare v_org uuid;
begin
  if auth.uid() is null or p_topic is null then return false; end if;
  if p_topic !~* '^palco:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return false; end if;
  v_org := substr(p_topic, 7)::uuid;
  if not public.org_product_active(v_org, 'inplay') then return false; end if;
  return exists (select 1 from org_members where org_id = v_org and user_id = auth.uid())
      or exists (select 1 from inplay_links where org_id = v_org and user_id = auth.uid())
      or (exists (select 1 from insound_links where org_id = v_org and user_id = auth.uid()) and public.org_product_active(v_org, 'insound'));
exception when others then
  return false;
end $$;

revoke all on function public.insound_new_code(), public.insound_check_team(uuid), public.insound_team_code(uuid), public.insound_rotate_code(uuid),
  public.insound_redeem(text), public.insound_my_links(), public.insound_unlink(uuid), public.insound_team_links(uuid), public.insound_revoke(uuid, uuid),
  public.palco_can_join(text) from public, anon;
grant execute on function public.insound_team_code(uuid), public.insound_rotate_code(uuid), public.insound_redeem(text), public.insound_my_links(),
  public.insound_unlink(uuid), public.insound_team_links(uuid), public.insound_revoke(uuid, uuid), public.palco_can_join(text) to authenticated;

-- Regras do Realtime (só broadcast). Só se o recurso existir (no banco de teste local não existe).
do $$
begin
  if to_regclass('realtime.messages') is not null and to_regprocedure('realtime.topic()') is not null then
    execute 'drop policy if exists palco_select on realtime.messages';
    execute 'drop policy if exists palco_insert on realtime.messages';
    execute $p$create policy palco_select on realtime.messages for select to authenticated
      using (extension = 'broadcast' and public.palco_can_join(realtime.topic()))$p$;
    execute $p$create policy palco_insert on realtime.messages for insert to authenticated
      with check (extension = 'broadcast' and public.palco_can_join(realtime.topic()))$p$;
  else
    raise notice 'realtime.messages não existe aqui: regras do canal palco NÃO criadas';
  end if;
exception when others then
  raise notice 'Não foi possível criar as regras do canal palco: %', sqlerrm;
end $$;
