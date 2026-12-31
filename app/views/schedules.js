// Escalas: criação/edição com sugestão automática, detalhe e calendários (geral, do time e pessoal).
import { parseKey, SHARP_NAMES } from "../lib/keys.js";
import { addDays } from "../lib/repeat.js";
import { newRepeat, repeatFields, repeatEvent, datesOf, syncUntil } from "../lib/repeat-ui.js";
import { sb, state, must, esc, attr, icon, avatar, teamBadge, people, personName, isAdmin, canManageTeam, isStaff, sheet, toast, errMsg, busy, on, go,
  empty, spinner, fDate, fDateLong, fTime, fDow, fDay, fMon, ymd, fromLocal, confirmDialog, roleIcon, linkify, fDur, fMonthYear, cap, teamHasRepertoire, teamHas } from "../core.js";
import { schedRow, enrichSchedules } from "./home.js";
import { scheduleExtras, cueEditor, mountCueList, cueRows, roteiroOn } from "./multimidia.js";
import { downloadPackage, letrasTeamOf } from "./letras.js";
import { loadStage, stageHTML } from "./palco.js";

// aviso simples com um botão (não existe no core): usado no bloqueio total de pessoas indisponíveis
function alertDialog(text, title = "Aviso") {
  return new Promise((res) => { const sh = sheet(`<h3>${esc(title)}</h3><p>${esc(text)}</p><div class="row gap end mt"><button class="btn primary" data-close>Entendi</button></div>`, { onClose: () => res(true) }); void sh; });
}

export function register(route) {
  route("/escala/nova", (p, el) => editor(el, null, null));
  route("/escala/nova/:team", (p, el) => editor(el, null, p.team));
  route("/escala/:id", (p, el) => detail(el, p.id, ["par", "mus", "rot"].includes(/[?&]aba=(\w+)/.exec(location.hash)?.[1]) ? /[?&]aba=(\w+)/.exec(location.hash)[1] : "det"));
  route("/escala/:id/editar", (p, el) => editor(el, p.id, null));
  route("/times/:id/escalas", (p, el) => calendar(el, "time:" + p.id));
  route("/panorama", (p, el, a) => panorama(p, el, a));
  route("/calendario", (p, el) => calendar(el, "geral"));
  route("/calendario/:scope", (p, el) => calendar(el, p.scope));
}

const EVENT_TYPES = ["Culto de Celebração", "Culto da Família", "Culto de Domingo", "Culto de Jovens", "Ensaio", "Santa Ceia", "Evento especial", "Conferência"];

// assinatura do repertório (ordem, música, versão e tom): muda quando algo que a Multimídia precisa saber muda
const repSig = (list) => list.map((x) => [x.song_id || "", x.version_id || "", x.song_key || ""].join("|")).join(";");

async function managedTeams() {
  if (isAdmin()) return must(sb.from("teams").select("*").eq("org_id", state.org.id).order("name"));
  return state.myTeams.filter((t) => canManageTeam(t.id));
}

// ---------------------------------------------------------------- editor
const CP_KEY = "somos.copy";   // rascunho guardado enquanto a pessoa escolhe, no calendário, a escala a copiar
// Vozes por música (Louvor): cada pessoa do vocal pode ter mais de uma função em cada música
const VOICES = [["solista", "Solista"], ["ministro", "Ministro"], ["soprano", "Soprano"], ["contralto", "Contralto"], ["tenor", "Tenor"], ["volante", "Volante"]];
// "Vocal 1…5" são as posições; sem voz marcada por música, cada posição vale a voz antiga (nomes antigos continuam valendo para outras igrejas)
const VOICE_OF_ROLE = { "vocal 1": "tenor", "vocal 2": "contralto", "vocal 3": "ministro", "vocal 4": "soprano", "vocal 5": "volante", ministro: "ministro", soprano: "soprano", contralto: "contralto", tenor: "tenor", volante: "volante" };
const isVocalRole = (name) => { const n = (name || "").trim().toLowerCase(); return n in VOICE_OF_ROLE || n.startsWith("vocal"); };
const SONG_SEL = "*,songs(id,title,artist,song_key,bpm,status,source,current_project_id,cover_url)";
const mapSongs = (rows) => rows.map((s) => ({ id: s.id, instrumental: !!s.instrumental, song_id: s.song_id, title: s.songs?.title || s.title_snapshot, artist: s.songs?.artist || s.artist_snapshot, song_key: s.song_key, notes: s.notes, version_id: s.version_id || null, version_name: s.version_name || null, bpm: s.bpm ?? null, removed: !s.song_id || s.songs?.status === "removed" }));
const cpGet = () => { try { return JSON.parse(sessionStorage.getItem(CP_KEY) || "null"); } catch { return null; } };
const cpSet = (v) => { try { v ? sessionStorage.setItem(CP_KEY, JSON.stringify(v)) : sessionStorage.removeItem(CP_KEY); return true; } catch { return false; } };

// Duplicar escala: copia a versão SALVA da escala para uma nova data, como rascunho, com o que a pessoa marcar.
async function duplicateSchedule(sched) {
  const d0 = ymd(sched.starts_at);
  const rq = await sb.from("schedule_rehearsals").select("starts_at,notes").eq("schedule_id", sched.id).order("starts_at");
  const rehS = rq.error ? [] : rq.data || [];   // ensaios da escala de origem (a opção só aparece se houver)
  const sw = (id, title, sub) => `<label class="switchrow"><span class="grow"><b>${title}</b><small>${sub}</small></span><span class="switch"><input type="checkbox" id="${id}" checked><i></i></span></label>`;
  const sh = sheet(`<h3>Duplicar escala</h3><p class="small muted" style="margin-top:-6px">Cria uma cópia de “${esc(sched.title)}” como rascunho. Vale a versão já salva.</p>
    <div class="dt3"><fieldset class="of"><legend>Nova data *</legend><input type="date" id="dd" value="${addDays(d0, 7)}"></fieldset>
      <fieldset class="of"><legend>Início *</legend><input type="time" id="dt" value="${fTime(sched.starts_at)}"></fieldset></div>
    <div class="list mt">${sw("cAll", "Manter tudo", rehS.length ? "Participantes, músicas, roteiro e ensaio" : "Participantes, músicas e roteiro")}
      ${sw("cPeople", "Participantes", "As mesmas pessoas nas mesmas funções")}${sw("cSongs", "Músicas", "As mesmas músicas, com versão e tom")}${sw("cCues", "Roteiro", "Os mesmos itens do roteiro do culto")}${rehS.length ? sw("cReh", rehS.length > 1 ? "Ensaios" : "Ensaio", "Mesmo horário e anotações, na mesma distância da nova data") : ""}</div>
    <p class="small muted mt">Nome, tipo, local, observações e cores sempre vêm junto.</p>
    <button class="btn primary block mt" id="dgo">${icon("check")} Duplicar</button>`, { wide: true });
  const q = (id) => sh.el.querySelector("#" + id), subs = ["cPeople", "cSongs", "cCues", "cReh"].filter((k) => q(k));
  q("cAll").onchange = () => subs.forEach((i) => { q(i).checked = q("cAll").checked; });
  subs.forEach((i) => { q(i).onchange = () => { q("cAll").checked = subs.every((k) => q(k).checked); }; });
  q("dgo").onclick = async (e) => {
    const date = q("dd").value, time = q("dt").value;
    if (!date || !time) return toast("Informe a nova data e o horário.", "err");
    const btn = e.currentTarget; busy(btn);
    try {
      const starts_at = fromLocal(date, time);
      const ends_at = sched.ends_at ? new Date(new Date(starts_at).getTime() + (new Date(sched.ends_at) - new Date(sched.starts_at))).toISOString() : null;
      const row = { org_id: sched.org_id, team_id: sched.team_id, title: sched.title, event_type: sched.event_type, starts_at, ends_at, location: sched.location, notes: sched.notes, status: "draft", created_by: state.user.id };
      if ("ask_confirmation" in sched) { row.ask_confirmation = sched.ask_confirmation; row.palettes = sched.palettes || []; }
      const id = (await must(sb.from("schedules").insert(row).select("id").single())).id;
      const notes = [];
      if (q("cPeople").checked) {
        const as = await must(sb.from("schedule_assignments").select("user_id,role_id,role_name").eq("schedule_id", sched.id));
        const cand = await sb.rpc("schedule_candidates", { p_team: sched.team_id, p_starts: starts_at, p_ends: ends_at, p_exclude_schedule: id });
        const off = new Set(cand.error ? [] : (cand.data || []).filter((c) => !c.available).map((c) => c.user_id));
        const ok = as.filter((a) => !off.has(a.user_id));
        if (ok.length) await must(sb.from("schedule_assignments").insert(ok.map((a) => ({ schedule_id: id, org_id: sched.org_id, team_id: sched.team_id, user_id: a.user_id, role_id: a.role_id, role_name: a.role_name }))));
        if (as.length > ok.length) { const ppl = await people(); notes.push(`Não copiados por estarem indisponíveis nessa data: ${[...new Set(as.filter((a) => off.has(a.user_id)).map((a) => personName(ppl, a.user_id)))].join(", ")}.`); }
      }
      if (q("cSongs").checked) {
        const ss = await must(sb.from("schedule_songs").select("song_id,position,title_snapshot,artist_snapshot,song_key,notes,version_id,version_name,bpm,instrumental").eq("schedule_id", sched.id).order("position"));
        if (ss.length) await must(sb.from("schedule_songs").insert(ss.map((x) => ({ ...x, schedule_id: id, org_id: sched.org_id, team_id: sched.team_id }))));
      }
      if (q("cReh")?.checked && rehS.length) {   // ensaios: mesma distância (em dias) e mesmo horário em relação à nova data
        const shift = Math.round((new Date(date + "T12:00:00") - new Date(d0 + "T12:00:00")) / 864e5);
        await must(sb.from("schedule_rehearsals").insert(rehS.map((r) => ({ schedule_id: id, org_id: sched.org_id, team_id: sched.team_id, starts_at: fromLocal(addDays(ymd(r.starts_at), shift), fTime(r.starts_at)), notes: r.notes }))));
      }
      if (q("cCues").checked) {
        const cs = await must(sb.from("schedule_cues").select("*").eq("schedule_id", sched.id).order("position"));
        if (cs.length) await must(sb.from("schedule_cues").insert(cueRows(cs, { id, org_id: sched.org_id, team_id: sched.team_id })));
      }
      sh.close();
      if (notes.length) await alertDialog(notes.join(" "), "Escala duplicada");
      toast("Escala duplicada como rascunho. Ajuste e publique.");
      go(`/escala/${id}/editar`);
    } catch (err) { toast(errMsg(err), "err"); busy(btn, false); }
  };
}

