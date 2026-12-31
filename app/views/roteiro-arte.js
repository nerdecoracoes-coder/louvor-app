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

  // cabeçalho compacto: linha 1 = igreja (esquerda) e "Produzido por Somos" (direita); linha 2 = culto; linha 3 = data, dia, horário
  const mark = await loadImg(new URL("../../icon-192.png", import.meta.url).href, false);
  const logo = state.org?.logo_url ? await loadImg(state.org.logo_url) : null;
  ctx.textBaseline = "alphabetic";
  let y = 44;
  const rowH1 = 58, midY = y + rowH1 / 2;
  // direita: Produzido por [ícone] Somos
  ctx.save(); ctx.shadowColor = "rgba(0,0,0,.45)"; ctx.shadowBlur = 10;
  ctx.font = F(800, 30); const sw = ctx.measureText("Somos").width;
  const ih = 40, rx = W - 70;
  ctx.fillStyle = "#fff"; ctx.fillText("Somos", rx - sw, midY + 11);
  const ix = rx - sw - 10 - ih;
  if (mark) { ctx.save(); ctx.beginPath(); ctx.roundRect(ix, midY - ih / 2, ih, ih, 11); ctx.clip(); ctx.drawImage(mark, ix, midY - ih / 2, ih, ih); ctx.restore(); }
  ctx.font = F(500, 20); const pw = ctx.measureText("Produzido por").width;
  ctx.fillStyle = "rgba(255,255,255,.85)"; ctx.fillText("Produzido por", ix - 10 - pw, midY + 7);
  const leftMax = ix - 10 - pw - 24;
  ctx.restore();
  // esquerda: logotipo e nome da igreja
  let nx = 70;
  if (logo) {
    const R = rowH1 / 2;
    ctx.save(); ctx.beginPath(); ctx.arc(70 + R, midY, R, 0, Math.PI * 2); ctx.closePath(); ctx.fillStyle = "#fff"; ctx.fill(); ctx.clip();
    const k = Math.max(rowH1 / logo.width, rowH1 / logo.height); ctx.drawImage(logo, 70 + R - (logo.width * k) / 2, midY - (logo.height * k) / 2, logo.width * k, logo.height * k); ctx.restore();
    nx = 70 + rowH1 + 14;
  }
  if (state.org?.name) { ctx.fillStyle = "#fff"; ctx.font = F(800, 42); ctx.fillText(fit(ctx, state.org.name, leftMax - nx), nx, midY + 15); }
  y += rowH1 + 4;

  // data, dia e horário: ficam à direita, na linha do nome do culto
  const d = new Date(ev.starts_at), dd = String(d.getDate()).padStart(2, "0") + "/" + String(d.getMonth() + 1).padStart(2, "0");
  const wd = new Intl.DateTimeFormat("pt-BR", { weekday: "short" }).format(d).replace(".", ""), hh = d.getHours(), mm = d.getMinutes();
  const tm = mm ? `${hh}h${String(mm).padStart(2, "0")}` : `${hh}h`;
  const ph = 36, pills = [[dd, true], [wd, false], [tm, true]];
  ctx.font = F(700, 21);
  const pws = pills.map(([t]) => ctx.measureText(t).width + 28), pillsW = pws.reduce((a, b) => a + b, 0) + 10 * (pills.length - 1);

  // nome do culto
  ctx.fillStyle = "#fff"; ctx.font = F(800, 50);
  const lines = wrapLines(ctx, ev.title, W - 140 - pillsW - 24, 2);
  y += 40;
  const firstBase = y;
  for (const l of lines) { ctx.fillText(l, 70, y); y += 56; }
  y -= 56 - 44;
  { let x = W - 70 - pillsW; const py = firstBase - 30;
    for (const [i, [txt, filled]] of pills.entries()) {
      ctx.font = F(700, 21); const w = pws[i];
      ctx.beginPath(); ctx.roundRect(x, py, w, ph, ph / 2);
      if (filled) { ctx.fillStyle = accent; ctx.fill(); ctx.fillStyle = "#fff"; } else { ctx.lineWidth = 3; ctx.strokeStyle = accent; ctx.stroke(); ctx.fillStyle = "#fff"; }
      ctx.fillText(txt, x + 14, py + 26); x += w + 10;
    } }

  // a palavra Roteiro: mesma altura, mas na cor de destaque e com um traço embaixo
  { ctx.font = F(800, 36); const rw = ctx.measureText("Roteiro").width;
    const hx = /^#[0-9a-f]{6}$/i.test(accent) ? accent : null;
    const lighten = (h) => { const n2 = parseInt(h.slice(1), 16); const m = (v) => Math.round(v + (255 - v) * 0.45); return `rgb(${m(n2 >> 16)},${m((n2 >> 8) & 255)},${m(n2 & 255)})`; };
    ctx.fillStyle = hx ? lighten(hx) : accent; ctx.fillText("Roteiro", 70, y + 30);
    ctx.fillStyle = accent; ctx.beginPath(); ctx.roundRect(70, y + 40, rw, 6, 3); ctx.fill(); }
  y += ph + 26;

  // roteiro
  const bottom = H - 70, n = Math.max(1, cues.length);
  const timeW = (px) => (ctx.font = F(800, px), ctx.measureText("00:00").width + 36);
  const layout = (rowH) => {
    const px = Math.round(rowH * 0.46), tx = 70 + timeW(px);
    return { px, tx, two: cues.map((q) => (q.responsible ? 1 : 0) + (String(q.notes || "").trim() ? 1 : 0)) };   // linhas extras: responsável e observação ficam embaixo do nome do momento
  };
  let rowH = Math.max(40, Math.min(112, (bottom - y) / n)), L = layout(rowH);
  for (let k = 0; k < 2; k++) { const units = L.two.reduce((u, t) => u + 1 + 0.5 * t, 0) + (cues.length ? 0 : 1); rowH = Math.max(40, Math.min(112, (bottom - y) / units)); L = layout(rowH); }
  const total = () => L.two.reduce((u, t) => u + 1 + 0.5 * t, 0) * rowH;
  for (let k = 0; k < 14 && total() > bottom - y && rowH > 36; k++) { rowH *= 0.94; L = layout(rowH); }   // garante que todos os itens caibam
  const { px, tx } = L;
  ctx.strokeStyle = "rgba(255,255,255,.16)"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(70, y); ctx.lineTo(W - 70, y); ctx.stroke();
  let shown = 0;
  for (const [i, q] of cues.entries()) {
    const two = L.two[i], rh = rowH * (1 + 0.5 * two);
    if (y + rh > bottom + 4) break;
    const base = y + rowH * (0.5 + 0.1 * two) + px * 0.35;
    ctx.fillStyle = "#fff"; ctx.globalAlpha = 0.75; ctx.font = F(800, px); ctx.fillText(hm(q.at_time) || "–", 70, base); ctx.globalAlpha = 1;
    // duração no fim da linha, alinhada à direita
    let right = W - 70;
    if (q.duration_min) { ctx.font = F(600, Math.round(px * 0.8)); const dt = `${q.duration_min} min`; ctx.globalAlpha = 0.8; ctx.textAlign = "right"; ctx.fillText(dt, right, base); ctx.textAlign = "left"; ctx.globalAlpha = 1; right -= ctx.measureText(dt).width + 28; }
    const room = right - tx;
    ctx.font = F(600, px);
    if (two) {
      ctx.fillText(fit(ctx, q.title, room), tx, base);
      let yy = base + px * 0.95;
      if (q.responsible) { ctx.font = F(500, Math.round(px * 0.8)); ctx.globalAlpha = 0.7; ctx.fillText(fit(ctx, q.responsible, W - 70 - tx), tx, yy); ctx.globalAlpha = 1; yy += px * 0.95; }
      const nt = String(q.notes || "").replace(/\s+/g, " ").trim();
      if (nt) { ctx.font = F(400, Math.round(px * 0.7)); ctx.globalAlpha = 0.6; ctx.fillText(fit(ctx, nt, W - 70 - tx), tx, yy); ctx.globalAlpha = 1; }
    } else {
      ctx.font = F(600, px); ctx.fillText(fit(ctx, q.title, room), tx, base);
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
