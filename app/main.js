// Inicialização, estrutura (cabeçalho + navegação) e roteamento.
import { canVerComo, viewAsLeader, sb, configured, state, menuShow, refreshMenu, route, matchRoute, go, isEditPath, canGoBack, trackNav, leaveEdit, icon, esc, attr, avatar, teamBadge, loadSession, selectOrg, setSpace, findTeam, sheet, on, toast, hasRepertoire, isRepertoireStaff, isAdmin, teamOnly, blockedInTeamOnly, isStaff, canManageTeam, applyOrgTheme, errMsg, teamHasRepertoire, teamTypeLabel, teamHas, isGuest, canChamados, hasServos, getTheme, setTheme, applyTheme, myName, headerActions, confirmDialog } from "./core.js";
import * as home from "./views/home.js";
import * as servico from "./views/servico.js";
import * as multimidia from "./views/multimidia.js";
import * as ministerios from "./views/ministerios.js";
import * as letras from "./views/letras.js";
import * as ajuda from "./views/ajuda.js";
import { hasTutorials } from "./views/ajuda.js";
import * as igreja from "./views/igreja.js";
import * as estudio from "./views/estudio.js";
import * as ferramentas from "./views/ferramentas.js";
import * as eventos from "./views/eventos.js";
import * as teams from "./views/teams.js";
import * as schedules from "./views/schedules.js";
import * as songs from "./views/songs.js";
import * as chat from "./views/chat.js";
import * as account from "./views/account.js";
import * as pessoas from "./views/pessoas.js";
import * as acolher from "./views/acolher.js";
import { ACOLHER_NAME } from "./views/acolher.js";
import * as acolhimento from "./views/acolhimento.js";
import * as meuCadastro from "./views/meu-cadastro.js";
import * as novosConvertidos from "./views/novos-convertidos.js";
import * as jornadas from "./views/jornadas.js";
import * as contatos from "./views/contatos.js";
import * as relatoriosPessoas from "./views/relatorios-pessoas.js";
import * as segmentacao from "./views/segmentacao.js";
import * as celulas from "./views/celulas.js";
import * as programacoes from "./views/programacoes.js";
import * as escalas from "./views/escalas.js";
import * as destaques from "./views/destaques.js";
import * as inscricoes from "./views/inscricoes.js";
import * as financeiro from "./views/financeiro.js";
import * as comunicacao from "./views/comunicacao.js";
import * as cuidado from "./views/cuidado.js";
import * as digital from "./views/digital.js";
import * as instituicao from "./views/instituicao.js";
import * as integracoes from "./views/integracoes.js";
import * as carteira from "./views/carteira.js";
import * as publica from "./views/publica.js";
import * as chamados from "./views/chamados.js";
import * as disponibilidade from "./views/disponibilidade.js";
import * as demonstracao from "./views/demonstracao.js";
import { openVerComo, mountVerComoBar } from "./views/vercomo.js";
import * as extras from "./views/extras.js";
import { teamShortcuts, churchShortcuts, churchNav, alsoOnScreen } from "./lib/shortcuts.js";
import { openPlayer, closePlayer } from "./player/view.js";

applyTheme();
const app = document.getElementById("app");
const WAVES = `<div class="backdrop" aria-hidden="true">
  <svg class="w1" viewBox="0 0 1200 300" preserveAspectRatio="none"><defs><linearGradient id="g1" x1="0" x2="1"><stop offset="0" stop-color="rgb(var(--accent-rgb))" stop-opacity="0"/><stop offset=".6" stop-color="rgb(var(--accent-rgb))" stop-opacity=".55"/><stop offset="1" stop-color="rgb(var(--accent-rgb))" stop-opacity="0"/></linearGradient></defs>
  <path d="M0 210 C 300 120, 520 40, 1200 20" stroke="url(#g1)" stroke-width="1.6" fill="none"/><path d="M0 240 C 320 150, 560 80, 1200 60" stroke="url(#g1)" stroke-width=".8" fill="none" opacity=".6"/></svg>
  <svg class="w2" viewBox="0 0 1200 300" preserveAspectRatio="none"><path d="M0 280 C 420 270, 760 210, 1200 40" stroke="url(#g1)" stroke-width="2" fill="none"/><path d="M0 300 C 440 290, 800 240, 1200 90" stroke="url(#g1)" stroke-width="1" fill="none" opacity=".5"/></svg></div>`;

