-- Diretor de culto: o administrador marca quem pode ser diretor; o evento da agenda indica o diretor escolhido.
-- Só acrescenta colunas (nada existente é alterado ou apagado).
alter table public.org_members add column if not exists worship_director boolean not null default false;
alter table public.church_events add column if not exists director_id uuid references auth.users(id) on delete set null;
