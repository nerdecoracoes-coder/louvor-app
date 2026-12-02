// In Play: código por time de louvor, vínculo de quem não é da igreja, leitura (só leitura) das multitracks.
import { describe, expect, test, beforeAll } from "bun:test";
import { execFileSync } from "node:child_process";
import { newUser, joinChurch } from "./helpers";

const env = { ...process.env, PGHOST: "127.0.0.1", PGPORT: "54322", PGUSER: "postgres", PGPASSWORD: "postgres" };
const sql = (q: string) => execFileSync("psql", ["-At", "-v", "ON_ERROR_STOP=1", "-c", q], { env }).toString().trim();
let admin: any, lider: any, membro: any, fora: any, fora2: any, org: string, org2: string, louvor: string, louvor2: string, infantil: string, song: string, sched: string;

beforeAll(async () => {
  [admin, lider, membro, fora, fora2] = await Promise.all(["Admin IP", "Lider IP", "Membro IP", "Fora IP", "Fora Dois"].map(newUser));
  org = (await admin.api.rpc("create_organization", { p_name: "Igreja In Play" })).data;
  louvor = (await admin.api.post("teams", { org_id: org, name: "Louvor A", team_type: "louvor" })).data[0].id;
  louvor2 = (await admin.api.post("teams", { org_id: org, name: "Louvor B", team_type: "louvor" })).data[0].id;
  infantil = (await admin.api.post("teams", { org_id: org, name: "Crianças", team_type: "infantil" })).data[0].id;
  org2 = (await fora2.api.rpc("create_organization", { p_name: "Outra Igreja" })).data;
  await joinChurch(admin.api, org, lider, membro);
  await admin.api.rpc("add_team_members", { p_team: louvor, p_users: [lider.id, membro.id] });
  await admin.api.patch(`team_members?team_id=eq.${louvor}&user_id=eq.${lider.id}`, { is_leader: true });
  song = sql(`insert into songs (org_id, title, artist, song_key, status) values ('${org}', 'Música Teste', 'Cantor', 'A', 'ready') returning id`).split("\n")[0];
  sched = sql(`insert into schedules (org_id, team_id, title, starts_at, status) values ('${org}', '${louvor}', 'Culto', now() + interval '2 days', 'published') returning id`).split("\n")[0];
  sql(`insert into schedules (org_id, team_id, title, starts_at, status) values ('${org}', '${louvor}', 'Rascunho', now() + interval '3 days', 'draft')`);
  sql(`insert into schedule_songs (schedule_id, org_id, team_id, song_id, position, title_snapshot, song_key) values ('${sched}', '${org}', '${louvor}', '${song}', 1, 'Música Teste', 'G')`);
});

describe("produto da igreja", () => {
  test("sem o In Play ativo, nem o líder vê código", async () => {
    const r = await lider.api.rpc("inplay_team_code", { p_team: louvor });
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r.data)).toContain("não tem o In Play ativo");
  });
  test("membro só lê os produtos; ninguém grava pelo app", async () => {
    sql(`insert into org_products (org_id, product) values ('${org}', 'inplay')`);
    expect((await membro.api.get(`/org_products?org_id=eq.${org}`)).data).toHaveLength(1);
    expect((await fora.api.get(`/org_products?org_id=eq.${org}`)).data).toHaveLength(0);
    expect((await admin.api.post("org_products", { org_id: org, product: "insound" })).ok).toBe(false);
    expect((await admin.api.patch(`org_products?org_id=eq.${org}`, { status: "canceled" })).data).toHaveLength(0);
    expect(sql(`select status from org_products where org_id='${org}'`)).toBe("active");
  });
});

