-- Roteiro do culto: criado pelo diretor de culto escolhido no evento da agenda.
-- Só acrescenta uma tabela. Por enquanto só o diretor daquele evento lê e escreve (o envio aos escalados vem depois).
create table if not exists public.church_event_cues (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.church_events(id) on delete cascade,
  org_id uuid not null references public.organizations(id) on delete cascade,
  position int not null default 0,
  at_time time,
  duration_min int check (duration_min is null or duration_min between 0 and 600),
  kind text not null default 'outro' check (kind in ('abertura','louvor','oracao','avisos','oferta','pregacao','video','ceia','encerramento','outro')),
  title text not null check (length(trim(title)) between 1 and 120),
  responsible text,
  notes text,
  created_at timestamptz not null default now()
);
create index if not exists church_event_cues_ev on public.church_event_cues (event_id, position);
alter table public.church_event_cues enable row level security;
revoke all on public.church_event_cues from anon;

drop policy if exists cec_director on public.church_event_cues;
create policy cec_director on public.church_event_cues for all to authenticated
  using (exists (select 1 from public.church_events e where e.id = event_id and e.director_id = auth.uid()))
  with check (exists (select 1 from public.church_events e where e.id = event_id and e.director_id = auth.uid() and e.org_id = church_event_cues.org_id));
