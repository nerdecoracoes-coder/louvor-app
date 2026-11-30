// Página pública da igreja (SOMOS Um para visitantes): abre pelo link ou QR Code, sem login.
// O servidor só entrega o que já é de todos (public_church). Para qualquer ação além de ler, a pessoa entra ou cria conta.
import { sb, state, esc, attr, icon, empty, spinner, safeUrl, applyAccent, fDateLong, fTime, fDay, fMon, avatar, sheet, toast } from "../core.js";
import { qrSvg } from "../lib/qr.js";

export function register(route) { route("/i/:org", (p, el) => publicChurch(p.org), { public: true, noOrg: true }); }

export const publicUrl = (orgId) => `${location.origin}${location.pathname.replace(/index\.html$/, "")}#/i/${orgId}`;
export { qrSvg };

const when = (d) => `${esc(fDateLong(d).replace(/-feira/, ""))} · ${esc(fTime(d))}`;
const img = (u) => (u && !/^[a-z][a-z0-9+.-]*:/i.test(u) ? u : safeUrl(u));   // caminho do próprio app (demonstração) ou endereço https

async function publicChurch(orgId) {
  const root = document.getElementById("app");
  const shell = (inner) => `<main class="pubchurch">${inner}</main>`;
  root.innerHTML = shell(spinner());
  const ok = /^[0-9a-f-]{36}$/i.test(orgId || "");
  const r = ok ? await sb.rpc("public_church", { p_org: orgId }) : { data: null };
  const d = r.data;
  if (!d) {
    root.innerHTML = shell(`<div class="pc-top"><b>SOMOS</b></div>${empty("church", "Página não encontrada", "Esta igreja não está com a página pública aberta, ou o link está incorreto.")}
      <a class="btn primary block mt" href="#/">Entrar no app</a>`);
    return;
  }
  applyAccent(document.documentElement, d.org.accent_color || "");
  const o = d.org;
  const logged = !!state.user;
  const sec = (title, inner) => inner ? `<div class="sec"><h2>${title}</h2></div>${inner}` : "";
  const notices = d.notices.length ? `<div class="carousel">${d.notices.map((n) => `<button class="notice" data-notice="${n.id}">
      <div class="art" ${img(n.image_url) ? `style="background-image:url('${attr(img(n.image_url))}')"` : ""}>${img(n.image_url) ? "" : icon("megaphone")}</div>
      <div style="padding:14px 0;min-width:0">${n.tag ? `<span class="tag">${esc(n.tag)}</span>` : ""}<h3 class="ellipsis">${esc(n.title)}</h3></div></button>`).join("")}</div>` : "";
  const evs = [...d.events.map((e) => ({ ...e, ev: 1 })), ...d.agenda.map((e) => ({ ...e }))].sort((a, b) => a.starts_at.localeCompare(b.starts_at)).slice(0, 8);
  const agenda = evs.length ? `<div class="list">${evs.map((e, i) => `<button class="li evt" data-ev="${i}"><span class="evdate"><b>${esc(fDay(e.starts_at))}</b><small>${esc(fMon(e.starts_at))}</small></span>
      <span class="grow"><span class="t">${esc(e.title)}</span><span class="s">${esc(fTime(e.starts_at))}${e.location ? ` · ${esc(e.location)}` : ""}</span></span>${icon("chevronRight", "chev")}</button>`).join("")}</div>` : "";
  const link = (u, t, s, ic) => `<a class="li" href="${attr(safeUrl(u) || "#")}" target="_blank" rel="noopener">${icon(ic)}<span class="grow"><span class="t">${esc(t)}</span><span class="s">${esc(s)}</span></span>${icon("chevronRight", "chev")}</a>`;
  const sermons = d.sermons.length ? `<div class="list">${d.sermons.map((s) => { const u = s.video_url || s.audio_url; const sub = [s.preacher, s.scripture].filter(Boolean).join(" · ");
    return u ? link(u, s.title, sub, s.video_url ? "play" : "music") : `<div class="li">${icon("book")}<span class="grow"><span class="t">${esc(s.title)}</span><span class="s">${esc(sub)}</span></span></div>`; }).join("")}</div>` : "";
  const contents = d.contents.filter((c) => safeUrl(c.url)).length ? `<div class="list">${d.contents.filter((c) => safeUrl(c.url)).map((c) => link(c.url, c.title, c.description || "", "book")).join("")}</div>` : "";
  const leaders = d.leaders.length ? `<section class="leaders" aria-label="Nossa liderança"><div class="lead-rest">${d.leaders.map((p) => `<div class="leader">${avatar({ display_name: p.name, avatar_url: p.avatar_url }, 84, false)}<b class="ellipsis">${esc(p.name)}</b><span class="tiny muted">${esc(p.title || "")}</span></div>`).join("")}</div></section>` : "";
  const teams = d.teams.length ? `<div class="chips" style="flex-wrap:wrap">${d.teams.map((t) => `<span class="chip">${esc(t.name)}</span>`).join("")}</div>` : "";
  const live = d.live && safeUrl(d.live.url) ? `<a class="card pc-live" href="${attr(safeUrl(d.live.url))}" target="_blank" rel="noopener">${icon("play")}<span class="grow"><b>${new Date(d.live.starts_at) <= new Date() ? "Ao vivo agora" : "Começa em instantes"}</b><span class="small muted" style="display:block">${esc(d.live.title)}</span></span>${icon("chevronRight", "chev")}</a>` : "";
  const logo = img(o.logo_url);
  root.innerHTML = shell(`
    <section class="hero"><span class="tbadge" style="--s:64px">${logo ? `<img src="${attr(logo)}" alt="">` : `<span>${esc(o.name[0])}</span>`}</span>
      <div class="grow"><p class="hello">Bem-vindo(a) à</p><h1>${esc(o.name)}</h1>${o.subtitle ? `<p class="roles">${esc(o.subtitle)}</p>` : ""}</div></section>
    ${live}
    ${sec("Avisos", notices)}${sec("Agenda", agenda)}${sec("Pregações", sermons)}${sec("Conteúdos", contents)}${sec("Nossa liderança", leaders)}${sec("Ministérios e times", teams)}
    ${!notices && !agenda && !sermons && !contents && !leaders && !live ? empty("church", "Em breve", "A igreja ainda não publicou conteúdos abertos ao público.") : ""}
    <div class="card mt pc-cta"><h3>${logged ? "Voltar ao app" : "Faz parte da igreja?"}</h3>
      <p class="small muted">${logged ? "Você já está conectado." : "Servos e líderes entram com a conta para ver escalas, times e o chat."}</p>
      <a class="btn primary block" href="#/">${logged ? "Abrir o app" : "Entrar ou criar conta"}</a></div>`);
  root.querySelector("main").addEventListener("click", (e) => {
    const n = e.target.closest("[data-notice]"); const ev = e.target.closest("[data-ev]");
    if (n) { const x = d.notices.find((a) => a.id === n.dataset.notice); if (!x) return;
      const u = safeUrl(x.link_url);
      sheet(`<h3>${esc(x.title)}</h3>${img(x.image_url) ? `<img src="${attr(img(x.image_url))}" alt="" style="width:100%;border-radius:12px;margin:8px 0">` : ""}<p style="white-space:pre-wrap">${esc(x.body || "")}</p>${u ? `<a class="btn primary block mt" href="${attr(u)}" target="_blank" rel="noopener">${esc(x.link_label || "Saiba mais")}</a>` : ""}`); }
    if (ev) { const x = evs[+ev.dataset.ev]; if (!x) return;
      sheet(`<h3>${esc(x.title)}</h3><p class="small muted">${when(x.starts_at)}${x.location ? ` · ${esc(x.location)}` : ""}</p>${x.description ? `<p style="white-space:pre-wrap">${esc(x.description)}</p>` : ""}`); }
  });
}

