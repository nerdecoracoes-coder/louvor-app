// Versão leve resiliente: erro passageiro do Drive espera e tenta de novo; downloads espaçados; relógio do banco só dispara se preciso.
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { $ } from "bun";
import { isTransientDriveError } from "../supabase/functions/_shared/transient.ts";
import { DriveError } from "../supabase/functions/_shared/drive.ts";
import { makeLightKick } from "../supabase/functions/_shared/light.ts";
import { retryTransient, gate, run, RETRY_DELAYS_MS, type Deps, type QueueItem } from "../tools/light/convert.ts";

const QUOTA = "Google Drive 403: Quota exceeded for quota metric 'Total Query Cost' and limit 'Units per minute per user' of service 'drive.googleapis.com'";

describe("classificação do erro", () => {
  test("passageiro: quota/limite, 429, 5xx, rede", () => {
    for (const m of [QUOTA, "Google Drive 403: Rate Limit Exceeded", "userRateLimitExceeded", "rateLimitExceeded", "Google Drive 429: Too Many Requests",
      "Google Drive 503: Service Unavailable", "Google Drive 500: Internal", "The operation timed out", "fetch failed", "read ECONNRESET", "Google OAuth: temporarily_unavailable"])
      expect(isTransientDriveError(m)).toBe(true);
    expect(isTransientDriveError(new DriveError(429, "x"))).toBe(true);
    expect(isTransientDriveError(new DriveError(502, "x"))).toBe(true);
    expect(isTransientDriveError(new DriveError(403, QUOTA))).toBe(true);
  });
  test("de verdade: sem permissão, não encontrado, arquivo ruim", () => {
    for (const m of ["Google Drive 403: The user does not have sufficient permissions for this file.", "Google Drive 404: File not found: abc",
      "Command failed with exit code 1: ffmpeg ... Invalid data found when processing input", "Opus: formato inválido"])
      expect(isTransientDriveError(m)).toBe(false);
    expect(isTransientDriveError(new DriveError(403, "Google Drive 403: forbidden"))).toBe(false);
    expect(isTransientDriveError(new DriveError(404, "Google Drive 404: not found"))).toBe(false);
  });
});

describe("espera e nova tentativa", () => {
  test("esperas crescentes 5 s, 15 s, 45 s, 135 s e depois desiste", async () => {
    expect(RETRY_DELAYS_MS).toEqual([5000, 15000, 45000, 135000]);
    const waits: number[] = []; let calls = 0;
    await expect(retryTransient(async () => { calls++; throw new DriveError(403, QUOTA); }, { sleep: async (ms) => { waits.push(ms); } })).rejects.toThrow(/Quota exceeded/);
    expect(waits).toEqual([5000, 15000, 45000, 135000]); expect(calls).toBe(5);
    expect(Math.max(...waits)).toBeLessThanOrEqual(180000);
  });
  test("passa quando o Drive volta; erro de verdade não espera", async () => {
    const waits: number[] = []; let n = 0;
    expect(await retryTransient(async () => { if (++n < 3) throw new DriveError(403, QUOTA); return "ok"; }, { sleep: async (ms) => { waits.push(ms); } })).toBe("ok");
    expect(waits).toEqual([5000, 15000]);
    let m = 0; const w2: number[] = [];
    await expect(retryTransient(async () => { m++; throw new DriveError(404, "Google Drive 404: not found"); }, { sleep: async (ms) => { w2.push(ms); } })).rejects.toThrow();
    expect(m).toBe(1); expect(w2).toEqual([]);
  });
  test("no máximo 2 downloads ao mesmo tempo", async () => {
    const g = gate(2); let ativos = 0, pico = 0;
    await Promise.all(Array.from({ length: 8 }, () => g(async () => { ativos++; pico = Math.max(pico, ativos); await new Promise((r) => setTimeout(r, 15)); ativos--; })));
    expect(pico).toBe(2);
  });
});

