// insound (família Somos): código por time (louvor e multimídia), vínculo, has_inplay e autorização do canal ao vivo palco:<org>.
import { describe, expect, test, beforeAll } from "bun:test";
import { execFileSync } from "node:child_process";
import { newUser, joinChurch } from "./helpers";

const env = { ...process.env, PGHOST: "127.0.0.1", PGPORT: "54322", PGUSER: "postgres", PGPASSWORD: "postgres" };
const sql = (q: string) => execFileSync("psql", ["-At", "-v", "ON_ERROR_STOP=1", "-c", q], { env }).toString().trim();
let admin: any, lider: any, membro: any, fora: any, outra: any, dev: any, org: string, org2: string, louvor: string, multi: string, infantil: string;
const palco = async (u: any, t: string) => (await u.api.rpc("palco_can_join", { p_topic: t })).data;

beforeAll(async () => {
  [admin, lider, membro, fora, outra, dev] = await Promise.all(["Admin IS", "Lider IS", "Membro IS", "Fora IS", "Outra IS", "Dev IS"].map(newUser));
  org = (await admin.api.rpc("create_organization", { p_name: "Igreja insound" })).data;
  org2 = (await outra.api.rpc("create_organization", { p_name: "Outra Igreja IS" })).data;
  louvor = (await admin.api.post("teams", { org_id: org, name: "Louvor", team_type: "louvor" })).data[0].id;
  multi = (await admin.api.post("teams", { org_id: org, name: "Multimídia", team_type: "multimidia" })).data[0].id;
  infantil = (await admin.api.post("teams", { org_id: org, name: "Crianças", team_type: "infantil" })).data[0].id;
  await joinChurch(admin.api, org, lider, membro);
  await admin.api.rpc("add_team_members", { p_team: louvor, p_users: [lider.id, membro.id] });
  await admin.api.patch(`team_members?team_id=eq.${louvor}&user_id=eq.${lider.id}`, { is_leader: true });
  sql(`update profiles set is_developer = true where id = '${dev.id}'`);
});

describe("produtos da igreja: quem grava", () => {
  test("administrador da igreja só lê; desenvolvedor grava", async () => {
    expect((await admin.api.post("org_products", { org_id: org, product: "insound" })).ok).toBe(false);
    const r = await dev.api.post("org_products", { org_id: org, product: "insound" });
    expect(r.status).toBe(201);
    expect((await admin.api.get(`/org_products?org_id=eq.${org}`)).data).toHaveLength(1);
    expect((await dev.api.patch(`org_products?org_id=eq.${org}&product=eq.insound`, { status: "canceled" })).ok).toBe(true);
    expect((await admin.api.rpc("insound_team_code", { p_team: louvor })).ok).toBe(false);
    expect((await dev.api.patch(`org_products?org_id=eq.${org}&product=eq.insound`, { status: "active" })).ok).toBe(true);
  });
});

