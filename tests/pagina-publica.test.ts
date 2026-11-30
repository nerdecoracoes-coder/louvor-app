// Página pública da igreja: sem login, só com o que é de todos; desligada por padrão; só o administrador liga.
import { describe, expect, test, beforeAll } from "bun:test";
import { execFileSync } from "node:child_process";
import { newUser, REST, anonKey } from "./helpers";

const env = { ...process.env, PGHOST: "127.0.0.1", PGPORT: "54322", PGUSER: "postgres", PGPASSWORD: "postgres" };
const sql = (q: string) => execFileSync("psql", ["-At", "-v", "ON_ERROR_STOP=1", "-c", q], { env }).toString().trim();
const visitante = async (org: string) => {
  const r = await fetch(`${REST}/rpc/public_church`, { method: "POST", headers: { apikey: await anonKey(), Authorization: `Bearer ${await anonKey()}`, "Content-Type": "application/json" }, body: JSON.stringify({ p_org: org }) });
  return { status: r.status, data: await r.json() };
};
let adm: any, outro: any, org: string;

beforeAll(async () => {
  [adm, outro] = await Promise.all(["Pastor Público", "Outro Público"].map(newUser));
  org = (await adm.api.rpc("create_organization", { p_name: "Igreja Pública Teste" })).data;
  await outro.api.rpc("create_organization", { p_name: "Outra Igreja" });
  sql(`insert into announcements (org_id, title, status, audience) values
    ('${org}','Aviso aberto','published','all'), ('${org}','Rascunho','draft','all'),
    ('${org}','Só membros','published','member'), ('${org}','Vencido','published','all')`);
  sql(`update announcements set expires_at = now() - interval '1 day' where title = 'Vencido'`);
  sql(`insert into sermons (org_id, title, status, audience) values ('${org}','Pregação aberta','published','all'), ('${org}','Pregação restrita','published','member')`);
  sql(`insert into church_events (org_id, title, starts_at) values ('${org}','Culto futuro', now() + interval '2 days'), ('${org}','Culto passado', now() - interval '5 days')`);
});

describe("página pública da igreja", () => {
  test("desligada por padrão: o visitante não recebe nada", async () => {
    const r = await visitante(org);
    expect(r.status).toBe(200);
    expect(r.data).toBeNull();
  });
  test("só o administrador liga", async () => {
    await outro.api.patch(`organizations?id=eq.${org}`, { public_page: true });
    expect(sql(`select public_page from organizations where id='${org}'`)).toBe("f");
    await adm.api.patch(`organizations?id=eq.${org}`, { public_page: true });
    expect(sql(`select public_page from organizations where id='${org}'`)).toBe("t");
  });
  test("ligada: visitante sem login vê só o que é de todos, publicado e atual", async () => {
    const d = (await visitante(org)).data;
    expect(d.org.name).toBe("Igreja Pública Teste");
    expect(d.notices.map((n: any) => n.title)).toEqual(["Aviso aberto"]);
    expect(d.sermons.map((s: any) => s.title)).toEqual(["Pregação aberta"]);
    expect(d.agenda.map((e: any) => e.title)).toEqual(["Culto futuro"]);
  });
  test("não vaza dados de pessoas nem das tabelas", async () => {
    const d = (await visitante(org)).data;
    expect(JSON.stringify(d)).not.toMatch(/email|phone|birth|user_id/);
    const k = await anonKey();
    const t = await fetch(`${REST}/announcements?select=id`, { headers: { apikey: k, Authorization: `Bearer ${k}` } });
    const rows = t.status === 200 ? await t.json() : [];
    expect(rows).toHaveLength(0);
  });
  test("código inexistente devolve vazio", async () => {
    expect((await visitante("00000000-0000-0000-0000-000000000000")).data).toBeNull();
  });
});
