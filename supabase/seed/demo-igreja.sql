-- Igreja de demonstração (fictícia): tudo genérico, para apresentar o Somos a pastores.
-- Pode ser rodada de novo a qualquer momento: apaga a igreja de demonstração e as contas fictícias e recria tudo com datas a partir de hoje.
-- Entrada da demonstração (usuário e senha, sem precisar de e-mail): admin / admin123. Os pontos de vista (líder, servo, membro) vêm do "Ver como" dentro do app.
-- Só roda como administrador do banco (workflow "Montar igreja de demonstração"). As pessoas são contas sem senha (ninguém entra com elas), exceto a entrada da demonstração acima.
-- A igreja não tem nenhum membro real e fica fora do perfil do desenvolvedor: só se entra nela com a entrada acima.
do $demo$
declare
  v_org uuid := gen_random_uuid();
  v_name constant text := 'Igreja Vida Nova (Demonstração)';
  v_nome text[] := array['Marcos Almeida','Helena Almeida','Rafael Monteiro','Camila Rocha','Bruno Tavares','Larissa Nogueira','Diego Fernandes','Tiago Lima','Patrícia Campos','Antônio Barros','Neuza Ferreira','Gustavo Pereira','Juliana Castro','Renata Duarte','Amanda Souza','Carlos Eduardo Dias','Fernanda Lopes','Lucas Martins','Beatriz Santos','Joaquim Vieira','Maria das Graças','Paulo Mendes'];
  v_u uuid[] := '{}';
  v_id uuid; v_i int;
  t_louvor uuid; t_mm uuid; t_rec uuid; t_dia uuid; t_inf uuid;
  v_dom date := current_date + case when extract(dow from current_date)::int = 0 then 7 else 7 - extract(dow from current_date)::int end;
  v_hash jsonb := jsonb_build_object('admin', '$2b$10$Meo/LVfg2K6Zo4FClKPJKOyZ6CaGUru.58Lwa8/n0BcETy3b5YAmO',
    'x', '');
  v_who text; v_cfg record;