async function editor(el, scheduleId, teamId) {
  el.innerHTML = spinner();
  const teams = await managedTeams();
  let sched = null, assigns = [], songsSel = [];
  if (scheduleId) {
    sched = await must(sb.from("schedules").select("*").eq("id", scheduleId).maybeSingle());
    if (!sched || !canManageTeam(sched.team_id)) { el.innerHTML = empty("lock", "Você não pode editar esta escala."); return; }
    teamId = sched.team_id;
    assigns = await must(sb.from("schedule_assignments").select("*").eq("schedule_id", scheduleId));
    songsSel = mapSongs(await must(sb.from("schedule_songs").select(SONG_SEL).eq("schedule_id", scheduleId).order("position")));
  }
  if (!teams.length) { el.innerHTML = empty("lock", "Somente líderes e administradores criam escalas."); return; }
  // a escala é criada dentro de um time: usa o time da rota ou o time em que a pessoa está; só pergunta quando não há nenhum
  if (!teamId && state.space && teams.some((t) => t.id === state.space.id)) teamId = state.space.id;
  // escala é do time: fora de um time, a pessoa escolhe em qual dos seus times vai criar (a igreja só cria agenda)
  if (!scheduleId && !teamId) {
    el.innerHTML = `<div class="pagehead"><a class="back" href="javascript:history.back()">${icon("chevronLeft")}</a><h1>Nova escala</h1></div>
      <p class="muted">A escala é criada dentro de um time. A igreja cadastra os eventos na agenda e cada time monta a sua escala a partir deles.</p>
      <div class="list">${teams.map((t) => `<a class="li" href="#/escala/nova/${t.id}">${teamBadge(t)}<span class="grow"><span class="t">${esc(t.name)}</span><span class="s">Criar escala deste time</span></span>${icon("chevronRight", "chev")}</a>`).join("")}</div>
      <a class="btn ghost block mt" href="#/igreja">${icon("calendar")} Ver a agenda da igreja</a>`;
    return;
  }
  const askTeam = false;
  teamId = teamId || teams[0].id;
  const ppl = await people();
  // vindo do aviso "crie a escala": traz nome, data, horário e local do evento da agenda da igreja
  const evId = !scheduleId ? /[?&]evento=([0-9a-f-]{36})/.exec(location.hash)?.[1] : null;
  const churchEv = evId ? (await sb.from("church_events").select("*").eq("id", evId).maybeSingle()).data : null;

  // estado do formulário
  const f = {
    team: teamId,
    title: sched?.title || churchEv?.title || "", type: sched?.event_type || "",
    date: sched ? ymd(sched.starts_at) : (churchEv ? ymd(churchEv.starts_at) : /[?&]data=(\d{4}-\d{2}-\d{2})/.exec(location.hash)?.[1] || ymd(new Date(Date.now() + 864e5))),
    time: sched ? fTime(sched.starts_at) : churchEv ? fTime(churchEv.starts_at) : "19:00",
    end: sched?.ends_at ? fTime(sched.ends_at) : churchEv?.ends_at ? fTime(churchEv.ends_at) : "",
    location: sched?.location || churchEv?.location || "", notes: sched?.notes || "",
    // por função: [{user_id}]
    picks: new Map(), slots: new Map(), songs: songsSel,
    tab: ["detalhes", "participantes", "musicas", "roteiro"].includes(/[?&]aba=(\w+)/.exec(location.hash)?.[1]) ? /[?&]aba=(\w+)/.exec(location.hash)[1] : "detalhes", publish: sched ? sched.status === "published" : true,
    rehs: [],
    ask: sched?.ask_confirmation !== false, palettes: (sched?.palettes || []).map((x) => ({ desc: x.desc || "", colors: [...(x.colors || [])] })), view: "main", rep: newRepeat(),
  };
  // "pedir confirmação" e "paleta de cores" dependem de colunas novas; sem elas (SQL ainda não aplicado) as opções ficam escondidas
  const hasExt = !(await sb.from("schedules").select("ask_confirmation,palettes").limit(1)).error;
  const rehQ = await sb.from("schedule_rehearsals").select("id,starts_at,notes").eq("schedule_id", scheduleId || "00000000-0000-0000-0000-000000000000").order("starts_at");
  const hasVoz = !(await sb.from("schedule_song_voices").select("schedule_id").limit(1)).error && !(await sb.from("schedules").select("dm1_user").limit(1)).error;
  f.dm1 = sched?.dm1_user || null; f.dm2 = sched?.dm2_user || null;
  if (hasVoz && scheduleId) {
    const vr = await sb.from("schedule_song_voices").select("schedule_song_id,user_id,voices").eq("schedule_id", scheduleId);
    for (const x of vr.data || []) { const sg = f.songs.find((y) => y.id === x.schedule_song_id); if (sg) (sg.voices ||= {})[x.user_id] = x.voices || []; }
  }
  const hasReh = !rehQ.error; // sem o SQL dos ensaios, a seção fica escondida
  const rehOrig = (rehQ.data || []).map((r) => r.id);
  f.rehs = (rehQ.data || []).map((r) => ({ id: r.id, date: ymd(r.starts_at), time: fTime(r.starts_at), notes: r.notes || "" }));
  let cueList = null; // itens do roteiro em edição (carregados ao abrir a aba)
  let cueMount = null;
  const hasVer = !(await sb.from("schedule_songs").select("version_id,version_name,bpm").limit(1)).error;
  let cueCount = 0;
  if (scheduleId) cueCount = (await sb.from("schedule_cues").select("id").eq("schedule_id", scheduleId)).data?.length || 0;
  for (const a of assigns) { const k = a.role_id || "none"; if (!f.picks.has(k)) f.picks.set(k, []); f.picks.get(k).push(a.user_id); }

  let teamRoles = [], teamMembers = [], memberRoles = [], candidates = null;
  async function loadTeam() {
    [teamMembers, memberRoles] = await Promise.all([
      must(sb.from("team_members").select("*").eq("team_id", f.team)),
      must(sb.from("team_member_roles").select("user_id,role_id,music_roles(id,name,sort)").eq("team_id", f.team)),
    ]);
    const m = new Map();
    for (const r of memberRoles) if (r.music_roles) m.set(r.role_id, r.music_roles);
    teamRoles = [...m.values()].sort((a, b) => a.sort - b.sort);
    candidates = null;
  }
  async function loadCandidates() {
    if (!f.date || !f.time) return null;
    const starts = fromLocal(f.date, f.time);
    const ends = f.end ? fromLocal(f.date, f.end) : null;
    const r = await sb.rpc("schedule_candidates", { p_team: f.team, p_starts: starts, p_ends: ends && ends > starts ? ends : null, p_exclude_schedule: scheduleId });
    candidates = r.error ? [] : r.data;
    return candidates;
  }
  let stage = { slots: [], presets: [], missing: false }, roleNames = new Map();
  async function loadStageData() {
    stage = await loadStage(f.team);
    try { for (const r of await must(sb.from("music_roles").select("id,name").eq("org_id", state.org.id))) roleNames.set(r.id, r.name); } catch { /* sem nomes */ }
    if (f.preset && !stage.presets.some((p) => p.id === f.preset)) f.preset = null;
  }
  const PVIEW_KEY = "somos.sched.pview";
  f.pview = "lista"; try { f.pview = localStorage.getItem(PVIEW_KEY) === "palco" ? "palco" : "lista"; } catch { /* sem armazenamento */ }
  f.preset = null;
  await loadTeam();
  await loadCandidates();
  await loadStageData();
  // volta do calendário ("Copiar"): devolve o que a pessoa já tinha digitado e traz o que escolheu copiar da outra escala
  let copiedFrom = null;
  const cp = /[?&]copiado=1/.test(location.hash) ? cpGet() : null;
  if (cp && cp.team === f.team && (cp.scheduleId || null) === (scheduleId || null)) {
    const d = cp.draft || {};
    for (const k of ["title", "type", "date", "time", "end", "location", "notes", "publish", "ask", "tab", "rehs", "palettes", "rep"]) if (d[k] !== undefined) f[k] = d[k];
    f.picks = new Map(d.picks || []); f.slots = new Map(d.slots || []); f.songs = d.songs || f.songs; if (d.cueList) cueList = d.cueList;
    await loadCandidates();
    if (cp.from && cp.opts) {
      const src = await must(sb.from("schedules").select("id,title,starts_at").eq("id", cp.from).maybeSingle());
      if (src) {
        const skipped = [];
        if (cp.opts.people) {
          const as = await must(sb.from("schedule_assignments").select("user_id,role_id").eq("schedule_id", cp.from));
          const off = new Set((candidates || []).filter((c) => !c.available).map((c) => c.user_id)), np = new Map();
          for (const a of as) { if (off.has(a.user_id)) { skipped.push(a.user_id); continue; } const k = a.role_id || "none"; if (!np.has(k)) np.set(k, []); np.get(k).push(a.user_id); }
          f.picks = np; f.slots.clear();
          if (skipped.length) { const pp = await people(); toast(`Não copiados por estarem indisponíveis nessa data: ${[...new Set(skipped)].map((u) => personName(pp, u)).join(", ")}.`, "err"); }
        }
        if (cp.opts.songs) f.songs = mapSongs(await must(sb.from("schedule_songs").select(SONG_SEL).eq("schedule_id", cp.from).order("position")));
        if (cp.opts.cues) { cueList = await must(sb.from("schedule_cues").select("*").eq("schedule_id", cp.from).order("position")); cueCount = cueList.length; }
        if (cp.opts.rehs && f.date) {
          const rr = await sb.from("schedule_rehearsals").select("starts_at,notes").eq("schedule_id", cp.from).order("starts_at");
          const shift = Math.round((new Date(f.date + "T12:00:00") - new Date(ymd(src.starts_at) + "T12:00:00")) / 864e5);
          if (!rr.error) f.rehs = (rr.data || []).map((r) => ({ date: addDays(ymd(r.starts_at), shift), time: fTime(r.starts_at), notes: r.notes || "" }));
        }
        copiedFrom = src; toast(`Copiado da escala “${src.title}” de ${fDate(src.starts_at)}. Confira e salve.`);
      }
    }
  }
  cpSet(null);
  if (/[?&]copiado=1/.test(location.hash)) history.replaceState(null, "", location.hash.replace(/([?&])copiado=1&?/, "$1").replace(/[?&]$/, ""));

  // pessoas já escaladas em OUTRO time no mesmo evento (mesmo evento da agenda ou mesmo horário)
  const evLink = churchEv?.id || sched?.church_event_id || null, okElsewhere = new Set();
  async function elsewhere(users) {
    if (!f.team || !f.date || !f.time || !users.length) return [];
    const r = await sb.rpc("scheduled_elsewhere", { p_team: f.team, p_starts: fromLocal(f.date, f.time), p_church_event: evLink, p_exclude: scheduleId || null, p_users: users });
    return r.error ? [] : r.data || [];
  }
  const elsewhereText = (rows) => [...new Set(rows.map((r) => `no time ${r.team_name}${r.role_name ? `, como ${r.role_name}` : ""}`))].join(" e ");
  const teamName = () => teams.find((t) => t.id === f.team)?.name || "este time";

  // funções em que a pessoa já está escalada nesta escala
  const rolesOf = (uid) => [...f.picks].filter(([, users]) => users.includes(uid)).map(([rid]) => rid);
  const candInfo = (uid, roleId) => candidates?.find((c) => c.user_id === uid && c.role_id === roleId) || candidates?.find((c) => c.user_id === uid);
  const isUnav = (uid, roleId) => { const c = candInfo(uid, roleId); return !!(c && !c.available); };   // marcou indisponibilidade neste dia
  const warnFor = (uid, roleId) => {
    const c = candInfo(uid, roleId); const w = [];
    if (c && !c.available) w.push(`Participante indisponível${c.unavailable_note && c.unavailable_note !== "Indisponível" ? ": " + c.unavailable_note : ""}`);
    if (c && c.monthly_limit != null && c.month_count >= c.monthly_limit) w.push(`Limite do mês (${c.month_count}/${c.monthly_limit})`);
    if (c && c.same_day_count > 0) w.push("Já escalado(a) neste horário");
    const also = rolesOf(uid).filter((rid) => rid !== roleId).map((rid) => teamRoles.find((r) => r.id === rid)?.name).filter(Boolean);
    if (also.length) w.push(`Também escalado(a) como ${also.join(", ")}`);
    const others = [...f.picks.values()].flat().filter((x) => x !== uid);
    const tm = teamMembers.find((m) => m.user_id === uid);
    const clash = others.filter((o) => (tm?.avoid_with || []).includes(o) || (teamMembers.find((m) => m.user_id === o)?.avoid_with || []).includes(uid));
    if (clash.length) w.push(`Preferência: evitar com ${clash.map((x) => personName(ppl, x)).join(", ")}`);
    return w;
  };

    const switchRow = (name, on_, title, sub, ic) => `<label class="switchrow">${icon(ic)}<span class="grow"><b>${title}</b><small>${sub}</small></span><span class="switch"><input type="checkbox" name="${name}" ${on_ ? "checked" : ""}><i></i></span></label>`;

  const sw = (c) => `<span class="pcol" style="background:${attr(c)}" title="${attr(c)}"></span>`;
  function palettePage() {
    return `<div class="pagehead"><button class="back" data-pback aria-label="Voltar">${icon("chevronLeft")}</button><h1>Paleta de cores</h1></div>
      <div class="sec"><h2>Vestimentas</h2><span class="cnt2">${f.palettes.length}</span><button class="more" id="padd">${icon("plus")} Adicionar</button></div>
      ${f.palettes.length ? f.palettes.map((p, i) => `<div class="card pal"><div class="row gap"><input class="input grow" data-pdesc="${i}" maxlength="80" placeholder="Descrição (ex.: Tons terrosos)" value="${attr(p.desc)}">
          <button class="iconbtn" data-pdel="${i}" aria-label="Excluir paleta">${icon("trash")}</button></div>
        <div class="sec"><h3>Cores</h3><span class="cnt2">${p.colors.length}</span><button class="more" data-pcolor="${i}">${icon("plus")} Adicionar</button></div>
        <div class="pcolors">${p.colors.length ? p.colors.map((c, j) => `<span class="pcol big" style="background:${attr(c)}"><button data-prm="${i}:${j}" aria-label="Tirar cor">${icon("x")}</button></span>`).join("") : `<span class="small muted">Nenhuma cor escolhida.</span>`}</div></div>`).join("")
        : `<div class="card">${empty("shirt", "Nenhuma paleta ainda", "Escolha as cores das roupas desse dia: monte a sua ou comece por uma sugestão.")}</div>`}
      <button class="btn ghost block mt" id="psuggest">${icon("sparkle")} Sugestões de paletas</button>
      <div style="height:84px"></div>
      <button class="fabsave" id="savebtn" data-save="${f.publish ? "published" : "draft"}">${icon("check")} Salvar</button>`;
  }
  function colorSheet(i) {
    const sel = new Set(f.palettes[i].colors.map((c) => c.toLowerCase()));
    const known = new Set(CATALOG.map(([, h]) => h));
    const extra = [...sel].filter((c) => !known.has(c));
    const sh = sheet(`<h3>Escolha as cores</h3><p class="small muted" style="margin-top:-6px">Toque para escolher ou tirar uma cor.</p>
      <div class="catalog" id="cat">${[...CATALOG, ...extra.map((h) => ["Personalizada", h])].map(([n, h]) => `<button type="button" class="cat ${sel.has(h) ? "on" : ""}" data-h="${h}" aria-label="${n}"><i style="background:${h}"></i><small>${n}</small></button>`).join("")}</div>
      <label class="row gap mt small muted">Outra cor <input type="color" id="cpick" value="#3e63dd" style="width:48px;height:36px;border:0;background:none"><button type="button" class="chip" id="cadd">${icon("plus")} Usar</button></label>
      <button class="btn primary block mt" id="cok">Concluir</button>`, { wide: true });
    const toggle = (h) => { sel.has(h) ? sel.delete(h) : sel.add(h); sh.el.querySelectorAll(".cat").forEach((b) => b.classList.toggle("on", sel.has(b.dataset.h))); };
    on(sh.el, "click", ".cat", (e, b) => toggle(b.dataset.h));
    sh.el.querySelector("#cadd").onclick = () => { const h = sh.el.querySelector("#cpick").value.toLowerCase(); if (!known.has(h) && !sel.has(h)) { const b = document.createElement("button"); b.type = "button"; b.className = "cat on"; b.dataset.h = h; b.innerHTML = `<i style="background:${h}"></i><small>Personalizada</small>`; sh.el.querySelector("#cat").appendChild(b); } sel.add(h); sh.el.querySelectorAll(".cat").forEach((b) => b.classList.toggle("on", sel.has(b.dataset.h))); };
    sh.el.querySelector("#cok").onclick = () => { const order = [...f.palettes[i].colors.filter((c) => sel.has(c.toLowerCase())), ...[...sel].filter((c) => !f.palettes[i].colors.map((x) => x.toLowerCase()).includes(c))]; f.palettes[i].colors = order; sh.close(); draw(); };
  }
  function suggestSheet() {
    const sh = sheet(`<h3>Sugestões de paletas</h3><div class="list" style="max-height:62vh;overflow:auto">${SUGGESTED.map(([n, cs], k) => `<button class="li" data-sg="${k}"><span class="grow" style="min-width:0"><span class="t">${n}</span></span><span class="pcolors">${cs.map(sw).join("")}</span></button>`).join("")}</div>`, { wide: true });
    on(sh.el, "click", "[data-sg]", (e, b) => { const [n, cs] = SUGGESTED[Number(b.dataset.sg)]; f.palettes.push({ desc: n, colors: [...cs] }); sh.close(); draw(); });
  }

  function tabDetails(team) {
    return `<form class="card" id="f">
      ${askTeam ? `<fieldset class="of"><legend>Time</legend><select name="team">${teams.map((t) => `<option value="${t.id}" ${t.id === f.team ? "selected" : ""}>${esc(t.name)}</option>`).join("")}</select></fieldset>` : ""}
      <fieldset class="of"><legend>Nome ou tipo do evento *</legend><input name="title" list="types" required maxlength="140" value="${attr(f.title)}" placeholder="Ex.: Culto de Celebração"><datalist id="types">${EVENT_TYPES.map((t) => `<option value="${t}">`).join("")}</datalist></fieldset>
      <div class="dt3"><fieldset class="of"><legend>Data *</legend><input type="date" name="date" required value="${f.date}"></fieldset>
        <fieldset class="of"><legend>Início *</legend><input type="time" name="time" required value="${f.time}"></fieldset>
        <fieldset class="of"><legend>Término</legend><input type="time" name="end" value="${f.end}"></fieldset></div>
      ${repeatFields(f.rep, f.date, "escalas", scheduleId ? "A primeira é esta escala; as demais são cópias dela, com os mesmos participantes e músicas" : "Cada uma com os mesmos participantes e músicas")}
      ${hasReh ? `<div class="sec"><h3>Ensaios</h3></div>
        ${f.rehs.length ? f.rehs.map((r, i) => `<div class="reh-edit" data-reh="${i}"><div class="dt2"><fieldset class="of"><legend>Data</legend><input type="date" data-rf="date" value="${r.date}"></fieldset>
          <fieldset class="of"><legend>Hora</legend><input type="time" data-rf="time" value="${r.time}"></fieldset></div>
          <div class="row gap-s"><fieldset class="of grow"><legend>Observação</legend><input data-rf="notes" maxlength="200" value="${attr(r.notes)}" placeholder="Ex.: Passar o repertório novo"></fieldset>
          <button type="button" class="iconbtn" data-rhdel="${i}" aria-label="Remover ensaio">${icon("trash")}</button></div></div>`).join("") : `<p class="small muted" style="margin:0 0 8px">Nenhum ensaio marcado.</p>`}
        <button type="button" class="btn ghost block" id="rehadd">${icon("plus")} Adicionar ensaio</button>
        ${f.rehs.length && f.publish ? `<p class="tiny muted" style="margin:6px 0 12px">${icon("bell")} Os escalados recebem um aviso quando um ensaio é marcado, alterado ou cancelado.</p>` : ""}` : ""}
      <fieldset class="of"><legend>Observações</legend><textarea name="notes" rows="1" maxlength="500" placeholder="Roupa, passagem de som…">${esc(f.notes)}</textarea><small class="ncount" id="ncount">${(f.notes || "").length}/500</small></fieldset>
      <div class="switchlist">
        ${switchRow("publish", f.publish, "Publicar escala", "Visível para todos os membros", "eye")}
        ${hasExt ? switchRow("ask", f.ask, "Pedir confirmação", "Participantes confirmam que viram a escala", "check") : ""}
      </div>
      ${hasExt ? `<button type="button" class="menurow" id="openpal">${icon("shirt")}<span class="grow"><b>Paleta de cores</b><small>Cores das roupas para este dia</small></span><span class="muted small">${f.palettes.length ? `${f.palettes.length} ${f.palettes.length === 1 ? "paleta" : "paletas"}` : "Nenhuma"}</span>${icon("chevronRight", "chev")}</button>` : ""}
    </form>`;
  }
  function tabPeople() {
    const cards = (r) => {
      const picked = f.picks.get(r.id) || [], n = Math.max(f.slots.get(r.id) ?? 1, picked.length);
      const ic = icon(roleIcon(r.name), "roleic");
      const filled = picked.map((u) => { const w = warnFor(u, r.id); return `<div class="pcard${w.length ? " warned" : ""}${isUnav(u, r.id) ? " unav" : ""}">${avatar(ppl.get(u), 46, false)}
          <span class="grow" style="min-width:0"><b class="ellipsis" style="display:block">${esc(personName(ppl, u))}</b><small>${esc(r.name)}</small>
            ${w.map((x) => `<small class="${/ndispon/.test(x) ? "danger-t" : "warn"}" style="display:block">${icon("alert")} ${esc(x)}</small>`).join("")}</span>
          <span class="roleic-w" title="${attr(r.name)}">${ic}</span>
          <button type="button" class="iconbtn" data-unpick="${r.id}:${u}" aria-label="Tirar ${attr(personName(ppl, u))} da função ${attr(r.name)}">${icon("x")}</button></div>`; });
      const empties = Array.from({ length: n - picked.length }, () => `<div class="pcard pslot" data-pick="${r.id}" role="button" tabindex="0"><span class="cover" style="width:46px;height:46px">${icon(roleIcon(r.name))}</span>
          <span class="grow"><b style="display:block">${esc(r.name)}</b><small>Toque para escolher</small></span>
          ${n > 1 ? `<button type="button" class="iconbtn" data-slot="${r.id}" data-d="-1" aria-label="Tirar uma vaga de ${attr(r.name)}">${icon("minus")}</button>` : ""}${icon("chevronRight", "chev")}</div>`);
      return filled.length || empties.length ? `<div class="rolegrp">${filled.join("")}${empties.join("")}</div>` : "";
    };
    const presetName = stage.presets.find((p) => p.id === f.preset)?.name;
    const bar = `<div class="pbar"><div class="seg" role="tablist"><button type="button" data-pview="lista" class="${f.pview === "lista" ? "on" : ""}">${icon("list")} Lista</button><button type="button" data-pview="palco" class="${f.pview === "palco" ? "on" : ""}">${icon("stage")} Palco</button></div>
      ${stage.presets.length ? `<button type="button" class="chip" id="presetbtn">${icon("layers")} ${presetName ? esc(presetName) : "Todas as posições"}</button>` : ""}</div>`;
    const head = `<div class="sec">${icon("users")}<h2>Participantes</h2><button class="more" id="addrole" title="Acrescentar função" aria-label="Acrescentar função">${icon("plus")} Função</button><button class="more" id="suggest">${icon("sparkle")} Sugerir escala</button></div>${bar}`;
    const dmCard = () => { if (!hasVoz) return ""; const all = [...new Set([...f.picks.values()].flat())]; if (!all.length) return "";
      const sel = (n, v) => `<label class="field" style="flex:1;min-width:150px"><span>${n === 1 ? "DM 1 · Diretor musical principal" : "DM 2 · Diretor musical auxiliar"}</span><select data-dm="${n}"><option value="">Escolher…</option>${all.filter((u) => u !== (n === 1 ? f.dm2 : f.dm1)).map((u) => `<option value="${u}" ${v === u ? "selected" : ""}>${esc(personName(ppl, u))}</option>`).join("")}</select></label>`;
      return `<div class="card mb"><b>Direção musical</b><p class="small muted" style="margin:2px 0 8px">Escolha entre os escalados quem lidera a música neste culto.</p><div class="row gap wrap">${sel(1, f.dm1)}${sel(2, f.dm2)}</div></div>`; };
    if (f.pview === "palco") return head + dmCard() + stageView();
    return head + dmCard() + `${teamRoles.length ? `<div class="rolelist">${teamRoles.map(cards).join("")}</div>` : `<div class="card">${empty("users", "Nenhum integrante com função neste time", `Defina as funções musicais dos integrantes em <a class="link" href="#/times/${f.team}/integrantes">Integrantes</a>.`)}</div>`}`;
  }

  // ---- palco: cada posição recebe, na ordem, as pessoas escaladas na função dela
  const stageSlots = () => { const ids = f.preset ? new Set(stage.presets.find((p) => p.id === f.preset)?.slot_ids || []) : null; return stage.slots.filter((s) => !ids || ids.has(s.id)); };
  const roleLabel = (id) => teamRoles.find((r) => r.id === id)?.name || roleNames.get(id) || "Função";
  function stageCells() {
    const seen = new Map(), cells = [];
    for (const s of stageSlots()) { const i = seen.get(s.role_id) || 0; seen.set(s.role_id, i + 1); cells.push({ s, i, uid: (f.picks.get(s.role_id) || [])[i] || null }); }
    const extra = [];
    for (const [rid, users] of f.picks) users.slice(seen.get(rid) || 0).forEach((u) => extra.push({ rid, u }));
    return { cells, extra };
  }
  function stageView() {
    if (stage.missing) return `<div class="card"><p class="small" style="margin:0">O palco precisa da atualização do banco de dados (arquivo <b>atualizacao-2026-11-07-palco-presets.sql</b>).</p></div>`;
    if (!stage.slots.length) return `<div class="card">${empty("stage", "O palco deste time ainda não foi montado", `Monte as posições em <a class="link" href="#/times/${f.team}/palco">Time › Palco e presets</a>. Depois é só tocar em cada posição para escolher quem toca.`)}</div>`;
    const { cells, extra } = stageCells();
    const warns = cells.filter((c) => c.uid).map((c) => ({ u: c.uid, w: warnFor(c.uid, c.s.role_id) })).filter((x) => x.w.length);
    const first = (u) => personName(ppl, u).split(" ")[0];
    return stageHTML(stage.slots.length ? cells.map((c) => c.s) : [], (s) => {
      const c = cells.find((x) => x.s.id === s.id), name = roleLabel(s.role_id);
      if (!c.uid) return { cls: "empty", name };
      return { cls: warnFor(c.uid, s.role_id).length ? "warn" : "", name, who: { avatar: avatar(ppl.get(c.uid), 54, false), label: first(c.uid) } };
    }) + (cells.length ? "" : `<p class="small muted">Este preset não tem posições. Escolha outro preset.</p>`)
      + (warns.length ? `<div class="card mt">${warns.map((x) => `<div class="small warn" style="margin:2px 0">${icon("alert")} <b>${esc(personName(ppl, x.u))}</b>: ${esc(x.w.join(" · "))}</div>`).join("")}</div>` : "")
      + (extra.length ? `<div class="sec"><h3>Fora do palco</h3></div><div class="chips">${extra.map((x) => `<button type="button" class="chip" data-unpick="${x.rid}:${x.u}">${esc(personName(ppl, x.u))} · ${esc(roleLabel(x.rid))} ${icon("x")}</button>`).join("")}</div>` : "");
  }
  function applyPreset(id) {
    f.preset = id || null;
    if (!id) { f.slots.clear(); return; }
    const counts = new Map();
    for (const s of stageSlots()) counts.set(s.role_id, (counts.get(s.role_id) || 0) + 1);
    for (const r of teamRoles) f.slots.set(r.id, counts.get(r.id) || 0);
  }
  function presetSheet() {
    const sh = sheet(`<h3>Preset da escala</h3><p class="small muted" style="margin-top:-6px">Define quais posições entram nesta escala.</p>
      <div class="list"><button class="li" data-pr=""><span class="cover" style="width:38px;height:38px">${icon("stage")}</span><span class="grow"><span class="t">Todas as posições</span></span>${!f.preset ? icon("check", "chev") : ""}</button>
      ${stage.presets.map((p) => `<button class="li" data-pr="${p.id}"><span class="cover" style="width:38px;height:38px">${icon("layers")}</span><span class="grow"><span class="t">${esc(p.name)}</span><span class="s">${p.slot_ids.length} posições</span></span>${f.preset === p.id ? icon("check", "chev") : ""}</button>`).join("")}</div>`);
    on(sh.el, "click", "[data-pr]", (e, b) => { applyPreset(b.dataset.pr); sh.close(); draw(); });
  }
  // toque numa posição do palco: escolhe (ou troca) a pessoa daquela posição
  function slotPicker(roleId, index) {
    const role = teamRoles.find((r) => r.id === roleId);
    if (!role) return toast("Ninguém deste time tem esta função cadastrada.", "err");
    const cur = f.picks.get(roleId) || [], now = cur[index] || null;
    const withRole = memberRoles.filter((r) => r.role_id === roleId).map((r) => r.user_id).filter((u) => u === now || !cur.includes(u));
    const s = sheet(`<h3>${esc(role.name)}</h3><p class="small muted">Quem toca nesta posição.</p><div class="list" style="max-height:60vh;overflow:auto">
      ${withRole.map((u) => { const w = warnFor(u, roleId); const c = candInfo(u, roleId); return `<button class="li${isUnav(u, roleId) ? " unav" : ""}" data-u="${u}">${avatar(ppl.get(u), 40, false)}
        <span class="grow"><span class="t">${esc(personName(ppl, u))}</span><span class="s">${c ? `${c.month_count} escala(s) no mês${c.monthly_limit != null ? ` · limite ${c.monthly_limit}` : ""}` : ""}</span>
        ${w.map((x) => `<span class="tiny ${/ndispon/.test(x) ? "danger-t" : "warn"}" style="display:block">${esc(x)}</span>`).join("")}</span>
        ${u === now ? icon("check", "chev") : ""}</button>`; }).join("") || `<div class="li muted small">Ninguém mais tem esta função.</div>`}</div>
      ${now ? `<button class="btn ghost block mt" id="clr">${icon("x")} Deixar vazia</button>` : ""}`);
    on(s.el, "click", "[data-u]", async (e, b) => {
      const u = b.dataset.u;
      if (u !== now && !(await okToAdd(u, roleId))) return;
      const arr = [...(f.picks.get(roleId) || [])];
      if (index < arr.length) arr[index] = u; else arr.push(u);
      f.picks.set(roleId, arr); s.close(); draw();
    });
    s.el.querySelector("#clr")?.addEventListener("click", () => { const arr = [...(f.picks.get(roleId) || [])]; arr.splice(index, 1); f.picks.set(roleId, arr); s.close(); draw(); });
  }
  // pessoas do vocal desta escala (com as funções antigas delas, que servem de ponto de partida em todas as músicas)
  const vocalists = () => { const m = new Map(); for (const [rid, users] of f.picks) { const nm = roleLabel(rid); if (isVocalRole(nm)) for (const u of users) { if (!m.has(u)) m.set(u, []); m.get(u).push(nm.trim().toLowerCase()); } } return m; };
  const effVoices = (sg, uid) => sg.voices?.[uid] ?? (vocalists().get(uid) || []).map((n) => VOICE_OF_ROLE[n]).filter(Boolean);
  function vozSheet(i) {
    const sg = f.songs[i]; if (!sg) return;
    const people = [...vocalists().keys()];
    const draw2 = () => `<h3>Vozes · ${esc(sg.title)}</h3>
      <div class="seg mb" role="tablist"><button type="button" data-vmode="v" class="${sg.instrumental ? "" : "on"}">${icon("mic")} Vozes</button><button type="button" data-vmode="i" class="${sg.instrumental ? "on" : ""}">${icon("music")} Instrumental</button></div>
      ${sg.instrumental ? `<p class="small muted">Esta música será só instrumental, sem vocal. Não é preciso marcar vozes.</p><button class="btn primary block mt" data-vdone>Concluir</button>` : `<p class="small muted" style="margin-top:-6px">Marque o que cada pessoa faz <b>nesta música</b>. Pode marcar mais de uma função.</p>
      ${i > 0 ? `<button type="button" class="btn ghost block mb" data-vprev>${icon("copy")} Copiar da música anterior</button>` : ""}
      <div class="list" data-nosearch>${people.map((u) => { const cur = effVoices(sg, u); return `<div class="li" style="align-items:flex-start;flex-direction:column;gap:8px"><span class="row gap-s" style="align-items:center">${avatar(ppl.get(u), 34, false)}<b>${esc(personName(ppl, u))}</b></span>
        <span class="row gap-s wrap">${VOICES.map(([k, l]) => `<button type="button" class="chip${cur.includes(k) ? " on" : ""}" data-v="${u}:${k}">${l}</button>`).join("")}</span></div>`; }).join("")}</div>
      <button class="btn primary block mt" data-vdone>Concluir</button>`}`;
    const sh = sheet(draw2(), { wide: true });
    on(sh.el, "click", "[data-vmode]", (e, b) => { sg.instrumental = b.dataset.vmode === "i"; redraw(); });
    const redraw = () => { sh.el.innerHTML = `<div class="grab"></div>${draw2()}`; };
    on(sh.el, "click", "[data-v]", (e, b) => { const [u, k] = b.dataset.v.split(":"); const cur = new Set(effVoices(sg, u)); cur.has(k) ? cur.delete(k) : cur.add(k); (sg.voices ||= {})[u] = VOICES.map(([x]) => x).filter((x) => cur.has(x)); redraw(); });
    on(sh.el, "click", "[data-vprev]", () => { const pv = f.songs[i - 1]; sg.instrumental = !!pv.instrumental; sg.voices = {}; for (const u of people) sg.voices[u] = [...effVoices(pv, u)]; redraw(); });
    on(sh.el, "click", "[data-vdone]", () => { sh.close(); draw(); });
  }
  function tabSongs() {
    const bpmOf = (x) => x.bpm != null ? Number(x.bpm) : null;
    return `<div class="sec">${icon("music")}<h2>Músicas</h2><button class="more" id="addsong">${icon("plus")} Adicionar</button></div>
    ${f.songs.length > 1 ? `<p class="draghint">Para mudar a ordem, segure uma música por meio segundo e arraste.</p>` : ""}
    <div class="list" id="songs">${f.songs.length ? f.songs.map((s, i) => `<div class="li sli" data-i="${i}"><span class="dim small" style="width:18px">${i + 1}</span>
      <span class="grow" style="min-width:0"><span class="t ellipsis" style="display:block">${esc(s.title)}${s.removed ? ` <span class="tag gray">fora do repertório</span>` : ""}</span><span class="s">${esc(s.artist || "")}</span>
        ${hasVer && !s.removed ? `<button type="button" class="vchip ${s.version_name ? "" : "none"}" data-ver="${i}" aria-label="Trocar a versão">${icon("layers")} ${s.version_name ? esc(s.version_name) : "Versão original"}${bpmOf(s) ? ` · ${bpmOf(s)} BPM` : ""}</button>` : ""}
        ${hasVoz && vocalists().size ? `<button type="button" class="vchip" data-voz="${i}" aria-label="Vozes desta música">${icon("mic")} ${s.instrumental ? "Instrumental" : `Vozes ${[...vocalists().keys()].filter((u) => effVoices(s, u).length).length}/${vocalists().size}`}</button>` : ""}</span>
      <button type="button" class="keybtn${s.song_key ? "" : " none"}" data-keybtn="${i}" aria-label="Trocar o tom">${s.song_key ? esc(s.song_key) : "Tom"}</button>
      <button class="iconbtn" data-rm="${i}" aria-label="Remover">${icon("x")}</button></div>`).join("") : `<div class="li muted small">Nenhuma música selecionada.</div>`}</div>`;
  }

  // escolher o tom desta música NESTA escala (a versão já traz o dela; aqui dá para mudar à mão)
  function keySheet(i) {
    const s = f.songs[i]; if (!s) return;
    const cur = parseKey(s.song_key);   // só tons maiores (os menores são calculados pelo tom relativo)
    const draw2 = () => `<h3>${esc(s.title)}</h3><p class="small muted" style="margin-top:-6px">Tom em que será tocada neste dia. O player abre as faixas já nesse tom.</p>
      <div class="keygrid">${SHARP_NAMES.map((k, n) => `<button type="button" data-k="${k}" class="${cur && cur.root === n ? "on" : ""}">${k}</button>`).join("")}</div>
      <div class="row gap mt wrap">${s.ver_key && s.ver_key !== s.song_key ? `<button type="button" class="btn ghost grow" data-kver>${icon("layers")} Tom da versão (${esc(s.ver_key)})</button>` : ""}${s.song_key ? `<button type="button" class="btn ghost grow" data-kclear>Sem tom definido</button>` : ""}</div>`;
    const sh = sheet(draw2(), { wide: true });
    on(sh.el, "click", "[data-k]", (e, b) => { s.song_key = b.dataset.k; sh.close(); draw(); });
    on(sh.el, "click", "[data-kver]", () => { s.song_key = s.ver_key; sh.close(); draw(); });
    on(sh.el, "click", "[data-kclear]", () => { s.song_key = null; sh.close(); draw(); });
  }

  // escolher a versão da música nesta escala: tom e BPM acompanham a versão
  async function versionSheet(i) {
    const s = f.songs[i]; if (!s?.song_id) return toast("Esta música saiu do repertório.", "err");
    const [vr, sr] = await Promise.all([sb.from("song_versions").select("*").eq("song_id", s.song_id).order("position"), sb.from("songs").select("song_key,bpm").eq("id", s.song_id).maybeSingle()]);
    const vs = vr.error ? [] : vr.data || [], base = sr.data || {};
    const line = (k, b) => [k ? `Tom ${esc(k)}` : "", b ? `${Number(b)} BPM` : ""].filter(Boolean).join(" · ");
    const sh = sheet(`<h3>${esc(s.title)}</h3><p class="small muted" style="margin-top:-6px">Escolha a versão desta escala. O tom e o BPM mudam junto.</p>
      <div class="list" style="max-height:58vh;overflow:auto">
        <button class="li" data-v=""><span class="cover" style="width:38px;height:38px">${icon("music")}</span><span class="grow"><span class="t">Versão original</span><span class="s">${line(base.song_key, base.bpm) || "Sem tom definido"}</span></span>${!s.version_id ? icon("check", "chev") : ""}</button>
        ${vs.map((v) => `<button class="li" data-v="${v.id}"><span class="cover" style="width:38px;height:38px">${icon("mic")}</span><span class="grow"><span class="t">${esc(v.name)}</span><span class="s">${[v.singer_id ? esc(personName(ppl, v.singer_id)) : "", line(v.song_key, v.bpm)].filter(Boolean).join(" · ") || "Sem tom definido"}</span></span>${s.version_id === v.id ? icon("check", "chev") : ""}</button>`).join("")}
      </div>${vs.length ? "" : `<p class="small muted mt">Esta música ainda não tem versões. Cadastre na página da música quem canta em qual tom.</p>`}`, { wide: true });
    on(sh.el, "click", "[data-v]", (e, b) => {
      const v = vs.find((x) => x.id === b.dataset.v);
      if (v) Object.assign(s, { version_id: v.id, version_name: v.name, song_key: v.song_key || base.song_key || null, ver_key: v.song_key || base.song_key || null, bpm: v.bpm ?? base.bpm ?? null });
      else Object.assign(s, { version_id: null, version_name: null, song_key: base.song_key || null, ver_key: base.song_key || null, bpm: base.bpm ?? null });
      sh.close(); draw();
    });
  }

  // segurar 0,5 s e arrastar: a música levantada acompanha o dedo devagar e as outras abrem espaço
  function bindSort() {
    const box = el.querySelector("#songs"); if (!box || f.songs.length < 2) return;
    let st = null;
    const rows = () => [...box.querySelectorAll(".sli")];
    const reset = () => { rows().forEach((r) => { r.style.transform = ""; r.style.transition = ""; r.classList.remove("lifted", "armed"); }); box.classList.remove("sorting"); };
    const cancel = () => { if (!st) return; clearTimeout(st.timer); cancelAnimationFrame(st.raf); st = null; reset(); };
    const overIndex = () => { const n = st.rows.length; const c = st.cur + st.rect.top + st.scroll0 + st.rect.height / 2 - st.top0; return Math.max(0, Math.min(n - 1, Math.floor(c / st.pitch))); };
    function activate() {
      const all = rows(); const rects = all.map((r) => r.getBoundingClientRect());
      st.active = true; st.rows = all; st.rect = rects[st.idx]; st.scroll0 = window.scrollY; st.top0 = rects[0].top + window.scrollY - 0;
      st.pitch = (rects[rects.length - 1].bottom - rects[0].top) / all.length; st.h = st.pitch; st.cur = 0; st.over = st.idx; st.py = st.y;
      st.row.classList.remove("armed"); st.row.classList.add("lifted"); box.classList.add("sorting");
      try { st.row.setPointerCapture(st.id); } catch { /* ok */ } navigator.vibrate?.(18);
      const loop = () => {
        if (!st?.active) return;
        if (st.py < 110) window.scrollBy(0, -3); else if (st.py > innerHeight - 150) window.scrollBy(0, 3);
        const target = st.py - st.y + (window.scrollY - st.scroll0);
        st.cur += (target - st.cur) * 0.2;   // acompanha o dedo com suavidade
        st.row.style.transform = `translateY(${st.cur}px) scale(1.02)`;
        const over = overIndex();
        if (over !== st.over) st.over = over;
        st.rows.forEach((r, j) => { if (j === st.idx) return; const sh = st.idx < st.over && j > st.idx && j <= st.over ? -st.pitch : st.idx > st.over && j < st.idx && j >= st.over ? st.pitch : 0; r.style.transform = sh ? `translateY(${sh}px)` : ""; });
        st.raf = requestAnimationFrame(loop);
      };
      st.raf = requestAnimationFrame(loop);
    }
    box.addEventListener("pointerdown", (e) => {
      const row = e.target.closest(".sli"); if (!row || e.target.closest("input, button") || st) return;
      st = { row, idx: Number(row.dataset.i), x: e.clientX, y: e.clientY, id: e.pointerId, active: false };
      row.classList.add("armed"); st.timer = setTimeout(activate, 500);
    });
    box.addEventListener("pointermove", (e) => {
      if (!st || e.pointerId !== st.id) return;
      if (!st.active) { if (Math.hypot(e.clientX - st.x, e.clientY - st.y) > 10) cancel(); return; }
      st.py = e.clientY; e.preventDefault();
    });
    box.addEventListener("touchmove", (e) => { if (st?.active) e.preventDefault(); }, { passive: false });
    box.addEventListener("contextmenu", (e) => e.preventDefault());
    const finish = (e) => {
      if (!st || e.pointerId !== st.id) return;
      if (!st.active) return cancel();
      cancelAnimationFrame(st.raf);
      const { idx, over, row, pitch } = st; st.active = false;
      row.style.transition = "transform .22s cubic-bezier(.2,.8,.2,1)"; row.style.transform = `translateY(${(over - idx) * pitch}px)`;
      setTimeout(() => { st = null; if (over !== idx) { const [m] = f.songs.splice(idx, 1); f.songs.splice(over, 0, m); } draw(); }, 230);
    };
    box.addEventListener("pointerup", finish);
    box.addEventListener("pointercancel", (e) => { if (st && e.pointerId === st.id) { if (st.active) finish(e); else cancel(); } });
  }
  function tabCues() {
    return `<div class="sec">${icon("list")}<h2>Roteiro do culto</h2></div><div class="card" id="cuebox"></div>`;
  }
  async function mountCues() {
    const box = el.querySelector("#cuebox"); if (!box) return;
    if (cueList === null) cueList = scheduleId ? await must(sb.from("schedule_cues").select("*").eq("schedule_id", scheduleId).order("position")) : [];
    cueMount = mountCueList(box, cueList, fromLocal(f.date, f.time));
  }

  function draw() {
    const team = teams.find((t) => t.id === f.team);
    if (f.view === "palette") { el.innerHTML = palettePage(); return; }
    const showSongs = teamHasRepertoire(team), showCues = roteiroOn(team);
    if (f.tab === "musicas" && !showSongs) f.tab = "detalhes";
    if (f.tab === "roteiro" && !showCues) f.tab = "detalhes";
    const nPeople = [...f.picks.values()].flat().length;
    const tabs = [["detalhes", "Detalhes", null], ["participantes", "Participantes", nPeople], ...(showSongs ? [["musicas", "Músicas", f.songs.length]] : []), ...(showCues ? [["roteiro", "Roteiro", cueList ? cueList.length : cueCount]] : [])];
    el.innerHTML = `<div class="pagehead"><a class="back" href="${scheduleId ? `#/escala/${scheduleId}` : `#/times/${f.team}`}">${icon("chevronLeft")}</a><h1>${scheduleId ? "Editar escala" : "Nova escala"}</h1>
      ${sched ? `<span class="tag ${sched.status === "published" ? "ok" : "gray"}" style="margin-left:auto;white-space:nowrap">${sched.status === "published" ? "Publicada" : "Rascunho"}</span>` : ""}</div>
    <div class="row gap mb" style="margin-top:-6px">${sched ? `<button type="button" class="btn ghost sm grow" id="dupbtn">${icon("copy")} Duplicar</button>` : ""}<button type="button" class="btn ghost sm grow" id="copybtn">${icon("copy")} Copiar</button></div>
    <div class="tabsbar etabs" role="tablist">${tabs.map(([k, l, n]) => `<button type="button" role="tab" data-etab="${k}" class="${f.tab === k ? "on" : ""}"><span class="tl">${icon(TABICO[k])}${n != null ? `<i class="cnt">${n}</i>` : ""}</span><span class="tn">${l}</span></button>`).join("")}</div>
    ${f.tab === "detalhes" ? tabDetails(team) : f.tab === "participantes" ? tabPeople() : f.tab === "musicas" ? tabSongs() : tabCues()}
    <div style="height:84px"></div>
    <button class="fabsave" id="savebtn" data-save="${f.publish ? "published" : "draft"}">${icon("check")} Salvar</button>`;
    if (f.tab === "musicas") bindSort();
    if (f.tab === "roteiro") mountCues();
  }
  draw();

  const readForm = () => { const form = el.querySelector("#f"); if (!form) return; const d = Object.fromEntries(new FormData(form)); Object.assign(f, { title: d.title ?? f.title, date: d.date ?? f.date, time: d.time ?? f.time, end: d.end ?? f.end, location: d.location ?? f.location, notes: d.notes ?? f.notes, publish: d.publish === "on" }); if (hasExt) f.ask = d.ask === "on"; if (d.team) f.team = d.team; };
  el.addEventListener("change", async (e) => {
    if (e.target.name === "team") { readForm(); f.picks.clear(); f.slots.clear(); f.preset = null; if (!teamHasRepertoire(teams.find((t) => t.id === e.target.value))) f.songs = []; await loadTeam(); await loadCandidates(); await loadStageData(); draw(); return; }
    if (["date", "time", "end"].includes(e.target.name)) { readForm(); if (e.target.name === "date") syncUntil(f.rep, f.date); await loadCandidates(); draw(); }
    if (["repeat", "until", "r_every", "r_unit"].includes(e.target.name)) { readForm(); if (repeatEvent(e, f.rep, f.date)) draw(); }
    if (["publish", "ask"].includes(e.target.name)) readForm();
    if (e.target.dataset.rf) { const r = f.rehs[Number(e.target.closest("[data-reh]").dataset.reh)]; if (r) r[e.target.dataset.rf] = e.target.value; }
    if (e.target.dataset.dm) { f["dm" + e.target.dataset.dm] = e.target.value || null; draw(); return; }
    if (e.target.dataset.key !== undefined) f.songs[Number(e.target.dataset.key)].song_key = e.target.value.trim() || null;
  });
  el.addEventListener("input", (e) => { if (["title", "location", "notes"].includes(e.target.name)) readForm(); if (e.target.dataset.rf) { const r = f.rehs[Number(e.target.closest("[data-reh]").dataset.reh)]; if (r) r[e.target.dataset.rf] = e.target.value; } if (e.target.name === "notes") { autosize(e.target); const c = el.querySelector("#ncount"); if (c) c.textContent = `${e.target.value.length}/500`; } if (e.target.dataset.pdesc !== undefined) f.palettes[Number(e.target.dataset.pdesc)].desc = e.target.value; });
  el.addEventListener("click", async (e) => {
    if (e.target.closest("#dupbtn")) return duplicateSchedule(sched);
    if (e.target.closest("#copybtn")) {   // leva ao calendário do time para escolher de qual escala copiar; o que já foi digitado volta junto
      readForm(); if (cueMount) { cueList = cueMount.read(); cueMount = null; }
      const draft = { title: f.title, type: f.type, date: f.date, time: f.time, end: f.end, location: f.location, notes: f.notes, publish: f.publish, ask: f.ask, tab: f.tab, rehs: f.rehs, palettes: f.palettes, rep: f.rep, picks: [...f.picks], slots: [...f.slots], songs: f.songs, cueList };
      if (!cpSet({ mode: "pick", team: f.team, scheduleId: scheduleId || null, back: location.hash, draft })) return toast("Não foi possível guardar o que você digitou. Tente de novo.", "err");
      location.hash = `/times/${f.team}/escalas?copiar=1`;   // direto (não "go"): o go() voltaria no histórico e perderia o ?copiar=1
      return;
    }
    if (e.target.closest("[data-rdow]")) { readForm(); repeatEvent(e, f.rep, f.date); draw(); return; }
    const t = e.target.closest("button, .pcard.pslot, .slot[data-sid]"); if (!t) return;
    if (t.dataset.etab) { readForm(); if (cueMount) { cueList = cueMount.read(); cueMount = null; } f.tab = t.dataset.etab; return draw(); }
    if (t.dataset.keybtn !== undefined) return keySheet(Number(t.dataset.keybtn));
    if (t.dataset.voz !== undefined) return vozSheet(Number(t.dataset.voz));
    if (t.id === "rehadd") { readForm(); const last = f.rehs[f.rehs.length - 1]; f.rehs.push({ date: last?.date || f.date, time: last?.time || "18:00", notes: "" }); return draw(); }
    if (t.dataset.rhdel !== undefined) { f.rehs.splice(Number(t.dataset.rhdel), 1); return draw(); }
    if (t.id === "openpal") { readForm(); f.view = "palette"; draw(); return window.scrollTo(0, 0); }
    if (t.dataset.pback !== undefined) { f.view = "main"; return draw(); }
    if (t.id === "padd") { f.palettes.push({ desc: "", colors: [] }); return draw(); }
    if (t.dataset.pdel !== undefined) { f.palettes.splice(Number(t.dataset.pdel), 1); return draw(); }
    if (t.dataset.pcolor !== undefined) return colorSheet(Number(t.dataset.pcolor));
    if (t.dataset.prm) { const [i, j] = t.dataset.prm.split(":").map(Number); f.palettes[i].colors.splice(j, 1); return draw(); }
    if (t.id === "psuggest") return suggestSheet();
    if (t.id === "addsong") { readForm(); return songPicker(f.songs, () => draw()); }
    if (t.dataset.ver !== undefined) return versionSheet(Number(t.dataset.ver));
    if (t.dataset.pview) { readForm(); f.pview = t.dataset.pview; try { localStorage.setItem(PVIEW_KEY, f.pview); } catch { /* ok */ } return draw(); }
    if (t.id === "presetbtn") return presetSheet();
    if (t.dataset.sid) { readForm(); const { cells } = stageCells(); const c = cells.find((x) => x.s.id === t.dataset.sid); return c && slotPicker(c.s.role_id, c.i); }
    if (t.dataset.rm) { f.songs.splice(Number(t.dataset.rm), 1); return draw(); }
    if (t.dataset.slot) { e.stopPropagation(); const v = Math.max(1, Math.min(8, (f.slots.get(t.dataset.slot) ?? 1) + Number(t.dataset.d))); f.slots.set(t.dataset.slot, v); return draw(); }
    if (t.dataset.unpick) { const [rid, uid] = t.dataset.unpick.split(":"); f.picks.set(rid, (f.picks.get(rid) || []).filter((x) => x !== uid)); return draw(); }
    if (t.dataset.pick) { readForm(); return memberPicker(t.dataset.pick); }
    if (t.id === "addrole") return roleSheet();
    if (t.id === "suggest") { readForm(); if (!f.date || !f.time) return toast("Informe data e horário primeiro.", "err"); await loadCandidates(); await suggest(); return draw(); }
    if (t.dataset.save) { readForm(); return save(f.publish ? "published" : "draft", t); }
  });

  // acrescenta mais uma vaga de uma função (ou repete uma que já existe)
  function roleSheet() {
    const team = teams.find((t) => t.id === f.team);
    const sh = sheet(`<h3>Acrescentar função</h3><p class="small muted" style="margin-top:-6px">Escolha a função. Se ela já existir, é criada mais uma vaga igual.</p>
      <button class="li" id="newrole"><span class="cover" style="width:40px;height:40px">${icon("plus")}</span><span class="grow"><span class="t">Criar nova função</span><span class="s">Ex.: Portaria, Recepção, Violão</span></span></button>
      <div class="list" style="max-height:55vh;overflow:auto">${teamRoles.map((r) => `<button class="li" data-ar="${r.id}"><span class="cover" style="width:40px;height:40px">${icon(roleIcon(r.name))}</span>
        <span class="grow"><span class="t">${esc(r.name)}</span></span>${icon("plus", "chev")}</button>`).join("")}</div>`, { wide: true });
    on(sh.el, "click", "[data-ar]", (e, b) => { const id = b.dataset.ar; f.slots.set(id, Math.min(8, Math.max(f.slots.get(id) ?? 1, (f.picks.get(id) || []).length) + 1)); sh.close(); draw(); });
    sh.el.querySelector("#newrole").onclick = () => {
      sh.close();
      const s2 = sheet(`<h3>Nova função</h3><form id="nf"><label class="field"><span>Nome da função *</span><input class="input" name="name" required maxlength="60" autofocus></label><button class="btn primary block mt">Criar e acrescentar</button></form>`);
      s2.el.querySelector("#nf").onsubmit = async (e) => {
        e.preventDefault(); const name = e.target.name.value.trim(); if (!name) return;
        const btn = e.target.querySelector("button"); busy(btn);
        const ex = teamRoles.find((r) => r.name.toLowerCase() === name.toLowerCase());
        let role = ex;
        if (!role) {
          const r = await sb.from("music_roles").insert({ org_id: state.org.id, name, sort: 100 + teamRoles.length, team_type: team?.team_type || null }).select("id,name,sort").single();
          if (r.error) { busy(btn, false); return toast(errMsg(r.error), "err"); }
          role = r.data; teamRoles = [...teamRoles, role];
        }
        f.slots.set(role.id, Math.min(8, Math.max(f.slots.get(role.id) ?? 0, (f.picks.get(role.id) || []).length) + 1));
        s2.close(); draw();
      };
    };
  }

  // regras: a mesma pessoa em duas funções do time, ou já escalada em outro time no mesmo evento, pedem confirmação de quem escala
  async function okToAdd(u, roleId) {
    // bloqueio total: quem marcou indisponibilidade para este time nesta data não pode ser escalado (o líder conversa com a pessoa, que precisa retirar o bloqueio)
    if (isUnav(u, roleId)) { await alertDialog(`${personName(ppl, u)} marcou indisponibilidade para esta data e não pode ser escalado(a). Converse com a pessoa: se ela retirar o bloqueio, poderá ser escalada.`, "Participante indisponível"); return false; }
    const role = teamRoles.find((r) => r.id === roleId);
    const other = rolesOf(u).filter((rid) => rid !== roleId).map((rid) => teamRoles.find((r) => r.id === rid)?.name).filter(Boolean);
    if (other.length && !(await confirmDialog(`${personName(ppl, u)} já está escalado(a) neste evento como ${other.join(" e ")} aqui no time. Escalar também como ${role?.name || "esta função"}?`, "Escalar nas duas funções"))) return false;
    if (!okElsewhere.has(u)) {
      const el2 = await elsewhere([u]);
      if (el2.length) { if (!(await confirmDialog(`${personName(ppl, u)} já está escalado(a) neste evento ${elsewhereText(el2)}. Escalar também no ${teamName()}?`, "Escalar mesmo assim"))) return false; okElsewhere.add(u); }
    }
    return true;
  }

  function memberPicker(roleId) {
    const role = teamRoles.find((r) => r.id === roleId);
    const withRole = memberRoles.filter((r) => r.role_id === roleId).map((r) => r.user_id);
    const sel = new Set(f.picks.get(roleId) || []);
    const s = sheet(`<h3>${esc(role.name)}</h3><p class="small muted">Integrantes do time com esta função.</p><div class="list" style="max-height:60vh;overflow:auto">
      ${withRole.map((u) => { const w = warnFor(u, roleId); const c = candInfo(u, roleId); return `<button class="li${isUnav(u, roleId) ? " unav" : ""}" data-u="${u}">${avatar(ppl.get(u), 40, false)}
        <span class="grow"><span class="t">${esc(personName(ppl, u))}</span><span class="s">${c ? `${c.month_count} escala(s) no mês${c.monthly_limit != null ? ` · limite ${c.monthly_limit}` : ""}` : ""}</span>
        ${w.map((x) => `<span class="tiny ${/ndispon/.test(x) ? "danger-t" : "warn"}" style="display:block">${esc(x)}</span>`).join("")}</span>
        <span class="selbox ${sel.has(u) ? "on" : ""}">${icon("check")}</span></button>`; }).join("")}</div>
      <button class="btn primary block mt" id="ok">Confirmar</button>`);
    on(s.el, "click", "[data-u]", async (e, b) => {
      const u = b.dataset.u;
      if (!sel.has(u)) {
        if (!(await okToAdd(u, roleId))) return;
        sel.add(u);
      } else sel.delete(u);
      b.querySelector(".selbox").classList.toggle("on", sel.has(u));
    });
    s.el.querySelector("#ok").onclick = () => { f.picks.set(roleId, [...sel]); s.close(); draw(); };
  }

  // Sugestão: preenche as vagas vazias com quem tem a função, priorizando disponibilidade,
  // limite mensal, menos escalas no mês e respeitando as preferências "evitar escalar junto".
  async function suggest() {
    const busyElsewhere = new Set((await elsewhere([...new Set((candidates || []).map((c) => c.user_id))])).map((r) => r.user_id));
    const chosen = new Set([...f.picks.values()].flat());
    let filled = 0;
    for (const r of teamRoles) {
      const cur = f.picks.get(r.id) || [];
      const need = (f.slots.get(r.id) ?? 1) - cur.length;
      for (let k = 0; k < need; k++) {
        const pool = (candidates || []).filter((c) => c.role_id === r.id && !cur.includes(c.user_id) && !chosen.has(c.user_id) && c.available && !busyElsewhere.has(c.user_id));   // a sugestão não escala a mesma pessoa em duas funções
        if (!pool.length) break;
        const score = (c) => {
          let s = 0;
          if (!c.available) s += 10000;
          if (c.monthly_limit != null && c.month_count >= c.monthly_limit) s += 5000;
          if (chosen.has(c.user_id)) s += 800;
          s += (c.same_day_count || 0) * 300;
          const avoid = [...chosen].some((o) => (c.avoid_with || []).includes(o) || (teamMembers.find((m) => m.user_id === o)?.avoid_with || []).includes(c.user_id));
          if (avoid) s += 400;
          return s + c.month_count * 10 + Math.random();
        };
        const best = pool.sort((a, b) => score(a) - score(b))[0];
        if (score(best) >= 10000 && pool.every((c) => !c.available)) { /* ninguém disponível: ainda assim não escala automaticamente */ break; }
        cur.push(best.user_id); chosen.add(best.user_id); filled++;
      }
      f.picks.set(r.id, cur);
    }
    toast(filled ? `${filled} sugestão(ões) adicionada(s). Revise antes de publicar.` : "Nenhuma vaga para preencher.");
  }

  async function save(status, btn) {
    if (!f.title.trim()) { f.tab = "detalhes"; draw(); return toast("Informe o nome do evento.", "err"); }
    if (!f.date || !f.time) { f.tab = "detalhes"; draw(); return toast("Informe data e horário.", "err"); }
    // conferência das músicas: versão e tom de cada uma, para ninguém esquecer de defini-los; e se já pode seguir para a Multimídia
    let sendMM = false, markChanged = false;
    if (f.songs.length) {
      const myTeam = state.orgTeams.find((t) => t.id === f.team);
      const canSend = status === "published" && (myTeam?.team_type === "louvor") && state.orgTeams.some((t) => t.team_type === "multimidia");
      const sig = repSig(f.songs), wasSent = !!sched?.mm_sent_at, changed = wasSent && (sched.mm_changed || sched.mm_sig !== sig);
      const when = wasSent ? `${fDate(sched.mm_sent_at)} às ${fTime(sched.mm_sent_at)}` : "";
      const choice = await new Promise((res) => {
        const sh = sheet(`<h3>Confira as músicas</h3><p class="small muted" style="margin-top:-6px">Estas são as versões e os tons que serão salvos nesta escala.</p>
          <div class="list">${f.songs.map((x, i) => `<div class="li"><span class="cover" style="width:34px;height:34px"><b>${i + 1}</b></span><span class="grow" style="min-width:0"><span class="t ellipsis">${esc(x.title)}</span>
            <span class="s">${x.version_name ? esc(x.version_name) : "Versão original"} · ${x.song_key ? `Tom ${esc(x.song_key)}` : `<b class="warn">Sem tom definido</b>`}${x.bpm != null ? ` · ${Number(x.bpm)} BPM` : ""}</span></span></div>`).join("")}</div>
          ${canSend ? `<div class="card mt small ${changed ? "warn" : ""}">${changed ? `<b>O repertório já foi enviado à Multimídia (${when}) e mudou desde então.</b><br>` : wasSent ? `${icon("check")} Enviado à Multimídia em ${when}, sem mudanças.<br>` : ""}${wasSent && !changed ? "" : "O repertório está pronto e sem nada a alterar? Então ele já pode ir para o Ministério de Multimídia."}</div>` : ""}
          <div class="row gap end mt wrap"><button class="btn ghost" data-close>Revisar</button>
            ${canSend && (!wasSent || changed) ? `<button class="btn ghost" data-songok="save">${changed ? "Salvar sem reenviar" : "Salvar sem enviar"}</button><button class="btn primary" data-songok="send">${icon("share")} ${changed ? "Salvar e reenviar" : "Salvar e enviar à Multimídia"}</button>`
              : `<button class="btn primary" data-songok="save">${icon("check")} Confirmar e salvar</button>`}</div>`, { wide: true, onClose: () => res(null) });
        sh.el.querySelectorAll("[data-songok]").forEach((b) => b.onclick = () => { res(b.dataset.songok); sh.close(); });
      });
      if (!choice) { f.tab = "musicas"; draw(); return; }
      sendMM = choice === "send"; markChanged = choice === "save" && changed;
    }
    // datas: uma só, ou todas as repetições
    // revisão final: data/horário podem ter mudado depois de escolher as pessoas
    const risk = await elsewhere([...new Set([...f.picks.values()].flat())].filter((u) => !okElsewhere.has(u)));
    if (risk.length) {
      const names = [...new Set(risk.map((r) => r.user_id))].map((u) => `${personName(ppl, u)} (${elsewhereText(risk.filter((r) => r.user_id === u))})`);
      if (!(await confirmDialog(`Já escalados neste evento: ${names.join("; ")}. Salvar mesmo assim?`, "Salvar mesmo assim"))) return;
      risk.forEach((r) => okElsewhere.add(r.user_id));
    }
    let dates = [f.date];
    if (f.rep.repeat !== "none") {
      dates = datesOf(f.rep, f.date);
      const q = scheduleId ? `Salvar esta escala e criar ${dates.length - 1} cópia(s), até ${fDate(dates[dates.length - 1] + "T12:00:00")}?` : `Criar ${dates.length} escalas, de ${fDate(dates[0] + "T12:00:00")} a ${fDate(dates[dates.length - 1] + "T12:00:00")}?`;
      if (dates.length > 1 && !(await confirmDialog(q, scheduleId ? "Salvar e criar" : "Criar"))) return;
    }
    // bloqueio total: confere todas as datas (inclusive repetições e mudança de data/horário) antes de gravar qualquer coisa
    {
      const already = new Set(assigns.map((a) => a.user_id)), all = [...new Set([...f.picks.values()].flat())], users = all.filter((u) => !already.has(u));
      const blocked = new Map();
      if (all.length) for (const date of dates) {
        const users_ = scheduleId && date === dates[0] ? users : all;   // na edição, quem já estava na escala original não é rechecado; as cópias conferem todos
        if (!users_.length) continue;
        const st = fromLocal(date, f.time); let en = f.end ? fromLocal(date, f.end) : null;
        if (en && en <= st) en = new Date(new Date(en).getTime() + 864e5).toISOString();
        const r = await sb.rpc("schedule_candidates", { p_team: f.team, p_starts: st, p_ends: en, p_exclude_schedule: scheduleId });
        if (r.error) continue;   // sem resposta: o servidor ainda recusa quem estiver bloqueado
        for (const c of r.data || []) if (!c.available && users_.includes(c.user_id)) { if (!blocked.has(c.user_id)) blocked.set(c.user_id, []); if (!blocked.get(c.user_id).includes(date)) blocked.get(c.user_id).push(date); }
      }
      if (blocked.size) {
        const txt = [...blocked].map(([u, ds]) => `${personName(ppl, u)} (${ds.slice(0, 3).map((d) => fDate(d + "T12:00:00")).join(", ")}${ds.length > 3 ? "…" : ""})`).join("; ");
        f.tab = "participantes"; draw();
        return void (await alertDialog(`Há pessoas indisponíveis nas datas desta escala: ${txt}. Troque-as ou espere que retirem o bloqueio.`, "Participante indisponível"));
      }
    }
    if (cueMount) { cueList = cueMount.read(); cueMount = null; }
    if ((cueList || []).some((c) => !c.title?.trim())) { f.tab = "roteiro"; draw(); return toast("Dê um título a cada item do roteiro.", "err"); }
    busy(btn);
    try {
      const want = [];
      for (const [rid, users] of f.picks) for (const u of users) want.push({ role_id: rid === "none" ? null : rid, user_id: u });
      const created = [];
      for (const [di, date] of dates.entries()) {
        const orig = scheduleId && di === 0 ? scheduleId : null;   // na edição, a 1ª data é a própria escala; as demais são cópias novas
        const starts_at = fromLocal(date, f.time);
        let ends_at = f.end ? fromLocal(date, f.end) : null;
        if (ends_at && ends_at <= starts_at) ends_at = new Date(new Date(ends_at).getTime() + 864e5).toISOString();
        const row = { org_id: state.org.id, team_id: f.team, title: f.title.trim(), event_type: f.type || null, starts_at, ends_at, location: f.location || null, notes: f.notes || null };
        if (churchEv && !scheduleId) { row.church_event_id = churchEv.id; row.title = churchEv.title; }   // ligada ao evento: vale o nome da agenda da igreja
        else if (scheduleId && sched?.church_event_id && di === 0) { const ce = await sb.from("church_events").select("title").eq("id", sched.church_event_id).maybeSingle(); if (ce.data?.title) row.title = ce.data.title; }
        else if (di === 0 && !churchEv && !(scheduleId && sched?.church_event_id)) {   // já há um pedido da igreja a este time no mesmo dia e horário? pergunta se unifica
          const cets = await sb.from("church_event_teams").select("event_id").eq("team_id", f.team);
          const eids = (cets.data || []).map((x) => x.event_id);
          const evq = eids.length ? await sb.from("church_events").select("id,title").in("id", eids).eq("starts_at", starts_at) : { data: [] };
          const linked = (evq.data || []).length ? await sb.from("schedules").select("church_event_id").eq("team_id", f.team).in("church_event_id", evq.data.map((x) => x.id)) : { data: [] };
          const open = (evq.data || []).find((x) => !(linked.data || []).some((l) => l.church_event_id === x.id));
          if (open && await confirmDialog(`A igreja pediu escala para «${open.title}» neste dia e horário. Unificar esta escala com o pedido?`, "Unificar")) { row.church_event_id = open.id; row.title = open.title; }
        }
        if (hasVoz) { const scaled = new Set([...f.picks.values()].flat()); row.dm1_user = scaled.has(f.dm1) ? f.dm1 : null; row.dm2_user = scaled.has(f.dm2) && f.dm2 !== f.dm1 ? f.dm2 : null; }
        if (hasExt) { row.ask_confirmation = f.ask; row.palettes = f.palettes.filter((p) => p.colors.length).map((p) => ({ desc: p.desc.trim(), colors: p.colors })); }
        let id = orig;
        // grava como rascunho primeiro e só publica no fim (as notificações saem com a escala completa)
        if (!id) id = (await must(sb.from("schedules").insert({ ...row, status: "draft", created_by: state.user.id }).select("id").single())).id;
        else await must(sb.from("schedules").update(row).eq("id", id));
        const cur = orig ? await must(sb.from("schedule_assignments").select("id,user_id,role_id").eq("schedule_id", id)) : [];
        const key = (a) => `${a.user_id}:${a.role_id}`;
        const wantKeys = new Set(want.map(key));
        const del = cur.filter((a) => !wantKeys.has(key(a)));
        const add = want.filter((a) => !cur.some((c) => key(c) === key(a)));
        if (del.length) await must(sb.from("schedule_assignments").delete().in("id", del.map((d) => d.id)));
        if (add.length) await must(sb.from("schedule_assignments").insert(add.map((a) => ({ schedule_id: id, org_id: state.org.id, team_id: f.team, user_id: a.user_id, role_id: a.role_id,
          role_name: teamRoles.find((r) => r.id === a.role_id)?.name || null }))));
        if (hasReh && di === 0) { // ensaios só na primeira escala (as datas são absolutas)
          const rows = f.rehs.filter((r) => r.date);
          const keep = new Set(rows.map((r) => r.id).filter(Boolean));
          const gone = rehOrig.filter((x) => !keep.has(x));
          if (scheduleId && gone.length) await must(sb.from("schedule_rehearsals").delete().in("id", gone));
          for (const r of rows) {
            const v = { starts_at: fromLocal(r.date, r.time || "18:00"), notes: r.notes.trim() || null };
            if (r.id && scheduleId) await must(sb.from("schedule_rehearsals").update(v).eq("id", r.id));
            else await must(sb.from("schedule_rehearsals").insert({ ...v, schedule_id: id, org_id: state.org.id, team_id: f.team }));
          }
        }
        if (cueList !== null) {
          await must(sb.from("schedule_cues").delete().eq("schedule_id", id));
          if (cueList.length) await must(sb.from("schedule_cues").insert(cueRows(cueList, { id, org_id: state.org.id, team_id: f.team })));
        }
        await must(sb.from("schedule_songs").delete().eq("schedule_id", id));
        if (f.songs.length) {
          const ins = await must(sb.from("schedule_songs").insert(f.songs.map((s, i) => ({ schedule_id: id, org_id: state.org.id, team_id: f.team, song_id: s.removed ? null : s.song_id,
          position: i, instrumental: !!s.instrumental, title_snapshot: s.title, artist_snapshot: s.artist || null, song_key: s.song_key || null, notes: s.notes || null,
          ...(hasVer ? { version_id: s.version_id || null, version_name: s.version_name || null, bpm: s.bpm ?? null } : {}) }))).select("id,position"));
          const vs = vocalists();
          if (hasVoz && vs.size && Array.isArray(ins)) {
            const rows = [];
            for (const r of ins) { const sg = f.songs[r.position]; if (sg) if (!sg.instrumental) for (const u of vs.keys()) rows.push({ schedule_song_id: r.id, user_id: u, schedule_id: id, org_id: state.org.id, team_id: f.team, voices: effVoices(sg, u) }); }
            if (rows.length) await must(sb.from("schedule_song_voices").insert(rows));
          }
        }
        await must(sb.from("schedules").update({ status }).eq("id", id));
        created.push(id);
      }
      if (sendMM || markChanged) {
        const sig = repSig(f.songs);
        const rs = await Promise.all(created.map((cid) => sendMM ? sb.rpc("send_repertoire", { p_schedule: cid, p_sig: sig }) : sb.rpc("mark_repertoire_changed", { p_schedule: cid })));
        const bad = rs.find((r) => r?.error);
        if (bad) toast("A escala foi salva, mas o repertório não pôde ser enviado: " + errMsg(bad.error), "err"); else if (sendMM) toast("Repertório enviado à Multimídia");
      }
      toast(created.length > 1 ? `${created.length} escalas ${status === "published" ? "publicadas" : "salvas como rascunho"}` : status === "published" ? "Escala publicada" : "Rascunho salvo");
      go(created.length > 1 ? `/times/${f.team}/escalas` : `/escala/${created[0]}`);
    } catch (err) { toast(errMsg(err), "err"); } finally { busy(btn, false); }
  }
}

const rehWhen = (r) => `${cap(fDow(r.starts_at)).replace(/\.$/, "")}, ${fDate(r.starts_at)} às ${fTime(r.starts_at)}`;
const TABICO = {detalhes:"info",det:"info",participantes:"users",par:"users",musicas:"music",mus:"music",roteiro:"list",rot:"list"};
const autosize = (t) => { if (!t) return; t.style.height = "auto"; t.style.height = `${t.scrollHeight}px`; };
const CATALOG = [["Branco", "#ffffff"], ["Off-white", "#f5efe6"], ["Bege", "#d9c3a0"], ["Areia", "#c8ad7f"], ["Caramelo", "#b7773e"], ["Marrom", "#6b4226"], ["Terracota", "#c4673d"], ["Mostarda", "#d9a521"],
  ["Amarelo", "#f2d03b"], ["Laranja", "#f08a24"], ["Vermelho", "#d1343b"], ["Vinho", "#7a1f35"], ["Rosé", "#e8b4b8"], ["Rosa", "#e0629b"], ["Lilás", "#b79ad6"], ["Roxo", "#6b3fa0"],
  ["Azul claro", "#9cc9f2"], ["Azul", "#2f6fd6"], ["Azul marinho", "#1b2a5c"], ["Turquesa", "#25a6a0"], ["Verde claro", "#a8cf6a"], ["Verde", "#3f9b5a"], ["Verde oliva", "#6b7a3a"], ["Verde escuro", "#1f4d3a"],
  ["Cinza claro", "#cfd3d8"], ["Cinza", "#8b9099"], ["Grafite", "#3c4048"], ["Preto", "#111111"]].map(([n, h]) => [n, h]);
const SUGGESTED = [["Branco e azul", ["#ffffff", "#9cc9f2", "#1b2a5c"]], ["Tons terrosos", ["#6b4226", "#b7773e", "#d9c3a0", "#6b7a3a"]], ["Preto e branco", ["#111111", "#ffffff", "#8b9099"]],
  ["Vinho e rosé", ["#7a1f35", "#e8b4b8", "#f5efe6"]], ["Verde e creme", ["#1f4d3a", "#a8cf6a", "#f5efe6"]], ["Pastel", ["#e8b4b8", "#9cc9f2", "#a8cf6a", "#f2d03b"]],
  ["Azul e dourado", ["#1b2a5c", "#2f6fd6", "#d9a521"]], ["Neutros", ["#f5efe6", "#d9c3a0", "#8b9099", "#3c4048"]]];

export function songPicker(selected, done, { title = "Adicionar músicas", multi = true } = {}) {
  const s = sheet(`<h3>${title}</h3><label class="search mb" style="display:block">${icon("search")}<input class="input" id="q" placeholder="Buscar no repertório" enterkeyhint="search" autocomplete="off"></label>
    ${multi ? `<div class="pickcount" id="cnt" aria-live="polite"></div>` : ""}
    <div class="list" id="res">${spinner()}</div>${multi ? `<button class="btn primary block mt" id="ok">Concluir</button>` : ""}`, { wide: true });
  s.el.classList.add("picker");
  let rows = [];
  const picked = new Set();   // músicas marcadas nesta janela (as que já estavam na escala não contam)
  const count = () => {
    const c = s.el.querySelector("#cnt"), ok = s.el.querySelector("#ok"), n = picked.size;
    if (c) c.innerHTML = n ? `Músicas selecionadas: <b>${n}</b>` : "Nenhuma música selecionada ainda";
    if (c) c.classList.toggle("has", n > 0);
    if (ok) ok.textContent = n ? `Concluir (${n})` : "Concluir";
  };
  count();
  const draw = (q = "") => {
    const ql = q.toLowerCase();
    const list = rows.filter((r) => !ql || r.title.toLowerCase().includes(ql) || (r.artist || "").toLowerCase().includes(ql));
    s.el.querySelector("#res").innerHTML = list.map((r) => {
      const on = selected.some((x) => x.song_id === r.id);
      return `<button class="li" data-s="${r.id}"><span class="cover" style="width:42px;height:42px">${r.cover_url ? `<img src="${attr(r.cover_url)}" alt="">` : icon("music")}</span>
        <span class="grow" style="min-width:0"><span class="t ellipsis" style="display:block">${esc(r.title)}</span><span class="s">${esc(r.artist || "")}${r.song_key ? " · " + esc(r.song_key) : ""}${r.bpm ? " · " + Number(r.bpm) + " BPM" : ""}${r.current_project_id ? " · VS" : ""}</span></span>
        ${multi ? `<span class="selbox ${on ? "on" : ""}">${icon("check")}</span>` : icon("chevronRight", "chev")}</button>`;
    }).join("") || `<div class="li muted">Nenhuma música encontrada.</div>`;
  };
  sb.from("songs").select("id,title,artist,song_key,bpm,cover_url,current_project_id,status").eq("org_id", state.org.id).eq("status", "ready").order("title").then((r) => { rows = r.data || []; draw(); });
  s.el.querySelector("#q").oninput = (e) => draw(e.target.value);
  on(s.el, "click", "[data-s]", (e, b) => {
    const r = rows.find((x) => x.id === b.dataset.s);
    if (!multi) { s.close(); return done(r); }
    const i = selected.findIndex((x) => x.song_id === r.id);
    if (i >= 0) { selected.splice(i, 1); picked.delete(r.id); } else { selected.push({ song_id: r.id, title: r.title, artist: r.artist, song_key: r.song_key, bpm: r.bpm ?? null }); picked.add(r.id); }
    b.querySelector(".selbox").classList.toggle("on", i < 0);
    count();
    const q = s.el.querySelector("#q"); q.focus({ preventScroll: true }); q.select();   // segue pesquisando: o que for digitado troca o texto anterior
  });
  // tocar numa música não tira o foco da busca (o teclado fica aberto)
  s.el.addEventListener("mousedown", (e) => { if (e.target.closest("[data-s]")) e.preventDefault(); });
  s.el.querySelector("#ok")?.addEventListener("click", () => { s.close(); done(); });
}

// ---------------------------------------------------------------- detalhe
const DCACHE = new Map();   // dados já carregados da escala: trocar de aba reaproveita, sem buscar tudo de novo
async function detail(el, id, tab = "det", reuse = false) {
  const hit = reuse ? DCACHE.get(id) : null;
  if (!hit) el.innerHTML = spinner();
  // tudo é pedido ao mesmo tempo (antes eram três idas e voltas em sequência)
  const pRest = hit ? null : Promise.all([
    must(sb.from("schedule_assignments").select("*").eq("schedule_id", id)),
    must(sb.from("schedule_songs").select("*,songs(id,status,current_project_id,cover_url,youtube_url,chords_url,bpm,duration_sec,song_key)").eq("schedule_id", id).order("position")),
    people(),
    sb.from("schedule_cues").select("id").eq("schedule_id", id).then((r) => r.data || []),
    sb.from("schedule_rehearsals").select("id,starts_at,notes").eq("schedule_id", id).order("starts_at").then((r) => r.data || []),
    sb.from("schedule_song_voices").select("schedule_song_id,user_id,voices").eq("schedule_id", id),
  ]);
  if (pRest) pRest.catch(() => {});
  const s = hit ? hit.s : await must(sb.from("schedules").select("*,teams(*)").eq("id", id).maybeSingle());
  if (!s) { el.innerHTML = empty("alert", "Escala não encontrada", "Ela pode ter sido excluída ou ainda é um rascunho."); return; }
  const showCues = roteiroOn(s.teams);
  const [stage, all] = hit ? [hit.stage, hit.all] : await Promise.all([loadStage(s.team_id), pRest]);
  const [assigns, songs, ppl, cues0, rehs, vq] = all;
  const cues = showCues ? cues0 : [];
  DCACHE.set(id, { s, stage, all: [assigns, songs, ppl, cues0, rehs, vq] });
  const manage = canManageTeam(s.team_id);
  const mine = assigns.filter((a) => a.user_id === state.user.id);
  // vozes por música (Louvor); sem registro, vale a função antiga da pessoa em todas as músicas
  const vmap = new Map((vq.error ? [] : vq.data || []).map((x) => [`${x.schedule_song_id}:${x.user_id}`, x.voices || []]));
  const vname = Object.fromEntries(VOICES);
  const vocalU = [...new Set(assigns.filter((a) => isVocalRole(a.role_name)).map((a) => a.user_id))];
  const voicesOf = (sg, u) => { if (sg.instrumental) return []; const k = `${sg.id}:${u}`; if (vmap.has(k)) return vmap.get(k); return assigns.filter((a) => a.user_id === u).map((a) => VOICE_OF_ROLE[(a.role_name || "").trim().toLowerCase()]).filter(Boolean); };
  const vtxt = (arr) => arr.map((k) => vname[k] || k).join(" e ");
  const dmTag = (u) => u === s.dm1_user ? `<span class="tag ok">DM 1</span>` : u === s.dm2_user ? `<span class="tag gray">DM 2</span>` : "";
  const askConf = s.ask_confirmation !== false;
  const unseen = askConf && s.status === "published" && mine.some((a) => !a.seen_at);
  const uniq = [...new Set(assigns.map((a) => a.user_id))];
  const seenN = new Set(assigns.filter((a) => a.seen_at).map((a) => a.user_id)).size;
  const byRole = new Map();
  for (const a of assigns) { const k = a.role_name || "Sem função"; if (!byRole.has(k)) byRole.set(k, []); byRole.get(k).push(a); }
  const showSongs = teamHasRepertoire(s.teams) || songs.length;
  const tabs = [["det", "Detalhes", null],
    ["par", "Participantes", askConf && s.status === "published" ? `${seenN}/${uniq.length}` : uniq.length],
    ...(showSongs ? [["mus", "Músicas", songs.length]] : []), ...(showCues ? [["rot", "Roteiro", cues.length]] : [])];
  if (!tabs.some((t) => t[0] === tab)) tab = "det";
  const today = ymd(s.starts_at) === ymd(new Date());
  const pending = askConf && s.status === "published" && uniq.length > 0 && seenN < uniq.length;
  const row = (ic, label, value, go2) => `<${go2 ? `button type="button" data-goto="${go2}"` : "div"} class="menurow">${icon(ic)}<span class="grow">${label}</span><span class="muted small">${value}</span>${go2 ? icon("chevronRight") : ""}</${go2 ? "button" : "div"}>`;
  const PVIEW_KEY = "somos.sched.pview";
  let pv = "lista"; try { pv = localStorage.getItem(PVIEW_KEY) === "palco" ? "palco" : "lista"; } catch { /* sem armazenamento */ }
  const parList = () => `<div class="list">${[...byRole.entries()].map(([role, list]) => list.map((a) => `<div class="li">${avatar(ppl.get(a.user_id), 40, false)}<span class="grow"><span class="t">${esc(personName(ppl, a.user_id))}</span>${isVocalRole(role) ? "" : `<span class="s">${esc(role)}</span>`}</span>${dmTag(a.user_id)}
      ${s.status === "published" && askConf ? (a.seen_at ? `<span class="tiny ok row gap-s">${icon("check")} Visto</span>` : `<span class="tiny muted">Não visto</span>`) : ""}</div>`).join("")).join("") || `<div class="li muted small">Ninguém escalado ainda.</div>`}</div>`;
  const parBar = () => stage.slots.length ? `<div class="pbar"><div class="seg"><button type="button" data-pv="lista" class="${pv === "lista" ? "on" : ""}">${icon("list")} Lista</button><button type="button" data-pv="palco" class="${pv === "palco" ? "on" : ""}">${icon("stage")} Palco</button></div></div>` : "";
  // visualizador do palco: o mesmo desenho do editor, só com quem foi escalado e sem opções de edição
  const stagePane = () => {
    const byRid = new Map(); for (const a of assigns) { const k = a.role_id || "none"; if (!byRid.has(k)) byRid.set(k, []); byRid.get(k).push(a); }
    const seen = new Map(), cells = [];
    for (const sl of stage.slots) { const list = byRid.get(sl.role_id) || [], i = seen.get(sl.role_id) || 0; if (i < list.length) { cells.push({ sl, a: list[i] }); seen.set(sl.role_id, i + 1); } }
    const used = new Set(cells.map((c) => c.a.id)), extra = assigns.filter((a) => !used.has(a.id));
    return (cells.length ? stageHTML(cells.map((c) => c.sl), (sl) => { const c = cells.find((x) => x.sl.id === sl.id); return { name: c.a.role_name || "Função", hideName: isVocalRole(c.a.role_name), who: { avatar: avatar(ppl.get(c.a.user_id), 54, false) + (c.a.user_id === s.dm1_user ? `<b class="dmb">DM1</b>` : c.a.user_id === s.dm2_user ? `<b class="dmb two">DM2</b>` : ""), label: personName(ppl, c.a.user_id).split(" ")[0] } }; }, { cls: "readonly" }) : `<div class="li muted small">Ninguém escalado nas posições do palco.</div>`)
      + (extra.length ? `<div class="sec"><h3>Fora do palco</h3></div><div class="list">${extra.map((a) => `<div class="li">${avatar(ppl.get(a.user_id), 40, false)}<span class="grow"><span class="t">${esc(personName(ppl, a.user_id))}</span><span class="s">${esc(a.role_name || "Sem função")}</span></span></div>`).join("")}</div>` : "");
  };
  const editHref = () => `#/escala/${id}/editar${{ par: "?aba=participantes", mus: "?aba=musicas", rot: "?aba=roteiro" }[tab] || ""}`;
  const manageBar = () => manage ? `<div class="row gap mt wrap"><a class="btn ghost grow" href="${editHref()}">${icon("edit")} Editar</a>
        ${s.status === "draft" ? `<button class="btn primary grow" id="pub">${icon("check")} Publicar</button>` : ""}<button class="btn danger" id="del">${icon("trash")}</button></div>` : "";
  // Ensaios em destaque (times de louvor sempre mostram; os demais só quando há ensaio marcado)
  const dayWord = (iso) => {
    const d = Math.round((new Date(ymd(iso) + "T12:00:00Z") - new Date(ymd(new Date()) + "T12:00:00Z")) / 864e5);
    return d === 0 ? "Hoje" : d === 1 ? "Amanhã" : d === -1 ? "Ontem" : d > 1 ? `Em ${d} dias` : `Há ${-d} dias`;
  };
  const rehCard = () => {
    if (!rehs.length && s.teams?.team_type !== "louvor") return "";
    if (!rehs.length) return `<div class="reh-card empty"><div class="reh-h">${icon("music")}<b>Ensaio</b><span class="small muted">Nenhum marcado</span>${manage ? `<a class="btn ghost sm" style="margin-left:auto" href="#/escala/${id}/editar">${icon("plus")} Marcar</a>` : ""}</div></div>`;
    const now = Date.now(), next = rehs.find((r) => new Date(r.starts_at).getTime() >= now - 3600e3);
    return `<div class="reh-card${next && dayWord(next.starts_at) === "Hoje" ? " today" : ""}"><div class="reh-h">${icon("music")}<b>${rehs.length === 1 ? "Ensaio" : "Ensaios"}</b>${next ? `<span class="reh-when">${dayWord(next.starts_at)}</span>` : ""}</div>
      ${rehs.map((r) => { const past = new Date(r.starts_at).getTime() < now - 3600e3; return `<div class="reh-i${past ? " past" : ""}${r === next ? " next" : ""}"><span class="reh-time">${fTime(r.starts_at)}</span><span class="grow"><b>${esc(cap(fDow(r.starts_at)).replace(/\.$/, ""))}, ${fDate(r.starts_at)}</b>${r.notes ? `<small>${esc(r.notes)}</small>` : ""}</span>${past ? `<span class="chip">Já passou</span>` : r === next ? "" : `<span class="reh-rel">${dayWord(r.starts_at)}</span>`}</div>`; }).join("")}
    </div>`;
  };
  // lista de reprodução: toca as músicas da escala na ordem definida (só as que têm projeto pronto)
  const playable = songs.filter((x) => x.song_id && x.songs && x.songs.status !== "removed" && x.songs.current_project_id);
  const playAll = () => {
    if (!playable.length) return "";
    const f = playable[0];
    return `<div class="row gap-s" style="margin-bottom:10px"><a class="btn primary sm" id="playall" href="#/player/${f.song_id}?${[(f.song_key || f.songs.song_key) ? `tom=${encodeURIComponent(f.song_key || f.songs.song_key)}` : "", `lista=${id}`, "auto=1"].filter(Boolean).join("&")}">${icon("play")} Tocar tudo${playable.length > 1 ? ` (${playable.length})` : ""}</a>${manage ? `<button class="btn ghost sm" id="whostudied" type="button">${icon("users")} Quem estudou</button>` : ""}</div>`;
  };
  // situação do repertório na Multimídia (só para quem gerencia o time do Louvor)
  const mmBox = () => {
    if (!manage || s.teams?.team_type !== "louvor" || s.status !== "published" || !songs.length || !state.orgTeams.some((t) => t.team_type === "multimidia")) return "";
    const changed = !!s.mm_sent_at && (s.mm_changed || s.mm_sig !== repSig(songs));
    return `<div class="card small ${changed ? "warn" : ""}" style="margin-bottom:10px">${s.mm_sent_at && !changed ? `${icon("check")} Repertório enviado à Multimídia em ${fDate(s.mm_sent_at)} às ${fTime(s.mm_sent_at)}.`
      : `${changed ? `<b>O repertório mudou depois do envio à Multimídia.</b>` : "Este repertório ainda não foi enviado à Multimídia."}<div class="mt"><button class="btn primary sm" id="mmsend">${icon("share")} ${s.mm_sent_at ? "Reenviar à Multimídia" : "Enviar à Multimídia"}</button></div>`}</div>`;
  };
  // as vozes de cada um, por música (para o time todo) e o que cabe a mim
  // vozes por música: um cartão que passa de música em música (setas e arrastar de lado)
  const voicePage = (x, i) => `<div class="vpg"><div class="vtop"><span class="vcov">${x.songs?.cover_url ? `<img src="${attr(x.songs.cover_url)}" alt="">` : `<b>${i + 1}</b>`}</span><span class="grow" style="min-width:0"><span class="vpt">${esc(x.title_snapshot)}</span><small class="muted">${esc(x.artist_snapshot || "")}</small></span></div>
    ${x.instrumental ? `<div class="vpl"><span class="vpk">Instrumental</span><span class="muted">sem vocal</span></div>` : vocalU.map((u) => { const v = voicesOf(x, u); return `<div class="vpl"><span class="grow ellipsis">${esc(personName(ppl, u))}</span><span class="${v.some((k) => k === "solista" || k === "ministro") ? "vpk" : "muted"}">${v.length ? esc(vtxt(v)) : "sem voz marcada"}</span></div>`; }).join("")}</div>`;
  const mySongs = () => {
    if (!vocalU.length || !songs.length) return "";
    return `<button type="button" class="menurow vmini" id="vopen">${icon("mic")}<span class="grow">Sua voz em cada música</span>${icon("chevronRight")}</button>
      <div class="card vcard" id="vcard" hidden><div class="vhead"><button type="button" class="iconbtn" data-vgo="-1" aria-label="Música anterior">${icon("chevronLeft")}</button><small id="vpos"></small><button type="button" class="iconbtn" data-vgo="1" aria-label="Próxima música">${icon("chevronRight")}</button><button type="button" class="iconbtn" id="vclose" aria-label="Fechar">${icon("x")}</button></div><div id="vbody"></div></div>`;
  };
  const bindVoices = () => {
    const box = el.querySelector("#vcard"), mini = el.querySelector("#vopen"); if (!box) return;
    let n = 0;
    const show = () => { box.querySelector("#vbody").innerHTML = voicePage(songs[n], n); box.querySelector("#vpos").textContent = `${n + 1}/${songs.length}`; box.querySelectorAll("[data-vgo]").forEach((b) => { b.style.visibility = songs.length < 2 ? "hidden" : "visible"; }); };
    const go1 = (d) => { n = (n + d + songs.length) % songs.length; show(); };
    mini.addEventListener("click", () => { box.hidden = false; mini.hidden = true; show(); });
    box.querySelector("#vclose").addEventListener("click", () => { box.hidden = true; mini.hidden = false; });
    box.querySelectorAll("[data-vgo]").forEach((b) => b.addEventListener("click", () => go1(Number(b.dataset.vgo))));
    let x0 = null; box.addEventListener("touchstart", (e) => { x0 = e.touches[0].clientX; }, { passive: true });
    box.addEventListener("touchend", (e) => { if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) > 40 && songs.length > 1) go1(dx < 0 ? 1 : -1); }, { passive: true });
  };
  // dentro do card da música: só solistas e ministros, em destaque
  const voiceLine = (x) => { if (x.instrumental) return `<div class="small vpk" style="margin-top:3px">${icon("music")} Instrumental</div>`; const parts = vocalU.map((u) => { const v = voicesOf(x, u).filter((k) => k === "solista" || k === "ministro"); return v.length ? `<span class="vpk">${esc(personName(ppl, u).split(" ")[0])} · ${esc(vtxt(v))}</span>` : ""; }).filter(Boolean); return parts.length ? `<div class="small" style="margin-top:3px;display:flex;flex-wrap:wrap;gap:4px 12px">${parts.join("")}</div>` : ""; };
  const panes = {
    det: () => `${s.notes ? `<div class="notecard" role="note"><div class="nt">${icon("info")}<b>Observações</b></div><p>${linkify(s.notes)}</p></div>` : ""}${rehCard()}<div class="list">
        ${row("clock", "Horário", `${fTime(s.starts_at)}${s.ends_at ? "–" + fTime(s.ends_at) : ""}`)}
        ${s.location ? row("pin", "Local", esc(s.location)) : ""}
        ${askConf && s.status === "published" ? row("check", "Confirmados", `${seenN} de ${uniq.length}`, "par") : ""}
        ${s.dm1_user ? row("mic", "DM 1 (principal)", esc(personName(ppl, s.dm1_user))) : ""}${s.dm2_user ? row("mic", "DM 2 (auxiliar)", esc(personName(ppl, s.dm2_user))) : ""}
        ${showSongs ? row("music", "Músicas", `${songs.length} ${songs.length === 1 ? "música" : "músicas"}`, "mus") : ""}
        ${showCues ? row("list", "Roteiro", `${cues.length} ${cues.length === 1 ? "item" : "itens"}`, "rot") : ""}${row("users", "Participantes", String(uniq.length), "par")}</div>
      ${letrasTeamOf() ? row("download", "Pacote do culto", "Letras e slides", "pkg") : ""}
      ${unseen ? `<button class="btn primary block mt" id="seen">${icon("eye")} Tomei conhecimento da escala</button>` : mine.length && askConf ? `<p class="small ok row gap-s mt">${icon("check")} Você confirmou que viu esta escala.</p>` : ""}
      ${(s.palettes || []).length ? `<div class="sec">${icon("shirt")}<h2>Vestimentas</h2></div><div class="card">${s.palettes.map((p) => `<div class="palview">${p.desc ? `<b class="small">${esc(p.desc)}</b>` : ""}<div class="pcolors">${(p.colors || []).map((c) => `<span class="pcol big" style="background:${attr(c)}" title="${attr(c)}"></span>`).join("")}</div></div>`).join("")}</div>` : ""}`,
    mus: () => `${mmBox()}${mySongs()}${playAll()}<div class="list">${songs.length ? songs.map((x, i) => {
      const live = x.songs && x.songs.status !== "removed";
      return `<div class="song"><span class="cover">${x.songs?.cover_url ? `<img src="${attr(x.songs.cover_url)}" alt="">` : `<b style="font-size:18px">${i + 1}</b>`}</span>
        <a class="grow" style="color:inherit;min-width:0" ${live ? `href="#/musica/${x.song_id}"` : ""}><div class="t ellipsis">${esc(x.title_snapshot)}</div>
          <div class="s">${esc(x.artist_snapshot || "")}<span>${x.version_name ? esc(x.version_name) : "Versão original"}</span>${(x.song_key || x.songs?.song_key) ? `<span>Tom ${esc(x.song_key || x.songs.song_key)}</span>` : `<span class="muted">Sem tom</span>`}${(x.bpm ?? x.songs?.bpm) ? `<span>${Number(x.bpm ?? x.songs.bpm)} BPM</span>` : ""}${!live ? `<span class="tag gray">fora do repertório</span>` : ""}</div>${voiceLine(x)}</a>
        ${live && x.songs.current_project_id ? `<a class="playbtn" href="#/player/${x.song_id}?${[(x.song_key || x.songs?.song_key) ? `tom=${encodeURIComponent(x.song_key || x.songs.song_key)}` : "", `lista=${id}`].filter(Boolean).join("&")}" aria-label="Tocar">${icon("play")}</a>` : live && x.songs.youtube_url ? `<a class="playbtn" href="${attr(x.songs.youtube_url)}" target="_blank" rel="noopener" aria-label="YouTube">${icon("youtube")}</a>` : ""}</div>`;
    }).join("") : `<div class="li muted small">Nenhuma música definida.</div>`}</div>`,
    par: () => parBar() + (pv === "palco" && stage.slots.length ? stagePane() : parList()),
    rot: () => `<div id="extras"></div>`,
  };
  el.innerHTML = `<div class="pagehead"><a class="back" href="javascript:history.back()">${icon("chevronLeft")}</a><div class="grow"><h1 class="dtitle">${esc(s.title)}</h1>
      <span class="small muted">${esc(s.teams?.name || "")}</span></div>${s.status === "draft" ? `<span class="tag gray">Rascunho</span>` : ""}</div>
    <p class="dwhen">${fTime(s.starts_at)}${s.ends_at ? "–" + fTime(s.ends_at) : ""} · ${esc(cap(fDow(s.starts_at)).replace(/\.$/, ""))} · ${esc(new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Sao_Paulo" }).format(new Date(s.starts_at)))}${today ? ` <span class="tag soft">Hoje</span>` : ""}</p>
    <div class="chips dchips">${pending ? `<span class="chip warnchip">${icon("clock")} Confirmação pendente</span>` : ""}<button class="chip" id="share" type="button">${icon("share")} Compartilhar</button></div>
    <div class="tabsbar etabs" role="tablist">${tabs.map(([k, l, n]) => `<button type="button" role="tab" data-dtab="${k}" class="${tab === k ? "on" : ""}"><span class="tl">${icon(TABICO[k])}${n != null ? `<i class="cnt">${n}</i>` : ""}</span><span class="tn">${l}</span></button>`).join("")}</div>
    <div id="pane">${panes[tab]()}</div>
    ${manageBar()}`;
  // a aba aberta fica no endereço: ao voltar de uma música (ou de qualquer tela) a escala reabre na mesma aba
  try { if (location.hash.split("?")[0] === `#/escala/${id}`) history.replaceState(history.state, "", `#/escala/${id}${tab !== "det" ? "?aba=" + tab : ""}`); } catch { /* ok */ }
  if (tab === "rot") scheduleExtras(el.querySelector("#extras"), s).catch((e) => console.warn(e));
  el.querySelectorAll("[data-pv]").forEach((b) => b.addEventListener("click", () => { try { localStorage.setItem(PVIEW_KEY, b.dataset.pv); } catch { /* ok */ } detail(el, id, tab, true); }));
  el.querySelectorAll("[data-dtab]").forEach((b) => b.addEventListener("click", () => detail(el, id, b.dataset.dtab, true)));
  bindVoices();
  el.querySelector("#whostudied")?.addEventListener("click", () => listeningSheet(s, songs, uniq));
  el.querySelector("#mmsend")?.addEventListener("click", async (e) => {
    const b = e.currentTarget; busy(b);
    const r = await sb.rpc("send_repertoire", { p_schedule: id, p_sig: repSig(songs) });
    if (r.error) { busy(b, false); return toast(errMsg(r.error), "err"); }
    toast("Repertório enviado à Multimídia"); detail(el, id, tab);
  });
  el.querySelectorAll("[data-goto]").forEach((b) => b.addEventListener("click", async () => {
    if (b.dataset.goto === "edit") return go(editHref().slice(1));
    if (b.dataset.goto !== "pkg") return detail(el, id, b.dataset.goto, true);
    busy(b);
    try { const n = await downloadPackage(s); toast(`Pacote gerado com ${n} ${n === 1 ? "música" : "músicas"}`); } catch (e) { toast(errMsg(e), "err"); }
    busy(b, false);
  }));
  el.querySelector("#share")?.addEventListener("click", async () => {
    const data = { title: s.title, text: `${s.title} — ${fDateLong(s.starts_at)} às ${fTime(s.starts_at)}`, url: location.href };
    try { if (navigator.share) await navigator.share(data); else { await navigator.clipboard.writeText(data.url); toast("Link copiado"); } } catch { /* cancelado */ }
  });
  el.querySelector("#seen")?.addEventListener("click", async (e) => {
    busy(e.target); const r = await sb.rpc("mark_schedule_seen", { p_schedule: id });
    if (r.error) { busy(e.target, false); return toast(errMsg(r.error), "err"); }
    toast("Confirmado"); detail(el, id, tab);
  });
  el.querySelector("#pub")?.addEventListener("click", async () => {
    const r = await sb.from("schedules").update({ status: "published" }).eq("id", id);
    if (r.error) return toast(errMsg(r.error), "err");
    toast("Escala publicada"); detail(el, id, tab);
  });
  el.querySelector("#del")?.addEventListener("click", async () => {
    if (!(await confirmDialog("Excluir esta escala?", "Excluir", true))) return;
    const r = await sb.from("schedules").delete().eq("id", id);
    if (r.error) return toast(errMsg(r.error), "err");
    toast("Escala excluída"); go(`/times/${s.team_id}`);
  });
}