describe("código insound", () => {
  let codigo: string, codigoMulti: string;
  test("líder/admin veem; membro, fora e time de outro tipo não", async () => {
    codigo = (await lider.api.rpc("insound_team_code", { p_team: louvor })).data;
    expect(codigo).toMatch(/^[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/);
    expect((await admin.api.rpc("insound_team_code", { p_team: louvor })).data).toBe(codigo);
    codigoMulti = (await admin.api.rpc("insound_team_code", { p_team: multi })).data;
    expect(codigoMulti).not.toBe(codigo);
    expect((await membro.api.rpc("insound_team_code", { p_team: louvor })).ok).toBe(false);
    expect((await fora.api.rpc("insound_team_code", { p_team: louvor })).ok).toBe(false);
    expect((await admin.api.rpc("insound_team_code", { p_team: infantil })).ok).toBe(false);
  });
  test("tabelas sem acesso direto; código do In Play é independente", async () => {
    expect((await admin.api.get("/insound_team_codes")).data).toHaveLength(0);
    expect((await admin.api.get("/insound_attempts")).data).toHaveLength(0);
    expect(sql(`select count(*) from inplay_team_codes`)).toBe("0");
  });
  test("código errado e igreja sem insound", async () => {
    expect((await fora.api.rpc("insound_redeem", { p_code: "ZZZZ-ZZZZ" })).data).toEqual({ ok: false, error: "Código inválido" });
    sql(`update org_products set status = 'canceled' where org_id = '${org}' and product = 'insound'`);
    expect((await fora.api.rpc("insound_redeem", { p_code: codigo })).data).toEqual({ ok: false, error: "Esta igreja não tem o insound ativo" });
    sql(`update org_products set status = 'active' where org_id = '${org}' and product = 'insound'`);
  });
  test("código certo (com hífen, espaço e minúsculas): dados do time e has_inplay falso", async () => {
    const r = (await fora.api.rpc("insound_redeem", { p_code: " " + codigo.toLowerCase().replace("-", " ") })).data;
    expect(r).toMatchObject({ ok: true, team_id: louvor, team_name: "Louvor", org_id: org, org_name: "Igreja insound", has_inplay: false });
    expect(Object.keys(r).sort()).toEqual(["has_inplay", "ok", "org_id", "org_name", "team_accent_color", "team_id", "team_logo_url", "team_name"]);
    expect(sql(`select count(*) from insound_links where user_id='${fora.id}'`)).toBe("1");
    expect((await fora.api.rpc("insound_redeem", { p_code: codigo })).data.ok).toBe(true);   // repetir só devolve
    expect(sql(`select count(*) from insound_links where user_id='${fora.id}'`)).toBe("1");
  });
  test("time de multimídia também vincula; has_inplay verdadeiro quando a igreja tem os dois", async () => {
    sql(`insert into org_products (org_id, product) values ('${org}', 'inplay')`);
    const r = (await fora.api.rpc("insound_redeem", { p_code: codigoMulti })).data;
    expect(r).toMatchObject({ ok: true, team_id: multi, has_inplay: true });
    const l = (await fora.api.rpc("insound_my_links")).data;
    expect(l).toHaveLength(2);
    expect(l.every((x: any) => x.has_inplay === true)).toBe(true);
    expect(Object.keys(l[0]).sort()).toEqual(["has_inplay", "linked_at", "org_id", "org_name", "team_accent_color", "team_id", "team_logo_url", "team_name"]);
    sql(`update org_products set status = 'canceled' where org_id = '${org}' and product = 'inplay'`);
    expect((await fora.api.rpc("insound_my_links")).data.every((x: any) => x.has_inplay === false)).toBe(true);
  });
  test("lista de vinculados: só líder/admin; revogar e desvincular", async () => {
    const l = (await lider.api.rpc("insound_team_links", { p_team: louvor })).data;
    expect(l).toHaveLength(1);
    expect((await membro.api.rpc("insound_team_links", { p_team: louvor })).ok).toBe(false);
    expect((await fora.api.rpc("insound_revoke", { p_team: louvor, p_user: fora.id })).ok).toBe(false);
    expect((await lider.api.rpc("insound_revoke", { p_team: louvor, p_user: fora.id })).ok).toBe(true);
    expect((await fora.api.rpc("insound_my_links")).data).toHaveLength(1);   // só o multimídia sobrou
    await fora.api.rpc("insound_unlink", { p_team: multi });
    expect((await fora.api.rpc("insound_my_links")).data).toHaveLength(0);
  });
  test("redefinir: código antigo morre, vínculos continuam", async () => {
    const v = await newUser("Vinculado IS");
    expect((await v.api.rpc("insound_redeem", { p_code: codigo })).data.ok).toBe(true);
    expect((await membro.api.rpc("insound_rotate_code", { p_team: louvor })).ok).toBe(false);
    const novo = (await lider.api.rpc("insound_rotate_code", { p_team: louvor })).data;
    expect(novo).not.toBe(codigo);
    expect((await newUser("Outro IS")).api.rpc("insound_redeem", { p_code: codigo }).then((r: any) => r.data.error)).resolves.toBe("Código inválido");
    expect((await v.api.rpc("insound_my_links")).data).toHaveLength(1);
  });
  test("limite: 10 erros em 10 minutos", async () => {
    const u = await newUser("Tentador IS");
    for (let i = 0; i < 10; i++) expect((await u.api.rpc("insound_redeem", { p_code: "AAAA-AAA" + (i % 8 + 2) })).data.error).toBe("Código inválido");
    const r = (await u.api.rpc("insound_redeem", { p_code: "AAAA-AAAA" })).data;
    expect(r).toEqual({ ok: false, error: "Muitas tentativas. Tente de novo em alguns minutos." });
  });
  test("anônimo não chama as funções", async () => {
    for (const f of ["insound_my_links", "palco_can_join"]) {
      const r = await fetch(`http://127.0.0.1:3000/rpc/${f}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      expect(r.status).toBeGreaterThanOrEqual(400);
    }
  });
});

describe("canal ao vivo palco:<org>", () => {
  const T = () => `palco:${org}`;
  test("sem o In Play ativo na igreja, ninguém entra", async () => {
    expect(await palco(admin, T())).toBe(false);
    sql(`update org_products set status = 'active' where org_id = '${org}' and product = 'inplay'`);
  });
  test("membro da igreja entra; de outra igreja não", async () => {
    expect(await palco(membro, T())).toBe(true);
    expect(await palco(admin, T())).toBe(true);
    expect(await palco(outra, T())).toBe(false);
    expect(await palco(fora, T())).toBe(false);
  });
  test("vinculado ao In Play entra", async () => {
    const v = await newUser("Vinc InPlay");
    sql(`insert into inplay_links (user_id, team_id, org_id) values ('${v.id}', '${louvor}', '${org}')`);
    expect(await palco(v, T())).toBe(true);
  });
  test("vinculado ao insound entra só com o insound ativo", async () => {
    const v = await newUser("Vinc Insound");
    sql(`insert into insound_links (user_id, team_id, org_id) values ('${v.id}', '${multi}', '${org}')`);
    expect(await palco(v, T())).toBe(true);
    sql(`update org_products set status = 'canceled' where org_id = '${org}' and product = 'insound'`);
    expect(await palco(v, T())).toBe(false);
    sql(`update org_products set status = 'active' where org_id = '${org}' and product = 'insound'`);
  });
  test("tópico inválido nunca dá erro: só falso", async () => {
    for (const t of ["", "palco:", "palco:não-é-uuid", `palco:${org}x`, `outro:${org}`, `PALCO ${org}`, `palco:${org}:extra`, "palco:00000000-0000-0000-0000-000000000000"])
      expect(await palco(membro, t)).toBe(false);
    expect((await membro.api.rpc("palco_can_join", { p_topic: null })).data).toBe(false);
  });
});
