// "Ver como": o desenvolvedor escolhe o ponto de vista com que enxerga o app (visitante, servo, líder, administrador) e uma faixa avisa que a simulação está ligada.
import { state, esc, icon, sheet, realDeveloper, getVerComo, setVerComo, verComoLabel, go, selectOrg } from "../core.js";

const reload = () => { go("/"); document.dispatchEvent(new Event("session-reload")); };

export function openVerComo() {
  if (!realDeveloper()) return;
  const cur = getVerComo(), same = (a, b) => (a?.tipo || "") === (b?.tipo || "") && (a?.team || "") === (b?.team || "");
  const opts = [[null, "Eu mesmo (desenvolvedor)", "Vê tudo, com todos os recursos"],
    [{ tipo: "visitante" }, "Membro sem ministério", "SOMOS Um, sem nenhum time"],
    [{ tipo: "admin" }, "Administrador da igreja", "Sem ser desenvolvedor"],
    ...(state.orgTeams || []).flatMap((t) => [[{ tipo: "lider", team: t.id }, `Líder · ${t.name}`, "Como quem lidera este time"], [{ tipo: "servo", team: t.id }, `Servo · ${t.name}`, "Como quem só participa deste time"]])];
  const demo = state.orgs.find((o) => /\(Demonstração\)/.test(o.organizations?.name || ""));
  const inDemo = !!demo && state.org?.id === demo.org_id;
  const s = sheet(`<h3>Ver o app como…</h3>
    ${demo && !inDemo ? `<button class="btn primary block mb" data-demo>${icon("eye")} Abrir a igreja de demonstração</button>` : demo ? `<p class="small muted">Você está na igreja de demonstração.</p>` : ""}<p class="small muted" style="margin-top:-6px">Muda o que a tela mostra. Os dados continuam sendo lidos com o seu acesso de desenvolvedor.</p>
    <div class="list">${opts.map(([v, t, d], i) => `<button class="li" data-vc="${i}"><span class="grow"><span class="t">${esc(t)}</span><span class="s">${esc(d)}</span></span>${same(v, cur) ? icon("check", "chev") : ""}</button>`).join("")}</div>`);
  s.el.addEventListener("click", (e) => {
    if (e.target.closest("[data-demo]")) { s.close(); selectOrg(demo.org_id).then(() => { go("/"); document.dispatchEvent(new Event("session-reload")); }); return; }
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
