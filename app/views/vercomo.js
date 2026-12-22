// "Ver como": o desenvolvedor escolhe o ponto de vista com que enxerga o app (visitante, servo, líder, administrador) e uma faixa avisa que a simulação está ligada.
import { state, esc, icon, sheet, canVerComo, isDemoAdmin, getVerComo, setVerComo, verComoLabel, go } from "../core.js";

const reload = () => { go("/"); document.dispatchEvent(new Event("session-reload")); };

export function openVerComo() {
  if (!canVerComo()) return;
  const cur = getVerComo(), same = (a, b) => (a?.tipo || "") === (b?.tipo || "") && (a?.team || "") === (b?.team || "");
  const teams = isDemoAdmin() ? [] : state.orgTeams || [];
  const sub = (tipo, nome) => [[{ tipo, team: "all" }, `${nome} de todos os ministérios`, "Igreja toda + qualquer time"], ...teams.map((t) => [{ tipo, team: t.id }, t.name, ""])];
  // Cada grupo é um botão simples (uma opção) ou uma pasta que abre a lista de ministérios
  const groups = [
    { t: isDemoAdmin() ? "Administrador" : "Eu mesmo (desenvolvedor)", d: "Vê tudo, com todos os recursos", o: [isDemoAdmin() ? { tipo: "admin" } : null] },
    { t: "Membro (SOMOS Um)", d: "Visão geral da igreja, sem nenhum time", o: [{ tipo: "visitante" }] },
    { t: "Servo (SOMOS Chamados)", d: "Participa de um ministério: vê as próprias escalas", sub: sub("servo", "Servo") },
    { t: "Líder de ministério", d: "Cria escalas e cuida do time", sub: sub("lider", "Líder") },
    { t: "Coordenador da agenda", d: "Cria eventos na agenda da igreja", o: [{ tipo: "agenda" }] },
    { t: "Diretor de culto", d: "Indicado nos eventos do tipo Culto", o: [{ tipo: "diretor" }] },
    { t: "Pastor (SOMOS Chamados)", d: "Igreja toda, cuidado com pessoas, sem administrar", o: [{ tipo: "pastor" }] },
    ...(isDemoAdmin() ? [] : [{ t: "Administrador da igreja (SOMOS Admin)", d: "Sem ser desenvolvedor", o: [{ tipo: "admin" }] }]),
  ];
  const flat = []; const idx = (v) => flat.push(v) - 1;
  const row = (v, t, d) => `<button class="li" data-vc="${idx(v)}"><span class="grow"><span class="t">${esc(t)}</span>${d ? `<span class="s">${esc(d)}</span>` : ""}</span>${same(v, cur) ? icon("check", "chev") : ""}</button>`;
  const html = groups.map((g) => g.sub
    ? `<details class="vcg" ${g.sub.some(([v]) => same(v, cur)) ? "open" : ""}><summary class="li"><span class="grow"><span class="t">${esc(g.t)}</span><span class="s">${esc(g.d)}</span></span>${icon("chevronRight", "chev")}</summary><div class="vcsub">${g.sub.map(([v, t, d]) => row(v, t, d)).join("")}</div></details>`
    : row(g.o[0], g.t, g.d)).join("");
  const opts = flat.map((v) => [v]);
  const s = sheet(`<h3>Ver o app como…</h3><p class="small muted" style="margin-top:-6px">Muda o que a tela mostra. Os dados continuam sendo lidos com o seu acesso normal.</p><div class="list">${html}</div>`);
  s.el.addEventListener("click", (e) => {
    const b = e.target.closest("[data-vc]"); if (!b) return;
    setVerComo(opts[Number(b.dataset.vc)][0]); s.close(); reload();
  });
}

// faixa flutuante enquanto a simulação está ligada
export function mountVerComoBar() {
  document.getElementById("vcbar")?.remove();
  if (!state.verComo) return;
  const d = document.createElement("div"); d.id = "vcbar";
  d.innerHTML = `<span class="ellipsis">${icon("eye")} Vendo como: <b>${esc(verComoLabel())}</b></span><button data-vc-do="trocar">Trocar</button><button data-vc-do="sair">Sair</button>`;
  d.addEventListener("click", (e) => { const a = e.target.closest("[data-vc-do]")?.dataset.vcDo; if (a === "trocar") openVerComo(); if (a === "sair") { setVerComo(null); reload(); } });
  document.body.appendChild(d);
}
