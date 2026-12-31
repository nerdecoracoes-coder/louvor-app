// Página da igreja: avisos gerais, agenda da igreja, liderança, ministérios e aniversariantes.
// Nada aqui vem das escalas dos times; cada time tem o seu próprio início.
import { temaBanner } from "../lib/tema-anual.js";
import { pickFile, uploadPublic, quickRow, hasRepertoire, sb, state, must, esc, attr, icon, avatar, fDateLong, fMonthYear, cap, fDay, fMon, fTime, fDate, people, personName, myName, isStaff, isAdmin, canEditAgenda, canSeeDirector, canManageTeam, sheet, toast, errMsg, busy, on, go, empty, spinner,
  confirmDialog, fromLocal, ymd, teamBadge, teamTypeLabel, invalidatePeople } from "../core.js";
import { CUE_KINDS } from "./multimidia.js";
import { waLink } from "../core.js";
import { loadUploaded, currentArt, srcOf, renderArt, shareArt, pickArt } from "./roteiro-arte.js";
import { noticeCard, openNotice, birthdaySection } from "./home.js";
import { menuShow } from "../core.js";
import { hasTutorials } from "./ajuda.js";
import { discoverSection, wireImages } from "../lib/cards.js";
import { churchShortcuts } from "../lib/shortcuts.js";
import { newRepeat, repeatFields, repeatEvent, datesOf, syncUntil } from "../lib/repeat-ui.js";

export function register(route) {
  route("/igreja", (p, el, a) => churchHome(el, a));
  route("/agenda", () => go(`/igreja${/novo=1/.test(location.hash) ? "?novo=1" : ""}`));   // a agenda mora no Início da igreja; links antigos continuam funcionando
}

const upcoming = (days) => {
  const from = new Date(Date.now() - 3 * 3600e3).toISOString(), to = new Date(Date.now() + days * 86400e3).toISOString();
  // se a atualização do banco ainda não foi aplicada, a agenda fica vazia em vez de quebrar a página
  return sb.from("church_events").select("*").eq("org_id", state.org.id).gte("starts_at", from).lte("starts_at", to).order("starts_at").limit(60).then((r) => (r.error ? [] : r.data || []));
};
const titles = async () => {
  let r = await sb.from("org_members").select("user_id,church_title,church_rank").eq("org_id", state.org.id);
  if (r.error) r = await sb.from("org_members").select("user_id,church_title").eq("org_id", state.org.id);   // atualização da ordem ainda não aplicada
  return new Map((r.error ? [] : r.data || []).map((m) => [m.user_id, { title: m.church_title, rank: m.church_rank ?? null }]));
};


// Roteiro do culto: só o diretor escolhido para o evento cria e edita (o envio aos escalados vem depois).
const hm = (t) => (t ? t.slice(0, 5) : "");
const endOf = (c) => { if (!c.at_time) return ""; const [h, m] = c.at_time.split(":").map(Number), t = h * 60 + m + (c.duration_min || 0); return `${String(Math.floor(t / 60) % 24).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`; };
const sortCues = (l) => [...l].sort((a, b) => (a.at_time || "99:99").localeCompare(b.at_time || "99:99") || a.position - b.position);
// Cada item começa quando o anterior termina: refaz a hora de todos os itens depois da posição idx
async function recalcAfter(list, idx) {
  if (idx < 0 || !list[idx]?.at_time) return;
  let prev = endOf(list[idx]); const ups = [];
  for (const x of list.slice(idx + 1)) {
    if (x.at_time && hm(x.at_time) !== prev) { ups.push(sb.from("church_event_cues").update({ at_time: prev }).eq("id", x.id)); x.at_time = prev; }
    prev = endOf({ at_time: prev, duration_min: x.duration_min });
  }
  for (const r of await Promise.all(ups)) if (r.error) throw r.error;
}
async function roteiroSheet(ev, after) {
  const editing = true;   // tocar num item abre a edição dele
  if (!ev) return;
  const r = await sb.from("church_event_cues").select("*").eq("event_id", ev.id).order("position");
  if (r.error) return toast(errMsg(r.error), "err");
  const cues = (r.data || []).sort((a, b) => (a.at_time || "99:99").localeCompare(b.at_time || "99:99") || a.position - b.position);
  await recalcAfter(cues, 0).catch(() => {});   // roteiro já existente com horários incoerentes é corrigido ao abrir
  const line = (c) => `<${editing ? "button" : "div"} class="rtl-i"${editing ? ` data-cue="${c.id}"` : ""}><span class="rtl-t"><b>${hm(c.at_time) || "–"}</b>${c.duration_min && c.at_time ? `<small>até ${endOf(c)}</small>` : ""}</span>
    <span class="rtl-b"><span class="rtl-n">${esc(c.title)}</span>${c.duration_min || c.responsible ? `<span class="rtl-s">${[c.duration_min ? `${c.duration_min} min` : "", c.responsible ? esc(c.responsible) : ""].filter(Boolean).join(" · ")}</span>` : ""}${c.notes ? `<span class="rtl-o">${esc(c.notes)}</span>` : ""}</span>${editing ? icon("chevronRight", "chev") : ""}</${editing ? "button" : "div"}>`;
  const s = sheet(`<h3>Roteiro · ${esc(ev.title)}</h3><p class="small muted" style="margin-top:-6px">${esc(cap(fDateLong(ev.starts_at)))} às ${fTime(ev.starts_at)}. Só você, como diretor deste culto, vê e edita este roteiro por enquanto.</p>
    ${cues.length ? `<p class="small muted">Toque num item para editar ou excluir.</p><div class="rtl">${cues.map(line).join("")}</div>` : `<p class="muted">Nenhum item ainda. Toque em Novo item para começar.</p>`}
    <button class="btn primary block mt" id="cadd">${icon("plus")} Novo item</button>
    ${cues.length ? `<div class="sec"><h2>Arte do roteiro</h2></div><div id="artbox"><p class="muted small">Preparando a arte…</p></div>` : ""}`);
  if (cues.length) artBox(s, ev, cues, after);
  s.el.querySelector("#cadd")?.addEventListener("click", () => { s.close(); cueForm(ev, null, cues, () => roteiroSheet(ev, after), after); });
  on(s.el, "click", "[data-cue]", (e, b) => { s.close(); cueForm(ev, cues.find((c) => c.id === b.dataset.cue), cues, () => roteiroSheet(ev, after), after); });
}
// Quem deve receber a arte: escalados de todos os ministérios, pastores e líderes (para montar o grupo no WhatsApp)
async function recipientsSheet(ev) {
  const r = await sb.rpc("roteiro_destinatarios", { p_event: ev.id });
  if (r.error) return toast(errMsg(r.error), "err");
  const list = r.data || [], withPhone = list.filter((x) => x.telefone), noPhone = list.length - withPhone.length;
  const s = sheet(`<h3>Quem deve receber</h3>
    <p class="small muted" style="margin-top:-6px">${list.length} ${list.length === 1 ? "pessoa" : "pessoas"}: escalados de todos os ministérios neste dia, pastores e líderes de ministério. Crie um grupo no WhatsApp com elas e use <b>Enviar pelo WhatsApp</b> uma vez. Quem não estiver no grupo, você chama pela conversa.</p>
    ${list.length ? `<div class="list">${list.map((x) => `<div class="li"><span class="grow" style="min-width:0"><span class="t">${esc(x.nome)}</span><span class="s">${esc(x.detalhe || "")}${x.telefone ? ` · ${esc(x.telefone)}` : " · sem telefone cadastrado"}</span></span>${x.telefone ? `<a class="btn ghost sm" target="_blank" rel="noopener" href="${attr(waLink(x.telefone, `Olá, ${x.nome.split(" ")[0]}! Segue o roteiro do ${ev.title}.`))}">Abrir conversa</a>` : ""}</div>`).join("")}</div>
    <button class="btn primary block mt" id="rcopy">${icon("copy")} Copiar os ${withPhone.length} números</button>${noPhone ? `<p class="small muted">${noPhone} sem telefone cadastrado.</p>` : ""}` : `<p class="muted">Ninguém encontrado ainda. Publique as escalas dos ministérios para este dia e tente de novo.</p>`}`);
  s.el.querySelector("#rcopy")?.addEventListener("click", async () => {
    const txt = withPhone.map((x) => `${x.nome}: ${x.telefone}`).join("\n");
    try { await navigator.clipboard.writeText(txt); toast("Números copiados"); } catch { toast("Não foi possível copiar.", "err"); }
  });
}