// ---------------------------------------------------------------- rotas
home.register(route); servico.register(route); multimidia.register(route); ministerios.register(route); letras.register(route); ferramentas.register(route); eventos.register(route); estudio.register(route); ajuda.register(route); igreja.register(route); schedules.register(route); teams.register(route); songs.register(route); chat.register(route); account.register(route); chamados.register(route); pessoas.register(route); acolher.register(route); acolhimento.register(route); meuCadastro.register(route); novosConvertidos.register(route); jornadas.register(route); contatos.register(route); relatoriosPessoas.register(route); segmentacao.register(route); carteira.register(route); celulas.register(route); programacoes.register(route); escalas.register(route); destaques.register(route); inscricoes.register(route); financeiro.register(route); comunicacao.register(route); cuidado.register(route); digital.register(route); instituicao.register(route); integracoes.register(route); extras.register(route); disponibilidade.register(route);
demonstracao.register(route); publica.register(route);
route("/convidar-membro", async (p, el) => { const { orgInviteSheet } = await import("./views/account.js"); history.replaceState(null, "", "#/org"); location.hash = "/org"; setTimeout(orgInviteSheet, 300); });
route("/player/:id", async ({ id }) => { const q = new URLSearchParams(location.hash.split("?")[1] || ""); await openPlayer(id, q.get("tom"), { lista: q.get("lista"), auto: q.get("auto") === "1" }); }, { overlay: true });

// Dois lugares: o TIME (onde a pessoa passa a maior parte do tempo) e a IGREJA (avisos gerais, calendário, membros, times).
// O app abre no último time usado; o seletor no topo troca de time ou leva para a igreja.
function navItems() {
  const t = state.space;
  // No máximo 5 botões, iguais em todos os times (Pedidos, Visitantes, Crianças e Músicas viraram atalhos do Início).
  if (t) return [
    ["inicio", "home", "Início", "#/"],
    ["chat", "chat", "Chat", `#/chat/${t.id}`],
    ["time", "users", "Time", `#/times/${t.id}`],
    teamOnly() ? ["escalas", "calendar", "Escalas", `#/times/${t.id}/escalas`] : ["igreja", "church", "Igreja", "#/igreja"],   // sem acesso à igreja, Escalas completa os 5
    ["config", "settings", "Ajustes", settingsHref()],
  ];
  return churchNav(settingsHref());
}
function settingsHref() {
  const t = state.space;
  return t ? (canManageTeam(t.id) ? `#/times/${t.id}/config` : "#/perfil") : (isAdmin() ? "#/org" : "#/perfil");
}
function navActive(path) {
  const t = state.space;
  if (path === "/" || path === "/inicio" || path === "") return "inicio";
  if (path.startsWith("/musica")) return "musicas";
  if (path.startsWith("/chat")) return "chat";
  if (path.startsWith("/perfil") || path === "/org" || path.startsWith("/org/") || (t && path.startsWith(`/times/${t.id}/config`))) return "config";
  if (t && path.startsWith("/igreja")) return "igreja";
  if (t && (path.startsWith(`/times/${t.id}/criancas`) || path.startsWith(`/times/${t.id}/visitantes`) || path.startsWith(`/times/${t.id}/pedidos`) || path.startsWith("/pedido"))) return "inicio";   // agora são atalhos do Início
  if (t) {
    if (path.startsWith(`/times/${t.id}/escalas`) || path.startsWith("/escala") || path.startsWith("/calendario") || path === "/panorama") return "escalas";
    if (path.startsWith(`/times/${t.id}`)) return "time";
    return "";
  }
  if (path.startsWith("/calendario")) return "escalas";
  if (path.startsWith("/cuidado")) return "cuidado";
  if (path.startsWith("/busca")) return "busca";
  if (path.startsWith("/avisos")) return "avisos";
  if (path.startsWith("/eventos")) return "eventos";
  if (path.startsWith("/pregacoes")) return "pregacoes";
  if (path.startsWith("/conteudos")) return "conteudos";
  return "";
}

