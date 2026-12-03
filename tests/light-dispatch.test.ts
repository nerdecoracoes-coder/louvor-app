import { test, expect } from "bun:test";
import { makeLightTrigger } from "../supabase/functions/_shared/light.ts";

const env = (o: Record<string, string>) => ({ get: (k: string) => o[k] });

test("sem token não dispara", async () => {
  let n = 0;
  const f = makeLightTrigger(env({}), (async () => { n++; return new Response(null, { status: 204 }); }) as any);
  expect(await f()).toBe(false);
  expect(n).toBe(0);
});

test("com token dispara light.yml no main e junta chamadas seguidas", async () => {
  const calls: any[] = [];
  let t = 1_000_000;
  const f = makeLightTrigger(env({ GH_DISPATCH_TOKEN: "x" }),
    (async (u: string, i: any) => { calls.push([u, i]); return new Response(null, { status: 204 }); }) as any, () => t);
  expect(await f()).toBe(true);
  expect(await f()).toBe(false);          // dentro de 2 minutos
  t += 130_000;
  expect(await f()).toBe(true);
  expect(calls.length).toBe(2);
  expect(calls[0][0]).toBe("https://api.github.com/repos/nerdecoracoes-coder/louvor-app/actions/workflows/light.yml/dispatches");
  expect(JSON.parse(calls[0][1].body)).toEqual({ ref: "main" });
  expect(calls[0][1].headers.Authorization).toBe("Bearer x");
});

test("erro do GitHub não estoura", async () => {
  const a = makeLightTrigger(env({ GH_DISPATCH_TOKEN: "x" }), (async () => new Response("no", { status: 403 })) as any);
  expect(await a()).toBe(false);
  const b = makeLightTrigger(env({ GH_DISPATCH_TOKEN: "x" }), (async () => { throw new Error("rede"); }) as any);
  expect(await b()).toBe(false);
});