// Arte do roteiro: prévia, compartilhar, arte padrão da igreja e arte só deste culto
async function artBox(s, ev, cues, after) {
  const box = s.el.querySelector("#artbox"); if (!box) return;
  try {
    const uploaded = await loadUploaded(), cur = await currentArt(ev.id, uploaded);
    const canvas = await renderArt({ ev, cues, src: srcOf(cur.key, uploaded) });
    if (!box.isConnected) return;
    const img = document.createElement("img"); img.className = "artprev"; img.alt = "Prévia da arte do roteiro"; img.src = canvas.toDataURL("image/jpeg", 0.8);
    box.innerHTML = `<p class="small muted" style="text-align:center">${cur.own ? "Arte personalizada deste culto" : cur.std ? "Arte padrão da igreja" : "Arte inicial do app (você ainda não escolheu uma padrão)"}</p>`;
    box.appendChild(img);
    box.insertAdjacentHTML("beforeend", `<button class="btn primary block mt" id="ashare">${icon("share")} Enviar pelo WhatsApp</button>
      <button class="btn ghost block mt" id="awho">${icon("users")} Quem deve receber</button>
      <button class="btn ghost block mt" id="astd">Escolher a arte padrão de todos os cultos</button>
      <button class="btn ghost block mt" id="aown">Personalizar só este culto</button>${cur.own ? `<button class="btn ghost block mt" id="aback">Voltar à arte padrão</button>` : ""}`);
    const reopen = () => { s.close(); roteiroSheet(ev, after); };
    box.querySelector("#ashare").onclick = () => shareArt(canvas, ev.title);
    box.querySelector("#awho").onclick = () => recipientsSheet(ev);
    box.querySelector("#astd").onclick = () => pickArt({ title: "Arte padrão de todos os cultos", current: cur.std || cur.key, onPick: async (key) => {
      const r = await sb.from("church_roteiro_settings").upsert({ org_id: state.org.id, default_art: key, updated_at: new Date().toISOString() }, { onConflict: "org_id" }); if (r.error) return toast(errMsg(r.error), "err"); toast("Arte padrão definida"); reopen(); } });
    box.querySelector("#aown").onclick = () => pickArt({ title: "Arte só deste culto", current: cur.own || cur.key, onPick: async (key) => {
      const r = await sb.from("church_event_roteiro").upsert({ event_id: ev.id, org_id: state.org.id, art: key, updated_at: new Date().toISOString() }, { onConflict: "event_id" }); if (r.error) return toast(errMsg(r.error), "err"); toast("Arte deste culto definida"); reopen(); } });
    box.querySelector("#aback")?.addEventListener("click", async () => { const r = await sb.from("church_event_roteiro").delete().eq("event_id", ev.id); if (r.error) return toast(errMsg(r.error), "err"); reopen(); });
  } catch (err) { if (box.isConnected) box.innerHTML = `<p class="muted small">Não foi possível montar a arte agora.</p>`; }
}
function cueForm(ev, c, cues, back, after) {
  const s = sheet(`<h3>${c ? "Editar item" : "Novo item do roteiro"}</h3><form id="cf">
    <label class="field"><span>Título *</span><input name="title" required maxlength="120" placeholder="Ex.: Boas-vindas" value="${attr(c?.title || "")}"></label>
    <label class="field"><span>Tipo</span><select name="kind">${CUE_KINDS.map(([k, l]) => `<option value="${k}" ${(c?.kind || "outro") === k ? "selected" : ""}>${l}</option>`).join("")}</select></label>
    <div class="dt3"><fieldset class="of"><legend>Hora</legend><input type="time" name="at" value="${c ? hm(c.at_time) : cues.map(endOf).filter(Boolean).sort().pop() || ""}"></fieldset>
      <fieldset class="of"><legend>Duração (min)</legend><input type="number" name="dur" min="0" max="600" inputmode="numeric" value="${c?.duration_min ?? ""}"></fieldset></div>
    <label class="field"><span>Responsável</span><input name="resp" maxlength="120" placeholder="Quem conduz este momento" value="${attr(c?.responsible || "")}"></label>
    <label class="field"><span>Observações</span><textarea name="notes" maxlength="1000">${esc(c?.notes || "")}</textarea></label>
    ${c ? `<p class="small muted">Qualquer alteração (hora, duração, novo item ou exclusão) reajusta os horários dos itens seguintes.</p>` : ""}
    <button class="btn primary block" id="csv">Salvar</button>${c ? `<button type="button" class="btn danger block mt" id="cdel">${icon("trash")} Excluir item</button>` : ""}</form>`);
  const done = () => { s.close(); back(); after?.(); };
  s.el.querySelector("#cf").onsubmit = async (e2) => {
    e2.preventDefault(); const f = Object.fromEntries(new FormData(e2.target)); const b = s.el.querySelector("#csv"); busy(b);
    const row = { title: f.title.trim(), kind: f.kind, at_time: f.at || null, duration_min: f.dur === "" ? null : Number(f.dur), responsible: f.resp.trim() || null, notes: f.notes.trim() || null };
    try {
      let id = c?.id;
      if (c) await must(sb.from("church_event_cues").update(row).eq("id", c.id));
      else id = (await must(sb.from("church_event_cues").insert({ ...row, event_id: ev.id, org_id: state.org.id, position: cues.reduce((m, x) => Math.max(m, x.position), 0) + 1 }).select("id").single())).id;
      // qualquer alteração refaz os horários dos itens seguintes
      const list = sortCues([...cues.filter((x) => x.id !== id), { id, position: c?.position ?? 1e9, at_time: row.at_time, duration_min: row.duration_min }]);
      await recalcAfter(list, list.findIndex((x) => x.id === id));
      done();
    } catch (err) { toast(errMsg(err), "err"); busy(b, false); }
  };
  s.el.querySelector("#cdel")?.addEventListener("click", async () => {
    if (!(await confirmDialog("Excluir este item do roteiro?", "Excluir", true))) return;
    try { await must(sb.from("church_event_cues").delete().eq("id", c.id)); const list = sortCues(cues.filter((x) => x.id !== c.id)); await recalcAfter(list, cues.findIndex((x) => x.id === c.id) - 1); done(); } catch (err) { toast(errMsg(err), "err"); }
  });
}

