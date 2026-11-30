// Interruptor da igreja de demonstração (só desenvolvedor): liga/desliga o login "admin" da demonstração e troca a senha dele.
import { sb, realDeveloper, esc, icon, toast, errMsg, busy, empty, spinner } from "../core.js";

export function register(route) { route("/demonstracao", demoView); }

async function demoView(_, el, alive) {
  const head = `<div class="pagehead"><a class="back" href="#/perfil">${icon("chevronLeft")}</a><h1>Demonstração</h1></div>`;
  if (!realDeveloper()) { el.innerHTML = head + empty("lock", "Somente o desenvolvedor controla a demonstração."); return; }
  el.innerHTML = head + spinner();
  async function load() {
    const r = await sb.rpc("demo_status");
    if (!alive()) return;
    if (r.error) { el.innerHTML = head + `<p class="muted">${esc(errMsg(r.error))}</p>`; return; }
    const s = r.data;
    if (!s.existe) { el.innerHTML = head + empty("eye", "A igreja de demonstração ainda não foi montada.", `<span class="small muted">Rode "Montar igreja de demonstração" em Actions, no GitHub.</span>`); return; }
    el.innerHTML = `${head}
      <div class="card"><div class="row between"><span class="grow"><b>${s.ativo ? "Demonstração ligada" : "Demonstração desligada"}</b><br><span class="muted small">${s.ativo ? "Quem tiver o usuário e a senha consegue entrar." : "Ninguém consegue entrar com o acesso de demonstração."}</span></span>
        <button class="btn ${s.ativo ? "ghost" : "primary"}" id="dtoggle">${s.ativo ? "Desligar" : "Ligar"}</button></div></div>
      <div class="sec"><h2>Senha</h2></div>
      <form class="card" id="dpw"><p class="small muted" style="margin-top:0">Usuário de entrada: <b>admin</b>. Escolha uma nova senha (mínimo de 6 caracteres). Quem estiver com a antiga não consegue mais entrar de novo.</p>
        <label class="field"><span>Nova senha</span><input name="pw" type="text" minlength="6" autocomplete="off" autocapitalize="none" spellcheck="false" required></label>
        <button class="btn primary block">Trocar senha</button></form>
      <p class="small muted mt">Desligar também encerra as sessões abertas (quem já entrou pode levar até 1 hora para ser desconectado por completo). Para voltar a demonstração ao estado inicial, rode "Montar igreja de demonstração" em Actions.</p>`;
    el.querySelector("#dtoggle").onclick = async (e) => {
      busy(e.currentTarget);
      const x = await sb.rpc("demo_set", { p_ativo: !s.ativo });
      if (x.error) { busy(e.currentTarget, false); return toast(errMsg(x.error), "err"); }
      toast(s.ativo ? "Demonstração desligada" : "Demonstração ligada"); load();
    };
    el.querySelector("#dpw").onsubmit = async (e) => {
      e.preventDefault(); const b = e.target.querySelector("button"); busy(b);
      const x = await sb.rpc("demo_set", { p_senha: e.target.pw.value });
      busy(b, false);
      if (x.error) return toast(/senha_curta/.test(x.error.message || "") ? "A senha precisa ter pelo menos 6 caracteres." : errMsg(x.error), "err");
      e.target.reset(); toast("Senha trocada");
    };
  }
  await load();
}