function brandHtml() {
  const o = state.org;
  if (!o) return "";
  const t = state.space;
  if (t) return `${teamBadge(t, 34)}<span class="wm"><b>${esc(t.name)}</b><small>${esc(o.name)}</small></span>${icon("chevronDown", "chev")}`;
  const eq = `<span class="eq">${[10, 18, 24, 14, 20, 9].map((h) => `<i style="height:${h}px"></i>`).join("")}</span>`;
  const word = o.logo_url ? `<img src="${attr(o.logo_url)}" alt="${attr(o.name)}">` : `<span class="wm"><b>${esc(o.name)}</b>${o.subtitle ? `<small>${esc(o.subtitle)}</small>` : ""}</span>${eq}`;
  return `${word}${icon("chevronDown", "chev")}`;
}
const navKey = () => (state.space?.id || "igreja") + ":" + navItems().map((x) => x[0]).join(",");
function navHtml() {
  const items = navItems();
  return items.map(([k, ic, l, h]) => `<a href="${h}" data-nav="${k}">${icon(ic)}<span>${l}</span>${k === "chat" ? `<span class="dot hidden" id="chat-dot" style="position:absolute;top:14px;right:calc(50% - 18px);width:8px;height:8px;border-radius:8px;background:var(--accent);box-shadow:0 0 8px var(--accent)"></span>` : ""}</a>`).join("");
}

function renderShell() {
  const items = navItems();
  app.innerHTML = `${WAVES}<div class="shell">
    <header class="topbar">
      <button class="iconbtn menubtn" data-act="menu" aria-label="Abrir menu">${icon("menu")}</button>
      <button class="brand${state.space ? " team" : ""}" data-act="space" aria-label="Trocar de time ou ir para a igreja">${brandHtml()}</button>
      <span class="hdr-actions" id="hdr-actions"></span>
      <a class="iconbtn" href="#/notificacoes" aria-label="Notificações">${icon("bell")}<span class="dot hidden" id="bell-dot"></span></a>
    </header>
    <nav class="bottomnav" aria-label="Navegação principal" data-key="${attr(navKey())}" style="grid-template-columns:repeat(${items.length},1fr)">${navHtml()}</nav>
    <main class="view" id="view"></main>
  </div>`;
}

on(document, "click", "[data-act=space]", () => spaceSwitcher());
on(document, "click", "[data-act=orgs]", () => spaceSwitcher());
on(document, "click", "[data-act=menu]", () => openMenu());