// Cartão do evento no calendário do Início. Membro comum só lê (sem abrir janela); quem administra a agenda ou lidera um time toca para abrir.
// diretores do culto (pode haver vários); eventos antigos só têm o campo director_id
const evDirs = (e) => (e.dirs && e.dirs.length ? e.dirs : e.director_id ? [e.director_id] : []);
async function attachDirs(evs) {
  if (!evs.length) return evs;
  const r = await sb.from("church_event_directors").select("event_id,user_id").in("event_id", evs.map((e) => e.id));
  const by = new Map(); for (const x of r.error ? [] : r.data || []) { if (!by.has(x.event_id)) by.set(x.event_id, []); by.get(x.event_id).push(x.user_id); }
  for (const e of evs) e.dirs = by.get(e.id) || (e.director_id ? [e.director_id] : []);
  return evs;
}
const canOpenEvent = () => canEditAgenda() || state.leaderOf.size > 0;
const eventCard = (e, ppl, withCues) => {
  const open = canOpenEvent(), dirs = canSeeDirector() ? evDirs(e).map((u) => ppl.get(u)?.display_name).filter(Boolean) : [];
  const body = `${e.image_url ? `<span class="evart"><img src="${attr(e.image_url)}" alt="" loading="lazy"></span>` : ""}<span class="evbar"></span><span class="evmain">
    ${e.kind ? `<span class="evkind">${esc(kindLabel(e.kind))}</span>` : ""}
    <span class="evtitle">${esc(e.title)}</span>
    <span class="evmeta">${icon("clock")}${fTime(e.starts_at)}${e.ends_at ? ` – ${fTime(e.ends_at)}` : ""}</span>
    ${e.location ? `<span class="evmeta">${icon("pin")}${esc(e.location)}</span>` : ""}
    ${dirs.length ? `<span class="evmeta">${icon("user")}${dirs.length > 1 ? "Diretores" : "Diretor"}: ${esc(dirs.join(", "))}</span>` : ""}
    ${e.description ? `<span class="evdesc">${esc(e.description)}</span>` : ""}</span>${open ? icon("chevronRight", "chev") : ""}`;
  const card = open ? `<button class="evcard${e.image_url ? " hasart" : ""}" data-ev="${e.id}">${body}</button>` : `<div class="evcard${e.image_url ? " hasart" : ""}">${body}</div>`;
  // O botão do roteiro aparece só para o diretor escolhido para este culto
  const mine = evDirs(e).includes(state.user?.id);
  return mine ? `<div class="evwrap">${card}<button class="btn primary block" data-roteiro="${e.id}">${icon("list")} ${withCues?.has(e.id) ? "Ver roteiro" : "Criar roteiro"}</button></div>` : card;
};
export const EVENT_KINDS = { culto: "Culto", reuniao: "Reunião", cafe: "Café / confraternização", ensaio: "Ensaio", estudo: "Estudo", conferencia: "Conferência", outro: "Outro" };
// Campos de cada tipo de evento (por enquanto só mostrar/esconder). Culto: todos. Os outros tipos entram aos poucos.
const KIND_FIELDS = { culto: { teams: true, director: true } };
const kindFields = (k) => ({ teams: true, director: false, ...(KIND_FIELDS[k] || {}) });
const kindLabel = (k) => EVENT_KINDS[k] || "";

// ministérios de serviço (a tabela é nova: sem a atualização do banco a lista vem vazia)
const eventTeams = (eventId) => sb.from("church_event_teams").select("team_id,teams(name)").eq("event_id", eventId).then((r) => (r.error ? [] : r.data || []));

async function openEvent(e, ppl, again) {
  if (!e) return;
  const [serv, pend] = await Promise.all([eventTeams(e.id), sb.rpc("my_pending_scales").then((r) => (r.error ? [] : r.data || []))]);
  // situação de cada ministério: escala já ligada a este evento, ou escala do mesmo dia ainda não ligada (dá para unificar)
  const day = (d) => ymd(d);
  const sch = serv.length ? await sb.from("schedules").select("id,title,starts_at,team_id,church_event_id,status").in("team_id", serv.map((x) => x.team_id)).gte("starts_at", new Date(new Date(e.starts_at).getTime() - 36e5 * 30).toISOString()).lte("starts_at", new Date(new Date(e.starts_at).getTime() + 36e5 * 30).toISOString()).then((r) => (r.error ? [] : r.data || [])) : [];
  const teamState = serv.map((x) => {
    const linked = sch.find((c) => c.team_id === x.team_id && c.church_event_id === e.id);
    const same = linked ? null : sch.find((c) => c.team_id === x.team_id && !c.church_event_id && new Date(c.starts_at).getTime() === new Date(e.starts_at).getTime());
    return { team: x, linked, same };
  }).filter((t) => t.linked || t.same);
  const todo = pend.filter((p) => p.event_id === e.id && state.leaderOf.has(p.team_id) && !teamState.some((t) => t.same && t.team.team_id === p.team_id));   // só o líder do ministério cria a escala; coordenador da agenda não
  const s = sheet(`<h3>${esc(e.title)}</h3>
    ${e.kind ? `<p><span class="tag soft">${esc(kindLabel(e.kind))}</span></p>` : ""}
    <p class="row gap-s muted">${icon("calendar")}${esc(fDateLong(e.starts_at))} às ${fTime(e.starts_at)}${e.ends_at ? ` até ${fTime(e.ends_at)}` : ""}</p>
    ${canSeeDirector() && evDirs(e).some((u) => ppl.get(u)) ? `<p class="row gap-s muted">${icon("user")}${evDirs(e).length > 1 ? "Diretores do culto" : "Diretor do culto"}: ${esc(evDirs(e).map((u) => ppl.get(u)?.display_name).filter(Boolean).join(", "))}</p>` : ""}
    ${e.location ? `<p class="row gap-s muted">${icon("pin")}${esc(e.location)}</p>` : ""}
    ${e.description ? `<p>${esc(e.description)}</p>` : ""}
    ${serv.length ? `<p class="small muted mt">Ministérios de serviço</p><div class="chips" style="flex-wrap:wrap">${serv.map((x) => `<span class="chip">${esc(x.teams?.name || "")}</span>`).join("")}</div>` : ""}
    ${teamState.length ? `<div class="list mt">${teamState.map((t) => `<div class="li"><span class="grow"><span class="t">${esc(t.team.teams?.name || "")}</span><span class="s">${t.linked ? "Escala já criada para este evento" : `Você já fez a escala «${esc(t.same.title)}» para este dia e horário. Quer unificar com o pedido da igreja?`}</span></span>
      ${t.linked ? `<a class="btn ghost sm" href="#/escala/${t.linked.id}" data-close>Abrir</a>` : `${canManageTeam(t.team.team_id) ? `<button class="btn primary sm" data-unify="${t.same.id}">Unificar</button>` : `<a class="btn ghost sm" href="#/escala/${t.same.id}" data-close>Ver</a>`}`}</div>`).join("")}</div>` : ""}
    ${todo.map((p) => `<a class="btn primary block mt" href="#/escala/nova/${p.team_id}?evento=${e.id}" data-close>${icon("plus")} Criar a escala de ${esc(p.team_name)}</a>`).join("")}
    ${canEditAgenda() ? `<div class="row gap mt"><button class="btn ghost sm" data-edit>${icon("edit")} Editar</button><button class="btn danger sm" data-del>${icon("trash")} Excluir</button></div>` : ""}`);
  s.el.querySelectorAll("[data-unify]").forEach((b) => b.addEventListener("click", async () => {
    busy(b); const r = await sb.from("schedules").update({ church_event_id: e.id, title: e.title }).eq("id", b.dataset.unify);
    if (r.error) { busy(b, false); return toast(errMsg(r.error), "err"); }
    toast("Escala unificada com este evento."); s.close(); openEvent(e, ppl, again);
  }));
  s.el.querySelector("[data-edit]")?.addEventListener("click", () => { s.close(); eventForm(again, e, serv.map((x) => x.team_id)); });
  s.el.querySelector("[data-del]")?.addEventListener("click", async () => {
    if (!(await confirmDialog("Excluir este evento da agenda?", "Excluir", true))) return;
    const r = await sb.from("church_events").delete().eq("id", e.id);
    if (r.error) return toast(errMsg(r.error), "err");
    s.close(); toast("Evento excluído"); again();
  });
}

