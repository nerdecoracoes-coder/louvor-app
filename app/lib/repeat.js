// Regras de repetição de escalas: toda semana = mesmo dia da semana; todo mês = mesma posição no mês (ex.: 3º sábado).
export const MAX_REPEAT = 60;
const ymd = (x) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
export const addDays = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return ymd(x); };
export const DOW_LONG = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];
export const ORD = ["1º", "2º", "3º", "4º", "último"];
// "o 3º sábado do mês": posição do dia da semana dentro do mês (a 5ª ocorrência vira "o último")
export const nthDow = (d) => { const x = new Date(d + "T12:00:00"); return { dow: x.getDay(), n: Math.min(5, Math.ceil(x.getDate() / 7)) }; };
export const monthlyDate = (d, i) => {
  const { dow, n } = nthDow(d), b = new Date(d + "T12:00:00"), y = b.getFullYear(), m = b.getMonth() + i;
  const dim = new Date(y, m + 1, 0).getDate();
  let day = 1 + ((dow - new Date(y, m, 1).getDay() + 7) % 7) + (n - 1) * 7;
  while (day > dim) day -= 7;
  return ymd(new Date(y, m, day, 12));
};
export const UNITS = [["day", "dias"], ["week", "semanas"], ["month", "meses"]];
export const customLabel = (c, d) => {
  const n = Math.max(1, Number(c?.every) || 1), u = c?.unit || "week";
  if (u === "day") return n === 1 ? "Todo dia" : `A cada ${n} dias`;
  if (u === "month") return n === 1 ? "Todo mês (mesmo dia)" : `A cada ${n} meses (mesmo dia)`;
  const days = (c?.dows?.length ? [...c.dows].sort((a, b) => a - b) : [nthDow(d).dow]).map((i) => DOW_LONG[i].replace("-feira", "")).join(", ");
  return `${n === 1 ? "Toda semana" : `A cada ${n} semanas`} (${days})`;
};
export const repeatLabel = (kind, d, c) => kind === "custom" ? customLabel(c, d) : (({ dow, n }) => kind === "weekly" ? `Toda ${DOW_LONG[dow]}` : kind === "biweekly" ? `A cada 2 semanas (${DOW_LONG[dow]})` : `Todo mês (${ORD[n - 1]} ${DOW_LONG[dow]})`)(nthDow(d));
// repetição personalizada: a cada N dias / semanas (nos dias escolhidos) / meses (mesmo número do dia, ajustado ao fim do mês curto)
const customDates = (date, until, c) => {
  const n = Math.max(1, Math.min(365, Number(c?.every) || 1)), out = [], u = c?.unit || "week";
  if (u === "day") { for (let i = 0; out.length < MAX_REPEAT; i++) { const d = addDays(date, n * i); if (d > until) break; out.push(d); } return out; }
  if (u === "month") {
    const b = new Date(date + "T12:00:00");
    for (let i = 0; out.length < MAX_REPEAT; i++) { const m = b.getMonth() + n * i, dim = new Date(b.getFullYear(), m + 1, 0).getDate(), d = ymd(new Date(b.getFullYear(), m, Math.min(b.getDate(), dim), 12)); if (d > until) break; out.push(d); }
    return out;
  }
  const dows = c?.dows?.length ? c.dows : [new Date(date + "T12:00:00").getDay()];
  const start = addDays(date, -new Date(date + "T12:00:00").getDay());   // domingo da semana da primeira data
  for (let w = 0; out.length < MAX_REPEAT; w++) {
    const wk = addDays(start, 7 * n * w); if (wk > until) break;
    for (let k = 0; k < 7; k++) { if (!dows.includes(k)) continue; const d = addDays(wk, k); if (d >= date && d <= until && out.length < MAX_REPEAT) out.push(d); }
  }
  return out;
};
// todas as datas da repetição, da primeira até `until`: toda semana = mesmo dia da semana; todo mês = mesma posição no mês (ex.: 3º sábado)
export const repeatDates = (date, kind, until, c) => {
  if (kind === "custom") return customDates(date, until, c);
  const out = [date];
  for (let i = 1; out.length < MAX_REPEAT; i++) { const d = kind === "monthly" ? monthlyDate(date, i) : addDays(date, (kind === "weekly" ? 7 : 14) * i); if (d > until) break; out.push(d); }
  return out;
};
export const repeatUntilDefault = (date, kind, c) => {
  const x = new Date(date + "T12:00:00");
  if (kind === "monthly" || (kind === "custom" && c?.unit === "month")) return monthlyDate(date, 11);   // 12 meses
  const eom = ymd(new Date(x.getFullYear(), x.getMonth() + 1, 0, 12));        // até o fim do mês
  return repeatDates(date, kind, eom, c).length > 1 ? eom : ymd(new Date(x.getFullYear(), x.getMonth() + 2, 0, 12));
};
