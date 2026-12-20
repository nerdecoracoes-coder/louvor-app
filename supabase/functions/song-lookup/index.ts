// Edge Function: ajuda no cadastro de música feito à mão. Só sugere; quem confirma é a pessoa, na tela.
//   { kind: "youtube", title, artist }  -> vídeos do YouTube (precisa do segredo YOUTUBE_API_KEY)
//   { kind: "audio",   title, artist }  -> faixas do Deezer (busca aberta, sem chave)
//   { kind: "bpm",     title, artist }  -> BPM e tom (precisa do segredo GETSONGBPM_KEY; Deezer como complemento)
//   { kind: "letra",   title, artist }  -> link da letra no Letras.mus.br (confere se a página existe; se não der para conferir, devolve só como "provável")
// Exige usuário logado (o JWT é conferido aqui, a função é publicada com --no-verify-jwt).
const URL_ = Deno.env.get("SUPABASE_URL")!, ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const YT = Deno.env.get("YOUTUBE_API_KEY"), GSB = Deno.env.get("GETSONGBPM_KEY");
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
const clean = (s: unknown, n = 120) => String(s ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);
const get = async (u: string, init?: RequestInit) => { const r = await fetch(u, { ...init, signal: AbortSignal.timeout(8000) }); if (!r.ok) throw new Error(`${r.status}`); return r.json(); };