function spaceSwitcher() {
  const o = state.org;
  const orgBadge = (org, size = 40) => org.logo_url ? `<span class="tbadge" style="--s:${size}px"><img src="${attr(org.logo_url)}" alt=""></span>` : `<span class="tbadge" style="--s:${size}px;--tc:${attr(org.accent_color)}"><span>${esc(org.name[0])}</span></span>`;
  const others = state.orgs.filter((x) => x.org_id !== o.id);
  const s = sheet(`${canChamados() ? `<div class="list menu"><a class="li" href="#/chamados">${icon("crown")}<span class="grow"><span class="t">SOMOS Chamados</span><span class="s">Liderança: ministérios, redes e permissões</span></span></a></div>` : ""}<h3${canChamados() ? ' class="mt"' : ""}>Meus times</h3><div class="list menu">
    ${state.myTeams.map((t) => `<button class="li" data-space="${t.id}">${teamBadge(t, 40)}<span class="grow"><span class="t">${esc(t.name)}</span><span class="s">${esc(teamTypeLabel(t))}${t.is_leader ? " · Líder" : ""}</span></span>${state.space?.id === t.id ? icon("check", "accent") : ""}</button>`).join("")
      || `<div class="li muted small">Você ainda não participa de nenhum time.</div>`}
  </div>
  ${isAdmin() && (state.orgTeams || []).some((t) => !state.myTeams.some((x) => x.id === t.id)) ? `<h3 class="mt">Outros times da igreja</h3><div class="list menu">${state.orgTeams.filter((t) => !state.myTeams.some((x) => x.id === t.id)).map((t) => `<button class="li" data-space="${t.id}">${teamBadge(t, 40)}<span class="grow"><span class="t">${esc(t.name)}</span><span class="s">${esc(teamTypeLabel(t))} · Você administra</span></span>${state.space?.id === t.id ? icon("check", "accent") : ""}</button>`).join("")}</div>` : ""}
  ${teamOnly() ? "" : `<h3 class="mt">Igreja</h3><div class="list menu">
    <button class="li" data-space="">${orgBadge(o)}<span class="grow"><span class="t">${esc(o.name)}</span><span class="s">Avisos gerais, calendário, membros e times</span></span>${!state.space ? icon("check", "accent") : ""}</button>
    ${isAdmin() ? `<a class="li" href="#/org">${icon("settings")}<span class="grow t">Configurações da igreja</span></a>` : ""}
  </div>
  ${others.length ? `<h3 class="mt">Outras igrejas</h3><div class="list menu">${others.map((x) => `<button class="li" data-org="${x.org_id}">${orgBadge(x.organizations)}<span class="grow"><span class="t">${esc(x.organizations.name)}</span><span class="s">${x.role === "admin" ? "Administrador geral" : x.role === "guest" ? "Convidado" : "Membro"}</span></span></button>`).join("")}</div>` : ""}
  <div class="list menu mt"><a class="li" href="#/nova-org">${icon("plus")}<span class="grow t">Cadastrar outra igreja</span></a></div>`}`);
  on(s.el, "click", "[data-space]", (e, b) => { s.close(); setSpace(b.dataset.space || null); renderShell(); go("/"); });
  on(s.el, "click", "[data-org]", async (e, b) => { s.close(); await selectOrg(b.dataset.org); renderShell(); go("/"); toast(`Você está em ${state.org.name}`); });
  s.el.addEventListener("click", (e) => { if (e.target.closest("a")) s.close(); });
}

