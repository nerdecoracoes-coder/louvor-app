-- Igreja de demonstração (fictícia): tudo genérico, para apresentar o Somos a pastores.
-- Pode ser rodada de novo a qualquer momento: apaga a igreja de demonstração e as contas fictícias e recria tudo com datas a partir de hoje.
-- Entradas da demonstração (usuário e senha, sem precisar de e-mail): admin/admin123 (administrador), lider/lider123 (líder do Louvor), servo/servo123 (guitarrista do Louvor), membro/membro123 (membro sem ministério).
-- Só roda como administrador do banco (workflow "Montar igreja de demonstração"). As pessoas são contas sem senha (ninguém entra com elas), exceto as quatro entradas da demonstração acima.
-- A igreja não tem nenhum membro real e fica fora do perfil do desenvolvedor: só se entra nela com as entradas acima.
do $demo$
declare
  v_org uuid := gen_random_uuid();
  v_name constant text := 'Igreja Vida Nova (Demonstração)';
  v_nome text[] := array['Marcos Almeida','Helena Almeida','Rafael Monteiro','Camila Rocha','Bruno Tavares','Larissa Nogueira','Diego Fernandes','Tiago Lima','Patrícia Campos','Antônio Barros','Neuza Ferreira','Gustavo Pereira','Juliana Castro','Renata Duarte','Amanda Souza','Carlos Eduardo Dias','Fernanda Lopes','Lucas Martins','Beatriz Santos','Joaquim Vieira','Maria das Graças','Paulo Mendes'];
  v_cor text[] := array['#3753D1','#0F8B8D','#C2410C','#7C3AED','#15803D','#B91C1C','#0369A1','#A16207','#BE185D','#4D7C0F','#0E7490','#9333EA'];
  v_u uuid[] := '{}';
  v_id uuid; v_i int;
  t_louvor uuid; t_mm uuid; t_rec uuid; t_dia uuid; t_inf uuid;
  v_dom date := current_date + case when extract(dow from current_date)::int = 0 then 7 else 7 - extract(dow from current_date)::int end;
  v_svg text;
  v_hash jsonb := jsonb_build_object('admin', '$2b$10$Meo/LVfg2K6Zo4FClKPJKOyZ6CaGUru.58Lwa8/n0BcETy3b5YAmO', 'lider', '$2b$10$i.mOgPPcm6y609d0q2bzK.0FxR7IUPuZilM5tgPpc7aXB6OeXOreG',
    'servo', '$2b$10$pOQaAu/i3jkynwxHRJseJueZuZpMX2DF5xviKLwp7pYKEI6wFSGdq', 'membro', '$2b$10$ksmCgk4NAFg1dDv8BVOLE.LZFAYaiVtu6kfMwmg1blhnzfaKgsqIa');
  v_who text;