async function youtube(q: string) {
  if (!YT) return { disabled: true, results: [] };
  const j = await get(`https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=6&safeSearch=none&q=${encodeURIComponent(q)}&key=${YT}`);
  const items = (j.items || []).filter((i: any) => i.id?.videoId);
  const dur: Record<string, number> = {};
  try {   // duração dos vídeos (1 ponto de cota)
    const v = await get(`https://www.googleapis.com/youtube/v3/videos?part=contentDetails&id=${items.map((i: any) => i.id.videoId).join(",")}&key=${YT}`);
    for (const x of v.items || []) { const m = /PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(x.contentDetails?.duration || ""); if (m) dur[x.id] = (+(m[1] || 0)) * 3600 + (+(m[2] || 0)) * 60 + (+(m[3] || 0)); }
  } catch { /* sem duração */ }
  return { results: items.map((i: any) => ({ title: i.snippet?.title, channel: i.snippet?.channelTitle, thumb: i.snippet?.thumbnails?.medium?.url, cover: i.snippet?.thumbnails?.high?.url, duration_sec: dur[i.id.videoId] || null, url: `https://www.youtube.com/watch?v=${i.id.videoId}` })) };
}
async function deezer(title: string, artist: string) {
  const q = artist ? `artist:"${artist}" track:"${title}"` : title;
  let j = await get(`https://api.deezer.com/search?limit=6&q=${encodeURIComponent(q)}`);
  if (!j.data?.length && artist) j = await get(`https://api.deezer.com/search?limit=6&q=${encodeURIComponent(`${title} ${artist}`)}`);
  return (j.data || []).map((t: any) => ({ id: t.id, title: t.title, artist: t.artist?.name, album: t.album?.title, thumb: t.album?.cover_medium, cover: t.album?.cover_xl || t.album?.cover_big, duration_sec: t.duration || null, preview: t.preview || null, url: t.link }));
}
const norm = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
const keyFmt = (k: unknown) => (k ? String(k).replace(/♯/g, "#").replace(/♭/g, "b") : null);
const okPreview = (u: string) => { try { const h = new URL(u); return h.protocol === "https:" && (h.hostname.endsWith(".dzcdn.net") || h.hostname.endsWith(".deezer.com")); } catch { return false; } };
async function preview(title: string, artist: string, given?: string) {
  let url = given && okPreview(given) ? given : "";
  if (!url) {
    // tenta o título como veio, sem hífen (Reunimo-nos → Reunimo nos) e só com o primeiro nome do artista; escolhe quem tem o artista certo
    const toks = norm(artist).split(" ").filter((x) => x.length > 2);
    const tries: [string, string][] = [[title, artist], [title.replace(/[-–—]/g, " "), artist], [title.replace(/[-–—]/g, " "), artist.split(" ")[0] || ""], [title, ""]];
    for (const [ti, ar] of tries) {
      let list: any[] = []; try { list = await deezer(ti, ar); } catch { /* próxima tentativa */ }
      const ok = list.filter((x: any) => x.preview && okPreview(x.preview));
      url = (ok.find((x: any) => !toks.length || toks.some((k) => norm(x.artist || "").includes(k))) || (ar ? ok[0] : undefined))?.preview || "";
      if (url) break;
    }
  }
  if (!url) return { results: [] };
  const r = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error(`${r.status}`);
  const bytes = new Uint8Array(await r.arrayBuffer());
  if (bytes.length > 3_000_000) throw new Error("trecho grande demais");
  let bin = ""; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { audio_b64: btoa(bin) };
}
async function bpm(title: string, artist: string) {
  const out: any[] = [];
  if (GSB) {
    const call = async (typ: string, look: string) => {
      const j = await get(`https://api.getsong.co/search/?api_key=${GSB}&type=${typ}&lookup=${encodeURIComponent(look)}&limit=10`);
      return Array.isArray(j.search) ? j.search : [];
    };
    try {
      // título sozinho acha mais (o catálogo tem poucas músicas gospel); depois confere o artista aqui
      let list = await call("song", title);
      if (!list.length && artist) list = await call("both", `song:${title} artist:${artist.split(" ")[0]}`);
      const toks = norm(artist).split(" ").filter((t) => t.length > 2);
      for (const it of list) {
        if (!(Number(it.tempo) > 0)) continue;
        const an = norm(it.artist?.name || "");
        // "confere" só se o artista E o título forem a mesma música (a busca por título traz outras de nome parecido)
        const tn = norm(title), itn = norm(it.title || ""), titleOk = !!tn && (itn === tn || itn.startsWith(tn + " ") || tn.startsWith(itn + " "));
        out.push({ source: "GetSongBPM", title: it.title, artist: it.artist?.name, bpm: Number(it.tempo), key: keyFmt(it.key_of), match: titleOk && toks.length > 0 && toks.some((t) => an.includes(t)) });
      }
      out.sort((a, b) => Number(b.match) - Number(a.match));
    } catch { /* tenta o complemento */ }
  }
  if (!out.length) {
    try {
      for (const t of (await deezer(title, artist)).slice(0, 3)) {
        const d = await get(`https://api.deezer.com/track/${t.id}`);
        if (Number(d.bpm) > 0) out.push({ source: "Deezer", title: t.title, artist: t.artist, bpm: Number(d.bpm), key: null, match: true });
      }
    } catch { /* sem sugestão */ }
  }
  return { disabled: !GSB, results: out.slice(0, 4) };
}