describe("rodada completa", () => {
  test("quota duas vezes e depois funciona: converte na mesma rodada, sem registrar erro", async () => {
    const dir = mkdtempSync(join(tmpdir(), "leve-t-")); const wav = join(dir, "a.wav");
    try {
      await $`ffmpeg -nostdin -loglevel error -y -f lavfi -i sine=frequency=440:duration=2 -ac 1 ${wav}`;
      const bytes = await Bun.file(wav).bytes();
      const it: QueueItem = { org_id: "o", drive_file_id: "f1", src: "s1", name: "Guide.wav", size: bytes.length, format: { channels: 1 }, song_title: "T" };
      let fila: QueueItem[] = [it]; let falhas = 2; const feitos: any[] = []; const waits: number[] = []; let ativos = 0, pico = 0;
      const deps: Deps = {
        queue: async () => { const r = fila; fila = []; return r; },
        done: async (x) => { feitos.push(...(x as any[])); },
        upload: async () => {},
        drive: { media: async () => { ativos++; pico = Math.max(pico, ativos); try { if (falhas-- > 0) throw new DriveError(403, QUOTA); return new Response(bytes); } finally { ativos--; } } } as any,
      };
      const r = await run(deps, { minutes: 1, parallel: 3, retry: { sleep: async (ms: number) => { waits.push(ms); } }, log: () => {} });
      expect(r.ok).toBe(1); expect(r.fail).toBe(0); expect(waits).toEqual([5000, 15000]);
      expect(feitos).toHaveLength(1); expect(feitos[0].error).toBeUndefined(); expect(feitos[0].key).toContain("audio/o/f1/s1.opus");
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
  test("quota que não passa: registra como passageiro; arquivo ruim: registra como erro de verdade", async () => {
    const mk = (drive: any) => { const feitos: any[] = []; let fila: QueueItem[] = [{ org_id: "o", drive_file_id: "f", src: "s", name: "x.wav", size: 1, format: null }];
      return { feitos, deps: { queue: async () => { const r = fila; fila = []; return r; }, done: async (x: unknown[]) => { feitos.push(...(x as any[])); }, upload: async () => {}, drive } as Deps }; };
    const a = mk({ media: async () => { throw new DriveError(403, QUOTA); } });
    await run(a.deps, { minutes: 1, retry: { sleep: async () => {} }, log: () => {} });
    expect(a.feitos[0]).toMatchObject({ transient: true }); expect(a.feitos[0].error).toMatch(/Quota/);
    const b = mk({ media: async () => new Response(new Uint8Array([1, 2, 3])) });
    await run(b.deps, { minutes: 1, retry: { sleep: async () => {} }, log: () => {} });
    expect(b.feitos[0]).toMatchObject({ transient: false }); expect(b.feitos[0].error).toBeTruthy();
  });
});

describe("relógio do banco → light-kick", () => {
  const env = (o: Record<string, string>) => ({ get: (k: string) => o[k] });
  const resp = (runs: string[]) => new Response(JSON.stringify({ workflow_runs: runs.map((status) => ({ status })) }), { status: 200 });
  test("sem token não faz nada", async () => { expect((await makeLightKick(env({}), (async () => resp([])) as any)()).kicked).toBe(false); });
  test("light.yml em andamento ou na fila: NÃO dispara outra", async () => {
    for (const st of ["in_progress", "queued"]) {
      const calls: string[] = [];
      const k = makeLightKick(env({ GH_DISPATCH_TOKEN: "x" }), (async (u: string, i: any) => { calls.push(`${i?.method ?? "GET"} ${u}`); return resp(["completed", st]); }) as any);
      const r = await k(); expect(r.kicked).toBe(false); expect(r.reason).toMatch(/andamento/);
      expect(calls.every((c) => c.startsWith("GET"))).toBe(true);
    }
  });
  test("nada rodando: dispara a light.yml no main (sem esperar intervalo mínimo)", async () => {
    const calls: any[] = [];
    const k = makeLightKick(env({ GH_DISPATCH_TOKEN: "x" }), (async (u: string, i: any) => { calls.push([u, i]); return i?.method === "POST" ? new Response(null, { status: 204 }) : resp(["completed"]); }) as any);
    expect((await k()).kicked).toBe(true); expect((await k()).kicked).toBe(true);
    const post = calls.find((c) => c[1]?.method === "POST");
    expect(post[0]).toBe("https://api.github.com/repos/nerdecoracoes-coder/louvor-app/actions/workflows/light.yml/dispatches");
    expect(JSON.parse(post[1].body)).toEqual({ ref: "main" });
  });
  test("GitHub recusa o disparo: devolve kicked=false sem estourar", async () => {
    const k = makeLightKick(env({ GH_DISPATCH_TOKEN: "x" }), (async (_u: string, i: any) => i?.method === "POST" ? new Response("no", { status: 403 }) : resp([])) as any);
    expect((await k()).kicked).toBe(false);
  });
});
