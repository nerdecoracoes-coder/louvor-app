// Arte do roteiro do culto: desenha uma imagem vertical (1080 x 1920) com o roteiro por cima de um fundo.
// Fundos: os que vêm no app e os que a igreja enviar. O diretor escolhe a arte padrão da igreja ou personaliza só um culto.
import { sb, state, esc, attr, icon, sheet, toast, errMsg, busy, pickFile, uploadPublic, confirmDialog } from "../core.js";

export const BUILTIN = [["maos-azul", "Mãos em azul"], ["luz-quente", "Luz quente"], ["palco", "Palco"], ["amanhecer", "Amanhecer"], ["ceu-claro", "Céu claro"]];
const DEFAULT_KEY = "b:maos-azul";
const builtinSrc = (n) => new URL(`../img/roteiro/${n}.jpg`, import.meta.url).href;

// artes enviadas pela igreja
export async function loadUploaded() {
  const r = await sb.from("roteiro_artes").select("*").eq("org_id", state.org.id).order("created_at");
  return r.error ? [] : r.data || [];
}
export const srcOf = (key, uploaded) => {
  if (key?.startsWith("b:") && BUILTIN.some(([n]) => n === key.slice(2))) return builtinSrc(key.slice(2));
  if (key?.startsWith("u:")) { const u = uploaded.find((x) => x.id === key.slice(2)); if (u) return u.url; }
  return null;
};
// arte do culto > arte padrão da igreja > primeira do app
export async function currentArt(eventId, uploaded) {
  const [ev, def] = await Promise.all([
    sb.from("church_event_roteiro").select("art").eq("event_id", eventId).maybeSingle(),
    sb.from("church_roteiro_settings").select("default_art").eq("org_id", state.org.id).maybeSingle(),
  ]);
  const own = ev.error ? null : ev.data?.art || null, std = def.error ? null : def.data?.default_art || null;
  const key = [own, std, DEFAULT_KEY].find((k) => k && srcOf(k, uploaded)) || DEFAULT_KEY;
  return { key, own: own && srcOf(own, uploaded) ? own : null, std: std && srcOf(std, uploaded) ? std : null };
}