// Link da letra: o Letras.mus.br usa /<cantor>/<música>/ sem acento e com hífen, mas o nome do cantor no Letras nem sempre é o do Deezer
// (ex.: "Kemuel" fica em /coral-kemuel/) e o título pode variar ("Reunimos-nos" x "Reunimo-nos"). Por isso lê a página do artista
// (que lista as músicas) e escolhe a que mais se parece; só depois tenta o endereço direto.
const slug = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/&/g, " e ").replace(/['’`´]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const UA = "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Mobile Safari/537.36";
const stem = (w: string) => (w.length > 4 && w.endsWith("s") ? w.slice(0, -1) : w);
const toks = (x: string) => new Set(norm(x).split(" ").filter(Boolean).map(stem));
const sim = (a: string, b: string) => { const A = toks(a), B = toks(b); let i = 0; for (const t of A) if (B.has(t)) i++; return i / ((A.size + B.size - i) || 1); };
const hit = async (u: string) => fetch(u, { headers: { "User-Agent": UA, "Accept-Language": "pt-BR,pt;q=0.9" }, redirect: "follow", signal: AbortSignal.timeout(6000) });
async function letra(title: string, artist: string) {
  const tClean = title.replace(/\s*[\(\[][^\)\]]*[\)\]]/g, "").replace(/\s+[-–—]\s+(ao vivo|live|acústico|acustico|remaster.*|versão.*|version.*)$/i, "").trim() || title;
  const aClean = artist.replace(/\s*(\(|\[)?\b(part\.?|feat\.?|ft\.?|com)\b.*$/i, "").trim();
  const aFirst = aClean.split(/\s*(?:,| e | & )\s*/i)[0];
  const bases = [...new Set([slug(aClean), slug(aFirst)].filter(Boolean))];
  if (!bases.length) return { url: null };
  const arts = [...new Set(bases.flatMap((b) => [b, "coral-" + b, "banda-" + b, "ministerio-" + b, "grupo-" + b]))].slice(0, 6);
  let unknown: string | null = null;
  // 1) página do artista -> música mais parecida (tolera "Reunimos-nos" x "Reunimo-nos", sem exigir o mesmo nome de artista)
  for (const a of arts) {
    try {
      const r = await hit(`https://www.letras.mus.br/${a}/`);
      if (r.status === 404 || r.status === 410) continue;
      if (r.status !== 200) { unknown ??= `https://www.letras.mus.br/${bases[0]}/${slug(tClean)}/`; break; }
      const html = (await r.text()).slice(0, 900_000), found = new Map<string, number>();
      for (const m of html.matchAll(new RegExp(`href="(?:https://www\\.letras\\.mus\\.br)?/${a}/([a-z0-9-]+)/?"`, "g"))) {
        const sl = m[1]; if (["discografia", "mais-acessadas", "mais-tocadas", "fotos", "ordem-alfabetica", "albuns"].includes(sl)) continue;
        if (!found.has(sl)) found.set(sl, sim(sl.replace(/-/g, " "), tClean));
      }
      const best = [...found.entries()].sort((x, y) => y[1] - x[1])[0];
      if (best && best[1] >= 0.6) return { url: `https://www.letras.mus.br/${a}/${best[0]}/`, verified: true };
    } catch { unknown ??= `https://www.letras.mus.br/${bases[0]}/${slug(tClean)}/`; break; }
  }
  // 2) endereço direto (cantor/música) conferindo o título da página
  const ts = [...new Set([slug(tClean), slug(title)].filter(Boolean))], want = norm(tClean);
  for (const u of bases.flatMap((a) => ts.map((t) => `https://www.letras.mus.br/${a}/${t}/`)).slice(0, 4)) {
    try {
      const r = await hit(u);
      if (r.status === 404 || r.status === 410) continue;
      if (r.status === 200) { const t = norm(/<title[^>]*>([^<]*)<\/title>/i.exec((await r.text()).slice(0, 80_000))?.[1] || ""); if (t && want && t.includes(want)) return { url: u, verified: true }; continue; }
      unknown ??= u; break;
    } catch { unknown ??= u; break; }
  }
  return unknown ? { url: unknown, verified: false } : { url: null };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ error: "Método não permitido" }, 405);
  const auth = req.headers.get("authorization") || "";
  const u = await fetch(`${URL_}/auth/v1/user`, { headers: { apikey: ANON, authorization: auth } }).catch(() => null);
  if (!u || !u.ok) return json({ error: "Entre na sua conta para buscar." }, 401);
  const body = await req.json().catch(() => ({}));
  const title = clean(body.q ?? body.title, 160), artist = clean(body.artist, 120);
  if (!title) return json({ error: "Informe o título." }, 400);
  try {
    if (body.kind === "youtube") return json(await youtube(`${title} ${artist}`.trim()));
    if (body.kind === "audio") return json({ results: await deezer(title, artist) });
    if (body.kind === "bpm") return json(await bpm(title, artist));
    if (body.kind === "letra") return json(await letra(title, artist));
    if (body.kind === "preview") return json(await preview(title, artist, clean(body.preview_url, 400)));
    return json({ error: "Tipo de busca desconhecido." }, 400);
  } catch (e) { return json({ error: "A busca não respondeu agora. Tente de novo.", detail: String((e as Error).message) }, 502); }
});
