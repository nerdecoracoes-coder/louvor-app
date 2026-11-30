// Disponibilidade do time (visão do líder): transforma os bloqueios cadastrados (intervalos de datas) em dias por pessoa e pessoas por dia.
// Funções puras, sem tela e sem banco, para poderem ser testadas. Datas sempre como "AAAA-MM-DD" (sem fuso).

const pad = (n) => String(n).padStart(2, "0");
const iso = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const parse = (s) => new Date(`${s}T12:00:00Z`);

/** Primeiro e último dia do mês de uma data "AAAA-MM-DD". */
export function monthBounds(day) {
  const d = parse(day);
  const first = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1, 12));
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0, 12));
  return { first: iso(first), last: iso(last), days: last.getUTCDate() };
}

/** Desmembra cada bloqueio (de..até) em um item por dia, só dentro do mês e só das pessoas informadas (se `only` vier). */
export function expandDays(rows, first, last, only = null) {
  const out = [];
  for (const r of rows || []) {
    if (only && !only.has(r.user_id)) continue;
    const from = r.start_date > first ? r.start_date : first;
    const to = r.end_date < last ? r.end_date : last;
    if (to < from) continue;
    for (let d = parse(from); iso(d) <= to; d = new Date(d.getTime() + 864e5)) {
      out.push({ id: r.id, user_id: r.user_id, date: iso(d), note: r.note || "", all_day: r.all_day !== false, start_time: r.start_time || null, end_time: r.end_time || null });
    }
  }
  return out;
}

/** Por pessoa: quantas indisponibilidades (dias) e quais. Mais indisponibilidades primeiro; empate em ordem alfabética. */
export function byPerson(days, nameOf = (id) => id) {
  const m = new Map();
  for (const x of days) { if (!m.has(x.user_id)) m.set(x.user_id, []); m.get(x.user_id).push(x); }
  for (const list of m.values()) list.sort((a, b) => a.date.localeCompare(b.date));
  return [...m.entries()].map(([user_id, list]) => ({ user_id, count: list.length, days: list }))
    .sort((a, b) => b.count - a.count || String(nameOf(a.user_id)).localeCompare(String(nameOf(b.user_id)), "pt-BR"));
}

/** Por dia: quem está indisponível. Uma pessoa conta uma vez por dia, mesmo com dois bloqueios no mesmo dia. */
export function byDay(days, nameOf = (id) => id) {
  const m = new Map();
  for (const x of days) {
    if (!m.has(x.date)) m.set(x.date, []);
    const list = m.get(x.date);
    if (!list.some((y) => y.user_id === x.user_id)) list.push(x);
  }
  for (const list of m.values()) list.sort((a, b) => String(nameOf(a.user_id)).localeCompare(String(nameOf(b.user_id)), "pt-BR"));
  return m;
}

/** "indisponibilidade" / "indisponibilidades" conforme o número. */
export const plural = (n) => `${n} ${n === 1 ? "indisponibilidade" : "indisponibilidades"}`;

/** Hora do bloqueio parcial ("18:00 às 22:00") ou "dia todo". */
export const periodo = (x) => (x.all_day ? "dia todo" : `${String(x.start_time).slice(0, 5)} às ${String(x.end_time).slice(0, 5)}`);