const loadImg = (src, cors = true) => new Promise((res) => { const i = new Image(); if (cors) i.crossOrigin = "anonymous"; i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
const hm = (t) => (t ? t.slice(0, 5) : "");
const wrapLines = (ctx, text, maxW, maxLines) => {
  const words = text.split(/\s+/), lines = []; let cur = "";
  for (const w of words) { const t = cur ? `${cur} ${w}` : w; if (ctx.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) { lines.length = maxLines; lines[maxLines - 1] = lines[maxLines - 1].replace(/.{0,2}$/, "…"); }
  return lines;
};
const fit = (ctx, text, maxW) => { if (ctx.measureText(text).width <= maxW) return text; let t = text; while (t.length > 1 && ctx.measureText(t + "…").width > maxW) t = t.slice(0, -1); return t + "…"; };

// Desenha a arte. ev: evento; cues: itens já ordenados; src: imagem de fundo
export async function renderArt({ ev, cues, src }) {
  const W = 1080, H = 1920, c = document.createElement("canvas"); c.width = W; c.height = H;
  const ctx = c.getContext("2d");
  try { await document.fonts.load('800 60px Sora'); await document.fonts.load('500 40px Sora'); } catch { /* usa a fonte do sistema */ }
  const F = (w, px) => `${w} ${px}px Sora, system-ui, sans-serif`;
  const accent = state.org?.accent_color || getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#3753D1";
  const bg = await loadImg(src, !src.startsWith(new URL("../", import.meta.url).origin));
  ctx.fillStyle = "#0b1020"; ctx.fillRect(0, 0, W, H);
  let lum = 0.2;
  if (bg) {
    const k = Math.max(W / bg.width, H / bg.height), w = bg.width * k, h = bg.height * k;
    ctx.drawImage(bg, (W - w) / 2, (H - h) / 2, w, h);
    try { const t = document.createElement("canvas"); t.width = t.height = 16; const x = t.getContext("2d"); x.drawImage(bg, 0, 0, 16, 16); const d = x.getImageData(0, 0, 16, 16).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255; lum = s / 256; } catch { /* imagem de outro endereço: segue com valor padrão */ }
  }
  const extra = Math.max(0, lum - 0.3) * 0.9;   // fundos claros ganham mais escurecimento para o texto branco ler bem
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, `rgba(5,10,25,${0.25 + extra})`); g.addColorStop(0.3, `rgba(5,10,25,${0.4 + extra})`); g.addColorStop(1, `rgba(5,10,25,${0.7 + extra * 0.5})`);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

  // marca Somos (canto de cima): "Produzido por" + ícone + nome
  const mark = await loadImg(new URL("../../icon-192.png", import.meta.url).href, false);
  { ctx.font = F(600, 30); const lab = "Produzido por", lw = ctx.measureText(lab).width; ctx.font = F(800, 54); const nw = ctx.measureText("Somos").width;
    const ih = 68, bh = 90, bw = 26 + lw + 18 + ih + 14 + nw + 30, bx = W - 70 - bw, by = 54;
    ctx.save(); ctx.shadowColor = "rgba(0,0,0,.35)"; ctx.shadowBlur = 24; ctx.shadowOffsetY = 6;
    ctx.fillStyle = "rgba(255,255,255,.95)"; ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, bh / 2); ctx.fill(); ctx.restore();
    ctx.fillStyle = "#3b4256"; ctx.font = F(600, 30); ctx.fillText(lab, bx + 26, by + 56);
    const ix = bx + 26 + lw + 18;
    if (mark) { ctx.save(); ctx.beginPath(); ctx.roundRect(ix, by + (bh - ih) / 2, ih, ih, 18); ctx.clip(); ctx.drawImage(mark, ix, by + (bh - ih) / 2, ih, ih); ctx.restore(); }
    ctx.fillStyle = "#0e1424"; ctx.font = F(800, 54); ctx.fillText("Somos", ix + ih + 14, by + 63); }

  // igreja: logotipo (se cadastrado) e nome em destaque
  let y = 215;
  const logo = state.org?.logo_url ? await loadImg(state.org.logo_url) : null;
  let nx = 70;
  if (logo) {
    ctx.save(); ctx.beginPath(); ctx.arc(70 + 70, y + 70, 70, 0, Math.PI * 2); ctx.closePath(); ctx.fillStyle = "#fff"; ctx.fill(); ctx.clip();
    const s = Math.max(140 / logo.width, 140 / logo.height); ctx.drawImage(logo, 70 + 70 - (logo.width * s) / 2, y + 70 - (logo.height * s) / 2, logo.width * s, logo.height * s); ctx.restore();
    nx = 70 + 140 + 28;
  }
  if (state.org?.name) {
    ctx.fillStyle = "#fff"; ctx.textBaseline = "alphabetic"; ctx.font = F(800, 56);
    const nl = wrapLines(ctx, state.org.name, W - 70 - nx, 2), lh = 66, top = y + 70 - ((nl.length - 1) * lh) / 2 + 6;
    nl.forEach((l, i) => ctx.fillText(l, nx, top + i * lh));
    ctx.fillStyle = accent; ctx.beginPath(); ctx.roundRect(nx, top + (nl.length - 1) * lh + 34, 96, 7, 4); ctx.fill();
  }
  y += 140 + 120;

  // nome do culto
  ctx.fillStyle = "#fff"; ctx.textBaseline = "alphabetic"; ctx.font = F(800, 88);
  const lines = wrapLines(ctx, ev.title, 940, 3);
  for (const l of lines) { ctx.fillText(l, 70, y); y += 100; }
  y += 10;

  // data, dia e horário
  const d = new Date(ev.starts_at), dd = String(d.getDate()).padStart(2, "0") + "/" + String(d.getMonth() + 1).padStart(2, "0");
  const wd = new Intl.DateTimeFormat("pt-BR", { weekday: "short" }).format(d).replace(".", ""), hh = d.getHours(), mm = d.getMinutes();
  const tm = mm ? `${hh}h${String(mm).padStart(2, "0")}` : `${hh}h`;
  let x = 70;
  for (const [txt, filled] of [[dd, true], [wd, false], [tm, true]]) {
    ctx.font = F(700, 46); const w = ctx.measureText(txt).width + 70, h = 84;
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 42);
    if (filled) { ctx.fillStyle = accent; ctx.fill(); ctx.fillStyle = "#fff"; } else { ctx.lineWidth = 4; ctx.strokeStyle = accent; ctx.stroke(); ctx.fillStyle = "#fff"; }
    ctx.fillText(txt, x + 35, y + 58); x += w + 22;
  }
  y += 84 + 105;

  // roteiro
  ctx.fillStyle = "#fff"; ctx.font = F(800, 56); ctx.fillText("Roteiro", 70, y); y += 30;
  const bottom = H - 110, n = Math.max(1, cues.length);
  const timeW = (px) => (ctx.font = F(800, px), ctx.measureText("00:00").width + 36);
  const layout = (rowH) => {
    const px = Math.round(rowH * 0.46), tx = 70 + timeW(px);
    return { px, tx, two: cues.map((q) => !!q.responsible) };   // o responsável fica sempre embaixo do nome do momento
  };
  let rowH = Math.max(64, Math.min(104, (bottom - y) / n)), L = layout(rowH);
  for (let k = 0; k < 2; k++) { const units = L.two.reduce((u, t) => u + (t ? 1.5 : 1), 0) + (cues.length ? 0 : 1); rowH = Math.max(64, Math.min(104, (bottom - y) / units)); L = layout(rowH); }
  const total = () => L.two.reduce((u, t) => u + (t ? 1.5 : 1), 0) * rowH;
  for (let k = 0; k < 14 && total() > bottom - y && rowH > 48; k++) { rowH *= 0.94; L = layout(rowH); }   // garante que todos os itens caibam
  const { px, tx } = L;
  ctx.strokeStyle = "rgba(255,255,255,.16)"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(70, y); ctx.lineTo(W - 70, y); ctx.stroke();
  let shown = 0;
  for (const [i, q] of cues.entries()) {
    const two = L.two[i], rh = two ? rowH * 1.5 : rowH;
    if (y + rh > bottom + 4) break;
    const base = y + rh * (two ? 0.4 : 0.5) + px * 0.35;
    ctx.fillStyle = "#fff"; ctx.globalAlpha = 0.75; ctx.font = F(800, px); ctx.fillText(hm(q.at_time) || "–", 70, base); ctx.globalAlpha = 1;
    // duração no fim da linha, alinhada à direita
    let right = W - 70;
    if (q.duration_min) { ctx.font = F(600, Math.round(px * 0.8)); const dt = `${q.duration_min} min`; ctx.globalAlpha = 0.8; ctx.textAlign = "right"; ctx.fillText(dt, right, base); ctx.textAlign = "left"; ctx.globalAlpha = 1; right -= ctx.measureText(dt).width + 28; }
    const room = right - tx;
    ctx.font = F(600, px);
    if (two) {
      ctx.fillText(fit(ctx, q.title, room), tx, base);
      ctx.font = F(500, Math.round(px * 0.8)); ctx.globalAlpha = 0.7; ctx.fillText(fit(ctx, q.responsible, W - 70 - tx), tx, base + px * 0.95); ctx.globalAlpha = 1;
    } else {
      ctx.font = F(500, Math.round(px * 0.8)); const respW = q.responsible ? ctx.measureText(" · " + q.responsible).width : 0; ctx.font = F(600, px);
      const label = fit(ctx, q.title, Math.max(room - respW, room * 0.55)); ctx.fillText(label, tx, base);
      if (q.responsible) { const lw = ctx.measureText(label).width; ctx.font = F(500, Math.round(px * 0.8)); ctx.globalAlpha = 0.7; ctx.fillText(" · " + q.responsible, tx + lw, base); ctx.globalAlpha = 1; }
    }
    y += rh; ctx.beginPath(); ctx.moveTo(70, y); ctx.lineTo(W - 70, y); ctx.stroke(); shown++;
  }
  if (shown < cues.length) { ctx.fillStyle = "rgba(255,255,255,.7)"; ctx.font = F(500, 34); ctx.fillText(`+ ${cues.length - shown} ${cues.length - shown === 1 ? "item" : "itens"}`, 70, y + 48); }

  return c;
}

