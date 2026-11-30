// Bloqueio de datas POR TIME e bloqueio total na escala.
import { describe, expect, test, beforeAll } from "bun:test";
import { newUser, joinChurch } from "./helpers";

let admin: any, pessoa: any, outra: any, org = "", timeA = "", timeB = "", timeC = "";
const dia = (n: number) => { const d = new Date(Date.now() + n * 86400e3); return d.toISOString().slice(0, 10); };
const quando = (n: number, h = 19) => new Date(Date.parse(`${dia(n)}T00:00:00Z`) + (h + 3) * 3600e3).toISOString();   // h em Brasília (UTC-3)
const cand = async (team: string, n: number, h = 19) =>
  (await admin.api.rpc("schedule_candidates", { p_team: team, p_starts: quando(n, h), p_ends: null, p_exclude_schedule: null })).data.find((c: any) => c.user_id === pessoa.id);
const escala = async (team: string, n: number, h = 19) =>
  (await admin.api.post("schedules", { org_id: org, team_id: team, title: "Culto", starts_at: quando(n, h), created_by: admin.id })).data[0].id;
const escalar = async (schedule: string, team: string, user = pessoa) =>
  admin.api.post("schedule_assignments", { schedule_id: schedule, org_id: org, team_id: team, user_id: user.id });

beforeAll(async () => {
  [admin, pessoa, outra] = await Promise.all(["Admin B", "Pessoa B", "Outra B"].map(newUser));
  org = (await admin.api.rpc("create_organization", { p_name: "Igreja Bloqueio" })).data;
  timeA = (await admin.api.post("teams", { org_id: org, name: "Louvor B", team_type: "louvor" })).data[0].id;
  timeB = (await admin.api.post("teams", { org_id: org, name: "Mídia B", team_type: "louvor" })).data[0].id;
  timeC = (await admin.api.post("teams", { org_id: org, name: "Recepção B", team_type: "louvor" })).data[0].id;
  await joinChurch(admin.api, org, pessoa, outra);
  for (const t of [timeA, timeB]) {
    await admin.api.rpc("add_team_members", { p_team: t, p_users: [pessoa.id] });
    const role = (await admin.api.post("music_roles", { org_id: org, name: "Função " + t.slice(0, 4) })).data[0].id;
    await admin.api.post("team_member_roles", { team_id: t, user_id: pessoa.id, role_id: role, org_id: org });
  }
  await admin.api.rpc("add_team_members", { p_team: timeC, p_users: [outra.id] });
});

describe("bloqueio por time", () => {
  test("o bloqueio marcado em um time vale só para ele", async () => {
    const r = await pessoa.api.post("unavailability", { org_id: org, user_id: pessoa.id, team_id: timeA, start_date: dia(10), end_date: dia(10), note: "viagem" });
    expect(r.ok).toBe(true);
    expect((await cand(timeA, 10)).available).toBe(false);
    expect((await cand(timeA, 10)).unavailable_note).toBe("viagem");
    expect((await cand(timeB, 10)).available).toBe(true);
  });
  test("bloqueio antigo, sem time, continua valendo para todos os times da pessoa", async () => {
    await pessoa.api.post("unavailability", { org_id: org, user_id: pessoa.id, start_date: dia(11), end_date: dia(12) });
    for (const t of [timeA, timeB]) { expect((await cand(t, 11)).available).toBe(false); expect((await cand(t, 12)).available).toBe(false); }
    expect((await cand(timeA, 13)).available).toBe(true);
  });
  test("bloqueio parcial só vale para o horário que se sobrepõe", async () => {
    await pessoa.api.post("unavailability", { org_id: org, user_id: pessoa.id, team_id: timeB, start_date: dia(14), end_date: dia(14), all_day: false, start_time: "18:00", end_time: "21:00" });
    expect((await cand(timeB, 14, 19)).available).toBe(false);
    expect((await cand(timeB, 14, 22)).available).toBe(true);
    expect((await cand(timeA, 14, 19)).available).toBe(true);
  });
  test("ninguém marca bloqueio em time do qual não faz parte", async () => {
    const r = await pessoa.api.post("unavailability", { org_id: org, user_id: pessoa.id, team_id: timeC, start_date: dia(20), end_date: dia(20) });
    expect(r.ok).toBe(false);
  });
});

describe("bloqueio total na escala", () => {
  test("quem está bloqueado no dia não pode ser escalado naquele time", async () => {
    const s = await escala(timeA, 10);
    const r = await escalar(s, timeA);
    expect(JSON.stringify(r.data)).toContain("participant_unavailable");
    expect((await admin.api.get(`/schedule_assignments?schedule_id=eq.${s}`)).data).toHaveLength(0);
  });
  test("o mesmo dia, em outro time em que a pessoa não bloqueou, ela pode ser escalada", async () => {
    const s = await escala(timeB, 10);
    expect((await escalar(s, timeB)).ok).toBe(true);
  });
  test("bloqueio antigo (sem time) também impede", async () => {
    const s = await escala(timeB, 11);
    expect(JSON.stringify((await escalar(s, timeB)).data)).toContain("participant_unavailable");
  });
  test("removendo o bloqueio, a pessoa volta a poder ser escalada", async () => {
    const s = await escala(timeA, 10);
    expect((await escalar(s, timeA)).ok).toBe(false);
    const del = await pessoa.api.del(`unavailability?team_id=eq.${timeA}&start_date=eq.${dia(10)}`);
    expect(del.ok).toBe(true);
    expect((await cand(timeA, 10)).available).toBe(true);
    expect((await escalar(s, timeA)).ok).toBe(true);
  });
  test("bloqueio parcial: horário livre pode, horário bloqueado não", async () => {
    const livre = await escala(timeB, 14, 22), preso = await escala(timeB, 14, 19);
    expect((await escalar(livre, timeB)).ok).toBe(true);
    expect(JSON.stringify((await escalar(preso, timeB)).data)).toContain("participant_unavailable");
  });
  test("quem já estava escalado antes do bloqueio não é mexido (confirmar, recusar etc. continua funcionando)", async () => {
    const s = await escala(timeB, 30);
    expect((await escalar(s, timeB)).ok).toBe(true);
    await pessoa.api.post("unavailability", { org_id: org, user_id: pessoa.id, team_id: timeB, start_date: dia(30), end_date: dia(30) });
    const upd = await admin.api.patch(`schedule_assignments?schedule_id=eq.${s}&user_id=eq.${pessoa.id}`, { role_name: "Vocal" });
    expect(upd.ok).toBe(true);
  });
});
