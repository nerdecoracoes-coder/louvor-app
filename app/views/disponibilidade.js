// Disponibilidade do time: visão do LÍDER. O líder não marca indisponibilidade própria aqui; ele vê quem do time não poderá servir.
// Dois modos: lista do mês (pessoa e quantas indisponibilidades; toque para ver as datas) e calendário (dias marcados em vermelho com o
// número de pessoas; toque no dia para ver quem). O servo comum continua na tela "Bloqueio de datas" (#/bloqueios).
import { sb, state, must, esc, attr, icon, avatar, people, personName, canManageTeam, errMsg, empty, spinner, ymd, fMonthYear, go } from "../core.js";
import { monthBounds, expandDays, byPerson, byDay, plural, periodo } from "../lib/disponibilidade.js";

const MODE_KEY = "somos.disp.modo";
const dow = (s) => new Intl.DateTimeFormat("pt-BR", { weekday: "short", timeZone: "UTC" }).format(new Date(`${s}T12:00:00Z`)).replace(".", "");
const dm = (s) => s.split("-").reverse().slice(0, 2).join("/");
const cap1 = (s) => s.charAt(0).toUpperCase() + s.slice(1);

export function register(route) {
  route("/disponibilidade", availabilityView);
}

async function availabilityView(_, el, alive) {
  const t = state.space;
  if (t && !canManageTeam(t.id)) return go("/bloqueios");   // servo comum: marca as próprias datas
  if (!t) { el.innerHTML = `<div class="pagehead"><a class="back" href="#/">${icon("chevronLeft")}</a><h1>Disponibilidade</h1></div>${empty("Abra um time para ver a disponibilidade das pessoas dele.")}`; return; }

  let month = new Date(ymd(new Date()) + "T12:00:00"); month.setDate(1);
  let mode = "lista"; try { mode = localStorage.getItem(MODE_KEY) === "cal" ? "cal" : "lista"; } catch { /* sem armazenamento */ }
  let person = null, day = null;

  el.innerHTML = `<div class="pagehead"><a class="back" href="#/">${icon("chevronLeft")}</a><h1>Disponibilidade</h1></div>${spinner()}`;
  let members, ppl;
  try {
    ppl = await people();
    members = new Set((await must(sb.from("team_members").select("user_id").eq("team_id", t.id))).map((m) => m.user_id));
  } catch (e) { if (alive()) el.innerHTML = `<div class="pagehead"><a class="back" href="#/">${icon("chevronLeft")}</a><h1>Disponibilidade</h1></div><p class="muted">${esc(errMsg(e))}</p>`; return; }
  if (!alive()) return;

  const name = (id) => personName(ppl, id);
  const row = (x, withName) => `<div class="li stack">${withName ? `<span class="row gap">${avatar(ppl.get(x.user_id), 36, false)}<span class="t">${esc(name(x.user_id))}</span></span>` : ""}
    <span class="s">${withName ? "" : `<b>${cap1(dow(x.date))}, ${dm(x.date)}</b> · `}${esc(periodo(x))}${x.note ? ` · ${esc(x.note)}` : ""}</span></div>`;

  async function draw() {
    const { first, last } = monthBounds(ymd(month));
    let rows;
    try { rows = await must(sb.from("unavailability").select("id,user_id,team_id,start_date,end_date,all_day,start_time,end_time,note").eq("org_id", state.org.id).or(`team_id.eq.${t.id},team_id.is.null`).lte("start_date", last).gte("end_date", first)); }
    catch (e) { el.querySelector("#dbody").innerHTML = `<p class="muted">${esc(errMsg(e))}</p>`; return; }
    if (!alive()) return;
    const days = expandDays(rows, first, last, members);
    const people_ = byPerson(days, name), perDay = byDay(days, name);
    const title = fMonthYear(month);
    const head = `<div class="calhead"><button class="iconbtn" data-dmes="-1" aria-label="Mês anterior">${icon("chevronLeft")}</button><b>${title}</b><button class="iconbtn" data-dmes="1" aria-label="Próximo mês">${icon("chevronRight")}</button></div>`;
    const tabs = `<div class="chips mb" role="tablist" aria-label="Modo de visualização"><button class="chip${mode === "lista" ? " on" : ""}" role="tab" aria-selected="${mode === "lista"}" data-dmodo="lista">Lista</button><button class="chip${mode === "cal" ? " on" : ""}" role="tab" aria-selected="${mode === "cal"}" data-dmodo="cal">Calendário</button></div>`;
    let body;
    if (mode === "lista" && person) {
      const p = people_.find((x) => x.user_id === person);
      body = `<button class="btn ghost sm mb" data-dvoltar>${icon("chevronLeft")} Voltar à lista</button>
        <div class="row gap mb">${avatar(ppl.get(person), 44, false)}<span class="grow"><b>${esc(name(person))}</b><br><span class="muted small">${p ? plural(p.count) : "Nenhuma indisponibilidade"} em ${esc(title.toLowerCase())}</span></span></div>
        <div class="list">${p ? p.days.map((x) => row(x, false)).join("") : `<div class="li muted">Nenhuma indisponibilidade neste mês.</div>`}</div>`;
    } else if (mode === "lista") {
      body = people_.length
        ? `<p class="muted small mb">${people_.length === 1 ? "1 pessoa" : `${people_.length} pessoas`} com indisponibilidade neste mês. Toque no nome para ver as datas.</p>
           <div class="list">${people_.map((p) => `<button class="li" data-dpessoa="${attr(p.user_id)}">${avatar(ppl.get(p.user_id), 40, false)}<span class="grow"><span class="t">${esc(name(p.user_id))}</span><span class="s danger-t">${plural(p.count)}</span></span>${icon("chevronRight", "chev")}</button>`).join("")}</div>`
        : empty(`Ninguém do time marcou indisponibilidade em ${title.toLowerCase()}.`);
    } else {
      const startDow = new Date(`${first}T12:00:00Z`).getUTCDay(), n = Number(last.slice(8));
      const today = ymd(new Date());
      const cells = Array.from({ length: startDow }, () => `<div class="d out"></div>`);
      for (let d = 1; d <= n; d++) {
        const key = `${first.slice(0, 8)}${String(d).padStart(2, "0")}`, c = (perDay.get(key) || []).length;
        cells.push(c
          ? `<button class="d un${key === today ? " today" : ""}${key === day ? " sel" : ""}" data-ddia="${key}" aria-label="${d}: ${plural(c)}">${d}<span class="cnt">${c}</span></button>`
          : `<div class="d${key === today ? " today" : ""}">${d}</div>`);
      }
      const list = day ? perDay.get(day) || [] : null;
      body = `<div class="cal">${["D", "S", "T", "Q", "Q", "S", "S"].map((x) => `<div class="dow">${x}</div>`).join("")}${cells.join("")}</div>
        <div class="row gap-s mt small muted"><span class="badge-un">N</span> número de pessoas indisponíveis no dia</div>
        ${day ? `<div class="sec"><h2>${cap1(dow(day))}, ${dm(day)}</h2></div><div class="list">${list.length ? list.map((x) => row(x, true)).join("") : `<div class="li muted">Ninguém indisponível neste dia.</div>`}</div>`
              : `<p class="muted small mt">${days.length ? "Toque em um dia marcado para ver quem está indisponível." : `Ninguém do time marcou indisponibilidade em ${esc(title.toLowerCase())}.`}</p>`}`;
    }
    el.querySelector("#dbody").innerHTML = `${head}${tabs}${body}`;
  }

  el.innerHTML = `<div class="pagehead"><a class="back" href="#/">${icon("chevronLeft")}</a><h1>Disponibilidade</h1></div>
    <p class="muted small mb">${esc(t.name)}: dias em que as pessoas do time marcaram que não poderão servir.</p><div id="dbody"></div>`;
  el.addEventListener("click", (e) => {
    const m = e.target.closest("[data-dmes]"); if (m) { month.setMonth(month.getMonth() + Number(m.dataset.dmes)); person = null; day = null; return draw(); }
    const md = e.target.closest("[data-dmodo]"); if (md) { mode = md.dataset.dmodo; person = null; day = null; try { localStorage.setItem(MODE_KEY, mode); } catch { /* sem armazenamento */ } return draw(); }
    const p = e.target.closest("[data-dpessoa]"); if (p) { person = p.dataset.dpessoa; return draw(); }
    if (e.target.closest("[data-dvoltar]")) { person = null; return draw(); }
    const d = e.target.closest("[data-ddia]"); if (d) { day = d.dataset.ddia; return draw(); }
  });
  await draw();
}