// Menu lateral: perfil, o que é da igreja, da pessoa e do time, e ferramentas.
function openMenu() {
  // Cada atalho aparece conforme a realidade da pessoa (o servidor decide em my_menu); o menu é refeito se algo mudar.
  const build = () => {
    const t = state.space;
    const rep = t ? teamHasRepertoire(t) : hasRepertoire();
    const estudio_ = t && teamHas(t, "estudio");
    const arte = menuShow("media") && !isGuest() && !teamOnly();
    const cond = (c, ...x) => (c ? x : []);
    const top = [
      ...(t ? [] : [["org", "Início da igreja", "#/"]]),
      ...(canChamados() ? [["crown", "SOMOS Chamados", "#/chamados"]] : []),
      ...cond(state.myTeams.length > 1 || (!teamOnly() && hasServos()), ["swap", "Trocar de time", "act:switch"]),
    ];
    const igreja = t ? cond(!teamOnly(), ["gift", "Aniversariantes", "#/aniversariantes"]) : [
      ["calendar", "Agenda da igreja", "#/agenda"], ...cond(state.menu?.events === true, ["star", "Eventos", "#/eventos"]), ...cond(state.menu?.sermons === true, ["play", "Pregações", "#/pregacoes"]), ["heart", "Cuidado com Pessoas", "#/cuidado"], ...cond(state.menu?.contents === true, ["play", "Conteúdos", "#/conteudos"]), ...cond(state.menu?.plans === true, ["book", "Planos de leitura", "#/planos"]), ["search", "Buscar", "#/busca"], ["megaphone", "Avisos", "#/avisos"], ["users", "Ministérios e times", "#/times"], ["gift", "Aniversariantes", "#/aniversariantes"]];
    const caminhada = [
      ["user", "Meu cadastro", "#/meu-cadastro"],
      ...cond(menuShow("journeys"), ["route", "Minhas jornadas", "#/jornadas"]),
      ...cond(state.menu?.tickets === true, ["badge", "Meus ingressos", "#/meus-ingressos"]),
      ["chat", "Solicitar contato", "#/contato"],
      ...cond(menuShow("decision"), ["heart", "Decidi seguir a Jesus", "#/decisao"]),
    ];
    const servico = [
      ...cond(menuShow("scales") && !t, ["calendar", "Minhas escalas", "#/calendario/meu"]),   // no time, "Minhas escalas" já está nos atalhos do início
      ...cond(t && viewAsLeader(t.id), ["userOff", "Disponibilidade", "#/disponibilidade"]),   // líder: vê quem do time está indisponível
      ...cond(t && !viewAsLeader(t.id), ["userOff", "Indisponibilidades", "#/bloqueios"]),   // servo: marca as próprias datas; só dentro de um time
      ...cond(t && canManageTeam(t.id), ["bars", "Panorama de escalas", "#/panorama"]),
      ...cond(estudio_, ["layers", "Estúdio de mídia", `#/times/${t?.id}/estudio`], ["lyrics", "Letras", `#/times/${t?.id}/letras`]),
      ...cond(t && rep, ["music", "Músicas tocadas", "#/musicas/tocadas"], ["clock", "Metrônomo", "#/metronomo"]),
      ...cond(menuShow("welcome"), ["heart", ACOLHER_NAME, "#/acolher"]),
      ...cond(arte, ["inbox", "Pedir arte ou vídeo", "#/pedidos"]),
      ...cond(hasTutorials(), ["play", "Tutoriais", "#/ajuda"]),
    ];
    const entry = ([ic, l, h]) => h.startsWith("act:") ? `<button data-menuact="${h.slice(4)}">${icon(ic)}<span>${l}</span></button>` : `<a href="${h}">${icon(ic)}<span>${l}</span></a>`;
    // sem repetição: o que já está na barra de baixo ou nos atalhos do Início não aparece de novo aqui
    const seen = new Set([...navItems().map((x) => x[3]), ...(t ? teamShortcuts(t) : churchShortcuts()).map((x) => x[2]), ...alsoOnScreen(t)]);
    // Administrador na visão da igreja: só o que interessa a quem administra (agenda, times e SOMOS Chamados já estão no Início)
    const adminView = !t && isAdmin();
    const admin = [["calendar", "Coordenadores da agenda", "act:coord"], ["user", "Diretores de culto", "act:dir"], ["org", "Convidar membro da igreja", "#/convidar-membro"], ["users", "Novo time", "#/times/novo"]];
    const igrejaAdm = igreja.filter(([, , h]) => !["#/agenda", "#/times"].includes(h));
    if (adminView) return [["Igreja", igrejaAdm], ["Administração", admin]]
      .map(([h, list]) => [h, list.filter(([, , href]) => !seen.has(href))]).filter((g) => g[1].length)
      .map(([h, list]) => `${h ? `<p class="dgroup">${h}</p>` : ""}${list.map(entry).join("")}`).join("");
    return [[null, top], ["Igreja", igreja], ["Minha caminhada", caminhada], ["Serviço", servico]]
      .map(([h, list]) => [h, list.filter(([, , href]) => !seen.has(href))]).filter((g) => g[1].length)
      .map(([h, list]) => `${h ? `<p class="dgroup">${h}</p>` : ""}${list.map(entry).join("")}`).join("");
  };
  const wrap = document.createElement("div");
  wrap.className = "drawer-wrap";
  wrap.innerHTML = `<aside class="drawer" role="dialog" aria-modal="true" aria-label="Menu">
    <a class="dprofile" href="#/perfil">${avatar({ ...state.profile, display_name: myName() }, 52, false)}<span class="grow"><b class="ellipsis">${esc(myName())}</b><small class="ellipsis">${esc(state.user?.email || "")}</small></span>${icon("chevronRight", "chev")}</a>
    <nav class="dmenu">${build()}</nav>
    <div class="dfoot">${canVerComo() ? `<button data-menuact="vercomo">${icon("eye")}<span>${state.verComo ? "Trocar visão" : "Ver como…"}</span></button>` : ""}<button data-menuact="theme">${icon(getTheme() === "light" ? "moon" : "sun")}<span>${getTheme() === "light" ? "Tema escuro" : "Tema claro"}</span></button><button data-menuact="logout">${icon("logout")}<span>Sair da conta</span></button></div></aside>`;
  document.body.appendChild(wrap);
  document.body.classList.add("noscroll");
  const close = () => { wrap.classList.add("out"); document.body.classList.remove("noscroll"); setTimeout(() => wrap.remove(), 200); window.removeEventListener("hashchange", close); document.removeEventListener("keydown", esc2); document.removeEventListener("menu-changed", redo); };
  const esc2 = (e) => { if (e.key === "Escape") close(); };
  wrap.addEventListener("click", async (e) => {
    const act = e.target.closest("[data-menuact]")?.dataset.menuact;
    if (act === "vercomo") { close(); return openVerComo(); }
    if (act === "coord" || act === "dir") { close(); return igreja.openAdminRole(act === "dir" ? "worship_director" : "agenda_coordinator"); }
    if (act === "switch") { close(); return spaceSwitcher(); }
    if (act === "theme") { const nt = getTheme() === "light" ? "dark" : "light"; setTheme(nt); const b = e.target.closest("[data-menuact]"); b.innerHTML = `${icon(nt === "light" ? "moon" : "sun")}<span>${nt === "light" ? "Tema escuro" : "Tema claro"}</span>`; return; }
    if (act === "logout") {
      close();
      if (await confirmDialog("Sair da conta neste aparelho?", "Sair")) { await sb.auth.signOut(); location.hash = "/"; }
      return;
    }
    if (e.target === wrap || e.target.closest("a")) close();
  });
  window.addEventListener("hashchange", close);
  document.addEventListener("keydown", esc2);
  const redo = () => { const n = wrap.querySelector(".dmenu"); if (n) n.innerHTML = build(); };
  document.addEventListener("menu-changed", redo);
  refreshMenu(true);
  wrap.querySelector("a")?.focus({ preventScroll: true });
}