// cartão do administrador (Ajustes da igreja): liga/desliga a página, copia o link e mostra o QR Code
export function adminCard(el) {
  const o = state.org; if (!o) return;
  const url = publicUrl(o.id);
  const draw = () => {
    const on = !!o.public_page;
    el.innerHTML = `<div class="sec">${icon("link")}<h2>Página pública da igreja</h2></div>
      <div class="card"><p class="small muted">Visitantes entram pelo link ou QR Code, sem criar conta, e veem só os avisos, a agenda, as pregações e os conteúdos que você publicou para todos.</p>
        <label class="li check" style="margin:6px 0"><span class="grow"><span class="t">Página pública ${on ? "ligada" : "desligada"}</span></span><input type="checkbox" id="pubon" ${on ? "checked" : ""}></label>
        ${on ? `<div class="center" style="margin:12px 0">${qrSvg(url, { size: 200 })}</div>
          <input class="input" id="publink" readonly value="${attr(url)}">
          <div class="row gap mt-s"><button class="btn ghost sm" id="pubcp">${icon("link")} Copiar link</button><a class="btn ghost sm" href="${attr(url)}" target="_blank" rel="noopener">${icon("eye")} Ver página</a></div>` : ""}</div>`;
    el.querySelector("#pubon").onchange = async (e) => {
      const v = e.target.checked; e.target.disabled = true;
      const r = await sb.from("organizations").update({ public_page: v }).eq("id", o.id);
      if (r.error) { toast("Não foi possível alterar. Tente de novo.", "err"); e.target.checked = !v; e.target.disabled = false; return; }
      o.public_page = v; draw();
    };
    el.querySelector("#pubcp")?.addEventListener("click", async () => { try { await navigator.clipboard.writeText(url); toast("Link copiado"); } catch { el.querySelector("#publink").select(); } });
  };
  draw();
}