// ---------------------------------------------------------------- calendários
// eventos da agenda da igreja marcados para este time no mês (vazio se o banco ainda não tem a tabela)
async function churchEventsOf(teamId, first, last) {
  const a = new Date(first.getFullYear(), first.getMonth(), 1).toISOString(), b = new Date(last.getFullYear(), last.getMonth() + 1, 1).toISOString();
  const r = await sb.from("church_event_teams").select("church_events!inner(id,title,kind,starts_at)").eq("team_id", teamId).gte("church_events.starts_at", a).lt("church_events.starts_at", b);
  return r.error ? [] : (r.data || []).map((x) => ({ ...x.church_events })).sort((x, y) => x.starts_at.localeCompare(y.starts_at));
}

async function calendar(el, scope) {
  const inTeam = scope.startsWith("time:") && state.space?.id === scope.slice(5);
  let month = new Date(ymd(new Date()) + "T12:00:00"); month.setDate(1);
  let selDay = ymd(new Date());
  const MODE_KEY = "somos.sched.mode";
  let mode = "calendar"; try { mode = localStorage.getItem(MODE_KEY) === "timeline" ? "timeline" : "calendar"; } catch {}
  const ppl = await people();
  // modo "copiar": o líder veio do editor e escolhe aqui a escala de onde copiar
  const pk = /[?&]copiar=1/.test(location.hash) ? cpGet() : null, picking = pk && pk.mode === "pick" && scope === "time:" + pk.team ? pk : null;
  const allTeams = await must(sb.from("teams").select("id,name,accent_color,logo_url").eq("org_id", state.org.id).order("name"));
  async function load() {
    const from = new Date(month.getFullYear(), month.getMonth(), 1).toISOString();
    const to = new Date(month.getFullYear(), month.getMonth() + 1, 1).toISOString();
    if (scope === "meu") {
      const rows = await must(sb.from("schedule_assignments").select("role_name,seen_at,schedules!inner(*,teams(name,accent_color))").eq("user_id", state.user.id).eq("org_id", state.org.id)
        .eq("schedules.status", "published").gte("schedules.starts_at", from).lt("schedules.starts_at", to));
      const m = new Map();
      for (const r of rows) { const s = r.schedules; if (!m.has(s.id)) m.set(s.id, { ...s, roles: [], seen_at: r.seen_at }); if (r.role_name) m.get(s.id).roles.push(r.role_name); }
      return [...m.values()];
    }
    let q = sb.from("schedules").select("*,teams(name,accent_color)").eq("org_id", state.org.id).gte("starts_at", from).lt("starts_at", to).order("starts_at");
    if (scope.startsWith("time:")) q = q.eq("team_id", scope.slice(5));
    return must(q);
  }
  // memória do que já foi buscado: trocar de dia no mesmo mês não busca nada de novo e não apaga a tela
  const memo = new Map();
  const once = (k, fn) => { if (!memo.has(k)) memo.set(k, fn()); return memo.get(k); };
  async function draw(keep = false) {
    if (!keep) memo.clear();
    if (!el.querySelector(".cal, .calhead, .empty")) el.innerHTML = spinner();   // só na primeira vez; depois a tela antiga fica até a nova chegar
    const evs = (await once("load", load)).sort((a, b) => a.starts_at.localeCompare(b.starts_at));
    let extra = { who: new Map(), songs: new Map() };
    if (mode === "timeline" && evs.length) extra = await once("extra", () => loadExtra(evs.map((e) => e.id)));
    const first = new Date(month); const last = new Date(month.getFullYear(), month.getMonth() + 1, 0);
    const today = ymd(new Date());
    // eventos da igreja em que este time está de serviço: vermelho até existir a escala, depois azul
    const tid = scope.startsWith("time:") ? scope.slice(5) : null;
    const cev = tid ? await once("cev", () => churchEventsOf(tid, first, last)) : [];
    // situação de cada escala do time: verde = publicada e completa; amarelo = existe, mas falta algo (ou ainda é rascunho)
    // completa = ao menos uma pessoa em cada função do palco do time (ou ao menos uma pessoa, se o palco não foi montado) + repertório, nos times que usam repertório
    const sts = new Map(), started = new Set(), miss = new Map();
    if (tid && evs.length) {
      const ids = evs.map((e) => e.id);
      const [as, ss, stg, vsv] = await once("stat", () => Promise.all([sb.from("schedule_assignments").select("schedule_id,role_id,user_id,role_name").in("schedule_id", ids), sb.from("schedule_songs").select("id,schedule_id,instrumental").in("schedule_id", ids), loadStage(tid), sb.from("schedule_song_voices").select("schedule_song_id,user_id,voices").in("schedule_id", ids)]));
      const isLouvor = state.orgTeams.find((t) => t.id === tid)?.team_type === "louvor";
      const vrows = new Map((vsv?.data || []).map((x) => [`${x.schedule_song_id}:${x.user_id}`, x.voices || []]));
      const need = [...new Set((stg.slots || []).map((x) => x.role_id).filter(Boolean))], needSongs = teamHasRepertoire(state.orgTeams.find((t) => t.id === tid));
      for (const e of evs) {
        const mine = (as.data || []).filter((a) => a.schedule_id === e.id), roles = new Set(mine.map((a) => a.role_id)), hasSongs = (ss.data || []).some((x) => x.schedule_id === e.id);
        if (mine.length || hasSongs) started.add(e.id);   // escala vazia (ninguém escalado, sem músicas) ainda não começou a ser montada
        const people_ok = mine.length > 0 && need.every((r) => roles.has(r)), songs_ok = !needSongs || hasSongs;
        // Louvor: precisa de DM 1 e de voz marcada para cada vocalista em cada música
        let dm_miss = false, voice_miss = false;
        if (isLouvor && !vsv?.error && new Date(e.ends_at || e.starts_at).getTime() >= Date.now() - 3 * 36e5) {   // escalas que já passaram ficam como estavam
          dm_miss = !e.dm1_user;
          const vocal = [...new Set(mine.filter((a) => isVocalRole(a.role_name)).map((a) => a.user_id))];
          for (const sg of (ss.data || []).filter((x) => x.schedule_id === e.id && !x.instrumental)) for (const u of vocal) {
            const k = `${sg.id}:${u}`;
            const ok = vrows.has(k) ? vrows.get(k).length > 0 : mine.some((a) => a.user_id === u && VOICE_OF_ROLE[(a.role_name || "").trim().toLowerCase()]);
            if (!ok) voice_miss = true;
          }
        }
        sts.set(e.id, e.status === "published" && people_ok && songs_ok && !dm_miss && !voice_miss ? "ok" : "warn");
        miss.set(e.id, { people: !people_ok, songs: !songs_ok, dm: dm_miss, voices: voice_miss });   // o que falta: aparece em vermelho no cartão amarelo
      }
    }
    // pedido da agenda só é atendido quando a escala ligada a ele já foi começada.
    // Escala do time no mesmo dia E horário, ainda não ligada ao pedido: o líder decide se unifica (ver "data-unify").
    const sameTime = (a, b) => new Date(a).getTime() === new Date(b).getTime();
    for (const c of cev) {
      c.unify = evs.find((x) => x.team_id === tid && !x.church_event_id && sameTime(x.starts_at, c.starts_at)) || null;
      if (evs.some((x) => x.team_id === tid && x.church_event_id === c.id)) c.unify = null;
      c.done = !c.unify && evs.some((x) => x.team_id === tid && (x.church_event_id === c.id || (started.has(x.id) && !x.church_event_id && ymd(x.starts_at) === ymd(c.starts_at) && !sameTime(x.starts_at, c.starts_at))));
    }
    // vermelho (só para quem lidera o time): evento da agenda pedido ao time e ainda sem escala
    const dayState = (key) => {
      if (!tid) return "";
      if (canManageTeam(tid) && cev.some((c) => ymd(c.starts_at) === key && !c.done)) return " pend";
      const day = evs.filter((e) => ymd(e.starts_at) === key);
      return day.length ? (day.some((e) => sts.get(e.id) !== "ok") ? " sy" : " sg") : "";
    };
    const pendDay = picking ? [] : cev.filter((c) => !c.done && ymd(c.starts_at) === selDay);
    const cells = [];
    for (let i = 0; i < first.getDay(); i++) cells.push(`<div class="d out"></div>`);
    for (let d = 1; d <= last.getDate(); d++) {
      const key = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      const n = evs.filter((e) => ymd(e.starts_at) === key);
      cells.push(`<button class="d${key === today ? " today" : ""}${key === selDay ? " sel" : ""}${dayState(key)}" data-day="${key}">${d}<span class="marks">${n.slice(0, 3).map((e) => `<i style="background:${attr(e.teams?.accent_color || "var(--accent)")}"></i>`).join("")}</span></button>`);
    }
    const unifyIds = new Set(pendDay.filter((c) => c.unify).map((c) => c.unify.id));
    const dayEvs = evs.filter((e) => ymd(e.starts_at) === selDay && !unifyIds.has(e.id));
    if (mode !== "timeline" && dayEvs.length) await once("enr" + selDay, () => enrichSchedules(dayEvs));
    const myTeamIds = new Set(state.myTeams.map((t) => t.id));
    const teamChips = (isAdmin() ? allTeams : allTeams.filter((t) => myTeamIds.has(t.id)));
    el.innerHTML = `<div class="pagehead">${inTeam ? "" : `<a class="back" href="#/">${icon("chevronLeft")}</a>`}<h1>${inTeam ? "Escalas" : scope === "meu" ? "Minhas escalas" : "Calendário"}</h1><button class="iconbtn" id="modebtn" aria-label="${mode === "timeline" ? "Ver em calendário" : "Ver em linha do tempo"}" title="${mode === "timeline" ? "Modo calendário" : "Modo linha do tempo"}">${icon(mode === "timeline" ? "calendar" : "list")}</button>${inTeam && !picking && canManageTeam(scope.slice(5)) ? `<a class="iconbtn add" id="addsched" href="#/escala/nova/${scope.slice(5)}?data=${selDay}" aria-label="Nova escala em ${fDate(selDay + "T12:00:00")}">${icon("plus")}</a>` : ""}</div>
      ${picking ? `<div class="card copybar"><b>${icon("copy")} Escolha a escala que você quer copiar</b><p class="small muted">Toque em um dia que já tenha escala e, depois, na escala desejada.</p><button class="btn ghost sm" id="cpcancel">Cancelar</button></div>` : ""}
      ${inTeam ? "" : `<div class="chips mb"><a class="chip ${scope === "geral" ? "on" : ""}" href="#/calendario/geral">${icon("org")} Geral</a><a class="chip ${scope === "meu" ? "on" : ""}" href="#/calendario/meu">${icon("calendar")} Minhas escalas</a>
        ${teamChips.map((t) => `<a class="chip ${scope === "time:" + t.id ? "on" : ""}" href="#/calendario/time:${t.id}"><i style="width:8px;height:8px;border-radius:8px;background:${attr(t.accent_color || "var(--accent)")}"></i>${esc(t.name)}</a>`).join("")}</div>`}
      ${mode === "timeline" ? timeline(evs, extra) : `<div class="card"><div class="calhead"><button class="iconbtn" data-m="-1">${icon("chevronLeft")}</button><b>${fMonthYear(month)}</b><button class="iconbtn" data-m="1">${icon("chevronRight")}</button></div>
        <div class="cal">${["D", "S", "T", "Q", "Q", "S", "S"].map((x) => `<div class="dow">${x}</div>`).join("")}${cells.join("")}</div></div>`}
      ${tid && mode !== "timeline" ? `<div class="legend small muted">${canManageTeam(tid) ? `<span><i class="lg pend"></i>Escala solicitada</span>` : ""}<span><i class="lg sy"></i>Em montagem ou incompleta</span><span><i class="lg sg"></i>Completa e publicada</span></div>` : ""}
      ${inTeam && canManageTeam(state.space.id) ? `<div class="menulist"><a href="#/panorama">${icon("bars")}<span class="grow">Panorama de escalas<small>Quantas vezes cada pessoa serve no mês</small></span>${icon("chevronRight", "chev")}</a></div>` : ""}
      ${mode === "timeline" ? "" : `${dayEvs.length || pendDay.length ? `<div class="sec"><h2>${esc(cap(fDateLong(selDay + "T15:00:00Z")))}</h2></div>` : ""}
      ${pendDay.map((c) => `<div class="pending"><div class="pt">${icon("bell")}<b>Escala solicitada</b></div><div class="prow" style="cursor:default"><span class="grow"><b>${esc(c.title)}</b><small>${fTime(c.starts_at)} · evento da igreja</small></span>${canManageTeam(tid) && !c.unify ? `<a class="btn primary sm" href="#/escala/nova/${tid}?evento=${c.id}">Criar escala</a>` : ""}</div>${c.unify && canManageTeam(tid) ? `<p class="small mt-s">Já existe a escala <b>${esc(c.unify.title)}</b> neste dia e horário. Quer unificar com o pedido da igreja?</p><div class="row gap wrap"><button class="btn primary sm" data-unify="${c.unify.id}:${c.id}" data-etitle="${attr(c.title)}">Unificar</button><a class="btn ghost sm" href="#/escala/${c.unify.id}">Abrir escala</a><a class="btn ghost sm" href="#/escala/nova/${tid}?evento=${c.id}">Criar outra</a></div>` : ""}</div>`).join("")}
      ${dayEvs.map((s) => tid ? `<div class="statecard ${sts.get(s.id) === "ok" ? "sg" : "sy"}"><div class="pt">${icon(sts.get(s.id) === "ok" ? "check" : "clock")}<b>${sts.get(s.id) === "ok" ? "Escala completa" : "Escala em montagem"}</b></div>${schedRow(s, { miss: sts.get(s.id) === "ok" ? null : miss.get(s.id) })}${sts.get(s.id) !== "ok" && canManageTeam(tid) ? `<div class="row end"><a class="btn primary sm" href="#/escala/${s.id}/editar">Completar escala</a></div>` : ""}</div>` : schedRow(s)).join("")}`}`;
  }
  async function loadExtra(ids) {
    const [as, ss] = await Promise.all([
      sb.from("schedule_assignments").select("schedule_id,user_id,seen_at").in("schedule_id", ids),
      sb.from("schedule_songs").select("schedule_id").in("schedule_id", ids)]);
    const who = new Map(), songs = new Map();
    for (const r of as.data || []) { if (!who.has(r.schedule_id)) who.set(r.schedule_id, new Map()); who.get(r.schedule_id).set(r.user_id, r.seen_at); }
    for (const r of ss.data || []) songs.set(r.schedule_id, (songs.get(r.schedule_id) || 0) + 1);
    return { who, songs };
  }
  // Linha do tempo: escalas do mês uma embaixo da outra, agrupadas por dia
  function timeline(evs, { who, songs }) {
    const month_ = fMonthYear(month);
    const nav = `<div class="card"><div class="calhead"><button class="iconbtn" data-m="-1">${icon("chevronLeft")}</button><b>${month_}</b><button class="iconbtn" data-m="1">${icon("chevronRight")}</button></div></div>`;
    if (!evs.length) return nav + `<div class="card mt">${empty("calendar", "Nenhuma escala neste mês")}</div>`;
    const today = ymd(new Date()), tomorrow = ymd(new Date(Date.now() + 864e5));
    const byDay = new Map();
    for (const e of evs) { const k = ymd(e.starts_at); if (!byDay.has(k)) byDay.set(k, []); byDay.get(k).push(e); }
    return nav + [...byDay].map(([k, list]) => {
      const iso = k + "T15:00:00Z";
      const rel = k === today ? " • Hoje" : k === tomorrow ? " • Amanhã" : "";
      return `<div class="tl-day${k === today ? " today" : ""}"><h2>${Number(k.slice(8))} ${esc(cap(fMon(iso)).replace(/\.$/, ""))} • ${esc(cap(new Intl.DateTimeFormat("pt-BR", { weekday: "long", timeZone: "America/Sao_Paulo" }).format(new Date(iso))))}${rel}</h2>
        ${list.map((e) => {
          const m = who.get(e.id) || new Map(), ids = [...m.keys()];
          const mine = m.has(state.user.id) ? m.get(state.user.id) : undefined;
          const st = e.status === "draft" ? `<span class="tag gray">Rascunho</span>` : mine === undefined || e.ask_confirmation === false ? "" : mine ? `<span class="tag soft">${icon("check")} Visto</span>` : `<span class="tag warn">Pendente</span>`;
          const n = songs.get(e.id) || 0;
          return `<a class="tlcard${e.status === "draft" ? " draft" : ""}" href="#/escala/${e.id}" style="--tc:${attr(e.teams?.accent_color || "var(--accent)")}">
            <div class="top"><h3>${esc(e.title)}</h3>${st}</div>
            <div class="meta">${fTime(e.starts_at)}${e.location ? ` · ${esc(e.location)}` : ""}</div>
            <div class="foot"><span class="avs">${ids.slice(0, 6).map((u) => avatar(ppl.get(u) || { display_name: "?" }, 28, false)).join("")}${ids.length > 6 ? `<span class="more">+${ids.length - 6}</span>` : ""}</span>
              <span class="muted small">${icon("music")} ${n} ${n === 1 ? "música" : "músicas"}</span></div></a>`;
        }).join("")}</div>`;
    }).join("");
  }
  const backToEditor = (v) => { cpSet(v); location.hash = picking.back.replace(/^#/, "") + (picking.back.includes("?") ? "&" : "?") + "copiado=1"; };
  if (picking) el.addEventListener("click", async (e) => {
    if (e.target.closest("#cpcancel")) return backToEditor({ ...picking, mode: "apply", from: null, opts: null });
    const a = e.target.closest('a[href^="#/escala/"]'); if (!a) return;
    e.preventDefault(); e.stopImmediatePropagation();
    const id = a.getAttribute("href").replace("#/escala/", "").split(/[/?]/)[0];
    if (id === "nova") return toast("Aqui você escolhe uma escala que já existe para copiar. Para sair, toque em cancelar.", "err");   // o botão "Criar escala" do aviso não vale neste modo
    if (id === picking.scheduleId) return toast("Escolha outra escala, não esta que você está editando.", "err");
    const rep_ = teamHasRepertoire(state.orgTeams.find((t) => t.id === picking.team));
    const rq = await sb.from("schedule_rehearsals").select("id").eq("schedule_id", id).limit(1), srcHasReh = !rq.error && (rq.data || []).length > 0;
    const sw = (i, t, sub) => `<label class="switchrow"><span class="grow"><b>${t}</b><small>${sub}</small></span><span class="switch"><input type="checkbox" id="${i}" checked><i></i></span></label>`;
    const sh = sheet(`<h3>O que copiar desta escala?</h3><div class="list">${sw("kAll", "Copiar tudo", srcHasReh ? "Participantes, repertório, roteiro e ensaio" : "Participantes, repertório e roteiro")}${sw("kPeople", "Participantes", "As mesmas pessoas nas mesmas funções")}${rep_ ? sw("kSongs", "Repertório", "As mesmas músicas, com versão e tom") : ""}${sw("kCues", "Roteiro", "Os mesmos itens do roteiro do culto")}${srcHasReh ? sw("kReh", "Ensaio", "Mesmo horário e anotações, na mesma distância da nova data") : ""}</div>
      <button class="btn primary block mt" id="kgo">${icon("check")} Copiar</button>`, { wide: true });
    const q = (k) => sh.el.querySelector("#" + k), subs = ["kPeople", "kSongs", "kCues", "kReh"].filter((k) => q(k));
    q("kAll").onchange = () => subs.forEach((k) => { q(k).checked = q("kAll").checked; });
    subs.forEach((k) => { q(k).onchange = () => { q("kAll").checked = subs.every((x) => q(x).checked); }; });
    q("kgo").onclick = () => {
      const opts = { people: q("kPeople").checked, songs: !!q("kSongs")?.checked, cues: q("kCues").checked, rehs: !!q("kReh")?.checked };
      if (!opts.people && !opts.songs && !opts.cues && !opts.rehs) return toast("Marque o que você quer copiar.", "err");
      sh.close(); backToEditor({ ...picking, mode: "apply", from: id, opts });
    };
  }, true);
  el.addEventListener("click", (e) => {
    const m = e.target.closest("[data-m]"); if (m) { month.setMonth(month.getMonth() + Number(m.dataset.m)); selDay = ymd(month); return draw(); }
    const d = e.target.closest("[data-day]"); if (d) { selDay = d.dataset.day; draw(true); }
    const un = e.target.closest("[data-unify]");
    if (un) { const [sid, cid] = un.dataset.unify.split(":"); busy(un); sb.from("schedules").update({ church_event_id: cid, title: un.dataset.etitle || undefined }).eq("id", sid).then((r) => { if (r.error) { busy(un, false); return toast(errMsg(r.error), "err"); } toast("Escala unificada com o pedido da igreja."); draw(); }); return; }
    if (e.target.closest("#modebtn")) { mode = mode === "timeline" ? "calendar" : "timeline"; try { localStorage.setItem(MODE_KEY, mode); } catch {} draw(); }
  });
  await draw();
}

// ---------------------------------------------------------------- panorama de escalas
const DOWS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const tzParts = (iso) => {
  const f = new Intl.DateTimeFormat("en-US", { hour: "numeric", hour12: false, weekday: "short", timeZone: TZ_SP }).formatToParts(new Date(iso));
  const h = Number(f.find((x) => x.type === "hour").value) % 24, w = f.find((x) => x.type === "weekday").value;
  return { h, dow: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(w) };
};
const TZ_SP = "America/Sao_Paulo";

async function panorama(_, el, alive) {
  if (state.space && !canManageTeam(state.space.id) && !isAdmin()) { el.innerHTML = `<div class="pagehead"><h1>Panorama de escalas</h1></div>${empty("lock", "O panorama é para quem lidera o time.")}`; return; }
  const teamIds = state.space ? [state.space.id] : (isAdmin() ? null : state.myTeams.map((t) => t.id));
  const ppl = await people();
  const flt = { month: new Date(ymd(new Date()) + "T12:00:00"), h0: 0, h1: 24, user: "all", dows: [true, true, true, true, true, true, true] };
  flt.month.setDate(1);
  const ui = { compact: false, onlyFilled: false };
  const cache = new Map(); // mês -> dados, para trocar de mês sem piscar
  const mkey = () => `${flt.month.getFullYear()}-${flt.month.getMonth()}`;
  const roleOrder = new Map();
  // dentro de um time, só as funções daquele tipo de time (Louvor não mostra funções do Multimídia e vice-versa)
  const spaceType = state.space?.team_type || null;
  try { for (const r of await must(sb.from("music_roles").select("name,sort,team_type").eq("org_id", state.org.id))) if (!spaceType || !r.team_type || r.team_type === spaceType) roleOrder.set(r.name, r.sort); } catch { /* sem ordem */ }

  async function load() {
    const k = mkey();
    if (cache.has(k)) return cache.get(k);
    const from = new Date(flt.month.getFullYear(), flt.month.getMonth(), 1).toISOString();
    const to = new Date(flt.month.getFullYear(), flt.month.getMonth() + 1, 1).toISOString();
    const none = ["00000000-0000-0000-0000-000000000000"];
    let q1 = sb.from("schedules").select("id,title,team_id,starts_at,ask_confirmation,dm1_user,dm2_user").eq("org_id", state.org.id).eq("status", "published").gte("starts_at", from).lt("starts_at", to).order("starts_at");
    if (teamIds) q1 = q1.in("team_id", teamIds.length ? teamIds : none);
    const scheds = await must(q1);
    const ids = scheds.map((x) => x.id);
    const as = ids.length ? await must(sb.from("schedule_assignments").select("schedule_id,user_id,role_name,seen_at").in("schedule_id", ids)) : [];
    const d = { scheds: scheds.map((x) => ({ ...x, ...tzParts(x.starts_at) })), as };
    cache.set(k, d); return d;
  }

  const visible = (d) => {
    const scheds = d.scheds.filter((s) => s.h >= flt.h0 && (s.h < flt.h1 || flt.h1 === 24) && flt.dows[s.dow]
      && (flt.user === "all" || d.as.some((a) => a.schedule_id === s.id && a.user_id === flt.user)));
    const keep = new Set(scheds.map((s) => s.id));
    const as = d.as.filter((a) => keep.has(a.schedule_id) && (flt.user === "all" || a.user_id === flt.user));
    return { scheds, as };
  };

  async function draw() {
    if (!cache.has(mkey())) el.innerHTML = spinner();
    const d0 = await load();
    if (alive && !alive()) return;
    const { scheds, as } = visible(d0);
    const used = new Set(as.map((a) => a.role_name || "Sem função"));
    let roles = [...new Set([...roleOrder.keys(), ...used])].filter((r) => used.has(r) || !ui.onlyFilled && roleOrder.has(r));
    if (ui.onlyFilled) roles = roles.filter((r) => used.has(r));
    roles = roles.filter((r) => !/^(vocal (masculino|feminino)|dm)$/i.test(r));   // funções antigas: o vocal agora é Vocal 1 a 5
    roles.sort((a, b) => (roleOrder.get(a) ?? 999) - (roleOrder.get(b) ?? 999) || a.localeCompare(b));
    const people_ = new Map();
    for (const a of as) { if (!people_.has(a.user_id)) people_.set(a.user_id, new Set()); people_.get(a.user_id).add(a.schedule_id); }
    const today = ymd(new Date());
    const cw = ui.compact ? 58 : 84, rw = ui.compact ? 70 : 96, rh = ui.compact ? 58 : 84;
    const dot = (s, a) => s.ask_confirmation === false ? "" : `<i class="pdot ${a.seen_at ? "ok" : "wait"}"></i>`;
    const cell = (r, s) => {
      const list = as.filter((a) => a.schedule_id === s.id && (a.role_name || "Sem função") === r);
      if (!list.length) return `<button class="pcell empty" data-cell="${s.id}|${attr(r)}" aria-label="Vaga livre">${canManageTeam(s.team_id) ? icon("plus") : ""}</button>`;
      const sz = list.length > 1 ? (ui.compact ? 26 : 32) : (ui.compact ? 36 : 44);
      return `<button class="pcell" data-cell="${s.id}|${attr(r)}">${list.map((a) => `<span class="pav">${avatar(ppl.get(a.user_id), sz, false)}${dot(s, a)}</span>`).join("")}</button>`;
    };
    // direção musical: não é uma função da escala, é a seleção de DM 1 e DM 2 de cada culto
    const hasDm = scheds.some((s) => s.dm1_user || s.dm2_user);
    const dmCell = (s) => { const ds = [[s.dm1_user, "DM1"], [s.dm2_user, "DM2"]].filter((x) => x[0]); return ds.length ? `<div class="pcell">${ds.map(([u, l]) => `<span class="pav">${avatar(ppl.get(u), ds.length > 1 ? (ui.compact ? 26 : 32) : (ui.compact ? 36 : 44), false)}<b class="dmtag">${l}</b></span>`).join("")}</div>` : `<div class="pcell empty"></div>`; };
    const dmRow = hasDm ? `<div class="ph role">${icon("mic")}<span>DM</span></div>${scheds.map(dmCell).join("")}` : "";
    const grid = scheds.length ? `<div class="pgrid-wrap"><div class="pgrid" style="grid-template-columns:${rw}px repeat(${scheds.length},${cw}px);grid-auto-rows:${rh}px">
        <div class="ph corner">${icon("calendar")}</div>
        ${scheds.map((s) => `<button class="ph day${ymd(s.starts_at) === today ? " today" : ""}" data-open="${s.id}"><b>${fDay(s.starts_at)}</b><span>${esc(fDow(s.starts_at).replace(/\.$/, ""))}</span><small>${fTime(s.starts_at)}</small></button>`).join("")}
        ${roles.map((r) => `<div class="ph role">${icon(roleIcon(r))}<span>${esc(r)}</span></div>${scheds.map((s) => cell(r, s)).join("")}`).join("")}
        ${dmRow}</div></div>`
      : `<div class="card">${empty("bars", "Nenhuma escala neste período", "Troque o mês ou ajuste os filtros para ver as escalas publicadas.")}</div>`;
    const filtered = flt.h0 > 0 || flt.h1 < 24 || flt.user !== "all" || flt.dows.some((x) => !x);
    el.innerHTML = `<div class="pagehead"><a class="back" href="javascript:history.back()">${icon("chevronLeft")}</a><div class="grow"><h1 style="font-size:22px">Panorama de escalas</h1>
        ${state.space ? `<span class="small muted">${esc(state.space.name)}</span>` : ""}</div><button class="iconbtn${filtered ? " on" : ""}" id="pfilter" aria-label="Filtros">${icon("filter")}</button></div>
      <div class="calhead"><button class="iconbtn" data-m="-1" aria-label="Mês anterior">${icon("chevronLeft")}</button><b>${fMonthYear(flt.month)}</b><button class="iconbtn" data-m="1" aria-label="Próximo mês">${icon("chevronRight")}</button></div>
      <div class="chips pchips"><button class="chip" id="ppeople">${icon("users")} ${people_.size}</button>
        <button class="chip" id="pview">${icon(ui.compact ? "list" : "calendar")} ${ui.compact ? "Compacta" : "Extensa"}</button>
        <button class="chip" id="proles">${icon("eye")} ${ui.onlyFilled ? "Só preenchidas" : "Todas funções"}</button></div>
      <p class="tiny muted" style="margin:6px 0 10px">${icon("hand")} Toque em uma célula para ver as opções</p>${grid}`;
  }

  const filterPage = () => {
    const f = { ...flt, dows: [...flt.dows] };
    const members = [...new Set([...cache.values()].flatMap((d) => d.as.map((a) => a.user_id)))].sort((a, b) => personName(ppl, a).localeCompare(personName(ppl, b)));
    const allUsers = [...(state.space ? [] : [])];
    const opts = (members.length ? members : (state.space ? [] : [...ppl.keys()])).map((u) => `<option value="${u}" ${f.user === u ? "selected" : ""}>${esc(personName(ppl, u))}</option>`).join("");
    const paint = () => {
      el.innerHTML = `<div class="pagehead"><button class="back" id="fback" aria-label="Voltar">${icon("chevronLeft")}</button><h1 style="font-size:22px">Filtros</h1></div>
        <div class="calhead"><button class="iconbtn" data-fm="-1">${icon("chevronLeft")}</button><b class="accent">${fMonthYear(f.month)}</b><button class="iconbtn" data-fm="1">${icon("chevronRight")}</button></div>
        <div class="card"><div class="rng"><input type="range" id="h0" min="0" max="24" step="1" value="${f.h0}"><input type="range" id="h1" min="0" max="24" step="1" value="${f.h1}"></div>
          <p class="small muted" style="text-align:center;margin:8px 0 0" id="hlab">${f.h0}h / ${f.h1}h</p></div>
        <div class="sec"><h2>Membros</h2></div>
        <fieldset class="of"><select id="fuser"><option value="all">Todos</option>${opts}</select></fieldset>
        <div class="list"><label class="switchrow"><span class="grow">Dias da semana</span><span class="switch"><input type="checkbox" id="alld" ${f.dows.every(Boolean) ? "checked" : ""}><i></i></span></label>
          ${DOWS.map((n, i) => `<label class="switchrow"><span class="grow">${n}</span><span class="switch"><input type="checkbox" data-dow="${i}" ${f.dows[i] ? "checked" : ""}><i></i></span></label>`).join("")}</div>
        <button class="fabsave" id="fapply">${icon("check")} Aplicar</button>`;
      const lab = () => (el.querySelector("#hlab").textContent = `${f.h0}h / ${f.h1}h`);
      el.querySelector("#h0").oninput = (e) => { f.h0 = Math.min(Number(e.target.value), f.h1 - 1 < 0 ? 0 : f.h1); if (f.h0 > f.h1) f.h0 = f.h1; e.target.value = f.h0; lab(); };
      el.querySelector("#h1").oninput = (e) => { f.h1 = Math.max(Number(e.target.value), f.h0); e.target.value = f.h1; lab(); };
      el.querySelector("#fuser").onchange = (e) => (f.user = e.target.value);
      el.querySelector("#alld").onchange = (e) => { f.dows = f.dows.map(() => e.target.checked); paint(); };
      el.querySelectorAll("[data-dow]").forEach((c) => (c.onchange = () => { f.dows[Number(c.dataset.dow)] = c.checked; paint(); }));
      el.querySelectorAll("[data-fm]").forEach((b) => (b.onclick = () => { f.month = new Date(f.month.getFullYear(), f.month.getMonth() + Number(b.dataset.fm), 1, 12); paint(); }));
      el.querySelector("#fback").onclick = () => draw();
      el.querySelector("#fapply").onclick = () => { Object.assign(flt, f); draw(); };
    };
    void allUsers; paint();
  };

  el.addEventListener("click", async (e) => {
    const t = e.target;
    const m = t.closest("[data-m]"); if (m) { flt.month = new Date(flt.month.getFullYear(), flt.month.getMonth() + Number(m.dataset.m), 1, 12); draw(); return; }
    if (t.closest("#pfilter")) return filterPage();
    if (t.closest("#pview")) { ui.compact = !ui.compact; return draw(); }
    if (t.closest("#proles")) { ui.onlyFilled = !ui.onlyFilled; return draw(); }
    const o = t.closest("[data-open]"); if (o) return go(`/escala/${o.dataset.open}`);
    if (t.closest("#ppeople")) {
      const { as } = visible(cache.get(mkey()) || { scheds: [], as: [] });
      const by = new Map();
      for (const a of as) { if (!by.has(a.user_id)) by.set(a.user_id, new Set()); by.get(a.user_id).add(a.schedule_id); }
      // quem é do time e não tem nenhuma escala no mês também entra na lista (em destaque)
      const tids = teamIds || (state.orgTeams || []).map((x) => x.id);
      const mq = tids.length ? await sb.from("team_members").select("user_id").in("team_id", tids) : { data: [] };
      for (const m of mq.error ? [] : mq.data || []) if (ppl.has(m.user_id) && !by.has(m.user_id)) by.set(m.user_id, new Set());
      const list = [...by.entries()].map(([u, set]) => ({ u, n: set.size })).sort((a, b) => (a.n === 0) - (b.n === 0) || (a.n === 0 ? 0 : b.n - a.n) || personName(ppl, a.u).localeCompare(personName(ppl, b.u)));
      const max = Math.max(1, ...list.map((x) => x.n)), zeros = list.filter((x) => x.n === 0).length;
      const row = (x) => `<div class="pnrow${x.n === 0 ? " zero" : ""}" data-n="${attr(personName(ppl, x.u).toLowerCase())}"><div class="row1">${avatar(ppl.get(x.u), 40, false)}<div class="who"><b class="ellipsis">${esc(personName(ppl, x.u))}</b>
        <small>${x.n === 0 ? "Sem nenhuma escala no mês" : `${x.n} ${x.n === 1 ? "escala" : "escalas"} no mês`}</small></div><span class="n">${x.n}</span></div>${x.n ? `<div class="bar" style="margin-top:8px"><i style="width:${Math.round((x.n / max) * 100)}%"></i></div>` : ""}</div>`;
      const sh = sheet(`<h3>Quem serviu em ${esc(fMonthYear(flt.month))}</h3>${zeros ? `<p class="small" style="margin-top:-6px"><span class="tag warn">${zeros} sem escala</span></p>` : ""}
        ${list.length > 7 ? `<input class="psearch mb" id="pnq" type="search" placeholder="Buscar pelo nome" autocomplete="off">` : ""}<div class="pano" id="pnl">${list.map(row).join("") || `<p class="muted small">Ninguém escalado neste período.</p>`}</div>`);
      sh.el.querySelector("#pnq")?.addEventListener("input", (e2) => { const q2 = e2.target.value.trim().toLowerCase(); sh.el.querySelectorAll("#pnl [data-n]").forEach((r) => { r.hidden = !!q2 && !r.dataset.n.includes(q2); }); });
      return;
    }
    const c = t.closest("[data-cell]");
    if (c) {
      const [sid, role] = c.dataset.cell.split("|");
      const d = visible(cache.get(mkey())), s = d.scheds.find((x) => x.id === sid);
      const list = d.as.filter((a) => a.schedule_id === sid && (a.role_name || "Sem função") === role);
      const sh = sheet(`<h3>${esc(role)}</h3><p class="small muted" style="margin-top:-6px">${esc(s.title)} · ${esc(cap(fDateLong(s.starts_at)))} às ${fTime(s.starts_at)}</p>
        <div class="list">${list.map((a) => `<div class="li">${avatar(ppl.get(a.user_id), 40, false)}<span class="grow"><span class="t">${esc(personName(ppl, a.user_id))}</span>
          <span class="s">${s.ask_confirmation === false ? "" : a.seen_at ? "Viu a escala" : "Ainda não viu"}</span></span></div>`).join("") || `<div class="li muted small">Vaga livre.</div>`}</div>
        <a class="btn primary block mt" href="#/escala/${sid}" data-close>${icon("calendar")} Abrir escala</a>
        ${!list.length && canManageTeam(s.team_id) ? `<a class="btn ghost block mt-s" href="#/escala/${sid}/editar" data-close>${icon("edit")} Escalar alguém</a>` : ""}`);
      sh.el.querySelectorAll("[data-close]").forEach((x) => x.addEventListener("click", () => sh.close()));
    }
  });
  await draw();
}

// tempo que cada integrante do time usou o player (só o líder/administrador vê): desta escala ou da equipe nos últimos 30 dias
const fTimeSpent = (sec) => { sec = Math.round(sec || 0); if (sec < 60) return sec ? `${sec} s` : "0"; const m = Math.round(sec / 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} min`; };
async function listeningSheet(s, songs, scaled = []) {
  const sh = sheet(`<h3>Quem estudou</h3><div class="seg" id="lsseg" style="margin:4px 0 6px"><button type="button" data-m="esc" class="on">Esta escala</button><button type="button" data-m="eq">Equipe · 30 dias</button></div><div id="lsbody"><p class="muted small">Carregando…</p></div>`);
  const [members, map] = await Promise.all([must(sb.from("team_members").select("user_id").eq("team_id", s.team_id)), people()]);
  const draw = async (mode) => {
    const body = sh.el.querySelector("#lsbody"); body.innerHTML = `<p class="muted small">Carregando…</p>`;
    const r = await sb.rpc("team_listening", mode === "esc" ? { p_team: s.team_id, p_schedule: s.id } : { p_team: s.team_id, p_since: new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10) });
    if (r.error) { body.innerHTML = `<p class="warn small">${esc(errMsg(r.error))}</p>`; return; }
    const tot = new Map(), n = new Map();
    for (const x of r.data || []) { tot.set(x.user_id, (tot.get(x.user_id) || 0) + Number(x.seconds)); n.set(x.user_id, (n.get(x.user_id) || 0) + 1); }
    const who = mode === "esc" ? scaled : members.map((m) => m.user_id);   // na escala: só quem está escalado; na equipe: todos os integrantes
    const rows = who.map((uid) => ({ id: uid, sec: tot.get(uid) || 0, n: n.get(uid) || 0 })).sort((a, b) => b.sec - a.sec);
    const max = Math.max(1, ...rows.map((x) => x.sec)), nSongs = new Set(songs.map((x) => x.song_id).filter(Boolean)).size;
    body.innerHTML = `<p class="small muted" style="margin:4px 0 10px">${mode === "esc" ? "Tempo ouvindo as músicas desta escala, desde que ela foi criada." : "Tempo no player, somando todas as músicas."} Conta só o tempo em que a música realmente tocou.</p>
      <div class="list">${rows.map((x) => `<div class="li" style="flex-wrap:wrap"><span class="grow" style="min-width:0"><span class="t ellipsis">${esc(personName(map, x.id))}</span><span class="s">${x.sec ? `${mode === "esc" ? `${x.n} de ${nSongs} ${nSongs === 1 ? "música" : "músicas"}` : `${x.n} ${x.n === 1 ? "música" : "músicas"}`}` : "Ainda não ouviu"}</span></span><b>${fTimeSpent(x.sec)}</b><span style="flex-basis:100%;height:4px;border-radius:2px;background:var(--glass-2);overflow:hidden"><i style="display:block;height:100%;width:${Math.round((x.sec / max) * 100)}%;background:var(--accent)"></i></span></div>`).join("") || `<div class="li muted small">${mode === "esc" ? "Ninguém foi escalado ainda." : "Nenhum integrante no time."}</div>`}</div>`;
  };
  on(sh.el, "click", "[data-m]", (e, b) => { sh.el.querySelectorAll("[data-m]").forEach((x) => x.classList.toggle("on", x === b)); draw(b.dataset.m); });
  draw("esc");
}
