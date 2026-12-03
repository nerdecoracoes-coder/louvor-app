// Produtos da igreja (família Somos): o administrador vê o que está contratado; só o desenvolvedor liga e desliga.
import { sb, state, esc, icon, toast, errMsg, isDeveloper, realDeveloper, busy } from "../core.js";

const PRODUCTS = [
  { key: "inplay", name: "In Play", desc: "Multitracks ao vivo no palco" },
  { key: "insound", name: "insound by Somos", desc: "Controle da mesa de som digital" },
];
const LABEL = { active: "Ativo", trial: "Em teste", canceled: "Cancelado" };

export async function adminCard(el) {
  if (!el || !state.org) return;
  const org = state.org.id;
  const r = await sb.from("org_products").select("product,status,valid_until").eq("org_id", org);
  if (r.error) return;
  const by = new Map((r.data || []).map((p) => [p.product, p]));
  const dev = realDeveloper();
  el.innerHTML = `<div class="card mt" id="prodcard"><h3 style="font-size:16px">Produtos da igreja</h3>
    <p class="small muted">O Somos faz parte da família de aplicativos da sua igreja. Cada produto extra se conecta ao Somos.</p>
    <div class="list">${PRODUCTS.map((p) => { const x = by.get(p.key); const on = x && ["active", "trial"].includes(x.status);
      return `<div class="li"><span class="grow"><span class="t">${esc(p.name)}</span><span class="s">${esc(p.desc)}</span></span>
        <span class="tag ${on ? "ok" : "gray"}">${x ? LABEL[x.status] : "Não contratado"}</span>
        ${dev ? `<button class="btn ghost sm" data-prod="${p.key}" data-to="${on ? "canceled" : "active"}">${on ? "Cancelar" : "Ativar"}</button>` : ""}</div>`; }).join("")}</div></div>`;
  el.querySelectorAll("[data-prod]").forEach((b) => b.onclick = async () => {
    busy(b);
    const q = await sb.from("org_products").upsert({ org_id: org, product: b.dataset.prod, status: b.dataset.to }, { onConflict: "org_id,product" });
    if (q.error) { busy(b, false); return toast(errMsg(q.error), "err"); }
    toast("Produto atualizado"); adminCard(el);
  });
}
