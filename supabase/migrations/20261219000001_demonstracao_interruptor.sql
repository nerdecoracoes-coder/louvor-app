-- Interruptor da igreja de demonstração: liga, desliga e troca a senha do login "admin" da demonstração. Só o desenvolvedor usa.
-- Aditivo: cria uma tabela e duas funções; não altera dados de ninguém.
create extension if not exists pgcrypto;

create table if not exists public.demo_config (
  id int primary key default 1 check (id = 1),
  ativo boolean not null default true,
  senha_hash text,
  updated_at timestamptz not null default now()
);
alter table public.demo_config enable row level security;
revoke all on public.demo_config from anon, authenticated;

-- estado atual (só desenvolvedor)
create or replace function public.demo_status() returns jsonb
language plpgsql stable security definer set search_path = public, auth as $$
declare v_on boolean; v_exists boolean;
begin
  if not public.is_developer() then raise exception 'forbidden'; end if;
  select exists (select 1 from auth.users where email = 'admin@demo.somos.invalid') into v_exists;
  select coalesce((select ativo from public.demo_config where id = 1), true) into v_on;
  return jsonb_build_object('existe', v_exists, 'ativo', v_exists and v_on);
end $$;

-- liga/desliga e/ou troca a senha (só desenvolvedor). Desligar também encerra as sessões abertas do login.
create or replace function public.demo_set(p_ativo boolean default null, p_senha text default null) returns jsonb
language plpgsql security definer set search_path = public, auth, extensions as $$
declare v_uid uuid; v_hash text;
begin
  if not public.is_developer() then raise exception 'forbidden'; end if;
  select id into v_uid from auth.users where email = 'admin@demo.somos.invalid';
  if v_uid is null then raise exception 'demo_not_found'; end if;
  insert into public.demo_config (id) values (1) on conflict do nothing;
  if p_senha is not null then
    if length(p_senha) < 6 then raise exception 'senha_curta'; end if;
    v_hash := crypt(p_senha, gen_salt('bf', 10));
    update auth.users set encrypted_password = v_hash, updated_at = now() where id = v_uid;
    update public.demo_config set senha_hash = v_hash, updated_at = now() where id = 1;
  end if;
  if p_ativo is not null then
    update auth.users set banned_until = case when p_ativo then null else 'infinity'::timestamptz end where id = v_uid;
    update public.demo_config set ativo = p_ativo, updated_at = now() where id = 1;
    if not p_ativo then delete from auth.sessions where user_id = v_uid; end if;
  end if;
  return public.demo_status();
end $$;
revoke execute on function public.demo_status(), public.demo_set(boolean, text) from public, anon;
grant execute on function public.demo_status(), public.demo_set(boolean, text) to authenticated;
notify pgrst, 'reload schema';
