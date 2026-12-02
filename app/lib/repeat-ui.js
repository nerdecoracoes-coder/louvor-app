// Campo "Repetir" compartilhado (escalas e agenda da igreja): padrões prontos + personalizado (a cada N dias/semanas/meses).
import { repeatDates, repeatUntilDefault, repeatLabel, UNITS, MAX_REPEAT } from "./repeat.js";
import { esc, icon, fDate } from "../core.js";

export const newRepeat = () => ({ repeat: "none", until: "", untilSet: false, every: 1, unit: "week", dows: [] });
const spec = (r) => (r.repeat === "custom" ? { every: r.every, unit: r.unit, dows: r.dows } : undefined);
export const datesOf = (r, date) => (r.repeat === "none" ? [date] : repeatDates(date, r.repeat, r.until && r.until >= date ? r.until : repeatUntilDefault(date, r.repeat, spec(r)), spec(r)));
export const syncUntil = (r, date) => { if (r.repeat !== "none" && !r.untilSet) r.until = repeatUntilDefault(date, r.repeat, spec(r)); };
const DOW_SHORT = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

// `what`: o que será criado ("escalas", "eventos"); `extra`: frase final (ex.: "Cada uma com os mesmos participantes")
export function repeatFields(r, date, what, extra = "") {
  const opts = [["none", "Não se repete"], ["weekly", repeatLabel("weekly", date)], ["biweekly", repeatLabel("biweekly", date)], ["monthly", repeatLabel("monthly", date)], ["custom", "Personalizar…"]];
  const ds = datesOf(r, date), sh = (d) => fDate(d + "T12:00:00").slice(0, 5);
  return `<div class="two"><fieldset class="of"><legend>Repetir</legend><select name="repeat">${opts.map(([k, l]) => `<option value="${k}" ${r.repeat === k ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></fieldset>
      ${r.repeat !== "none" ? `<fieldset class="of"><legend>Até</legend><input type="date" name="until" value="${r.until}" min="${date}"></fieldset>` : ""}</div>
    ${r.repeat === "custom" ? `<div class="card rcustom" style="margin:-4px 0 12px"><div class="row gap" style="align-items:center;flex-wrap:wrap"><span>A cada</span>
        <input class="input" type="number" name="r_every" min="1" max="365" value="${r.every}" style="width:76px">
        <select class="input" name="r_unit" style="width:auto">${UNITS.map(([k, l]) => `<option value="${k}" ${r.unit === k ? "selected" : ""}>${l}</option>`).join("")}</select></div>
      ${r.unit === "week" ? `<p class="tiny muted" style="margin:10px 0 6px">Nos dias:</p><div class="chips" style="flex-wrap:wrap">${DOW_SHORT.map((n, i) => `<button type="button" class="chip ${(r.dows.length ? r.dows : [new Date(date + "T12:00:00").getDay()]).includes(i) ? "on" : ""}" data-rdow="${i}" aria-pressed="${(r.dows.length ? r.dows : [new Date(date + "T12:00:00").getDay()]).includes(i)}">${n}</button>`).join("")}</div>` : ""}</div>` : ""}
    ${r.repeat !== "none" ? `<p class="tiny muted" style="margin:-4px 0 12px">${icon("calendar")} ${ds.length > 1 ? `Cria ${ds.length} ${what}: ${ds.slice(0, 6).map(sh).join(", ")}${ds.length > 6 ? ` … ${sh(ds[ds.length - 1])}` : ""}.` : "Escolha uma data em “Até” depois da primeira."} ${extra} (no máximo ${MAX_REPEAT}).</p>` : ""}`;
}

// trata os eventos do campo; devolve true quando o evento era dele (aí é só redesenhar)
export function repeatEvent(e, r, date) {
  const t = e.target, n = t.name;
  if (e.type === "click") {
    const b = t.closest?.("[data-rdow]"); if (!b) return false;
    const i = Number(b.dataset.rdow), cur = r.dows.length ? r.dows : [new Date(date + "T12:00:00").getDay()];
    r.dows = cur.includes(i) ? cur.filter((x) => x !== i) : [...cur, i]; if (!r.dows.length) r.dows = [i];
    syncUntil(r, date); return true;
  }
  if (n === "repeat") { r.repeat = t.value; r.untilSet = false; syncUntil(r, date); return true; }
  if (n === "until") { r.until = t.value; r.untilSet = true; return true; }
  if (n === "r_every") { r.every = Math.max(1, Math.min(365, parseInt(t.value, 10) || 1)); syncUntil(r, date); return true; }
  if (n === "r_unit") { r.unit = t.value; if (r.unit !== "week") r.dows = []; syncUntil(r, date); return true; }
  return false;
}
