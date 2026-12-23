-- Música instrumental na escala: sem vocal nenhum (só uma coluna nova; nada existente muda)
alter table schedule_songs add column if not exists instrumental boolean not null default false;