begin
  select * into v_cfg from public.demo_config where id = 1;   -- lembra se estava desligada e a senha trocada
  delete from public.organizations where name = v_name;
  delete from auth.users where email like '%@demo.somos.invalid';

  -- pessoas (contas sem senha e sem como entrar)
  for v_i in 1..array_length(v_nome, 1) loop
    v_id := gen_random_uuid(); v_u := v_u || v_id;
    v_who := case v_i when 1 then 'admin' end;
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, banned_until,
      confirmation_token, recovery_token, email_change, email_change_token_new, email_change_token_current, phone_change, phone_change_token, reauthentication_token)
    values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', format('%s@demo.somos.invalid', coalesce(v_who, 'pessoa' || v_i)), coalesce(case when v_who = 'admin' then v_cfg.senha_hash end, v_hash->>v_who, ''), now(),
            '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', v_nome[v_i]), now(), now(), case when v_who = 'admin' and v_cfg.ativo is false then 'infinity'::timestamptz end, '', '', '', '', '', '', '', '');
    update public.profiles set avatar_url = format('app/assets/demo/retrato-%s.jpg', lpad(case when v_i = 22 then 25 else v_i end::text, 2, '0')),
      city = (array['São Paulo','Campinas','Niterói','Belo Horizonte','Goiânia'])[1 + (v_i % 5)],
      birth_date = make_date(1960 + (v_i * 7) % 40, 1 + (v_i % 12), 1 + (v_i * 3) % 27)
      where id = v_id;
  end loop;

  insert into public.organizations (id, name, subtitle, accent_color, logo_url, created_by, public_page) values (v_org, v_name, 'Uma igreja de exemplo para apresentar o Somos', '#3753D1', 'app/assets/demo/capa-12.jpg', v_u[1], true);
  insert into public.org_members (org_id, user_id, role, display_name)
    select v_org, v_u[n], case when n in (1, 2) then 'admin' else 'member' end, v_nome[n] from generate_subscripts(v_u, 1) n;
  update public.org_members set church_title = 'Pastor presidente', church_rank = 1 where org_id = v_org and user_id = v_u[1];
  update public.org_members set church_title = 'Pastora', church_rank = 2 where org_id = v_org and user_id = v_u[2];
  update public.org_members set church_title = 'Pastor de louvor', church_rank = 3 where org_id = v_org and user_id = v_u[3];
  update public.org_members set church_title = 'Diácono', church_rank = 4 where org_id = v_org and user_id = v_u[10];

  -- funções do louvor (as dos outros tipos de time nascem com o time)
  insert into public.music_roles (org_id, name, sort, team_type)
    select v_org, n, o, 'louvor' from unnest(array['Ministro','Vocal masculino','Vocal feminino','Soprano','Contralto','Tenor','Violão','Guitarra','Baixo','Teclado','Bateria','Volante']) with ordinality as x(n, o);

  -- times
  insert into public.teams (org_id, name, description, team_type, logo_url, created_by) values (v_org, 'Louvor', 'Ministério de louvor e adoração', 'louvor', 'app/assets/demo/capa-02.jpg', v_u[1]) returning id into t_louvor;
  insert into public.teams (org_id, name, description, team_type, logo_url, created_by) values (v_org, 'Multimídia', 'Som, projeção e transmissão', 'multimidia', 'app/assets/demo/capa-04.jpg', v_u[1]) returning id into t_mm;
  insert into public.teams (org_id, name, description, team_type, logo_url, created_by) values (v_org, 'Recepção', 'Acolhimento na porta e na área de visitantes', 'outro', 'app/assets/demo/capa-06.jpg', v_u[1]) returning id into t_rec;
  insert into public.teams (org_id, name, description, team_type, logo_url, created_by) values (v_org, 'Diáconos', 'Serviço e cuidado durante os cultos', 'diaconal', 'app/assets/demo/capa-11.jpg', v_u[1]) returning id into t_dia;
  insert into public.teams (org_id, name, description, team_type, logo_url, created_by) values (v_org, 'Ministério Infantil', 'Crianças de 0 a 11 anos', 'infantil', 'app/assets/demo/capa-05.jpg', v_u[1]) returning id into t_inf;

  -- integrantes: (time, pessoa, líder?, função)
  create temp table _tm (team uuid, n int, lider boolean, papel text) on commit drop;
  insert into _tm values
    (t_louvor,3,true,'Ministro'),(t_louvor,4,false,'Vocal feminino'),(t_louvor,5,false,'Guitarra'),(t_louvor,6,false,'Teclado'),(t_louvor,7,false,'Bateria'),(t_louvor,8,false,'Baixo'),(t_louvor,18,false,'Violão'),(t_louvor,19,false,'Vocal feminino'),
    (t_mm,12,true,'Direção'),(t_mm,13,false,'Projeção'),(t_mm,16,false,'Transmissão/Corte'),(t_mm,18,false,'Câmera 2'),
    (t_rec,9,true,null),(t_rec,17,false,null),(t_rec,20,false,null),(t_rec,21,false,null),
    (t_dia,10,true,'Coordenação'),(t_dia,11,false,'Ofertório'),(t_dia,20,false,'Portaria'),(t_dia,16,false,'Estacionamento'),
    (t_inf,14,true,'Coordenação'),(t_inf,15,false,'Professor(a)'),(t_inf,17,false,'Auxiliar');
  insert into public.team_members (team_id, user_id, org_id, is_leader) select team, v_u[n], v_org, lider from _tm;
  insert into public.team_member_roles (team_id, user_id, role_id, org_id)
    select m.team, v_u[m.n], r.id, v_org from _tm m join public.music_roles r on r.org_id = v_org and r.name = m.papel and r.team_type = (select team_type from public.teams where id = m.team) where m.papel is not null
    on conflict do nothing;

  -- músicas da demonstração: 4 do acervo real (as mais completas: faixas separadas, versão leve e mais de uma versão). Só entram se existirem neste banco.
  -- Copia o cadastro, as versões e as faixas; o áudio continua o mesmo (a versão leve é achada pelo arquivo, não pela igreja).
  create temp table _ms on commit drop as
    select distinct on (s.title) s.id old_id, gen_random_uuid() new_id, s.current_project_id old_proj, gen_random_uuid() new_proj
    from public.songs s join public.organizations o on o.id = s.org_id
    where o.name not like '%(Demonstração)' and s.status = 'ready' and s.current_project_id is not null
      and ((s.title = 'Clamo Jesus' and s.artist ilike 'Paulo Cesar Baruk%') or (s.title = 'Gratidão' and s.artist = 'Get Worship')
        or (s.title = 'Escudo' and s.artist = 'Carol Braga') or (s.title = 'Escape' and s.artist ilike 'Renascer Prais%'))
    order by s.title, s.created_at;
  insert into public.songs (id, org_id, title, artist, song_key, bpm, duration_sec, youtube_url, chords_url, links, cover_url, lyrics, source, status, classification, album, notes, created_by)
    select m.new_id, v_org, s.title, s.artist, s.song_key, s.bpm, s.duration_sec, s.youtube_url, s.chords_url, s.links, s.cover_url, s.lyrics, 'manual', s.status, s.classification, s.album, s.notes, v_u[3]
    from _ms m join public.songs s on s.id = m.old_id;
  insert into public.multitrack_projects (id, org_id, song_id, version, is_current, fingerprint, rpp_file_id, rpp_name, rpp_modified_time, tempo, time_sig_num, time_sig_den, sample_rate, length_sec, master, warnings, lyrics_raw, raw)
    select m.new_proj, v_org, m.new_id, p.version, true, p.fingerprint, p.rpp_file_id, p.rpp_name, p.rpp_modified_time, p.tempo, p.time_sig_num, p.time_sig_den, p.sample_rate, p.length_sec, p.master, p.warnings, p.lyrics_raw, p.raw
    from _ms m join public.multitrack_projects p on p.id = m.old_proj;
  insert into public.project_tracks (project_id, org_id, idx, guid, name, kind, volume, pan, muted, soloed, phase_invert, color, folder_depth, parent_idx, sends_to_parent, items, warnings)
    select m.new_proj, v_org, t.idx, t.guid, t.name, t.kind, t.volume, t.pan, t.muted, t.soloed, t.phase_invert, t.color, t.folder_depth, t.parent_idx, t.sends_to_parent, t.items, t.warnings
    from _ms m join public.project_tracks t on t.project_id = m.old_proj;
  insert into public.project_media (project_id, org_id, drive_file_id, name, rel_path, mime, size, md5, format)
    select m.new_proj, v_org, x.drive_file_id, x.name, x.rel_path, x.mime, x.size, x.md5, x.format
    from _ms m join public.project_media x on x.project_id = m.old_proj;
  update public.songs s set current_project_id = m.new_proj from _ms m where s.id = m.new_id;
  insert into public.song_versions (song_id, org_id, name, song_key, bpm, duration_sec, classification, links, notes, position, created_by)
    select m.new_id, v_org, v.name, v.song_key, v.bpm, v.duration_sec, v.classification, v.links, v.notes, v.position, v_u[3]
    from _ms m join public.song_versions v on v.song_id = m.old_id;

  -- agenda da igreja
  insert into public.church_events (org_id, title, description, location, starts_at, ends_at, kind, created_by) values
    (v_org, 'Culto de domingo', 'Culto da família', 'Templo principal', (v_dom + time '18:00') at time zone 'America/Sao_Paulo', (v_dom + time '20:00') at time zone 'America/Sao_Paulo', 'culto', v_u[1]),
    (v_org, 'Culto de domingo', 'Culto da família', 'Templo principal', (v_dom + 7 + time '18:00') at time zone 'America/Sao_Paulo', (v_dom + 7 + time '20:00') at time zone 'America/Sao_Paulo', 'culto', v_u[1]),
    (v_org, 'Estudo bíblico', 'Estudo semanal', 'Sala 2', ((v_dom + 3) + time '19:30') at time zone 'America/Sao_Paulo', ((v_dom + 3) + time '21:00') at time zone 'America/Sao_Paulo', 'Reunião', v_u[2]),
    (v_org, 'Café com os jovens', 'Encontro mensal da juventude', 'Salão', ((v_dom - 1) + 14 + time '16:00') at time zone 'America/Sao_Paulo', ((v_dom - 1) + 14 + time '18:00') at time zone 'America/Sao_Paulo', 'Reunião', v_u[3]),
    (v_org, 'Batismo', 'Batismo de novos membros', 'Templo principal', (v_dom + 14 + time '17:00') at time zone 'America/Sao_Paulo', (v_dom + 14 + time '19:00') at time zone 'America/Sao_Paulo', 'culto', v_u[1]),
    (v_org, 'Reunião de líderes', 'Alinhamento dos ministérios', 'Sala da liderança', ((v_dom + 5) + time '20:00') at time zone 'America/Sao_Paulo', ((v_dom + 5) + time '21:30') at time zone 'America/Sao_Paulo', 'Reunião', v_u[1]);

  -- avisos
  insert into public.announcements (org_id, title, body, tag, status, audience, pinned, created_by, event_at, image_url) values
    (v_org, 'Bem-vindo à Igreja Vida Nova', 'Este é um ambiente de demonstração com informações fictícias. Aqui você vê como a igreja se organiza no Somos.', 'Aviso', 'published', 'all', true, v_u[1], null, 'app/assets/demo/capa-01.jpg'),
    (v_org, 'Batismo no próximo mês', 'Quem deseja ser batizado procure a secretaria até o fim do mês. Teremos uma aula preparatória.', 'Evento', 'published', 'all', false, v_u[2], (v_dom + 14 + time '17:00') at time zone 'America/Sao_Paulo', 'app/assets/demo/capa-08.jpg'),
    (v_org, 'Café com os jovens', 'Traga um amigo! Haverá lanche, música e uma conversa leve.', 'Reunião', 'published', 'all', false, v_u[3], ((v_dom - 1) + 14 + time '16:00') at time zone 'America/Sao_Paulo', 'app/assets/demo/aviso-02.jpg'),
    (v_org, 'Campanha de alimentos', 'Estamos recolhendo alimentos não perecíveis para famílias da comunidade. Entregue na recepção.', 'Aviso', 'published', 'all', false, v_u[1], null, 'app/assets/demo/aviso-01.jpg');

  -- escalas publicadas: (time, título, dia, hora, tipo)
  create temp table _es (team uuid, titulo text, dia date, hora time, tipo text) on commit drop;
  insert into _es values
    (t_louvor,'Culto de domingo', v_dom, '18:00','culto'),(t_louvor,'Culto de domingo', v_dom + 7, '18:00','culto'),(t_louvor,'Culto de domingo', v_dom + 14, '17:00','culto'),
    (t_mm,'Culto de domingo', v_dom, '17:30','culto'),(t_mm,'Culto de domingo', v_dom + 7, '17:30','culto'),
    (t_rec,'Culto de domingo', v_dom, '17:30','culto'),(t_rec,'Culto de domingo', v_dom + 7, '17:30','culto'),
    (t_dia,'Culto de domingo', v_dom, '17:30','culto'),
    (t_inf,'Escola bíblica infantil', v_dom, '17:45','culto'),(t_inf,'Escola bíblica infantil', v_dom + 7, '17:45','culto');
  for v_i in 1..(select count(*) from _es) loop
    declare e record; sid uuid := gen_random_uuid();
    begin
      select * into e from (select *, row_number() over () rn from _es) x where rn = v_i;
      insert into public.schedules (id, org_id, team_id, title, event_type, starts_at, ends_at, location, status, created_by, published_at)
        values (sid, v_org, e.team, e.titulo, e.tipo, (e.dia + e.hora) at time zone 'America/Sao_Paulo', (e.dia + e.hora + interval '2 hours') at time zone 'America/Sao_Paulo', 'Templo principal', 'published',
                (select user_id from public.team_members where team_id = e.team and is_leader limit 1), now());
      insert into public.schedule_assignments (schedule_id, org_id, team_id, user_id, role_id, role_name)
        select sid, v_org, e.team, m.user_id, r.id, coalesce(r.name, 'Integrante')
        from public.team_members m
        left join lateral (select tr.role_id, mr.id, mr.name from public.team_member_roles tr join public.music_roles mr on mr.id = tr.role_id where tr.team_id = m.team_id and tr.user_id = m.user_id limit 1) r on true
        where m.team_id = e.team;
    end;
  end loop;

  -- repertório dos cultos do Louvor (cada culto leva 3 das músicas)
  insert into public.schedule_songs (schedule_id, org_id, team_id, song_id, position, title_snapshot, artist_snapshot, song_key, bpm)
    select sc.id, v_org, t_louvor, so.id, (row_number() over (partition by sc.id order by so.title) - 1)::int, so.title, so.artist, so.song_key, so.bpm
    from (select id, row_number() over (order by starts_at) rn from public.schedules where team_id = t_louvor) sc
    join (select *, row_number() over (order by title) sn from public.songs where org_id = v_org) so on ((so.sn + sc.rn) % 4) <> 0;

  -- indisponibilidades (cada uma pertence a um time)
  insert into public.unavailability (org_id, user_id, team_id, start_date, end_date, all_day, note) values
    (v_org, v_u[5], t_louvor, v_dom + 21, v_dom + 21, true, 'Viagem'),
    (v_org, v_u[4], t_louvor, v_dom + 28, v_dom + 28, true, 'Compromisso de família'),
    (v_org, v_u[6], t_louvor, v_dom + 12, v_dom + 13, true, 'Trabalho'),
    (v_org, v_u[7], t_louvor, v_dom + 21, v_dom + 21, true, null),
    (v_org, v_u[12], t_mm, v_dom + 28, v_dom + 28, true, 'Viagem');

  -- conversa do time de louvor
  insert into public.messages (org_id, team_id, user_id, kind, body, created_at) values
    (v_org, t_louvor, v_u[3], 'text', 'Bom dia, time! A escala de domingo já está publicada. Confirmem por favor.', now() - interval '2 days'),
    (v_org, t_louvor, v_u[4], 'text', 'Confirmado! Posso chegar 30 minutos antes para passar a voz.', now() - interval '2 days' + interval '8 minutes'),
    (v_org, t_louvor, v_u[5], 'text', 'Confirmado também. Levo o pedal novo para testar.', now() - interval '1 day 20 hours'),
    (v_org, t_louvor, v_u[7], 'text', 'Fechado. Ensaio na quinta, 19h30?', now() - interval '1 day 18 hours'),
    (v_org, t_louvor, v_u[3], 'text', 'Quinta, 19h30. Vamos repassar as músicas novas. Deus abençoe!', now() - interval '1 day 17 hours'),
    (v_org, t_louvor, v_u[6], 'text', 'Amém! 🙏', now() - interval '1 day 16 hours');

  -- ================= cadastro de pessoas (Chamados) =================
  insert into public.people (org_id, user_id, full_name, phone, whatsapp, email, city, state, birth_date, sex, marital_status, classification, status, source, joined_at, baptized, baptism_date, created_by)
    select v_org, v_u[n], v_nome[n], format('(11) 9%s-%s', lpad((8000 + n * 137)::text, 4, '0'), lpad((1000 + n * 291)::text, 4, '0')), format('(11) 9%s-%s', lpad((8000 + n * 137)::text, 4, '0'), lpad((1000 + n * 291)::text, 4, '0')),
      format('pessoa%s@exemplo.com.br', n), 'São Paulo', 'SP', (select birth_date from public.profiles where id = v_u[n]),
      case when v_nome[n] ~ '^(Marcos|Rafael|Bruno|Diego|Tiago|Antônio|Gustavo|Carlos|Lucas|Joaquim|Paulo)' then 'M' else 'F' end,
      case when n % 3 = 0 then 'solteiro' else 'casado' end, 'member', 'active', 'manual', now() - ((n % 8 + 1) || ' years')::interval, true, current_date - ((n % 8 + 1) * 365), v_u[1]
    from generate_subscripts(v_u, 1) n;
  -- visitantes e frequentadores recentes
  insert into public.people (org_id, full_name, phone, whatsapp, city, state, classification, status, source, created_by) values
    (v_org, 'Roberto e Cláudia Sampaio', '(11) 98111-2020', '(11) 98111-2020', 'São Paulo', 'SP', 'visitor', 'active', 'manual', v_u[9]),
    (v_org, 'Ana Paula Ribeiro', '(11) 98222-3131', '(11) 98222-3131', 'Osasco', 'SP', 'visitor', 'active', 'manual', v_u[9]),
    (v_org, 'Felipe Andrade', '(11) 98333-4242', '(11) 98333-4242', 'São Paulo', 'SP', 'attender', 'active', 'manual', v_u[9]),
    (v_org, 'Sônia Machado', '(11) 98444-5353', '(11) 98444-5353', 'Guarulhos', 'SP', 'attender', 'active', 'manual', v_u[9]);
  insert into public.visitors (org_id, team_id, name, phone, visited_on, first_time, how_known, status, created_by) values
    (v_org, t_rec, 'Roberto e Cláudia Sampaio', '(11) 98111-2020', v_dom - 7, true, 'Convite de amigo', 'novo', v_u[9]),
    (v_org, t_rec, 'Ana Paula Ribeiro', '(11) 98222-3131', v_dom - 7, true, 'Redes sociais', 'contatado', v_u[9]),
    (v_org, t_rec, 'Felipe Andrade', '(11) 98333-4242', v_dom - 14, false, 'Passou em frente', 'integrado', v_u[17]);

  -- ================= pregações e conteúdos =================
  insert into public.sermon_series (id, org_id, name, description, image_url) values
    ('00000000-0000-4000-8000-0000000000a1', v_org, 'Fé que move', 'Uma série sobre confiar em Deus nas decisões do dia a dia.', 'app/assets/demo/capa-07.jpg'),
    ('00000000-0000-4000-8000-0000000000a2', v_org, 'Famílias firmes', 'Princípios bíblicos para o lar.', 'app/assets/demo/capa-09.jpg');
  insert into public.sermons (org_id, title, preacher, preached_on, series_id, category, scripture, description, video_url, image_url, audience, status, created_by) values
    (v_org, 'Confiar quando não entendemos', 'Pr. Marcos Almeida', v_dom - 7, '00000000-0000-4000-8000-0000000000a1', 'Culto', 'Provérbios 3:5-6', 'Como descansar em Deus quando as respostas demoram.', 'https://somos-20g.pages.dev/app/assets/demo/video-pregacao.mp4', 'app/assets/demo/capa-07.jpg', 'all', 'published', v_u[1]),
    (v_org, 'A fé que age', 'Pr. Marcos Almeida', v_dom - 14, '00000000-0000-4000-8000-0000000000a1', 'Culto', 'Tiago 2:14-26', 'Fé verdadeira se mostra em atitudes.', 'https://somos-20g.pages.dev/app/assets/demo/video-culto.mp4', 'app/assets/demo/capa-03.jpg', 'all', 'published', v_u[1]),
    (v_org, 'Um lar que adora', 'Pra. Helena Almeida', v_dom - 21, '00000000-0000-4000-8000-0000000000a2', 'Culto', 'Josué 24:15', 'O altar da família como centro da casa.', 'https://somos-20g.pages.dev/app/assets/demo/video-celula.mp4', 'app/assets/demo/capa-09.jpg', 'all', 'published', v_u[2]),
    (v_org, 'Palavra para a semana', 'Pr. Marcos Almeida', v_dom - 3, null, 'Devocional', 'Salmo 23', 'Uma reflexão curta para começar a semana.', null, 'app/assets/demo/capa-10.jpg', 'all', 'published', v_u[1]);
  insert into public.content_series (id, org_id, name, description, image_url) values ('00000000-0000-4000-8000-0000000000b1', v_org, 'Louvor e adoração', 'Material para quem serve no louvor.', 'app/assets/demo/capa-02.jpg');
  insert into public.content_items (org_id, kind, title, description, series_id, category, url, image_url, audience, status, published_at, created_by) values
    (v_org, 'video', 'Culto de celebração', 'Um trecho do nosso culto de domingo.', '00000000-0000-4000-8000-0000000000b1', 'Vídeo', 'https://somos-20g.pages.dev/app/assets/demo/video-louvor.mp4', 'app/assets/demo/capa-02.jpg', 'all', 'published', now(), v_u[3]),
    (v_org, 'study', 'Estudo: o que é adoração?', 'Um estudo em grupo sobre adoração como estilo de vida. Leia Romanos 12:1 e converse com seu grupo.', null, 'Estudo', null, 'app/assets/demo/capa-10.jpg', 'all', 'published', now(), v_u[2]),
    (v_org, 'institutional', 'Quem somos', 'Somos uma igreja de bairro que ama a Palavra, a oração e as pessoas. Temos cultos aos domingos às 18h e células durante a semana.', null, 'Institucional', null, 'app/assets/demo/capa-12.jpg', 'all', 'published', now(), v_u[1]);

  -- plano de leitura
  with pl as (insert into public.reading_plans (org_id, title, description, image_url, audience, status, created_by) values (v_org, 'Salmos em 7 dias', 'Uma semana de leitura e oração nos Salmos.', 'app/assets/demo/capa-10.jpg', 'all', 'published', v_u[2]) returning id)
  insert into public.reading_plan_days (plan_id, day_no, title, passage, note) select pl.id, d.n, d.t, d.p, d.nt from pl, (values (1,'Descanso em Deus','Salmo 23','Leia devagar e agradeça.'),(2,'Quem pode subir ao monte','Salmo 24','Pense no que é ter as mãos limpas.'),(3,'Confiança','Salmo 27','Anote um medo e entregue a Deus.'),(4,'Perdão','Salmo 32','Receba o perdão que ele oferece.'),(5,'Sede de Deus','Salmo 42','Ore com as palavras do salmo.'),(6,'Refúgio','Salmo 46','Descanse. Deus é nosso refúgio.'),(7,'Louvor','Salmo 150','Termine em gratidão e louvor.')) d(n,t,p,nt);

  -- ================= oração =================
  insert into public.prayer_requests (org_id, requester_id, body, category, privacy, anonymous, wants_followup, status, created_at) values
    (v_org, v_u[16], 'Peço oração pela saúde da minha mãe, que fará uma cirurgia na próxima semana.', 'Saúde', 'leadership', false, true, 'in_prayer', now() - interval '3 days'),
    (v_org, v_u[17], 'Estou desempregada e preciso de uma oportunidade. Orem por direção.', 'Trabalho', 'leadership', false, true, 'followup', now() - interval '6 days'),
    (v_org, v_u[19], 'Orem pela minha família, estamos passando por um tempo difícil.', 'Família', 'leadership', true, false, 'received', now() - interval '1 day'),
    (v_org, v_u[20], 'Gratidão pela graça de Deus na minha vida. Peço sabedoria para ensinar meus netos.', 'Gratidão', 'leadership', false, false, 'closed', now() - interval '20 days');

  -- ================= células =================
  create temp table _ce (id uuid, nome text, lider int, dia int, hora time, mod text, local text, imagem text) on commit drop;
  insert into _ce values
    (gen_random_uuid(), 'Célula Esperança', 16, 2, '20:00', 'in_person', 'Casa do Carlos, Vila Nova', 'capa-09'),
    (gen_random_uuid(), 'Célula Jovens em Foco', 18, 5, '19:30', 'hybrid', 'Salão da igreja', 'capa-11'),
    (gen_random_uuid(), 'Célula Famílias', 17, 4, '20:00', 'online', null, 'capa-09');
  insert into public.cells (id, org_id, name, description, category, address, weekday, meet_time, frequency, capacity, modality, status, created_by)
    select id, v_org, nome, 'Um grupo pequeno para estudar a Palavra, orar e criar amizades.', case when nome like '%Jovens%' then 'Jovens' else 'Adultos' end, local, dia, hora, 'weekly', 15, mod, 'active', v_u[1] from _ce;
  insert into public.cell_members (cell_id, org_id, person_id, role, status, added_by)
    select c.id, v_org, p.id, case when p.user_id = v_u[c.lider] then 'leader' else 'member' end, 'active', v_u[1]
    from _ce c join public.people p on p.org_id = v_org and (p.user_id = v_u[c.lider] or p.user_id = any (case c.nome when 'Célula Esperança' then v_u[20:21] || v_u[14:15] when 'Célula Jovens em Foco' then v_u[19:19] || v_u[5:6] else v_u[9:9] || v_u[10:11] end));
  insert into public.cell_meetings (cell_id, org_id, meeting_date, status, present_count, visitors_count, members_snapshot, notes, created_by)
    select c.id, v_org, current_date - (7 * w + (7 - c.dia + extract(dow from current_date)::int) % 7), 'held', 4 + (w % 2), (w % 3), 5, 'Estudo e oração. Boa participação do grupo.', v_u[c.lider] from _ce c, generate_series(0, 3) w;

  -- ================= eventos com inscrição =================
  insert into public.ev_events (id, org_id, title, description, location, starts_at, ends_at, image_url, audience, registration, capacity, max_guests, status, created_by, published_at) values
    ('00000000-0000-4000-8000-0000000000c1', v_org, 'Retiro de jovens', 'Um fim de semana de comunhão, louvor e palavra, ao ar livre. Vagas limitadas.', 'Sítio Recanto, Ibiúna', (v_dom + 30 + time '08:00') at time zone 'America/Sao_Paulo', (v_dom + 32 + time '16:00') at time zone 'America/Sao_Paulo', 'app/assets/demo/aviso-02.jpg', 'all', 'open', 60, 1, 'published', v_u[3], now()),
    ('00000000-0000-4000-8000-0000000000c2', v_org, 'Confraternização de fim de ano', 'Almoço da família, com louvor e testemunhos. Traga um prato para dividir.', 'Salão da igreja', (v_dom + 20 + time '12:00') at time zone 'America/Sao_Paulo', (v_dom + 20 + time '16:00') at time zone 'America/Sao_Paulo', 'app/assets/demo/aviso-01.jpg', 'all', 'open', 150, 3, 'published', v_u[1], now());
  insert into public.ev_registrations (event_id, org_id, user_id, name, guests, status, code, source)
    select '00000000-0000-4000-8000-0000000000c1', v_org, v_u[n], v_nome[n], 0, 'confirmed', 'JV' || lpad(n::text, 4, '0'), 'self' from unnest(array[18, 19, 4, 5]) n;
  insert into public.ev_registrations (event_id, org_id, user_id, name, guests, status, code, source)
    select '00000000-0000-4000-8000-0000000000c2', v_org, v_u[n], v_nome[n], n % 3, 'confirmed', 'CF' || lpad(n::text, 4, '0'), 'self' from unnest(array[3, 9, 10, 14, 16, 17, 20]) n;

  -- ================= eventos e enquete dos times =================
  insert into public.team_events (team_id, org_id, title, kind, description, location, starts_at, ends_at, created_by) values
    (t_louvor, v_org, 'Ensaio geral', 'ensaio', 'Repasse das músicas do domingo.', 'Templo principal', ((v_dom - 3) + time '19:30') at time zone 'America/Sao_Paulo', ((v_dom - 3) + time '21:30') at time zone 'America/Sao_Paulo', v_u[3]),
    (t_louvor, v_org, 'Jantar do ministério', 'fraternizacao', 'Um jantar para celebrar o ano de serviço.', 'Restaurante da praça', ((v_dom + 12) + time '20:00') at time zone 'America/Sao_Paulo', ((v_dom + 12) + time '22:30') at time zone 'America/Sao_Paulo', v_u[3]),
    (t_mm, v_org, 'Treinamento de transmissão', 'estudo', 'Novidades de áudio e vídeo para os cultos.', 'Sala de mídia', ((v_dom + 4) + time '19:30') at time zone 'America/Sao_Paulo', ((v_dom + 4) + time '21:00') at time zone 'America/Sao_Paulo', v_u[12]);

  -- ================= financeiro (valores fictícios) =================
  create temp table _fa (id uuid, nome text, tipo text, saldo numeric) on commit drop;
  insert into _fa values (gen_random_uuid(), 'Caixa da tesouraria', 'cash', 500), (gen_random_uuid(), 'Conta principal', 'bank', 12000), (gen_random_uuid(), 'Pix da igreja', 'digital', 0);
  insert into public.fin_accounts (id, org_id, name, kind, opening_balance) select id, v_org, nome, tipo, saldo from _fa;
  create temp table _fc (id uuid, tipo text, nome text) on commit drop;
  insert into _fc values (gen_random_uuid(),'income','Dízimos'),(gen_random_uuid(),'income','Ofertas'),(gen_random_uuid(),'income','Campanhas'),(gen_random_uuid(),'expense','Aluguel e contas'),(gen_random_uuid(),'expense','Manutenção'),(gen_random_uuid(),'expense','Ministérios'),(gen_random_uuid(),'expense','Ação social');
  insert into public.fin_categories (id, org_id, kind, name) select id, v_org, tipo, nome from _fc;
  insert into public.fin_entries (org_id, kind, description, amount, category_id, account_id, method, due_date, paid_at, status, source, created_by)
    select v_org, 'income', 'Dízimos da semana', 2400 + (w * 137) % 900, (select id from _fc where nome = 'Dízimos'), (select id from _fa where nome = 'Conta principal'), 'pix', current_date - (w * 7), (current_date - (w * 7))::timestamptz, 'settled', 'manual', v_u[1] from generate_series(0, 7) w;
  insert into public.fin_entries (org_id, kind, description, amount, category_id, account_id, method, due_date, paid_at, status, source, created_by)
    select v_org, 'income', 'Ofertas do culto', 800 + (w * 91) % 400, (select id from _fc where nome = 'Ofertas'), (select id from _fa where nome = 'Caixa da tesouraria'), 'cash', current_date - (w * 7), (current_date - (w * 7))::timestamptz, 'settled', 'manual', v_u[1] from generate_series(0, 7) w;
  insert into public.fin_entries (org_id, kind, description, amount, category_id, account_id, method, due_date, paid_at, status, source, created_by) values
    (v_org, 'expense', 'Aluguel do salão', 3500, (select id from _fc where nome = 'Aluguel e contas'), (select id from _fa where nome = 'Conta principal'), 'transfer', current_date - 25, (current_date - 25)::timestamptz, 'settled', 'manual', v_u[1]),
    (v_org, 'expense', 'Conta de energia', 890, (select id from _fc where nome = 'Aluguel e contas'), (select id from _fa where nome = 'Conta principal'), 'boleto', current_date - 10, (current_date - 10)::timestamptz, 'settled', 'manual', v_u[1]),
    (v_org, 'expense', 'Material do ministério infantil', 320, (select id from _fc where nome = 'Ministérios'), (select id from _fa where nome = 'Conta principal'), 'card', current_date - 14, (current_date - 14)::timestamptz, 'settled', 'manual', v_u[14]),
    (v_org, 'expense', 'Cesta básica da campanha de alimentos', 1200, (select id from _fc where nome = 'Ação social'), (select id from _fa where nome = 'Conta principal'), 'pix', current_date - 5, (current_date - 5)::timestamptz, 'settled', 'manual', v_u[1]),
    (v_org, 'expense', 'Manutenção do som', 650, (select id from _fc where nome = 'Manutenção'), null, null, current_date + 6, null, 'open', 'manual', v_u[12]),
    (v_org, 'expense', 'Conta de internet', 180, (select id from _fc where nome = 'Aluguel e contas'), null, 'boleto', current_date + 12, null, 'open', 'manual', v_u[1]);

  -- ================= culto: roteiro, ensaio, checklist, enquete, transmissão =================
  insert into public.schedule_cues (schedule_id, org_id, team_id, position, at_time, duration_min, kind, title, responsible)
    select sc.id, v_org, t_louvor, x.p, x.t::time, x.d, x.k, x.ti, x.r from (select id from public.schedules where team_id = t_louvor order by starts_at limit 1) sc,
    (values (0,'18:00',5,'abertura','Boas-vindas','Pr. Marcos'),(1,'18:05',20,'louvor','Momento de louvor','Rafael'),(2,'18:25',5,'oracao','Oração','Pra. Helena'),(3,'18:30',5,'avisos','Avisos da semana','Patrícia'),(4,'18:35',10,'oferta','Ofertas','Antônio'),(5,'18:45',40,'pregacao','Mensagem: Confiar quando não entendemos','Pr. Marcos'),(6,'19:25',10,'louvor','Música final','Rafael'),(7,'19:35',5,'encerramento','Bênção','Pr. Marcos')) x(p,t,d,k,ti,r);
  insert into public.schedule_rehearsals (org_id, team_id, schedule_id, starts_at, notes)
    select v_org, t_louvor, id, ((starts_at at time zone 'America/Sao_Paulo')::date - 3 + time '19:30') at time zone 'America/Sao_Paulo', 'Ensaio geral com todo o time.' from (select id, starts_at from public.schedules where team_id = t_louvor order by starts_at limit 1) x;
  insert into public.team_checklist_items (org_id, team_id, position, label) values
    (v_org, t_louvor, 0, 'Afinar os instrumentos'), (v_org, t_louvor, 1, 'Passar o som com o time'), (v_org, t_louvor, 2, 'Conferir o repertório no telão'),
    (v_org, t_mm, 0, 'Testar microfones'), (v_org, t_mm, 1, 'Conferir a projeção das letras'), (v_org, t_mm, 2, 'Iniciar a transmissão ao vivo');
  with pl as (insert into public.polls (org_id, team_id, question, options, created_by) values (v_org, t_louvor, 'Qual horário prefere para o ensaio extra?', '["Quinta, 19h30","Sábado, 16h","Sábado, 18h"]'::jsonb, v_u[3]) returning id),
       m as (insert into public.messages (org_id, team_id, user_id, kind, body, poll_id, created_at) select v_org, t_louvor, v_u[3], 'poll', 'Qual horário prefere para o ensaio extra?', pl.id, now() - interval '5 hours' from pl returning poll_id)
  insert into public.poll_votes (poll_id, user_id, option_index) select m.poll_id, v_u[x.n], x.o from m, (values (4,0),(5,0),(6,1),(7,0),(8,2)) x(n,o);
  insert into public.live_streams (org_id, title, url, image_url, starts_at, ends_at, audience, active, created_by)
    values (v_org, 'Culto de domingo ao vivo', 'https://www.youtube.com/', 'app/assets/demo/capa-03.jpg', (v_dom + time '18:00') at time zone 'America/Sao_Paulo', (v_dom + time '20:00') at time zone 'America/Sao_Paulo', 'all', true, v_u[12]);

  -- carteira digital dos membros
  insert into public.wallets (org_id, person_id, status, issued_by) select v_org, p.id, 'active', v_u[1] from public.people p where p.org_id = v_org and p.classification = 'member' on conflict do nothing;

  -- ================= jornadas =================
  create temp table _jr (id uuid) on commit drop;
  with j as (insert into public.journeys (org_id, name, description, image_url, objective, audience, owner_id, visibility, status, step_mode, enroll_voluntary, for_converts, created_by)
      values (v_org, 'Caminhada do novo membro', 'Um passo a passo para quem está chegando e quer fazer parte da família.', 'app/assets/demo/capa-12.jpg', 'Integrar novos membros à vida da igreja.', 'Visitantes e novos membros', v_u[2], 'public', 'active', 'sequential', true, true, v_u[2]) returning id)
  insert into _jr select id from j;
  insert into public.journey_steps (journey_id, org_id, name, description, position)
    select (select id from _jr), v_org, x.n, x.d, x.p from (values ('Conhecer a igreja','Participe de um culto e converse com a recepção.',0),('Aula de novos membros','Quatro encontros para conhecer a visão da igreja.',1),('Participar de uma célula','Encontre um grupo pequeno perto de você.',2),('Batismo','Para quem decide ser batizado.',3),('Servir em um ministério','Descubra onde você pode servir.',4)) x(n,d,p);
  insert into public.journey_participants (journey_id, org_id, person_id, status, source, started_on, added_by)
    select (select id from _jr), v_org, p.id, case when p.full_name = 'Felipe Andrade' then 'active' else 'active' end, 'admin', current_date - 20, v_u[2]
    from public.people p where p.org_id = v_org and p.full_name in ('Felipe Andrade', 'Sônia Machado', 'Ana Paula Ribeiro');
  insert into public.journey_step_progress (participant_id, step_id, completed_at, confirmed_by, confirmed_at)
    select jp.id, st.id, now() - interval '10 days', v_u[2], now() - interval '10 days'
    from public.journey_participants jp join public.people p on p.id = jp.person_id join public.journey_steps st on st.journey_id = jp.journey_id
    where jp.org_id = v_org and ((p.full_name = 'Felipe Andrade' and st.position <= 2) or (p.full_name = 'Sônia Machado' and st.position <= 1) or (p.full_name = 'Ana Paula Ribeiro' and st.position = 0));

  -- ================= programações semanais =================
  with it as (insert into public.prog_items (org_id, name, description, category, location, visibility, status, start_date, starts_time, ends_time, recurrence, created_by) values
      (v_org, 'Culto de celebração', 'Culto da família, com louvor e mensagem.', 'culto', 'Templo principal', 'public', 'published', current_date, '18:00', '20:00', '{"freq":"weekly"}'::jsonb, v_u[1]),
      (v_org, 'Estudo bíblico', 'Estudo da Palavra durante a semana.', 'estudo', 'Sala 2', 'public', 'published', current_date, '19:30', '21:00', '{"freq":"weekly"}'::jsonb, v_u[2]),
      (v_org, 'Reunião de oração', 'Um momento de intercessão pela igreja e pela cidade.', 'oracao', 'Capela', 'public', 'published', current_date, '06:00', '07:00', '{"freq":"weekly"}'::jsonb, v_u[2]) returning id, category)
  insert into public.prog_agenda_items (prog_id, org_id, occ_date, position, title, planned_time, duration_min)
    select it.id, v_org, null, x.p, x.t, x.h::time, x.d from it, (values (0,'Recepção e boas-vindas','17:50',10),(1,'Louvor','18:00',25),(2,'Mensagem','18:25',40)) x(p,t,h,d) where it.category = 'culto';

  -- ================= contatos, cuidado e novos convertidos =================
  insert into public.contact_requests (org_id, code, person_id, user_id, name, phone, email, category_id, category_name, message, pref_channel, consent_at, consent_version, consent_purpose, status, source, created_by)
    select v_org, 'CT-' || lpad((10000 + x.n)::text, 5, '0'), p.id, p.user_id, p.full_name, p.phone, p.email,
      (select id from public.contact_categories where org_id = v_org order by position limit 1 offset (x.n % 3)), coalesce((select name from public.contact_categories where org_id = v_org order by position limit 1 offset (x.n % 3)), 'Dúvida'),
      x.m, 'whatsapp', now(), 1, 'Atendimento do seu pedido pela equipe da igreja', x.s, 'app', p.user_id
    from (values (1, 'Gostaria de saber como participar de uma célula perto da minha casa.', 'received', 16), (2, 'Preciso de uma declaração de membro para o meu trabalho.', 'in_progress', 17), (3, 'Podem me ajudar com um aconselhamento para o meu casamento?', 'review', 20), (4, 'Obrigada pela visita, quero fazer parte do grupo de mulheres.', 'completed', 21)) x(n, m, s, u)
    join public.people p on p.org_id = v_org and p.user_id = v_u[x.u];
  insert into public.pastoral_requests (org_id, requester_id, topic, body, preferred, status, responsible, scheduled_at)
    values (v_org, v_u[16], 'counsel', 'Gostaria de conversar com o pastor sobre uma decisão importante.', 'À noite', 'requested', null, null),
           (v_org, v_u[19], 'family', 'Orem e visitem minha família neste momento difícil.', 'Fim de semana', 'scheduled', v_u[2], now() + interval '3 days'),
           (v_org, v_u[20], 'spiritual', 'Quero entender melhor sobre o batismo.', 'Qualquer horário', 'done', v_u[1], now() - interval '5 days');
  insert into public.faith_decisions (org_id, person_id, display_name, decided_on, origin, source, contact_consent, wants_followup, fu_status, registered_by)
    select v_org, p.id, p.full_name, current_date - x.dias, x.origem, 'admin', 'authorized', true, x.fu, v_u[9]
    from (values ('Ana Paula Ribeiro', 14, 'culto', 'in_progress'), ('Roberto e Cláudia Sampaio', 7, 'culto', 'offered'), ('Felipe Andrade', 40, 'celula', 'ended')) x(nome, dias, origem, fu)
    join public.people p on p.org_id = v_org and p.full_name = x.nome;

  raise notice 'Igreja de demonstração criada: % (% pessoas)', v_org, array_length(v_u, 1);
end $demo$;
