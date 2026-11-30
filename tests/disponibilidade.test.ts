// Disponibilidade do time (visão do líder): bloqueios viram dias por pessoa e pessoas por dia, só dentro do mês.
import { describe, expect, test } from "bun:test";
import { monthBounds, expandDays, byPerson, byDay, plural, periodo } from "../app/lib/disponibilidade.js";

const nome = (id: string) => ({ joao: "João", maria: "Maria", ana: "Ana" } as any)[id] || id;
const rows = [
  { id: "1", user_id: "joao", start_date: "2026-11-03", end_date: "2026-11-06", all_day: true, note: "viagem" },       // 4 dias
  { id: "2", user_id: "maria", start_date: "2026-10-30", end_date: "2026-11-02", all_day: true },                     // só 1 e 2 de novembro
  { id: "3", user_id: "maria", start_date: "2026-11-20", end_date: "2026-11-22", all_day: false, start_time: "18:00:00", end_time: "22:00:00" },
  { id: "4", user_id: "ana", start_date: "2026-12-01", end_date: "2026-12-03", all_day: true },                      // fora do mês
  { id: "5", user_id: "fora-do-time", start_date: "2026-11-10", end_date: "2026-11-10", all_day: true },
];

describe("disponibilidade do time", () => {
  test("limites do mês, inclusive ano bissexto", () => {
    expect(monthBounds("2026-11-15")).toEqual({ first: "2026-11-01", last: "2026-11-30", days: 30 });
    expect(monthBounds("2028-02-10")).toEqual({ first: "2028-02-01", last: "2028-02-29", days: 29 });
  });
  test("intervalo vira um item por dia, cortado no mês e só das pessoas do time", () => {
    const { first, last } = monthBounds("2026-11-15");
    const d = expandDays(rows, first, last, new Set(["joao", "maria", "ana"]));
    expect(d.filter((x) => x.user_id === "joao").map((x) => x.date)).toEqual(["2026-11-03", "2026-11-04", "2026-11-05", "2026-11-06"]);
    expect(d.filter((x) => x.user_id === "maria").map((x) => x.date)).toEqual(["2026-11-01", "2026-11-02", "2026-11-20", "2026-11-21", "2026-11-22"]);
    expect(d.some((x) => x.user_id === "ana")).toBe(false);
    expect(d.some((x) => x.user_id === "fora-do-time")).toBe(false);
  });
  test("lista por pessoa: mais indisponibilidades primeiro, datas em ordem", () => {
    const { first, last } = monthBounds("2026-11-15");
    const p = byPerson(expandDays(rows, first, last, new Set(["joao", "maria"])), nome);
    expect(p.map((x) => [x.user_id, x.count])).toEqual([["maria", 5], ["joao", 4]]);
    expect(p[0].days[0].date).toBe("2026-11-01");
    expect(p[1].days[0].note).toBe("viagem");
  });
  test("calendário por dia: cada pessoa conta uma vez, mesmo com dois bloqueios no mesmo dia", () => {
    const { first, last } = monthBounds("2026-11-15");
    const dup = [...rows, { id: "6", user_id: "joao", start_date: "2026-11-04", end_date: "2026-11-04", all_day: true }];
    const m = byDay(expandDays(dup, first, last, new Set(["joao", "maria"])), nome);
    expect(m.get("2026-11-04")!.length).toBe(1);
    expect(m.get("2026-11-01")!.map((x: any) => x.user_id)).toEqual(["maria"]);
    expect(m.get("2026-11-07")).toBeUndefined();
  });
  test("textos", () => {
    expect(plural(1)).toBe("1 indisponibilidade"); expect(plural(4)).toBe("4 indisponibilidades");
    expect(periodo({ all_day: true })).toBe("dia todo");
    expect(periodo({ all_day: false, start_time: "18:00:00", end_time: "22:00:00" })).toBe("18:00 às 22:00");
  });
});