// Novo evento / editar. O coordenador (ou o administrador) escolhe o tipo e os ministérios que ficam de serviço.
async function eventForm(again, ev = null, picked = [], day = null) {
  const teams = await sb.from("teams").select("id,name").eq("org_id", state.org.id).order("name").then((r) => (r.error ? [] : r.data || []));
  const sel = new Set(picked);
  let art = ev?.image_url || null;
  const dirIds = await sb.from("org_members").select("user_id").eq("org_id", state.org.id).eq("worship_director", true).then((r) => (r.error ? [] : (r.data || []).map((m) => m.user_id)));
  const curDirs = new Set(ev ? (ev.dirs ? evDirs(ev) : (await attachDirs([ev]), evDirs(ev))) : []);
  const pp = await people();
  // o coordenador escolhe qualquer membro da igreja; quem o administrador definiu como diretor de culto aparece primeiro
  const dirSet = new Set(dirIds);
  const dirOpts = [...pp.values()].filter((p) => p?.id && p.display_name).sort((a, b) => (dirSet.has(b.id) - dirSet.has(a.id)) || a.display_name.localeCompare(b.display_name));
  const rep = newRepeat(), repBox = () => s.el.querySelector("#repbox"), curDate = () => s.el.querySelector("[name=date]").value || ymd(new Date());
  const s = sheet(`<h3>${ev ? "Editar evento" : "Novo evento da igreja"}</h3><form id="ef">
    <label class="field"><span>Tipo *</span><select name="kind" required><option value="">Escolha…</option>${Object.entries(EVENT_KINDS).map(([k, v]) => `<option value="${k}" ${ev?.kind === k ? "selected" : ""}>${v}</option>`).join("")}</select></label>
    <div id="efrest" ${ev ? "" : "hidden"}>
    <label class="field"><span>Nome *</span><input name="title" required maxlength="120" placeholder="Ex.: Culto dos jovens" value="${attr(ev?.title || "")}"></label>
    <div class="field" id="efart"><span>Arte do evento</span>
      <div class="row gap-s" style="align-items:center"><img id="efartimg" alt="" ${art ? `src="${attr(art)}"` : "hidden"} style="width:96px;height:54px;object-fit:cover;border-radius:10px"><button type="button" class="btn ghost sm" id="efartpick">${icon("image")} <span id="efartlbl">${art ? "Trocar imagem" : "Escolher imagem"}</span></button><button type="button" class="btn ghost sm" id="efartdel" ${art ? "" : "hidden"}>Remover</button></div>
      <p class="small muted">Arte ou logotipo com o nome do evento. Aparece no cartão da agenda.</p></div>
    <div id="efdir" class="field"><span>Diretores do culto</span>
      <div id="efdirsel" style="margin:6px 0 14px"></div>
      <input class="psearch" id="efdirq" type="search" placeholder="Buscar pessoa para adicionar" autocomplete="off" aria-label="Buscar diretor">
      <div class="list" id="efdirres" data-nosearch hidden style="margin-top:8px"></div>
      <p class="small muted">Busque pelo nome e toque para adicionar. Pode ser qualquer pessoa da igreja.</p></div>
    <div class="dt3"><fieldset class="of"><legend>Data *</legend><input type="date" name="date" required value="${ev ? ymd(ev.starts_at) : day || ymd(new Date())}"></fieldset>
      <fieldset class="of"><legend>Início *</legend><input type="time" name="start" required value="${ev ? fTime(ev.starts_at) : "19:00"}"></fieldset>
      <fieldset class="of"><legend>Fim</legend><input type="time" name="end" value="${ev?.ends_at ? fTime(ev.ends_at) : ""}"></fieldset></div>
    <div id="repbox">${repeatFields(rep, ev ? ymd(ev.starts_at) : day || ymd(new Date()), "eventos", ev ? "A primeira é este evento; os demais são cópias dele" : "Todos com o mesmo nome, horário e local")}</div>
    <label class="field"><span>Local</span><input name="location" maxlength="160" placeholder="Ex.: Templo principal" value="${attr(ev?.location || "")}"></label>
    <label class="field"><span>Detalhes</span><textarea name="description" maxlength="1000">${esc(ev?.description || "")}</textarea></label>
    <div id="efteams">${teams.length ? `<div class="field"><span>Ministérios de serviço</span><p class="small muted">Os líderes dos ministérios marcados recebem o aviso para criar a escala deste evento, e são lembrados todos os dias na última semana até criarem.</p>
      <div class="list">${teams.map((t) => `<label class="li"><input type="checkbox" data-team="${t.id}" ${sel.has(t.id) ? "checked" : ""}><span class="grow"><span class="t">${esc(t.name)}</span></span></label>`).join("")}</div></div>` : ""}</div>
    <button class="btn primary block" id="esave">${ev ? "Salvar alterações" : "Salvar evento"}</button></div></form>`);
  const applyKind = () => { const k = s.el.querySelector("[name=kind]").value; s.el.querySelector("#efrest").hidden = !k && !ev; s.el.querySelector("#efteams").hidden = !kindFields(k).teams; s.el.querySelector("#efdir").hidden = !kindFields(k).director; };
  applyKind();
  const q = (x) => s.el.querySelector(x), showArt = () => { q("#efartimg").hidden = !art; if (art) q("#efartimg").src = art; q("#efartlbl").textContent = art ? "Trocar imagem" : "Escolher imagem"; q("#efartdel").hidden = !art; };
  const dirSel = new Set(curDirs), dirName = (id) => pp.get(id)?.display_name || "Pessoa";
  const paintDirs = () => {
    const box = q("#efdirsel"); if (!box) return;
    box.innerHTML = dirSel.size ? [...dirSel].map((id) => `<div class="row gap-s" style="align-items:center;padding:6px 0">${icon("user")}<span class="grow">${esc(dirName(id))}</span>${dirSet.has(id) ? `<span class="tag soft">Diretor de culto</span>` : ""}<button type="button" class="iconbtn" data-dirrm="${id}" aria-label="Tirar ${attr(dirName(id))}">${icon("x")}</button></div>`).join("") : `<p class="small muted" style="margin:0">Nenhum diretor escolhido ainda.</p>`;
    const t = (q("#efdirq").value || "").trim().toLowerCase(), res = q("#efdirres");
    const found = t ? dirOpts.filter((p) => !dirSel.has(p.id) && p.display_name.toLowerCase().includes(t)).slice(0, 8) : [];
    res.hidden = !t; res.innerHTML = found.length ? found.map((p) => `<button type="button" class="li" data-diradd="${p.id}"><span class="grow">${esc(p.display_name)}</span>${dirSet.has(p.id) ? `<span class="tag soft">Diretor de culto</span>` : ""}${icon("plus")}</button>`).join("") : `<p class="small muted" style="margin:0">Ninguém encontrado.</p>`;
  };
  q("#efdirq")?.addEventListener("input", paintDirs);
  s.el.addEventListener("click", (e) => {
    const r = e.target.closest("[data-dirrm]"), a = e.target.closest("[data-diradd]");
    if (r) { dirSel.delete(r.dataset.dirrm); paintDirs(); }
    if (a) { dirSel.add(a.dataset.diradd); q("#efdirq").value = ""; paintDirs(); q("#efdirq").focus(); }
  });
  paintDirs();
  q("#efartpick").onclick = async () => { const f = await pickFile("image/*"); if (!f) return; const b = q("#efartpick"); busy(b); try { art = await uploadPublic(`announcements/${state.org.id}/eventos`, f); showArt(); } catch (err) { toast(errMsg(err), "err"); } busy(b, false); };
  q("#efartdel").onclick = () => { art = null; showArt(); };
  const redraw = () => { const d = curDate(); repBox().innerHTML = repeatFields(rep, d, "eventos", ev ? "A primeira é este evento; os demais são cópias dele" : "Todos com o mesmo nome, horário e local"); };
  s.el.querySelector("#ef").addEventListener("change", (e3) => {
    if (e3.target.name === "kind") { applyKind(); return; }
    if (e3.target.name === "date") { syncUntil(rep, curDate()); redraw(); return; }
    if (repeatEvent(e3, rep, curDate())) redraw();
  });
  s.el.querySelector("#ef").addEventListener("click", (e3) => { if (e3.target.closest("[data-rdow]") && repeatEvent(e3, rep, curDate())) redraw(); });
  s.el.querySelector("#ef").onsubmit = async (e2) => {
    e2.preventDefault(); const f = Object.fromEntries(new FormData(e2.target)); const b = s.el.querySelector("#esave"); busy(b);
    try {
      const dates = datesOf(rep, f.date);
      if (dates.length > 1 && !(await confirmDialog(ev ? `Salvar este evento e criar ${dates.length - 1} cópia(s), até ${fDate(dates[dates.length - 1] + "T12:00:00")}?` : `Criar ${dates.length} eventos, de ${fDate(dates[0] + "T12:00:00")} a ${fDate(dates[dates.length - 1] + "T12:00:00")}?`, "Criar"))) { busy(b, false); return; }
      // evento que se repete: pergunta se a mudança vale também para as cópias seguintes (mesmo nome e horário)
      let sibs = [];
      // só conta mudança "da série" (nome, tipo, arte, descrição, local, dia, horário, ministérios); diretor e roteiro são de cada evento
      const nowT = new Set([...s.el.querySelectorAll("[data-team]")].filter((c) => c.checked).map((c) => c.dataset.team));
      const seriesChanged = ev && (f.title.trim() !== ev.title || (f.kind || null) !== (ev.kind || null) || (art || null) !== (ev.image_url || null) || (f.description.trim() || null) !== (ev.description || null)
        || (f.location.trim() || null) !== (ev.location || null) || f.date !== ymd(ev.starts_at) || f.start !== fTime(ev.starts_at) || (f.end || "") !== (ev.ends_at ? fTime(ev.ends_at) : "")
        || [...nowT].some((t) => !sel.has(t)) || [...sel].some((t) => !nowT.has(t)));
      if (ev && dates.length === 1 && seriesChanged) {
        const q2 = await sb.from("church_events").select("id,starts_at,ends_at").eq("org_id", state.org.id).eq("title", ev.title).gt("starts_at", ev.starts_at).order("starts_at").limit(300);
        sibs = (q2.error ? [] : q2.data || []).filter((x) => fTime(x.starts_at) === fTime(ev.starts_at));
        if (sibs.length) {
          const pick = await new Promise((res) => {
            const sh = sheet(`<h3>Editar também as cópias?</h3><p class="muted">Este evento se repete: existem mais ${sibs.length} com o mesmo nome e horário, até ${fDate(sibs[sibs.length - 1].starts_at)}. A mudança de nome, dia, horário, local ou ministérios vale para todos? (Diretores e roteiro continuam sendo de cada evento.)</p>
              <div class="col gap-s mt"><button type="button" class="btn primary block" data-ap="all">Este e os próximos ${sibs.length}</button><button type="button" class="btn ghost block" data-ap="one">Só este evento</button><button type="button" class="btn ghost block" data-ap="no">Cancelar</button></div>`, { onClose: () => res("no") });
            sh.el.querySelectorAll("[data-ap]").forEach((x) => x.onclick = () => { res(x.dataset.ap); sh.close(); });
          });
          if (pick === "no") { busy(b, false); return; }
          if (pick === "one") sibs = [];
        }
      }
      const now = new Set([...s.el.querySelectorAll("[data-team]")].filter((c) => c.checked).map((c) => c.dataset.team));
      const add = [...now].filter((t) => !sel.has(t)), del = [...sel].filter((t) => !now.has(t));
      const chosenDirs = kindFields(f.kind).director ? [...dirSel] : [];
      let skipped = 0;
      const dayDelta = ev ? Math.round((new Date(f.date + "T12:00:00Z") - new Date(ymd(ev.starts_at) + "T12:00:00Z")) / 864e5) : 0;
      const addDays = (d, n) => { const t = new Date(d + "T12:00:00Z"); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
      for (const [di, date] of dates.entries()) {
        const st = fromLocal(date, f.start), en = f.end ? fromLocal(date, f.end) : null;
        const row = { title: f.title.trim(), kind: f.kind || null, image_url: art, director_id: chosenDirs[0] || null, description: f.description.trim() || null, location: f.location.trim() || null,
          starts_at: st, ends_at: en && en > st ? en : null };
        let id = ev && di === 0 ? ev.id : null;
        // repetição: se já existe um evento igual (mesmo nome e horário) nessa data, não cria outro
        if (!id && (ev || di > 0)) {
          const dup = await sb.from("church_events").select("id").eq("org_id", state.org.id).eq("title", row.title).eq("starts_at", st).limit(1);
          if (!dup.error && (dup.data || []).length) { skipped++; continue; }
        }
        if (id) await must(sb.from("church_events").update(row).eq("id", id));
        if (id && ev) await sb.from("schedules").update({ title: row.title }).eq("church_event_id", id);   // escalas unificadas seguem o nome da agenda
        else id = (await must(sb.from("church_events").insert({ ...row, org_id: state.org.id, created_by: state.user.id }).select("id").single())).id;
        { const have = (await sb.from("church_event_directors").select("user_id").eq("event_id", id)).data || [];
          const gone = have.map((x) => x.user_id).filter((u) => !chosenDirs.includes(u)), fresh = chosenDirs.filter((u) => !have.some((x) => x.user_id === u));
          if (gone.length) await must(sb.from("church_event_directors").delete().eq("event_id", id).in("user_id", gone));
          if (fresh.length) await must(sb.from("church_event_directors").insert(fresh.map((u) => ({ event_id: id, user_id: u, org_id: state.org.id })))); }
        if (ev && di === 0) { if (del.length) await must(sb.from("church_event_teams").delete().eq("event_id", id).in("team_id", del)); if (add.length) await must(sb.from("church_event_teams").insert(add.map((t) => ({ event_id: id, team_id: t, org_id: state.org.id })))); }
        else if (now.size) await must(sb.from("church_event_teams").insert([...now].map((t) => ({ event_id: id, team_id: t, org_id: state.org.id }))));
      }
      // aplica a mesma mudança nas cópias seguintes (cada uma mantém a própria data)
      for (const sb2 of sibs) {
        const d2 = addDays(ymd(sb2.starts_at), dayDelta);
        const st2 = fromLocal(d2, f.start), en2 = f.end ? fromLocal(d2, f.end) : null;
        await must(sb.from("church_events").update({ title: f.title.trim(), kind: f.kind || null, image_url: art, description: f.description.trim() || null, location: f.location.trim() || null, starts_at: st2, ends_at: en2 && en2 > st2 ? en2 : null }).eq("id", sb2.id));
        if (del.length) await must(sb.from("church_event_teams").delete().eq("event_id", sb2.id).in("team_id", del));
        if (add.length) await must(sb.from("church_event_teams").upsert(add.map((t) => ({ event_id: sb2.id, team_id: t, org_id: state.org.id })), { onConflict: "event_id,team_id", ignoreDuplicates: true }));
      }
      s.close(); if (sibs.length) toast(`Evento e mais ${sibs.length} cópias atualizados`); else toast(dates.length > 1 ? `${dates.length - skipped} eventos criados${skipped ? ` (${skipped} já existiam e foram mantidos)` : ""}` : add.length ? `Evento salvo. ${add.length === 1 ? "O líder foi avisado" : "Os líderes foram avisados"}.` : ev ? "Evento atualizado" : "Evento na agenda"); again();
    } catch (err) { toast(errMsg(err), "err"); busy(b, false); }
  };
}

// Cartão vermelho, fixo no início: escalas que o líder ainda precisa criar para eventos da agenda.
export async function pendingScalesCard(teamId = null) {
  const r = await sb.rpc("my_pending_scales");
  const rows = (r.error ? [] : r.data || []).filter((p) => (!teamId || p.team_id === teamId) && (state.orgTeams || []).some((t) => t.id === p.team_id));   // só times da igreja aberta
  if (!rows.length) return "";
  const lnk = teamId ? `#/times/${teamId}/escalas` : "#/home";
  return `<a class="pending" role="alert" href="${lnk}" style="display:block;text-decoration:none;color:inherit"><div class="pt">${icon("bell")}<b>${rows.length === 1 ? "Escala solicitada (1)" : `Escalas solicitadas (${rows.length})`}</b><span class="go" style="margin-left:auto">Ver mais ${icon("chevronRight")}</span></div></a>`;
}

// Calendário do mês na página da igreja: cada dia com evento mostra o título dentro da célula; tocar no dia lista os eventos dele.
function homeCalendar(box, ppl, again, alive) {
  let month = new Date(ymd(new Date()) + "T12:00:00"); month.setDate(1);
  let selDay = ymd(new Date()), evs = [], seq = 0, withCues = new Set();
  const ID = () => box.querySelector(".hcal");
  async function load() {
    const my = ++seq, y = month.getFullYear(), m = month.getMonth();
    const r = await sb.from("church_events").select("*").eq("org_id", state.org.id).gte("starts_at", new Date(y, m, 1).toISOString()).lt("starts_at", new Date(y, m + 1, 1).toISOString()).order("starts_at");
    if (my !== seq || !alive()) return;
    evs = r.error ? [] : r.data || [];
    await attachDirs(evs); if (my !== seq || !alive()) return;
    const mine = evs.filter((e) => evDirs(e).includes(state.user?.id)).map((e) => e.id);
    withCues = new Set(); if (mine.length) { const c = await sb.from("church_event_cues").select("event_id").in("event_id", mine); if (my !== seq || !alive()) return; for (const x of c.error ? [] : c.data || []) withCues.add(x.event_id); }
    paint();
  }
  function paint() {
    const y = month.getFullYear(), m = month.getMonth(), last = new Date(y, m + 1, 0).getDate(), today = ymd(new Date());
    const byDay = new Map(); for (const e of evs) { const k = ymd(e.starts_at); (byDay.get(k) || byDay.set(k, []).get(k)).push(e); }
    const cells = [];
    for (let i = 0; i < month.getDay(); i++) cells.push(`<div class="hd out"></div>`);
    for (let d = 1; d <= last; d++) {
      const key = `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`, list = byDay.get(key) || [], dow = new Date(y, m, d).getDay();
      cells.push(`<button class="hd${list.length ? " has" : ""}${dow === 0 ? " sun" : ""}${key === today ? " today" : ""}${key === selDay ? " sel" : ""}" data-hday="${key}" aria-label="${d}${list.length ? `, ${list.length} evento${list.length > 1 ? "s" : ""}` : ""}"><b>${d}</b>${list.length ? `<span class="hev">${esc(list[0].title)}</span>${list.length > 1 ? `<em>+${list.length - 1}</em>` : ""}` : ""}</button>`);
    }
    const dayEvs = byDay.get(selDay) || [];
    box.innerHTML = `<div class="card hcalbox"><div class="calhead"><button class="iconbtn" data-hm="-1" aria-label="Mês anterior">${icon("chevronLeft")}</button><b>${fMonthYear(month)}</b><button class="iconbtn" data-hm="1" aria-label="Próximo mês">${icon("chevronRight")}</button></div>
      <div class="hcal">${["DOM", "SEG", "TER", "QUA", "QUI", "SEX", "SÁB"].map((x, i) => `<div class="dow${i === 0 ? " sun" : ""}">${x}</div>`).join("")}${cells.join("")}</div></div>
      <p class="hday muted small">${esc(cap(fDateLong(selDay + "T15:00:00Z")))}</p>
      ${dayEvs.length ? `<div class="evcards">${dayEvs.map((x) => eventCard(x, ppl, withCues)).join("")}</div>` : `<p class="muted small" style="margin:2px 2px 0">${evs.length ? "Nada neste dia." : "Nenhum evento neste mês."}</p>`}`;
    box.querySelectorAll("[data-hm]").forEach((b) => { b.onclick = () => { month.setMonth(month.getMonth() + Number(b.dataset.hm)); selDay = ymd(month); load(); }; });
    box.querySelectorAll("[data-hday]").forEach((b) => { b.onclick = () => { selDay = b.dataset.hday; paint(); }; });
  }
  on(box, "click", "[data-ev]", (e, b) => openEvent(evs.find((x) => x.id === b.dataset.ev), ppl, again));
  on(box, "click", "[data-roteiro]", (e, b) => roteiroSheet(evs.find((x) => x.id === b.dataset.roteiro), load));
  load();
  return () => selDay;
}

export async function churchHome(el, alive) {
  el.innerHTML = spinner();
  const [notices, evs, ppl, teams, ttl] = await Promise.all([
    must(sb.from("announcements").select("*").eq("org_id", state.org.id).is("team_id", null).order("pinned", { ascending: false }).order("created_at", { ascending: false }).limit(5)),
    upcoming(60), people(),
    must(sb.from("teams").select("*").eq("org_id", state.org.id).order("name")),
    titles(),
  ]);
  if (!alive()) return;
  const o = state.org;
  for (const [id, t] of ttl) if (ppl.get(id)) { ppl.get(id).church_title = t.title; ppl.get(id).church_rank = t.rank; }
  const leaders = orderedLeaders(ppl);
  const mine = new Set(state.myTeams.map((t) => t.id));
  el.innerHTML = `
  <section class="hero"><div class="grow"><p class="hello">Igreja</p><h1>${esc(o.name)}</h1>${o.subtitle ? `<p class="roles">${esc(o.subtitle)}</p>` : ""}</div></section>
  ${temaBanner(o.id)}
  ${leadersBlock(leaders)}
  ${quickRow(churchShortcuts())}
  <div id="dsc"></div>
  <div id="disc"></div>

  <div class="sec"><h2>Avisos da igreja</h2><a href="#/avisos">Todos ${icon("chevronRight")}</a></div>
  ${notices.length ? `<div class="carousel" id="notices">${notices.map(noticeCard).join("")}</div>`
    : empty("megaphone", "Nenhum aviso publicado", canEditAgenda() ? `<a class="link" href="#/avisos/novo">Publicar o primeiro aviso</a>` : "Os comunicados da igreja aparecem aqui.")}

  <div class="sec"><h2>Agenda da igreja</h2>${canEditAgenda() ? `<button class="iconbtn" id="newev3" aria-label="Novo evento na data escolhida" title="Novo evento na data escolhida">${icon("plus")}</button>` : ""}</div>
  <div id="agcal">${spinner()}</div>

  <div class="sec"><h2>Ministérios e times</h2><a href="#/times">Todos ${icon("chevronRight")}</a></div>
  <div class="list">${teams.map((t) => `<button class="li" data-team="${t.id}">${teamBadge(t, 40)}<span class="grow"><span class="t">${esc(t.name)}</span><span class="s">${esc(teamTypeLabel(t))}${mine.has(t.id) ? " · Você participa" : ""}</span></span>${icon("chevronRight")}</button>`).join("") || `<div class="li muted small">Nenhum time criado ainda.</div>`}</div>

  ${birthdaySection([...ppl.values()])}
  ${canEditAgenda() || isAdmin() ? `<div class="sec"><h2>Ações da igreja</h2></div><div class="chips" style="flex-wrap:wrap">
    ${canEditAgenda() ? `<a class="chip" href="#/avisos/novo">${icon("megaphone")} Novo aviso</a>` : ""}
    ${isAdmin() ? `<a class="chip" href="#/times/novo">${icon("users")} Novo time</a><a class="chip" href="#/convidar-membro">${icon("org")} Convidar membro da igreja</a><button class="chip" id="edcoord">${icon("calendar")} Coordenadores da agenda</button><button class="chip" id="eddir">${icon("user")} Diretores de culto</button>` : ""}</div>` : ""}`;
  const again = () => churchHome(el, alive);
  // "Para você": cards escolhidos pelo servidor (só com conteúdo real, público e destino funcionais); se a atualização do banco faltar, a seção some
  sb.rpc("home_discover", { p_org: state.org.id }).then((r) => {
    const box = el.querySelector("#disc"); if (!box || !alive() || r.error || !r.data?.cards?.length) return;
    box.innerHTML = discoverSection(r.data.cards); wireImages(box);
  }).catch(() => {});
  sb.rpc("shortcuts_for_me", { p_org: state.org.id }).then((r) => { const b = el.querySelector("#dsc"); if (b && alive() && !r.error && r.data?.length) b.innerHTML = quickRow(r.data.map((x) => [x.icon, x.label, x.route])); }).catch(() => {});
  if (/[?&]novo=1/.test(location.hash) && canEditAgenda()) { history.replaceState(null, "", location.hash.replace(/[?&]novo=1/, "")); eventForm(again); }
  const selDayOf = homeCalendar(el.querySelector("#agcal"), ppl, again, alive);
  el.querySelector("#newev3")?.addEventListener("click", () => eventForm(again, null, [], selDayOf()));
  on(el, "click", "[data-notice]", (e, b) => openNotice(notices.find((n) => n.id === b.dataset.notice), ppl));
  on(el, "click", "[data-team]", (e, b) => go(`/times/${b.dataset.team}`));
  el.querySelector("#addlead")?.addEventListener("click", () => pickLeaderSheet(ppl, leaders, again));
  on(el, "click", "[data-lead]", (e, b) => leaderSheet(ppl, leaders, ppl.get(b.dataset.lead), again));
  el.querySelector("#edcoord")?.addEventListener("click", () => coordinatorsSheet(ppl, again));
  el.querySelector("#eddir")?.addEventListener("click", () => coordinatorsSheet(ppl, again, "worship_director"));
}

// Abre a lista de pessoas para o administrador marcar (chamado pelo menu lateral)
export async function openAdminRole(col) { if (!isAdmin()) return; await coordinatorsSheet(await people(), () => { if (location.hash === "#/" || location.hash === "" || location.hash === "#") document.dispatchEvent(new Event("session-reload")); }, col); }

// O administrador escolhe quem coordena a agenda (quantas pessoas quiser).
async function coordinatorsSheet(ppl, again, col = "agenda_coordinator") {
  const dir = col === "worship_director";
  const r = await sb.from("org_members").select("user_id," + col).eq("org_id", state.org.id);
  if (r.error) return toast("Aplique a atualização do banco para usar esta opção.", "err");
  const on0 = new Set((r.data || []).filter((m) => m[col]).map((m) => m.user_id));
  const all = [...ppl.values()].sort((a, b) => a.display_name.localeCompare(b.display_name));
  const s = sheet(`${dir ? `<h3>Diretores de culto</h3><p class="small muted">Quem for marcado aparece na lista de diretores ao criar um evento do tipo Culto. Pode haver mais de um.</p>` : `<h3>Coordenadores de agenda</h3><p class="small muted">Quem for marcado monta a agenda da igreja e publica os avisos gerais: cria, edita e apaga eventos. Não mexe em escalas, times nem membros. Pode ser alguém só da igreja ou de qualquer time, e pode haver mais de um.</p>`}
    <div class="list">${all.map((p) => `<label class="li"><input type="checkbox" data-co="${p.id}" ${on0.has(p.id) ? "checked" : ""}>${avatar(p, 36, false)}<span class="grow" style="min-width:0"><span class="t ellipsis">${esc(p.display_name)}</span></span></label>`).join("")}</div>
    <button class="btn primary block mt" id="csave">Salvar</button>`);
  s.el.querySelector("#csave").onclick = async (ev) => {
    busy(ev.currentTarget);
    try {
      for (const c of s.el.querySelectorAll("[data-co]")) {
        if (c.checked === on0.has(c.dataset.co)) continue;
        await must(sb.from("org_members").update({ [col]: c.checked }).eq("org_id", state.org.id).eq("user_id", c.dataset.co));
      }
      s.close(); toast(dir ? "Diretores salvos" : "Coordenadores salvos"); again();
    } catch (err) { toast(errMsg(err), "err"); busy(ev.currentTarget, false); }
  };
}

// Liderança em ordem hierárquica: posição 1 é o líder principal (ex.: bispo), depois os demais. Sem posição, vai para o fim, por nome.
function orderedLeaders(ppl) {
  return [...ppl.values()].filter((p) => p.church_title)
    .sort((a, b) => (a.church_rank ?? 1e9) - (b.church_rank ?? 1e9) || a.display_name.localeCompare(b.display_name));
}
// Fotos redondas, maiores que os demais círculos do Início; o líder principal em destaque. Só o administrador vê o "+" (e toca nas fotos para editar).
function leadersBlock(leaders) {
  const adm = isAdmin();
  if (!leaders.length && !adm) return "";
  const card = (p, main) => `<${adm ? "button" : "div"} class="leader${main ? " main" : ""}"${adm ? ` data-lead="${p.id}"` : ""}>${avatar(p, main ? 128 : 100, main)}<b class="ellipsis">${esc(p.display_name)}</b><span class="ellipsis">${esc(p.church_title)}</span></${adm ? "button" : "div"}>`;
  const [first, ...rest] = leaders;
  const add = adm ? `<button class="leader add" id="addlead" aria-label="Adicionar líder à liderança"><span class="plus" style="--s:100px">${icon("plus")}</span></button>` : "";
  return `<div class="sec"><h2>Nossa liderança</h2></div><section class="leaders" aria-label="Nossa liderança">${first ? `<div class="lead-main">${card(first, true)}</div>` : ""}<div class="lead-rest">${rest.map((p) => card(p, false)).join("")}${add}</div></section>`;
}

// Grava cargo e posição de quem está na liderança (ordem = posição na lista). Sem a atualização do banco, grava só o cargo.
async function saveLeaders(ppl, order, titleOf, again, removed = []) {
  let rankOk = true;
  const write = async (id, row) => {
    let r = await sb.from("org_members").update(rankOk ? row : { church_title: row.church_title }).eq("org_id", state.org.id).eq("user_id", id);
    if (r.error && rankOk && /church_rank/i.test(r.error.message || "")) { rankOk = false; r = await sb.from("org_members").update({ church_title: row.church_title }).eq("org_id", state.org.id).eq("user_id", id); }
    if (r.error) throw r.error;
  };
  for (const [i, id] of order.entries()) {
    const p = ppl.get(id), title = titleOf(id), rank = i + 1;
    if ((p?.church_title || null) !== title || (p?.church_rank ?? null) !== rank) await write(id, { church_title: title, church_rank: rank });
  }
  for (const id of removed) await write(id, { church_title: null, church_rank: null });
  invalidatePeople(); again();
  if (!rankOk) toast("Para guardar a ordem, aplique a atualização do banco (liderança em ordem).", "err");
}

// "+": escolhe a pessoa e depois informa o cargo
function pickLeaderSheet(ppl, leaders, again) {
  const have = new Set(leaders.map((p) => p.id));
  const all = [...ppl.values()].filter((p) => !have.has(p.id)).sort((a, b) => a.display_name.localeCompare(b.display_name));
  const s = sheet(`<h3>Adicionar à liderança</h3><p class="small muted">Escolha a pessoa. Depois você informa o cargo (ex.: Bispo, Pastor, Pastora, Diácono).</p>
    <input class="input" id="lq" placeholder="Buscar pelo nome" autocomplete="off">
    <div class="list mt" id="llist">${all.map((p) => `<button class="li" data-pick="${p.id}" data-n="${attr(p.display_name.toLowerCase())}">${avatar(p, 40, false)}<span class="grow" style="min-width:0"><span class="t ellipsis">${esc(p.display_name)}</span></span>${icon("chevronRight")}</button>`).join("") || `<div class="li muted small">Todas as pessoas da igreja já estão na liderança.</div>`}</div>`);
  s.el.querySelector("#lq").addEventListener("input", (e) => { const q = e.target.value.trim().toLowerCase(); s.el.querySelectorAll("[data-pick]").forEach((b) => { b.hidden = !!q && !b.dataset.n.includes(q); }); });
  on(s.el, "click", "[data-pick]", (e, b) => { s.close(); leaderSheet(ppl, leaders, ppl.get(b.dataset.pick), again); });
}

// Cargo, posição (subir/descer) e remover
function leaderSheet(ppl, leaders, p, again) {
  if (!p) return;
  const isNew = !leaders.some((x) => x.id === p.id);
  const ids = leaders.map((x) => x.id); if (isNew) ids.push(p.id);
  const idx = ids.indexOf(p.id);
  const s = sheet(`<div class="row gap">${avatar(p, 56, false)}<div class="grow" style="min-width:0"><h3 style="margin:0" class="ellipsis">${esc(p.display_name)}</h3><span class="small muted">${isNew ? "Entrando na liderança" : `Posição ${idx + 1} de ${ids.length}${idx === 0 ? " · líder principal" : ""}`}</span></div></div>
    <label class="field mt"><span>Cargo *</span><input id="ltitle" maxlength="60" placeholder="Ex.: Bispo, Pastor, Pastora" value="${attr(p.church_title || "")}"></label>
    ${isNew ? `<p class="small muted">Entra no fim da lista. Depois você pode subir de posição.</p>` : `<div class="row gap-s"><button class="btn ghost sm grow" id="lup" ${idx === 0 ? "disabled" : ""}>${icon("chevronUp")} Subir</button><button class="btn ghost sm grow" id="ldown" ${idx === ids.length - 1 ? "disabled" : ""}>${icon("chevronDown")} Descer</button></div>`}
    <button class="btn primary block mt" id="lsave">${isNew ? "Adicionar" : "Salvar"}</button>
    ${isNew ? "" : `<button class="btn danger block mt-s" id="ldel">${icon("trash")} Tirar da liderança</button>`}`);
  const titleNow = () => s.el.querySelector("#ltitle").value.trim();
  const run = async (btn, fn) => { busy(btn); try { await fn(); s.close(); } catch (err) { toast(errMsg(err), "err"); busy(btn, false); } };
  s.el.querySelector("#lsave").onclick = (ev) => { if (!titleNow()) return toast("Informe o cargo.", "err"); run(ev.currentTarget, () => saveLeaders(ppl, ids, (id) => (id === p.id ? titleNow() : ppl.get(id).church_title), again)); };
  const move = (d) => (ev) => run(ev.currentTarget, () => { const o = [...ids]; [o[idx], o[idx + d]] = [o[idx + d], o[idx]]; return saveLeaders(ppl, o, (id) => (id === p.id ? (titleNow() || p.church_title) : ppl.get(id).church_title), again); });
  s.el.querySelector("#lup")?.addEventListener("click", move(-1));
  s.el.querySelector("#ldown")?.addEventListener("click", move(1));
  s.el.querySelector("#ldel")?.addEventListener("click", async (ev) => {
    if (!(await confirmDialog(`Tirar ${p.display_name} da liderança? A pessoa continua na igreja.`, "Tirar", true))) return;
    run(ev.currentTarget, () => saveLeaders(ppl, ids.filter((x) => x !== p.id), (id) => ppl.get(id).church_title, again, [p.id]));
  });
}