describe("código do time", () => {
  let codigo: string;
  test("líder e administrador veem; membro comum não; time que não é de louvor não", async () => {
    codigo = (await lider.api.rpc("inplay_team_code", { p_team: louvor })).data;
    expect(codigo).toMatch(/^[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/);
    expect((await admin.api.rpc("inplay_team_code", { p_team: louvor })).data).toBe(codigo);   // estável
    expect((await membro.api.rpc("inplay_team_code", { p_team: louvor })).ok).toBe(false);
    expect((await fora.api.rpc("inplay_team_code", { p_team: louvor })).ok).toBe(false);
    expect((await admin.api.rpc("inplay_team_code", { p_team: infantil })).ok).toBe(false);
  });
  test("cada time tem o seu código", async () => {
    const b = (await admin.api.rpc("inplay_team_code", { p_team: louvor2 })).data;
    expect(b).not.toBe(codigo);
  });
  test("a tabela de códigos não é lida direto", async () => {
    expect((await admin.api.get("/inplay_team_codes")).data).toHaveLength(0);
  });

  describe("vincular", () => {
    test("código inválido", async () => {
      const r = (await fora.api.rpc("inplay_redeem", { p_code: "ZZZZ-ZZZZ" })).data;
      expect(r).toEqual({ ok: false, error: "Código inválido" });
    });
    test("aceita hífen, espaço e minúsculas; devolve os dados do time", async () => {
      const r = (await fora.api.rpc("inplay_redeem", { p_code: " " + codigo.toLowerCase().replace("-", " ") + " " })).data;
      expect(r.ok).toBe(true);
      expect(r).toMatchObject({ team_id: louvor, team_name: "Louvor A", org_id: org, org_name: "Igreja In Play" });
      expect(Object.keys(r).sort()).toEqual(["ok", "org_id", "org_name", "team_accent_color", "team_id", "team_logo_url", "team_name"]);
      expect((await fora.api.rpc("inplay_redeem", { p_code: codigo })).data.ok).toBe(true);   // repetir só devolve
      expect(sql(`select count(*) from inplay_links where user_id='${fora.id}'`)).toBe("1");
    });
    test("meus times, e só o dele", async () => {
      const t = (await fora.api.rpc("inplay_my_teams")).data;
      expect(t).toHaveLength(1);
      expect(t[0].team_name).toBe("Louvor A");
      expect((await fora2.api.rpc("inplay_my_teams")).data).toHaveLength(0);
    });
    test("lista de vinculados: só líder/admin; remover", async () => {
      const l = (await lider.api.rpc("inplay_team_links", { p_team: louvor })).data;
      expect(l).toHaveLength(1);
      expect(l[0].user_id).toBe(fora.id);
      expect((await membro.api.rpc("inplay_team_links", { p_team: louvor })).ok).toBe(false);
      expect((await fora.api.rpc("inplay_revoke", { p_team: louvor, p_user: fora.id })).ok).toBe(false);
    });
  });

  describe("ver as escalas e as músicas", () => {
    test("vinculado vê só escalas publicadas do time, com as músicas", async () => {
      const r = (await fora.api.rpc("inplay_schedules", { p_team: louvor })).data;
      expect(r).toHaveLength(1);
      expect(r[0]).toMatchObject({ id: sched, title: "Culto" });
      expect(r[0].songs[0]).toMatchObject({ position: 1, song_id: song, title: "Música Teste", artist: "Cantor", song_key: "G" });
      expect(Object.keys(r[0].songs[0]).sort()).toEqual(["artist", "bpm", "cover_url", "current_project_id", "orig_key", "position", "song_id", "song_key", "status", "title"]);
      expect(r[0].songs[0].orig_key).toBe("A");   // tom original da música (a escala usa G)
    });
    test("sem vínculo não vê; vínculo com outro time não vale", async () => {
      expect((await fora2.api.rpc("inplay_schedules", { p_team: louvor })).ok).toBe(false);
      expect((await fora.api.rpc("inplay_schedules", { p_team: louvor2 })).ok).toBe(false);
    });
    test("vinculado lê as músicas da igreja (só leitura)", async () => {
      expect((await fora.api.get(`/songs?org_id=eq.${org}`)).data).toHaveLength(1);
      expect((await fora2.api.get(`/songs?org_id=eq.${org}`)).data).toHaveLength(0);
      expect((await fora.api.patch(`songs?id=eq.${song}`, { title: "Mudou" })).data).toHaveLength(0);
      expect((await fora.api.post("songs", { org_id: org, title: "Nova" })).ok).toBe(false);
      expect(sql(`select title from songs where id='${song}'`)).toBe("Música Teste");
    });
    test("pode ler o arquivo do Drive de um projeto da igreja", async () => {
      sql(`insert into multitrack_projects (id, org_id, song_id, version, fingerprint, rpp_file_id, rpp_name) values ('00000000-0000-0000-0000-0000000000a1', '${org}', '${song}', 1, 'fp', 'rpp1', 'a.rpp')`);
      sql(`insert into project_media (org_id, project_id, drive_file_id, name) values ('${org}', '00000000-0000-0000-0000-0000000000a1', 'arq-teste', 'faixa.wav')`);
      expect((await fora.api.rpc("can_read_drive_file", { p_file_id: "arq-teste" })).data).toBe(true);
      expect((await fora2.api.rpc("can_read_drive_file", { p_file_id: "arq-teste" })).data).toBe(false);
    });
  });

  describe("redefinir e remover", () => {
    test("redefinir: código antigo morre, quem estava vinculado continua", async () => {
      expect((await membro.api.rpc("inplay_rotate_code", { p_team: louvor })).ok).toBe(false);
      const novo = (await lider.api.rpc("inplay_rotate_code", { p_team: louvor })).data;
      expect(novo).not.toBe(codigo);
      expect((await fora2.api.rpc("inplay_redeem", { p_code: codigo })).data.error).toBe("Código inválido");
      expect((await fora.api.rpc("inplay_my_teams")).data).toHaveLength(1);
      expect((await fora2.api.rpc("inplay_redeem", { p_code: novo })).data.ok).toBe(true);
    });
    test("líder remove alguém; a pessoa perde o acesso", async () => {
      expect((await lider.api.rpc("inplay_revoke", { p_team: louvor, p_user: fora2.id })).ok).toBe(true);
      expect((await fora2.api.rpc("inplay_my_teams")).data).toHaveLength(0);
      expect((await fora2.api.get(`/songs?org_id=eq.${org}`)).data).toHaveLength(0);
    });
    test("a própria pessoa se desvincula", async () => {
      await fora.api.rpc("inplay_unlink", { p_team: louvor });
      expect((await fora.api.rpc("inplay_my_teams")).data).toHaveLength(0);
      expect((await fora.api.get(`/songs?org_id=eq.${org}`)).data).toHaveLength(0);
    });
  });

  describe("proteções", () => {
    test("limite de tentativas erradas: 10 em 10 minutos", async () => {
      const u = await newUser("Tentador");
      for (let i = 0; i < 10; i++) expect((await u.api.rpc("inplay_redeem", { p_code: "AAAA-AAA" + (i % 9 + 2) })).data.error).toBe("Código inválido");
      const r = (await u.api.rpc("inplay_redeem", { p_code: "AAAA-AAAA" })).data;
      expect(r.ok).toBe(false);
      expect(r.error).toContain("Muitas tentativas");
    });
    test("igreja que cancela o In Play: vínculo para de valer; ativar de novo restaura", async () => {
      const novo = (await lider.api.rpc("inplay_rotate_code", { p_team: louvor })).data;
      const v = await newUser("Vinculo Cancel");
      expect((await v.api.rpc("inplay_redeem", { p_code: novo })).data.ok).toBe(true);
      sql(`update org_products set status = 'canceled' where org_id = '${org}' and product = 'inplay'`);
      expect((await v.api.rpc("inplay_my_teams")).data).toHaveLength(0);
      expect((await v.api.get(`/songs?org_id=eq.${org}`)).data).toHaveLength(0);
      expect((await lider.api.rpc("inplay_team_code", { p_team: louvor })).ok).toBe(false);
      expect((await newUser("Outro")).api.rpc("inplay_redeem", { p_code: novo }).then((r: any) => r.data.error)).resolves.toContain("não tem o In Play ativo");
      sql(`update org_products set status = 'active' where org_id = '${org}' and product = 'inplay'`);
      expect((await v.api.rpc("inplay_my_teams")).data).toHaveLength(1);
    });
    test("anônimo não chama nenhuma função", async () => {
      const r = await fetch("http://127.0.0.1:3000/rpc/inplay_my_teams", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      expect(r.status).toBeGreaterThanOrEqual(400);
    });
  });
});
