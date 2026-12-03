// Dispara no GitHub a tarefa "Gerar versão leve" (light.yml) logo depois de uma importação do Drive.
// O agendamento da própria tarefa continua como reserva (o GitHub atrasa tarefas agendadas por horas).
// Só funciona se o secret GH_DISPATCH_TOKEN existir (token só com "Actions: Read and write" neste repositório). Nunca derruba a importação.
export interface LightEnv { get(k: string): string | undefined }

export function makeLightTrigger(env: LightEnv, fetchFn: typeof fetch = fetch, now: () => number = Date.now, minGapMs = 120_000) {
  let last = 0;
  return async function fire(): Promise<boolean> {
    const token = env.get("GH_DISPATCH_TOKEN");
    if (!token) return false;
    if (now() - last < minGapMs) return false;   // várias importações seguidas: um disparo só
    last = now();
    const repo = env.get("GH_REPO") || "nerdecoracoes-coder/louvor-app";
    const wf = env.get("GH_LIGHT_WORKFLOW") || "light.yml";
    try {
      const r = await fetchFn(`https://api.github.com/repos/${repo}/actions/workflows/${wf}/dispatches`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "somos-drive-sync", "Content-Type": "application/json" },
        body: JSON.stringify({ ref: env.get("GH_REF") || "main" }),
      });
      if (r.status !== 204) { console.warn(`Disparo da versão leve falhou: HTTP ${r.status}`); return false; }
      return true;
    } catch (e) {
      console.warn("Disparo da versão leve falhou:", (e as Error).message);
      return false;
    }
  };
}