export const shareArt = async (canvas, name) => {
  const blob = await new Promise((r) => canvas.toBlob(r, "image/png"));
  if (!blob) return toast("Não foi possível gerar a imagem.", "err");
  const file = new File([blob], `${name.replace(/[^\w-]+/g, "-").toLowerCase() || "roteiro"}.png`, { type: "image/png" });
  if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e?.name === "AbortError") return; } }
  const a = document.createElement("a"); a.href = URL.createObjectURL(file); a.download = file.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
};

// Janela para escolher a arte: as do app, as enviadas pela igreja (com apagar) e "Enviar nova arte"
export async function pickArt({ title, current, onPick }) {
  let uploaded = await loadUploaded();
  const draw = () => {
    const tile = (key, src, name, del) => `<div class="artt${key === current ? " on" : ""}"><button type="button" data-pick="${attr(key)}" aria-label="${attr(name)}"><img src="${attr(src)}" alt="" loading="lazy"><span>${esc(name)}</span>${key === current ? icon("check") : ""}</button>${del ? `<button type="button" class="artdel" data-del="${attr(del)}" aria-label="Apagar esta arte">${icon("trash")}</button>` : ""}</div>`;
    return `<h3>${esc(title)}</h3><div class="artgrid">${BUILTIN.map(([n, l]) => tile(`b:${n}`, builtinSrc(n), l)).join("")}${uploaded.map((u, i) => tile(`u:${u.id}`, u.url, `Enviada ${i + 1}`, u.id)).join("")}</div>
      <button class="btn ghost block mt" id="artup">${icon("plus")} Enviar nova arte</button><p class="small muted">Use uma imagem vertical (proporção 9:16, como 1080 x 1920) com a parte de baixo escura e calma.</p>`;
  };
  const s = sheet(draw(), { wide: true });
  const rebind = () => {
    s.el.innerHTML = `<div class="grab"></div>${draw()}`;
  };
  s.el.addEventListener("click", async (e) => {
    const p = e.target.closest("[data-pick]"), d = e.target.closest("[data-del]"), up = e.target.closest("#artup");
    if (p) { s.close(); onPick(p.dataset.pick); return; }
    if (up) {
      const f = await pickFile("image/*"); if (!f) return; busy(up);
      try {
        const url = await uploadPublic(`announcements/${state.org.id}/roteiro`, f, 2000);
        const path = decodeURIComponent((url.split("/media/")[1] || "").split("?")[0]);
        const r = await sb.from("roteiro_artes").insert({ org_id: state.org.id, url, path, created_by: state.user.id }).select("*").single();
        if (r.error) throw r.error; uploaded = [...uploaded, r.data]; rebind(); toast("Arte enviada");
      } catch (err) { toast(errMsg(err), "err"); busy(up, false); }
      return;
    }
    if (d) {
      const u = uploaded.find((x) => x.id === d.dataset.del); if (!u) return;
      if (!(await confirmDialog("Apagar esta arte? Os cultos que usam ela voltam para a arte padrão.", "Apagar", true))) return;
      try {
        if (u.path) await sb.storage.from("media").remove([u.path]);
        const r = await sb.from("roteiro_artes").delete().eq("id", u.id); if (r.error) throw r.error;
        await sb.from("church_roteiro_settings").update({ default_art: null }).eq("org_id", state.org.id).eq("default_art", `u:${u.id}`);
        uploaded = uploaded.filter((x) => x.id !== u.id); rebind(); toast("Arte apagada");
      } catch (err) { toast(errMsg(err), "err"); }
    }
  });
}
