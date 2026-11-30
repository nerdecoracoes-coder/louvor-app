// Interruptor da igreja de demonstração: só o desenvolvedor liga, desliga e troca a senha; desligada, o login é recusado.
import { describe, expect, test, beforeAll } from "bun:test";
import { execFileSync } from "node:child_process";
import { newUser, AUTH } from "./helpers";

const env = { ...process.env, PGHOST: "127.0.0.1", PGPORT: "54322", PGUSER: "postgres", PGPASSWORD: "postgres" };
const sql = (q: string) => execFileSync("psql", ["-At", "-v", "ON_ERROR_STOP=1", "-c", q], { env }).toString().trim();
const entrar = async (senha: string) => (await fetch(`${AUTH}/token?grant_type=password`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "admin@demo.somos.invalid", password: senha }) })).status;
let dev: any, comum: any;

beforeAll(async () => {
  execFileSync("psql", ["-q", "-v", "ON_ERROR_STOP=1", "-f", "supabase/seed/demo-igreja.sql"], { env });
  sql("delete from demo_config");
  [dev, comum] = await Promise.all(["Dev Demo", "Comum Demo"].map(newUser));
  sql(`update profiles set is_developer = true where id = '${dev.id}'`);
});

describe("interruptor da demonstração", () => {
  test("pessoa comum não vê nem mexe", async () => {
    expect((await comum.api.rpc("demo_status")).status).not.toBe(200);
    expect((await comum.api.rpc("demo_set", { p_ativo: false })).status).not.toBe(200);
    expect(await entrar("admin123")).toBe(200);
  });
  test("desenvolvedor vê o estado e desliga: o login é recusado", async () => {
    expect((await dev.api.rpc("demo_status")).data).toEqual({ existe: true, ativo: true });
    expect((await dev.api.rpc("demo_set", { p_ativo: false })).data.ativo).toBe(false);
    expect(await entrar("admin123")).not.toBe(200);
  });
  test("religa e o login volta", async () => {
    expect((await dev.api.rpc("demo_set", { p_ativo: true })).data.ativo).toBe(true);
    expect(await entrar("admin123")).toBe(200);
  });
  test("troca a senha: a antiga para de valer", async () => {
    expect((await dev.api.rpc("demo_set", { p_senha: "curta" })).status).not.toBe(200);
    expect((await dev.api.rpc("demo_set", { p_senha: "nova-senha-9" })).status).toBe(200);
    expect(await entrar("admin123")).not.toBe(200);
    expect(await entrar("nova-senha-9")).toBe(200);
  });
  test("montar a demonstração de novo mantém a senha trocada e o estado desligado", async () => {
    await dev.api.rpc("demo_set", { p_ativo: false });
    execFileSync("psql", ["-q", "-v", "ON_ERROR_STOP=1", "-f", "supabase/seed/demo-igreja.sql"], { env });
    expect(await entrar("nova-senha-9")).not.toBe(200);
    await dev.api.rpc("demo_set", { p_ativo: true });
    expect(await entrar("nova-senha-9")).toBe(200);
    expect(await entrar("admin123")).not.toBe(200);
  });
});
