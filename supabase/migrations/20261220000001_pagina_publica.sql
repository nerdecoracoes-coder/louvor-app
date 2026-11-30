-- Página pública da igreja: visitantes entram pelo link ou QR Code, sem login, e veem só o que já é de todos.
-- Desligada por padrão; o administrador liga em Ajustes da igreja. Nada de dados de pessoas além do nome e cargo da liderança.
alter table public.organizations add column if not exists public_page boolean not null default false;

create or replace function public.public_church(p_org uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare o organizations;
begin
  select * into o from organizations where id = p_org and public_page;
  if o.id is null then return null; end if;
  return jsonb_build_object(
    'org', jsonb_build_object('id', o.id, 'name', o.name, 'subtitle', o.subtitle, 'logo_url', o.logo_url, 'accent_color', o.accent_color),
    'leaders', coalesce((select jsonb_agg(jsonb_build_object('name', q.nm, 'title', q.tt, 'avatar_url', q.av) order by q.rk, q.nm) from (
        select coalesce(m.church_rank, 999) rk, p.full_name nm, m.church_title tt, p.avatar_url av
        from org_members m join profiles p on p.id = m.user_id
        where m.org_id = o.id and m.role <> 'guest' and coalesce(trim(m.church_title), '') <> '' order by 1, 2 limit 12) q), '[]'::jsonb),
    'notices', coalesce((select jsonb_agg(to_jsonb(n) order by n.pinned desc, n.created_at desc) from (
        select id, title, body, image_url, link_url, link_label, tag, pinned, created_at from announcements
        where org_id = o.id and team_id is null and status = 'published' and audience = 'all'
          and (publish_at is null or publish_at <= now()) and (expires_at is null or expires_at > now())
        order by pinned desc, created_at desc limit 8) n), '[]'::jsonb),
    'agenda', coalesce((select jsonb_agg(to_jsonb(e) order by e.starts_at) from (
        select id, title, location, starts_at, ends_at from church_events
        where org_id = o.id and coalesce(ends_at, starts_at) >= now() order by starts_at limit 8) e), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(to_jsonb(e) order by e.starts_at) from (
        select id, title, description, location, starts_at, ends_at, image_url from ev_events
        where org_id = o.id and status = 'published' and audience = 'all' and coalesce(ends_at, starts_at) >= now() order by starts_at limit 6) e), '[]'::jsonb),
    'sermons', coalesce((select jsonb_agg(to_jsonb(s) order by s.preached_on desc) from (
        select id, title, preacher, preached_on, scripture, image_url, video_url, audio_url from sermons
        where org_id = o.id and status = 'published' and audience = 'all' order by preached_on desc nulls last limit 6) s), '[]'::jsonb),
    'contents', coalesce((select jsonb_agg(to_jsonb(c) order by c.published_at desc) from (
        select id, kind, title, description, url, image_url, published_at from content_items
        where org_id = o.id and status = 'published' and audience = 'all' and (published_at is null or published_at <= now())
        order by published_at desc nulls last limit 6) c), '[]'::jsonb),
    'live', (select to_jsonb(l) from (
        select title, url, image_url, starts_at from live_streams
        where org_id = o.id and active and audience = 'all' and now() >= starts_at - interval '15 minutes'
          and now() <= coalesce(ends_at, starts_at + interval '3 hours') order by starts_at limit 1) l),
    'teams', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name) order by t.name) from teams t where t.org_id = o.id), '[]'::jsonb)
  );
end $$;
revoke all on function public.public_church(uuid) from public;
grant execute on function public.public_church(uuid) to anon, authenticated;

-- a igreja de demonstração já nasce com a página pública ligada
update public.organizations set public_page = true where name like '%(Demonstração)';