// ---------------------------------------------------------------- notificações (contador)
let notifTimer = null, notifUnsub = null;
export async function refreshBadges() {
  if (!state.user) return;
  const [n, c] = await Promise.all([
    sb.from("notifications").select("id", { count: "exact" }).eq("user_id", state.user.id).is("read_at", "null").limit(1),
    state.org ? sb.rpc("chat_overview", { p_org: state.org.id }) : Promise.resolve({ data: [] }),
  ]);
  const count = n.count ?? 0;
  const dot = document.getElementById("bell-dot");
  if (dot) { dot.classList.toggle("hidden", !count); dot.classList.toggle("n", count > 0); dot.textContent = count > 9 ? "9+" : String(count); }
  const unreadChat = (c.data || []).reduce((s, x) => s + (x.unread || 0), 0);
  document.getElementById("chat-dot")?.classList.toggle("hidden", !unreadChat);
}
function startBadges() {
  clearInterval(notifTimer); notifUnsub?.();
  refreshBadges();
  notifTimer = setInterval(refreshBadges, 30_000);
  notifUnsub = sb.realtime.subscribe(`notif:${state.user.id}`, [{ event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${state.user.id}` }], () => refreshBadges());
}
document.addEventListener("badges", refreshBadges);
// Parabéns do dia: na primeira abertura do dia, uma janela avisa quem faz aniversário hoje
// deixa as músicas das próximas escalas prontas no aparelho (primeiros segundos de cada faixa), sem atrapalhar
function warmLater() { if (state.user && state.org) setTimeout(() => import("./player/warm.js").then((m) => m.warmUpcoming()).catch(() => {}), 6000); }
function birthdayLater() { if (state.user && state.org) setTimeout(() => import("./views/home.js").then((m) => m.birthdayPopup()).catch(() => {}), 1200); }

// ---------------------------------------------------------------- navegação
let current = null;
async function render() {
  const raw = location.hash.replace(/^#/, "") || "/";
  const [path] = raw.split("?");
  trackNav(path);
  const m = matchRoute(path);

  // rotas públicas
  if (!state.user) {
    if (m?.opts.public) return m.handler(m.params, app);
    return account.authView(app, path);
  }
  if (!state.orgs.length && !m?.opts.noOrg) return account.onboarding(app);

  // modo restrito (fase de testes): páginas da igreja e de outros times ficam fechadas para quem não é administrador
  if (blockedInTeamOnly(path)) { if (!state.space) { setSpace(state.myTeams[0].id); renderShell(); } toast("Essa área não está liberada para você ainda."); history.replaceState(null, "", "#/"); return render(); }
  if (m?.opts.overlay) { await m.handler(m.params); return; }
  closePlayer();
  if (m?.opts.noOrg || m?.opts.public) { document.body.classList.remove("in-chat"); return m.handler(m.params, app); }
  // abrir a página (ou o chat) de um dos meus times leva para dentro dele
  if (path === "/igreja" && state.space && !teamOnly()) { setSpace(null); renderShell(); }
  const tm = /^\/(?:times|chat|t)\/([0-9a-f-]{36})/.exec(path);
  if (tm && tm[1] !== state.space?.id && state.myTeams.some((t) => t.id === tm[1])) { setSpace(tm[1]); renderShell(); }
  if (!document.getElementById("view")) renderShell();
  document.querySelectorAll("[data-nav]").forEach((a) => a.classList.toggle("on", a.dataset.nav === navActive(path)));
  // elemento novo a cada navegação: nenhum ouvinte de evento sobra da tela anterior
  // a tela nova é montada escondida; a antiga fica visível até a nova ter conteúdo (sem "carregando" no meio)
  document.querySelectorAll("[data-oldview]").forEach((x) => x.remove());
  const old = document.getElementById("view");
  const view = old.cloneNode(false);
  old.id = ""; old.dataset.oldview = "1";
  view.hidden = true;
  old.after(view);
  let swapped = false;
  const swap = () => { if (swapped || token !== current) return; swapped = true; obs.disconnect(); clearTimeout(timer); old.remove(); view.hidden = false; window.scrollTo({ top: 0 }); };
  const ready = () => view.children.length > 1 || (view.firstElementChild && !view.firstElementChild.classList.contains("spin"));
  const obs = new MutationObserver(() => { if (ready()) swap(); });
  obs.observe(view, { childList: true });
  const timer = setTimeout(swap, 450);
  document.body.classList.toggle("in-chat", /^\/chat\/.+/.test(path));
  applyOrgTheme();
  const token = (current = {});
  if (!m) { view.innerHTML = `<div class="empty">${icon("alert")}<b>Página não encontrada</b><a class="btn ghost mt" href="#/">Voltar ao início</a></div>`; swap(); return; }
  headerActions("");
  servico.updateBanner(path);
  view.dataset.route = path;
  try { await m.handler(m.params, view, () => token === current); }
  catch (e) { console.error(e); view.innerHTML = `<div class="empty">${icon("alert")}<b>Não foi possível carregar</b><p>${esc(errMsg(e))}</p><button class="btn ghost mt" onclick="location.reload()">Tentar de novo</button></div>`; }
  if (token === current) swap(); else { obs.disconnect(); clearTimeout(timer); }
}
window.addEventListener("hashchange", render);
// o menu acompanha mudanças de vínculo, jornada e decisão sem sair do aplicativo
window.addEventListener("hashchange", () => refreshMenu());
document.addEventListener("visibilitychange", () => { if (!document.hidden) refreshMenu(true); });
// links dentro de uma tela de edição que levam para fora dela não empilham a edição no histórico
// troca de time vinda de um compromisso do início ("este compromisso é do time X, deseja trocar?")
document.addEventListener("somos:switch-team", (e) => { setSpace(e.detail.team); renderShell(); go(e.detail.path); });
document.addEventListener("click", (e) => {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  // regra do app inteiro: o botão voltar leva à tela exatamente anterior (menos edições já fechadas); sem anterior, usa o destino padrão do botão
  const back = e.target.closest?.("a.back");
  if (back && !isEditPath(location.hash.replace(/^#/, "").split("?")[0]) && canGoBack()) { e.preventDefault(); history.back(); return; }
  const a = e.target.closest?.('a[href^="#/"]'); if (!a || a.target) return;
  const to = a.getAttribute("href").slice(1), cur = location.hash.replace(/^#/, "") || "/";
  if (isEditPath(cur) && !isEditPath(to) && cur.split("?")[0] !== to.split("?")[0]) { e.preventDefault(); leaveEdit(to); }
});
document.addEventListener("menu-changed", () => {   // o servidor liberou/escondeu algo: a barra da igreja acompanha
  const nav = document.querySelector(".bottomnav");
  if (nav && nav.dataset.key !== navKey()) { renderShell(); render(); }
});
document.addEventListener("org-changed", () => {
  mountVerComoBar();
  if (!document.getElementById("view")) return;
  // time ou recursos mudaram: refaz o topo e o menu
  const nav = document.querySelector(".bottomnav");
  if (nav && nav.dataset.key !== navKey()) { renderShell(); render(); return; }
  const b = document.querySelector(".brand"); if (b) b.innerHTML = brandHtml();
});
document.addEventListener("session-reload", async () => { await loadSession(); renderShell(); startBadges(); render(); });

async function boot() {
  if (!configured) { app.innerHTML = account.notConfigured(); return; }
  // retorno de e-mail de confirmação ou de recuperação de senha
  if (/access_token=/.test(location.hash)) {
    const r = sb.auth.fromUrlHash(location.hash);
    history.replaceState(null, "", location.pathname + location.search);
    if (r?.type === "recovery") { location.hash = "/nova-senha"; }
    else {
      let pending = null; try { pending = localStorage.getItem("louvor.pendingInvite"); } catch {}
      location.hash = pending ? `/convite/${pending}` : "/";
    }
  }
  sb.auth.onChange(async (s) => {
    const was = !!state.user;
    if (!s && was) { state.user = null; state.orgs = []; state.org = null; render(); }
  });
  if (sb.auth.session) {
    try { await sb.auth.token(); await loadSession(); }
    catch (e) { console.warn(e); }
  }
  if (state.user) { if (state.orgs.length) renderShell(); startBadges(); }
  render();
  birthdayLater(); warmLater();
}
export async function afterLogin() {
  await loadSession();
  if (state.orgs.length) renderShell();
  startBadges();
  render();
  birthdayLater(); warmLater();
}
window.addEventListener("louvor-login", afterLogin);

if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("./sw.js").catch(() => {});
boot();
