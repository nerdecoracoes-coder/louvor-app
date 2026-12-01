// "Ver como": o desenvolvedor escolhe o ponto de vista com que enxerga o app (visitante, servo, líder, administrador) e uma faixa avisa que a simulação está ligada.
import { state, esc, icon, sheet, canVerComo, isDemoAdmin, getVerComo, setVerComo, verComoLabel, go } from "../core.js";

const reload = () => { go("/"); document.dispatchEvent(new Event("session-reload")); };

export function openVerComo() {
  if (!canVerComo()) return;
  const cur = getVerComo(), same = (a, b) => (a?.tipo || "") === (b?.tipo || "") && (a?.team || "") === (b?.team || "");
  const opts = [isDemoAdmin() ? [{ tipo: "admin" }, "Administrador", "Vê tudo, com todos os recursos"] : [null, "Eu mesmo (desenvolvedor)", "Vê tudo, com todos os recursos"],
    [{ tipo: "visitante" }, "Membro (SOMOS Um)", "Visão geral da igreja, sem nenhum time"],
    [{ tipo: "servo", team: "all" }, "Servo de todos os ministérios", "Igreja toda + qualquer time, como participante"],
    [{ tipo: "lider", team: "all" }, "Líder de todos os ministérios", "Igreja toda + qualquer time, com funções de líder"],
    [{ tipo: "pastor" }, "Pastor (SOMOS Chamados)", "Igreja toda, cuidado com pessoas, sem administrar"],
    [{ tipo: "admin" }, "Administrador da igreja", "Sem ser desenvolvedor"],
    ...(isDemoAdmin() ? [] : state.orgTeams || []).flatMap((t) => [[{ tipo: "lider", team: t.id }, `Líder · ${t.name}`, "Como quem lidera este time"], [{ tipo: "servo", team: t.id }, `Servo · ${t.name}`, "Como quem só participa deste time"]])];
  const s = sheet(`<h3>Ver o app como…</h3><p class="small muted" style="margin-top:-6px">Muda o que a tela mostra. Os dados continuam sendo lidos com o seu acesso normal.</p>
    <div class="list">${opts.map(([v, t, d], i) => `<button class="li" data-vc="${i}"><span class="grow"><span class="t">${esc(t)}</span><span class="s">${esc(d)}</span></span>${same(v, cur) ? icon("check", "chev") : ""}</button>`).join("")}</div>`);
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
