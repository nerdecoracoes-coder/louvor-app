-- Arte do roteiro do culto: artes enviadas pela igreja, arte padrão da igreja e arte personalizada de cada culto.
-- Só acrescenta tabelas e uma função; nada existente muda.
create or replace function public.is_worship_director(p_org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from org_members where org_id = p_org and user_id = auth.uid() and worship_director)
$$;

create table if not exists public.roteiro_artes (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  url text not null check (length(url) <= 600),
  path text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.roteiro_artes enable row level security;
revoke all on public.roteiro_artes from anon;
drop policy if exists ra_select on public.roteiro_artes;
create policy ra_select on public.roteiro_artes for select to authenticated using (public.is_org_member(org_id));
drop policy if exists ra_write on public.roteiro_artes;
create policy ra_write on public.roteiro_artes for all to authenticated
  using (public.is_org_admin(org_id) or public.is_worship_director(org_id))
  with check (public.is_org_admin(org_id) or public.is_worship_director(org_id));

create table if not exists public.church_roteiro_settings (
  org_id uuid primary key references public.organizations(id) on delete cascade,
  default_art text check (default_art is null or length(default_art) <= 80),
  updated_at timestamptz not null default now()
);
alter table public.church_roteiro_settings enable row level security;
revoke all on public.church_roteiro_settings from anon;
drop policy if exists crs_select on public.church_roteiro_settings;
create policy crs_select on public.church_roteiro_settings for select to authenticated using (public.is_org_member(org_id));
drop policy if exists crs_write on public.church_roteiro_settings;
create policy crs_write on public.church_roteiro_settings for all to authenticated
  using (public.is_org_admin(org_id) or public.is_worship_director(org_id))
  with check (public.is_org_admin(org_id) or public.is_worship_director(org_id));

create table if not exists public.church_event_roteiro (
  event_id uuid primary key references public.church_events(id) on delete cascade,
  org_id uuid not null references public.organizations(id) on delete cascade,
  art text check (art is null or length(art) <= 80),
  updated_at timestamptz not null default now()
);
alter table public.church_event_roteiro enable row level security;
revoke all on public.church_event_roteiro from anon;
drop policy if exists cer_director on public.church_event_roteiro;
create policy cer_director on public.church_event_roteiro for all to authenticated
  using (exists (select 1 from public.church_events e where e.id = event_id and e.director_id = auth.uid()))
  with check (exists (select 1 from public.church_events e where e.id = event_id and e.director_id = auth.uid() and e.org_id = church_event_roteiro.org_id));
