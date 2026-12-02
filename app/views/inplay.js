// In Play (família Somos): código do time de louvor para vincular quem usa o In Play.
// Só aparece para líder/administrador, em time de louvor, e se a igreja tem o In Play ativo (o servidor confere tudo).
import { sb, esc, icon, toast, errMsg, confirmDialog, busy } from "../core.js";
const dia = (d) => new Date(d).toLocaleDateString("pt-BR");

export async function teamCard(team, el) {
  if (team.team_type !== "louvor") return;
  const prod = await sb.from("org_products").select("status,valid_until").eq("org_id", team.org_id).eq("product", "inplay").maybeSingle();
  if (!prod.data || !["active", "trial"].includes(prod.data.status)) return;
  const first = await sb.rpc("inplay_team_code", { p_team: team.id });
  if (first.error) return;   // sem permissão ou produto vencido: não mostra nada
  let code = first.data;
  const box = document.createElement("div"); box.className = "card mt inplaycard"; el.appendChild(box);
  const msg = () => `Para ver as escalas do ${team.name} no In Play, entre no app e use o código ${code} em ☰ → Vincular a um time`;
  async function draw() {
    const l = await sb.rpc("inplay_team_links", { p_team: team.id });
    const rows = l.data || [];
    box.innerHTML = `<h3 style="font-size:16px">In Play</h3><p class="small muted">Quem usa o In Play digita este código e passa a ver as escalas e as músicas do time. Quem já está vinculado continua se você redefinir.</p>
      <div class="ipcode" aria-label="Código In Play">${esc(code)}</div>
      <div class="row gap wrap"><button class="btn ghost sm" id="ipcp">${icon("copy")} Copiar</button>
        <a class="btn primary sm" id="ipwa" href="https://wa.me/?text=${encodeURIComponent(msg())}" target="_blank" rel="noopener">${icon("whatsapp")} Compartilhar</a>
        <button class="btn ghost sm" id="iprot">${icon("refresh")} Redefinir código</button></div>
      <h4 style="font-size:14px;margin:18px 0 6px">Vinculados ao In Play</h4>
      ${rows.length ? `<div class="list">${rows.map((r) => `<div class="li"><span class="grow"><span class="t">${esc(r.display_name || r.email)}</span><span class="s">desde ${esc(dia(r.linked_at))}</span></span><button class="btn ghost sm" data-rm="${r.user_id}" aria-label="Remover ${esc(r.display_name || "")}">Remover</button></div>`).join("")}</div>` : `<p class="small muted">Ninguém vinculado ainda.</p>`}`;
    box.querySelector("#ipcp").onclick = async () => { try { await navigator.clipboard.writeText(code); toast("Código copiado"); } catch { toast("Não foi possível copiar", "err"); } };
    box.querySelector("#iprot").onclick = async (e) => {
      if (!(await confirmDialog("O código atual deixa de funcionar. Quem já está vinculado continua.", "Redefinir"))) return;
      busy(e.currentTarget); const r = await sb.rpc("inplay_rotate_code", { p_team: team.id });
      if (r.error) return toast(errMsg(r.error), "err");
      code = r.data; toast("Código redefinido"); draw();
    };
    box.querySelectorAll("[data-rm]").forEach((b) => b.onclick = async () => {
      if (!(await confirmDialog("Remover esta pessoa do In Play? Ela perde o acesso às escalas e músicas do time.", "Remover", true))) return;
      const r = await sb.rpc("inplay_revoke", { p_team: team.id, p_user: b.dataset.rm });
      if (r.error) return toast(errMsg(r.error), "err"); toast("Pessoa removida"); draw();
    });
  }
  await draw();
}
