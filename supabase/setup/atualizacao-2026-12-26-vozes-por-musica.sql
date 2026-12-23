-- Vocal por música e diretores musicais (DM 1 e DM 2) da escala do Louvor.
-- Só acrescenta: uma tabela e duas colunas. Escalas existentes continuam funcionando.
alter table public.schedules add column if not exists dm1_user uuid references auth.users(id) on delete set null;
alter table public.schedules add column if not exists dm2_user uuid references auth.users(id) on delete set null;

create table if not exists public.schedule_song_voices (
  schedule_song_id uuid not null references public.schedule_songs(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  schedule_id uuid not null references public.schedules(id) on delete cascade,
  org_id uuid not null references public.organizations(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  voices text[] not null default '{}' check (voices <@ array['solista','ministro','soprano','contralto','tenor','volante']::text[]),
  updated_at timestamptz not null default now(),
  primary key (schedule_song_id, user_id)
);
create index if not exists ssv_schedule on public.schedule_song_voices (schedule_id);
alter table public.schedule_song_voices enable row level security;
revoke all on public.schedule_song_voices from anon;

drop policy if exists ssv_select on public.schedule_song_voices;
create policy ssv_select on public.schedule_song_voices for select to authenticated
  using (exists (select 1 from public.schedules s where s.id = schedule_id
                 and ((s.status = 'published' and (public.is_org_member(s.org_id) or public.is_team_member(s.team_id))) or public.can_manage_team(s.team_id))));
drop policy if exists ssv_write on public.schedule_song_voices;
create policy ssv_write on public.schedule_song_voices for all to authenticated
  using (public.can_manage_team(team_id))
  with check (public.can_manage_team(team_id)
              and exists (select 1 from public.schedules s where s.id = schedule_id and s.team_id = schedule_song_voices.team_id and s.org_id = schedule_song_voices.org_id));
