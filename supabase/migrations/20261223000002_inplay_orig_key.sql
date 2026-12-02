-- In Play: inplay_schedules passa a devolver também orig_key (tom original da música, songs.song_key). Só acrescenta um campo ao JSON.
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
          'artist', coalesce(ss.artist_snapshot, so.artist), 'song_key', ss.song_key, 'orig_key', so.song_key, 'bpm', so.bpm,
          'cover_url', so.cover_url, 'current_project_id', so.current_project_id, 'status', so.status) order by ss.position)
        from schedule_songs ss left join songs so on so.id = ss.song_id where ss.schedule_id = s.id), '[]'::json)
    ) order by s.starts_at)
    from schedules s where s.team_id = p_team and s.status = 'published' and s.starts_at >= p_from), '[]'::json);
end $$;
revoke all on function public.inplay_schedules(uuid, timestamptz) from public, anon;
grant execute on function public.inplay_schedules(uuid, timestamptz) to authenticated;
