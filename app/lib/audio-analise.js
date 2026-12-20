// Estimativa de BPM e tom a partir de um trecho de áudio (ex.: prévia de 30 s). Roda no aparelho, sem servidor.
// BPM: força de início de notas + autocorrelação. Tom: cromagrama + perfis de Krumhansl-Schmuckler.
// É uma estimativa: a pessoa confere e corrige na tela.

function fftMag(re, im) {   // FFT radix-2 no lugar; devolve magnitudes da 1ª metade
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2, xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
        const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
      }
    }
  }
  const out = new Float64Array(n / 2); for (let i = 0; i < n / 2; i++) out[i] = Math.hypot(re[i], im[i]); return out;
}
const hann = (n) => Float64Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (n - 1)));

function downsample(x, sr, target = 11025) {
  const f = Math.max(1, Math.round(sr / target)), n = Math.floor(x.length / f), y = new Float32Array(n);
  for (let i = 0; i < n; i++) { let s = 0; for (let k = 0; k < f; k++) s += x[i * f + k]; y[i] = s / f; }
  return { y, sr: sr / f };
}


// Refinamento: ajusta uma grade de batidas (trem de pulsos) ao trecho inteiro e escolhe o andamento que mais encaixa.
// Com ~50 batidas no trecho, um erro de 1% já desalinha as últimas batidas, então a precisão fica bem melhor que a da autocorrelação.
function refineBpm(env, rate, coarse) {
  const n = env.length, sm = new Float64Array(n);
  for (let i = 0; i < n; i++) { let a = 0, c = 0; for (let k = -2; k <= 2; k++) { const j = i + k; if (j >= 0 && j < n) { const w = 3 - Math.abs(k); a += env[j] * w; c += w; } } sm[i] = a / c; }
  const at = (q) => { if (q < 0 || q >= n - 1) return 0; const i = Math.floor(q), f = q - i; return sm[i] * (1 - f) + sm[i + 1] * f; };
  let best = coarse, bestScore = -Infinity;
  for (let bpm = coarse * 0.95; bpm <= coarse * 1.05; bpm += 0.05) {
    const p = rate * 60 / bpm;
    for (let ph = 0; ph < p; ph += 0.5) {
      let sc = 0, cnt = 0;
      for (let q = ph; q < n - 1; q += p) { sc += at(q) + 0.4 * at(q + p / 2); cnt++; }
      sc /= cnt || 1;
      if (sc > bestScore) { bestScore = sc; best = bpm; }
    }
  }
  return best;
}

export function estimateBpm(x, sr) {
  const { y, sr: s } = downsample(x, sr), N = 512, H = 128, w = hann(N), frames = Math.floor((y.length - N) / H);
  if (frames < 200) return null;
  const env = new Float64Array(frames); let prev = null;
  const re = new Float64Array(N), im = new Float64Array(N);
  for (let f = 0; f < frames; f++) {
    for (let i = 0; i < N; i++) { re[i] = y[f * H + i] * w[i]; im[i] = 0; }
    const m = fftMag(re, im).map((v) => Math.log1p(100 * v));
    if (prev) { let d = 0; for (let k = 2; k < 120; k++) { const v = m[k] - prev[k]; if (v > 0) d += v; } env[f] = d; }
    prev = m;
  }
  let mean = 0; for (const v of env) mean += v; mean /= frames;
  const e = env.map((v) => v - mean), rate = s / H;
  const ac = (lag) => { let a = 0, b = 0; for (let i = 0; i + lag < frames; i++) { a += e[i] * e[i + lag]; } for (let i = 0; i < frames; i++) b += e[i] * e[i]; return a / (b || 1) * (frames / (frames - lag)); };
  const lagOf = (bpm) => rate * 60 / bpm, cand = [];
  for (let bpm = 50; bpm <= 200; bpm += 0.5) {
    const l = lagOf(bpm); if (Math.round(l * 4) >= frames) continue;
    const at = (q) => { const i = Math.floor(q), fr = q - i; return ac(i) * (1 - fr) + ac(i + 1) * fr; };
    let score = at(l) + 0.5 * at(2 * l) + 0.25 * at(4 * l);
    score *= Math.exp(-0.5 * Math.pow(Math.log2(bpm / 105) / 1.0, 2));   // preferência suave por andamentos comuns
    cand.push([bpm, score]);
  }
  cand.sort((a, b) => b[1] - a[1]);
  const coarse = cand[0][0], best = refineBpm(e, rate, coarse);
  const other = best * 2 <= 200 ? best * 2 : best / 2 >= 50 ? best / 2 : null;
  return { bpm: Math.round(best), alt: other ? Math.round(other) : null };
}

const NOTES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
const MAJ = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MIN = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

export function estimateKey(x, sr) {
  const { y, sr: s } = downsample(x, sr), N = 4096, H = 2048, w = hann(N), frames = Math.floor((y.length - N) / H);
  if (frames < 8) return null;
  const chroma = new Float64Array(12), re = new Float64Array(N), im = new Float64Array(N), bin = s / N;
  const kLo = Math.ceil(65 / bin), kHi = Math.floor(2000 / bin), pc = new Int8Array(kHi + 1);
  for (let k = kLo; k <= kHi; k++) pc[k] = ((Math.round(12 * Math.log2((k * bin) / 440) + 69) % 12) + 12) % 12;
  for (let f = 0; f < frames; f++) {
    for (let i = 0; i < N; i++) { re[i] = y[f * H + i] * w[i]; im[i] = 0; }
    const m = fftMag(re, im);
    for (let k = kLo; k <= kHi; k++) chroma[pc[k]] += Math.sqrt(m[k]);
  }
  const corr = (a, b) => { const ma = a.reduce((p, c) => p + c, 0) / 12, mb = b.reduce((p, c) => p + c, 0) / 12; let n = 0, da = 0, db = 0; for (let i = 0; i < 12; i++) { n += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2; } return n / Math.sqrt(da * db || 1); };
  let best = { r: -2, tonic: 0, minor: false };
  for (let t = 0; t < 12; t++) {
    const rot = Array.from({ length: 12 }, (_, i) => chroma[(i + t) % 12]);
    for (const [prof, minor] of [[MAJ, false], [MIN, true]]) { const r = corr(rot, prof); if (r > best.r) best = { r, tonic: t, minor }; }
  }
  return { key: NOTES[best.tonic] + (best.minor ? "m" : ""), confidence: best.r };
}

export function analyzeAudio(x, sr) { return { ...(estimateBpm(x, sr) || {}), ...(estimateKey(x, sr) || {}) }; }

// navegador: baixa os bytes, decodifica e analisa (mistura os canais em mono)
export async function analyzeBytes(bytes) {
  const Ctx = window.AudioContext || window.webkitAudioContext, ctx = new Ctx();
  try {
    const buf = await ctx.decodeAudioData(bytes.slice(0));
    const n = buf.length, mono = new Float32Array(n);
    for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < n; i++) mono[i] += d[i] / buf.numberOfChannels; }
    return analyzeAudio(mono, buf.sampleRate);
  } finally { ctx.close?.(); }
}