begin
  delete from public.organizations where name = v_name;
  delete from auth.users where email like '%@demo.somos.invalid';

  -- pessoas (contas sem senha e sem como entrar)
  for v_i in 1..array_length(v_nome, 1) loop
    v_id := gen_random_uuid(); v_u := v_u || v_id;
    v_who := case v_i when 1 then 'admin' when 3 then 'lider' when 5 then 'servo' when 22 then 'membro' end;
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change, email_change_token_new, email_change_token_current, phone_change, phone_change_token, reauthentication_token)
    values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', format('%s@demo.somos.invalid', coalesce(v_who, 'pessoa' || v_i)), coalesce(v_hash->>v_who, ''), now(),
            '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', v_nome[v_i]), now(), now(), '', '', '', '', '', '', '', '');
    v_svg := format('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect width="120" height="120" fill="%s"/><text x="60" y="76" font-family="Arial,sans-serif" font-size="46" font-weight="700" fill="#fff" text-anchor="middle">%s</text></svg>',
                    v_cor[1 + (v_i % array_length(v_cor, 1))], upper(left(v_nome[v_i], 1) || left(split_part(v_nome[v_i], ' ', 2), 1)));
    update public.profiles set avatar_url = 'data:image/svg+xml;base64,' || replace(encode(convert_to(v_svg, 'utf8'), 'base64'), E'\n', ''),
      city = (array['São Paulo','Campinas','Niterói','Belo Horizonte','Goiânia'])[1 + (v_i % 5)],
      birth_date = make_date(1960 + (v_i * 7) % 40, 1 + (v_i % 12), 1 + (v_i * 3) % 27)
      where id = v_id;
  end loop;

  insert into public.organizations (id, name, subtitle, accent_color, created_by) values (v_org, v_name, 'Uma igreja de exemplo para apresentar o Somos', '#3753D1', v_u[1]);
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
  insert into public.teams (org_id, name, description, team_type, created_by) values (v_org, 'Louvor', 'Ministério de louvor e adoração', 'louvor', v_u[1]) returning id into t_louvor;
  insert into public.teams (org_id, name, description, team_type, created_by) values (v_org, 'Multimídia', 'Som, projeção e transmissão', 'multimidia', v_u[1]) returning id into t_mm;
  insert into public.teams (org_id, name, description, team_type, created_by) values (v_org, 'Recepção', 'Acolhimento na porta e na área de visitantes', 'outro', v_u[1]) returning id into t_rec;
  insert into public.teams (org_id, name, description, team_type, created_by) values (v_org, 'Diáconos', 'Serviço e cuidado durante os cultos', 'diaconal', v_u[1]) returning id into t_dia;
  insert into public.teams (org_id, name, description, team_type, created_by) values (v_org, 'Ministério Infantil', 'Crianças de 0 a 11 anos', 'infantil', v_u[1]) returning id into t_inf;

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

  -- agenda da igreja
  insert into public.church_events (org_id, title, description, location, starts_at, ends_at, kind, created_by) values
    (v_org, 'Culto de domingo', 'Culto da família', 'Templo principal', (v_dom + time '18:00') at time zone 'America/Sao_Paulo', (v_dom + time '20:00') at time zone 'America/Sao_Paulo', 'culto', v_u[1]),
    (v_org, 'Culto de domingo', 'Culto da família', 'Templo principal', (v_dom + 7 + time '18:00') at time zone 'America/Sao_Paulo', (v_dom + 7 + time '20:00') at time zone 'America/Sao_Paulo', 'culto', v_u[1]),
    (v_org, 'Estudo bíblico', 'Estudo semanal', 'Sala 2', ((v_dom + 3) + time '19:30') at time zone 'America/Sao_Paulo', ((v_dom + 3) + time '21:00') at time zone 'America/Sao_Paulo', 'Reunião', v_u[2]),
    (v_org, 'Café com os jovens', 'Encontro mensal da juventude', 'Salão', ((v_dom - 1) + 14 + time '16:00') at time zone 'America/Sao_Paulo', ((v_dom - 1) + 14 + time '18:00') at time zone 'America/Sao_Paulo', 'Reunião', v_u[3]),
    (v_org, 'Batismo', 'Batismo de novos membros', 'Templo principal', (v_dom + 14 + time '17:00') at time zone 'America/Sao_Paulo', (v_dom + 14 + time '19:00') at time zone 'America/Sao_Paulo', 'culto', v_u[1]),
    (v_org, 'Reunião de líderes', 'Alinhamento dos ministérios', 'Sala da liderança', ((v_dom + 5) + time '20:00') at time zone 'America/Sao_Paulo', ((v_dom + 5) + time '21:30') at time zone 'America/Sao_Paulo', 'Reunião', v_u[1]);

  -- avisos
  insert into public.announcements (org_id, title, body, tag, status, audience, pinned, created_by, event_at) values
    (v_org, 'Bem-vindo à Igreja Vida Nova', 'Este é um ambiente de demonstração com informações fictícias. Aqui você vê como a igreja se organiza no Somos.', 'Aviso', 'published', 'all', true, v_u[1], null),
    (v_org, 'Batismo no próximo mês', 'Quem deseja ser batizado procure a secretaria até o fim do mês. Teremos uma aula preparatória.', 'Evento', 'published', 'all', false, v_u[2], (v_dom + 14 + time '17:00') at time zone 'America/Sao_Paulo'),
    (v_org, 'Café com os jovens', 'Traga um amigo! Haverá lanche, música e uma conversa leve.', 'Reunião', 'published', 'all', false, v_u[3], ((v_dom - 1) + 14 + time '16:00') at time zone 'America/Sao_Paulo'),
    (v_org, 'Campanha de alimentos', 'Estamos recolhendo alimentos não perecíveis para famílias da comunidade. Entregue na recepção.', 'Aviso', 'published', 'all', false, v_u[1], null);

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

  raise notice 'Igreja de demonstração criada: % (% pessoas)', v_org, array_length(v_u, 1);
end $demo$;
