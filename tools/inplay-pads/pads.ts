// TAREFA ÚNICA (In Play): lê a pasta "Pads Cópia" do Drive (somente leitura, conta de serviço do Somos), gera versões leves
// (Opus ~48 kbps, no máximo 10 minutos) e entrega como artefato do GitHub. Não grava no banco, no R2 nem no Drive.
// Será apagada depois de usada.
import { mkdirSync, statSync } from "node:fs";
import { $ } from "bun";
import { GoogleDrive, FOLDER_MIME } from "../../supabase/functions/_shared/drive.ts";
const drive = new GoogleDrive(process.env.GOOGLE_SERVICE_ACCOUNT!);
const root = process.env.ROOT_FOLDER!;
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const kids = await drive.listChildren(root);
const pads = kids.find((k) => k.mimeType === FOLDER_MIME && norm(k.name).startsWith("pads") && norm(k.name).includes("copia"));
if (!pads) { console.log("Pastas na raiz:", kids.filter((k) => k.mimeType === FOLDER_MIME).map((k) => k.name)); throw new Error("pasta Pads Cópia não encontrada"); }
console.log("Pasta:", pads.name);
async function walk(id: string, pre = ""): Promise<{ id: string; rel: string; size: number }[]> {
  const out: any[] = [];
  for (const k of await drive.listChildren(id)) {
    const rel = pre ? pre + "/" + k.name : k.name;
    if (k.mimeType === FOLDER_MIME) out.push(...await walk(k.id, rel));
    else if (/\.(wav|mp3|aif|aiff|flac|m4a|ogg|opus)$/i.test(k.name)) out.push({ id: k.id, rel, size: Number(k.size || 0) });
  }
  return out;
}
const files = await walk(pads.id);
console.log(files.length, "arquivos,", (files.reduce((a, f) => a + f.size, 0) / 1e9).toFixed(2), "GB");
mkdirSync("saida", { recursive: true }); mkdirSync("tmp", { recursive: true });
const lines: string[] = [];
for (const f of files) {
  const src = "tmp/in";
  await Bun.write(src, await drive.media(f.id, null));
  const name = f.rel.replace(/\.[^.]+$/, "").replace(/[\/\\]/g, " - ").replace(/[^\p{L}\p{N} #♯._()-]/gu, "").trim() + ".ogg";
  const dur = Number((await $`ffprobe -v error -show_entries format=duration -of csv=p=0 ${src}`.text()).trim()) || 600;
  const len = Math.min(600, dur), fo = Math.max(0, len - 4);
  await $`ffmpeg -nostdin -loglevel error -y -i ${src} -t ${len} -map 0:a:0 -ac 2 -af ${"afade=t=in:d=1.5,afade=t=out:st=" + fo + ":d=4"} -c:a libopus -b:a 48k -vbr on -application audio ${"saida/" + name}`;
  const sz = statSync("saida/" + name).size;
  lines.push(`${f.rel}\t${Math.round(dur)}s -> ${Math.round(len)}s\t${(f.size / 1e6).toFixed(1)} MB -> ${(sz / 1e6).toFixed(2)} MB`);
  console.log(lines[lines.length - 1]);
}
await Bun.write("saida/LISTA.txt", lines.join("\n") + "\n");
