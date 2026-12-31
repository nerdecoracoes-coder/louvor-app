// Núcleo do app: estado, rotas, utilidades de interface e tema.
import { createClient } from "./sb.js";

const cfg = window.LOUVOR_CONFIG || {};
export const sb = createClient(cfg.supabaseUrl || "", cfg.supabaseAnonKey || "");
export const configured = !!(cfg.supabaseUrl && cfg.supabaseAnonKey);
export const TZ = "America/Sao_Paulo";

// ---------------------------------------------------------------- estado
export const state = {
  user: null,          // auth user
  profile: null,       // profiles row
  orgs: [],            // [{org_id, role, display_name, organizations:{...}}]
  org: null,           // organização selecionada
  role: null,          // 'admin' | 'member' na organização selecionada
  myTeams: [],         // times do usuário na org (com is_leader)
  orgTeams: [],        // times da igreja (para pedidos a outros times)
  leaderOf: new Set(),
  space: null,         // onde o usuário está: um time (objeto de myTeams) ou null = área da igreja
  unread: 0,
  access: null,        // my_access(): papéis na igreja selecionada (desenvolvedor, administrador, liderança geral, redes, times)
};
// O app abre no último time usado; a igreja é um lugar para onde a pessoa vai quando quiser.
const spaceKey = () => `somos.space:${state.org?.id || ""}`;
// time que dá para abrir como "espaço": os meus; o administrador também entra nos demais times da igreja
export const findTeam = (id) => state.myTeams.find((t) => t.id === id) || (isAdmin() ? (state.orgTeams || []).find((t) => t.id === id) : null) || null;

export function setSpace(teamId, persist = true) {
  state.space = (teamId && findTeam(teamId)) || null;
  if (persist) try { localStorage.setItem(spaceKey(), state.space ? state.space.id : "church"); } catch {}
  applyOrgTheme();
  document.dispatchEvent(new CustomEvent("space-changed"));
}
function restoreSpace() {
  if (state.verComo?.team && state.verComo.team !== "all" && findTeam(state.verComo.team)) return setSpace(state.verComo.team, false);   // "Servo/Líder · time": entra no próprio time
  if (state.verComo) return setSpace(null, false);   // demais visões começam na igreja; dali a pessoa entra em qualquer time
  let saved = null; try { saved = localStorage.getItem(spaceKey()); } catch {}
  if (saved === "church" && !teamOnly()) return setSpace(null, false);
  setSpace(findTeam(saved)?.id || state.myTeams[0]?.id || null, false);
}
export const inTeam = () => !!state.space;
export const isAdmin = () => state.role === "admin";
export const isGuest = () => state.role === "guest";
// Fase de testes: quem não é administrador e participa de algum time vê o app só como o(s) próprio(s) time(s):
// sem a visão geral da igreja, sem a lista de times e sem entrar em times alheios. Para liberar de novo: false.
// (só os testes automáticos ligam window.SOMOS_OPEN para enxergar tudo)
export const RESTRICT_TO_TEAMS = true;
// o primeiro passo de quem adota o app é cadastrar a igreja (instituição); a equipe de louvor avulsa fica como opção secundária.
export const CHURCH_SIGNUP = true;
// modo desenvolvedor (profiles.is_developer, ligado só pelo SQL Editor): enxerga o app completo enquanto o resto não é liberado
export const realDeveloper = () => state.profile?.is_developer === true;
// "Ver como" é do desenvolvedor e da conta de demonstração (admin da igreja fictícia), de mais ninguém
export const isDemoAdmin = () => state.user?.email === "admin@demo.somos.invalid";
export const canVerComo = () => realDeveloper() || isDemoAdmin();
export const isDeveloper = () => realDeveloper() && !state.verComo;   // "ver como" desliga o modo desenvolvedor na interface
export const teamOnly = () => globalThis.SOMOS_OPEN !== true && !isDeveloper() && !state.verComo && state.myTeams.length > 0 && (!!state.org?.team_only || (RESTRICT_TO_TEAMS && !isAdmin()));
// caminhos que ficam fechados nesse modo (nada além do que é do time e da própria pessoa)
export function blockedInTeamOnly(path) {
  if (!teamOnly()) return false;
  const mine = (id) => state.myTeams.some((t) => t.id === id);
  if (/^\/(igreja|inicio|agenda|avisos|org|nova-org|convidar-membro|times|times\/novo|pedidos|pedido|aniversariantes)(\/|$)/.test(path) && path !== "/times" + "/" + (state.space?.id || "-")) {
    const tm = /^\/times\/([0-9a-f-]{36})/.exec(path);
    return !(tm && mine(tm[1]));
  }
  const tm = /^\/(?:times|chat|t)\/([0-9a-f-]{36})/.exec(path);
  if (tm && !mine(tm[1])) return true;
  const cal = /^\/calendario\/time:([0-9a-f-]{36})/.exec(path);
  if (cal && !mine(cal[1])) return true;
  if (path === "/calendario/igreja") return true;
  return false;
}
// ---- ambientes: SOMOS Um (comunidade) · SOMOS Servos (times) · SOMOS Chamados (liderança). Tudo na mesma conta; o servidor decide (my_access).
export const myNetworks = () => state.access?.networks || [];
export const isGeneralLeader = () => !!state.access?.general_leader;
// pode configurar redes e liderança: administrador, desenvolvedor ou liderança geral com a ação "administrar"
export const canAdminOrg = () => isDeveloper() || isAdmin() || (state.access?.general_leader?.actions || []).includes("administer");
// SOMOS Chamados: desenvolvedor, administrador, liderança geral, supervisor de rede ou líder de algum ministério
export const peopleCan = (a) => (state.access?.people || []).includes(a);
// permissões dos módulos novos (o servidor confere de novo em cada operação)
// atalho do menu visível? (sem a regra do servidor, mostra como antes)
export const menuShow = (k) => state.menu?.[k] !== false;
// atualiza os atalhos do menu (vínculo, jornada, decisão); só avisa a interface quando algo mudou
let menuAt = 0;
export async function refreshMenu(force = false) {
  if (!state.org || !state.user || (!force && Date.now() - menuAt < 8000)) return;
  menuAt = Date.now();
  try {
    const m = await sb.rpc("my_menu", { p_org: state.org.id });
    const next = menuForVerComo(m.error ? null : m.data);
    if (JSON.stringify(next) !== JSON.stringify(state.menu)) { state.menu = next; document.dispatchEvent(new Event("menu-changed")); }
  } catch {}
}
export const modCan = (a) => (state.mods?.actions || []).includes(a);
export const modAny = (...a) => a.some(modCan);
export const cellScope = () => !!state.mods?.cell_scope;
// cadastro de pessoas: só quem recebeu alguma permissão do módulo (administrador ou concessão); ser líder não basta
export const canWelcome = () => peopleCan("people_welcome") || peopleCan("people_edit");
// SOMOS Servos: quem participa de algum time (administrador e desenvolvedor também enxergam o ambiente)
export const hasServos = () => state.myTeams.length > 0 || isAdmin() || isDeveloper();
export const canPeople = () => ["people_view", "people_edit", "people_approve", "people_import"].some(peopleCan);
export const canChamados = () => !!state.access && (state.access.developer || state.access.admin || !!state.access.general_leader || !!state.access.secretary || canPeople() || canWelcome() || myNetworks().length > 0 || (state.access.leader_of || []).length > 0 || (state.mods?.actions || []).length > 0 || !!state.mods?.cell_scope);
export const environments = () => [
  ...(!teamOnly() && (state.access?.member || isDeveloper()) ? [{ key: "um", label: "SOMOS Um" }] : []),
  ...(state.myTeams.length || (isDeveloper() && (state.orgTeams || []).length) ? [{ key: "servos", label: "SOMOS Servos" }] : []),
  ...(canChamados() ? [{ key: "chamados", label: "SOMOS Chamados" }] : []),
];
export const canManageTeam = (teamId) => isAdmin() || state.leaderOf.has(teamId);
// Perspectiva em um time: líder de verdade (ou administrador que não faz parte do time) vê a disponibilidade do time;
// quem é integrante sem liderar aquele time (mesmo sendo administrador da igreja ou líder de outro time) marca as próprias indisponibilidades.
export const viewAsLeader = (teamId) => state.leaderOf.has(teamId) || (isAdmin() && !state.myTeams.some((t) => t.id === teamId));
export const isStaff = () => isAdmin() || state.leaderOf.size > 0;
// Coordenador de agenda: escolhido pelo administrador; monta a agenda da igreja e os avisos gerais
// Quem vê o diretor do culto: servos (de qualquer time), pastores, administradores, quem monta a agenda e os próprios diretores. Membro comum não vê.
export const canSeeDirector = () => isAdmin() || canEditAgenda() || state.myTeams.length > 0 || !!state.access?.general_leader || !!state.isDirector;
export const canEditAgenda = () => isAdmin() || !!state.agendaCoord;
// Tipos de time. O repertório (músicas, player) é exclusivo dos tipos em REPERTOIRE_TYPES (igual ao banco: repertoire_types()).
export const TEAM_TYPES = [["louvor", "Louvor"], ["multimidia", "Multimídia"], ["diaconal", "Diáconos"], ["infantil", "Ministério Infantil"], ["outro", "Outro"]];
const OLD_TYPES = { recepcao: "Recepção", intercessao: "Intercessão" }; // tipos antigos continuam com o nome certo
export const REPERTOIRE_TYPES = ["louvor"];
export const teamTypeLabel = (t) => (t?.team_type === "outro" ? t.team_type_label || "Outro" : TEAM_TYPES.find((x) => x[0] === t?.team_type)?.[1] || OLD_TYPES[t?.team_type] || "");
// Recursos de cada time: o tipo sugere (igual ao banco: team_feature_preset) e o administrador ajusta.
export const FEATURES = [
  ["repertorio", "Repertório e player", "Músicas, player multitrack e Google Drive"],
  ["roteiro", "Roteiro do culto", "Ordem do culto nas escalas, com as músicas do louvor e as letras"],
  ["pedidos", "Pedidos de mídia", "A igreja pede artes, vídeos e slides; o time acompanha e entrega"],
  ["checklist", "Checklist pré-culto", "Itens a conferir antes de cada culto"],
  ["letras", "Letras para a mídia", "Letras do repertório divididas em partes, com estilo e exportação para PowerPoint e texto"],
  ["estudio", "Estúdio de mídia", "Slides de música, pregação e aviso, fundos, contagem regressiva e ferramentas de imagem e vídeo"],
  ["eventos", "Eventos do time", "Reuniões, fraternização e encontros do time, com confirmação de presença"],
  ["devocional", "Devocional semanal", "Vídeo ou mensagem da semana postada para o time"],
  ["criancas", "Crianças", "Cadastro, entrada e saída com código, alergias e responsáveis"],
  ["visitantes", "Visitantes", "Registro de quem visita a igreja e acompanhamento"],
];
const PRESETS = { louvor: ["repertorio", "letras", "eventos", "devocional"], multimidia: ["checklist", "estudio", "letras", "pedidos", "roteiro", "eventos"], diaconal: ["checklist", "roteiro", "visitantes", "eventos"], infantil: ["checklist", "criancas", "eventos"] }; // igual ao banco: team_feature_preset
export const featurePreset = (type) => PRESETS[type] || ["eventos"];
export const teamHas = (t, f) => (Array.isArray(t?.features) ? t.features.includes(f) : featurePreset(t?.team_type).includes(f));
export const teamHasRepertoire = (t) => (Array.isArray(t?.features) ? t.features.includes("repertorio") : REPERTOIRE_TYPES.includes(t?.team_type));
export const hasRepertoire = () => isAdmin() || state.myTeams.some(teamHasRepertoire);
export const isRepertoireStaff = () => isAdmin() || state.myTeams.some((t) => t.is_leader && teamHasRepertoire(t));

// ---------------------------------------------------------------- html
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
export const attr = esc;
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export function on(root, event, selector, fn) {
  root.addEventListener(event, (e) => {
    const el = e.target.closest(selector);
    if (el && root.contains(el)) fn(e, el);
  });
}
export const safeUrl = (u) => { try { const x = new URL(u); return ["http:", "https:"].includes(x.protocol) ? x.href : null; } catch { return null; } };
export const linkify = (t) => esc(t).replace(/(https?:\/\/[^\s<]+)/g, (m) => `<a href="${m}" target="_blank" rel="noopener">${m}</a>`).replace(/\n/g, "<br>");

// ---------------------------------------------------------------- datas
const fmt = (opts) => new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, ...opts });
export const fDate = (d) => fmt({ day: "2-digit", month: "short" }).format(new Date(d)).replace(".", "");
export const fDateLong = (d) => fmt({ weekday: "long", day: "2-digit", month: "long" }).format(new Date(d));
export const fTime = (d) => fmt({ hour: "2-digit", minute: "2-digit" }).format(new Date(d));
export const fDow = (d) => fmt({ weekday: "short" }).format(new Date(d)).replace(".", "");
export const fDay = (d) => fmt({ day: "2-digit" }).format(new Date(d));
export const fMon = (d) => fmt({ month: "short" }).format(new Date(d)).replace(".", "");
export const fRel = (d) => {
  const s = (Date.now() - new Date(d).getTime()) / 1000;
  if (s < 60) return "agora";
  if (s < 3600) return `${Math.floor(s / 60)} min`;
  if (s < 86400) return fTime(d);
  if (s < 7 * 86400) return fmt({ weekday: "short" }).format(new Date(d)).replace(".", "");
  return fDate(d);
};
// "YYYY-MM-DD" no fuso de São Paulo
export const ymd = (d) => fmt({ year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(d)).split("/").reverse().join("-");
// Horário de Brasília (America/Sao_Paulo não tem horário de verão desde 2019: UTC-3 fixo)
export const fromLocal = (date, time) => new Date(`${date}T${time || "00:00"}:00-03:00`).toISOString();
export const localTime = (d) => fTime(d);
export const cap = (s) => String(s).charAt(0).toUpperCase() + String(s).slice(1);
export const fMonthYear = (d) => cap(new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" }).format(d));
export const fDur = (sec) => { if (sec == null) return ""; const s = Math.max(0, Math.round(sec)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

// ---------------------------------------------------------------- ícones (traço fino, minimalistas)
const P = {
  download: '<path d="M12 3v12m0 0-4.5-4.5M12 15l4.5-4.5"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>',
  phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>',
  hand: '<path d="M9 11V5a1.6 1.6 0 0 1 3.2 0v5l4.3.9a2 2 0 0 1 1.5 2.3l-.8 4.3a3 3 0 0 1-2.9 2.5H11a3 3 0 0 1-2.3-1L5 14.5a1.6 1.6 0 0 1 2.4-2z"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>', sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
  home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M10 21v-6h4v6"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.6 3.3-5.5 6.5-5.5s5.9 1.9 6.5 5.5"/><circle cx="17" cy="9" r="2.8"/><path d="M16.5 14.6c2.6.2 4.4 1.9 5 5.4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  music: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
  chat: '<path d="M21 12a8.5 8.5 0 0 1-12.3 7.6L3 21l1.5-5A8.5 8.5 0 1 1 21 12z"/><path d="M8 12h.01M12 12h.01M16 12h.01"/>',
  calendar: '<rect x="3" y="4.5" width="18" height="16" rx="2.5"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/><path d="M7.5 13.5h.01M12 13.5h.01M16.5 13.5h.01M7.5 17h.01M12 17h.01"/>',
  bell: '<path d="M18 8.5a6 6 0 1 0-12 0c0 7-3 8.5-3 8.5h18s-3-1.5-3-8.5"/><path d="M13.7 20.5a2 2 0 0 1-3.4 0"/>',
  megaphone: '<path d="M3 10v4a1 1 0 0 0 1 1h3l6 4V5L7 9H4a1 1 0 0 0-1 1z"/><path d="M17 8.5a5 5 0 0 1 0 7"/><path d="M7 15l1 5"/>',
  gift: '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M5 12v9h14v-9M12 8v13"/><path d="M12 8S10.5 3.5 8 4s-1.5 4 4 4zM12 8s1.5-4.5 4-4 1.5 4-4 4z"/>',
  circle: '<circle cx="12" cy="12" r="8"/>',
  route: '<circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="6" r="2.5"/><path d="M8.5 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  pin: '<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  chevronRight: '<path d="m9 6 6 6-6 6"/>', chevronLeft: '<path d="m15 6-6 6 6 6"/>', chevronDown: '<path d="m6 9 6 6 6-6"/>', chevronUp: '<path d="m6 15 6-6 6 6"/>',
  play: '<path d="M7 4.5v15l12-7.5z" fill="currentColor"/>', pause: '<path d="M7 4h3.5v16H7zM13.5 4H17v16h-3.5z" fill="currentColor"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="1.5" fill="currentColor"/>',
  prev: '<path d="M6 5v14"/><path d="M18 5 9 12l9 7z" fill="currentColor"/>', next: '<path d="M18 5v14"/><path d="m6 5 9 7-9 7z" fill="currentColor"/>',
  rew: '<path d="M11 6 4 12l7 6zM20 6l-7 6 7 6z" fill="currentColor"/>', fwd: '<path d="m13 6 7 6-7 6zM4 6l7 6-7 6z" fill="currentColor"/>',
  repeat: '<path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/>',
  volume: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11"/>',
  sliders: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
  lyrics: '<path d="M4 6h16M4 10h10M4 14h16M4 18h8"/>', tracks: '<path d="M3 6h18M3 12h18M3 18h18"/><circle cx="8" cy="6" r="1.6" fill="currentColor"/><circle cx="15" cy="12" r="1.6" fill="currentColor"/><circle cx="10" cy="18" r="1.6" fill="currentColor"/>',
  guitar: '<path d="m15 9 6-6"/><path d="m19.5 2.5 2 2"/><path d="M12.2 11.8 15 9"/><path d="M9.3 8.3c1.6-.7 3.5-.3 4.2 1.2.5 1.2.1 2.3-.7 3.1-.9.9-1 1.6-1 2.3 0 2.4-2.2 5.3-5.6 5.3-3.3 0-5.2-1.9-5.2-4.2 0-2.1 1.5-3.3 3.5-3.3.7 0 1.3-.2 2-1 .9-1.1 1.5-2.5 2.8-3.4z"/><circle cx="8" cy="15.5" r="1.4"/>',
  mic: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0"/><path d="M12 18v3.5M8.5 21.5h7"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>', filter: '<path d="M3 5h18l-7 8v6l-4 2v-8z"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>', x: '<path d="M6 6l12 12M18 6 6 18"/>', more: '<circle cx="5" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="19" cy="12" r="1.4" fill="currentColor"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  link: '<path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1"/>',
  clip: '<path d="m21 11.5-8.6 8.6a5.5 5.5 0 0 1-7.8-7.8l8.6-8.6a3.7 3.7 0 0 1 5.2 5.2l-8.6 8.6a1.8 1.8 0 0 1-2.6-2.6l8-8"/>',
  camera: '<path d="M3 8a2 2 0 0 1 2-2h2.5L9 4h6l1.5 2H19a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><circle cx="12" cy="13" r="3.8"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/>',
  file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>',
  poll: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  edit: '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
  minus: '<path d="M5 12h14"/>',
  shirt: '<path d="M8 3 3 6l2 4 2-1v12h10V9l2 1 2-4-5-3a4 4 0 0 1-8 0z"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  share: '<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="m8.2 10.8 7.6-4.4M8.2 13.2l7.6 4.4"/>',
  copy: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',
  logout: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l-5-5 5-5M5 12h11"/>',
  crown: '<path d="m3 8 4.5 4L12 5l4.5 7L21 8l-2 11H5z"/>', shield: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  cloud: '<path d="M7 18a5 5 0 0 1-.6-10A6.5 6.5 0 0 1 19 9.5 4.3 4.3 0 0 1 18 18z"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 7.5h.01"/>',
  alert: '<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17h.01"/>', refresh: '<path d="M20 12a8 8 0 1 1-2.3-5.6L20 9"/><path d="M20 3v6h-6"/>',
  whatsapp: '<path d="M20.5 11.6a8.6 8.6 0 0 1-12.7 7.5L3.5 20.5l1.4-4.2a8.6 8.6 0 1 1 15.6-4.7z"/><path d="M9 8.5c.2 2.6 3.3 5.8 6.2 6.3l1.1-1.5-1.9-1-1 .7c-.9-.4-2-1.5-2.4-2.4l.7-1-1-1.9z"/>',
  youtube: '<rect x="2.5" y="5.5" width="19" height="13" rx="4"/><path d="m10 9.5 5 2.5-5 2.5z" fill="currentColor"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7M20 4.5V11h-6.5"/>',
  stage: '<rect x="3" y="4" width="18" height="13" rx="2.5"/><path d="M8 9.5h.01M16 9.5h.01M12 13h.01M6 21h12"/>',
  wave: '<path d="M3 12h2M7 8v8M11 5v14M15 9v6M19 7v10M21 12h0"/>', drag: '<path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>', lock: '<rect x="4.5" y="10.5" width="15" height="10" rx="2"/><path d="M8 10.5V7a4 4 0 0 1 8 0v3.5"/>',
  sparkle: '<path d="M12 3c.6 4.6 2.4 6.4 7 7-4.6.6-6.4 2.4-7 7-.6-4.6-2.4-6.4-7-7 4.6-.6 6.4-2.4 7-7z"/><path d="M19 16.5v4M17 18.5h4M5 3v3M3.5 4.5h3"/>',
  inbox: '<path d="M3 13h5l1.5 3h5L16 13h5"/><path d="M5.5 5h13L21 13v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-6z"/>',
  badge: '<rect x="3" y="4.5" width="18" height="15" rx="2.5"/><circle cx="9" cy="11" r="2.2"/><path d="M5.5 16c.6-1.8 1.9-2.6 3.5-2.6s2.9.8 3.5 2.6M15 9.5h3.5M15 13h3.5"/>',
  tag: '<path d="M3 12V4h8l9.5 9.5a1.7 1.7 0 0 1 0 2.4l-5.1 5.1a1.7 1.7 0 0 1-2.4 0z"/><circle cx="7.5" cy="8.5" r="1.2" fill="currentColor"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h10"/>',
  userOff: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20c.5-3.4 3.2-5.5 7-5.5 1.3 0 2.5.3 3.5.8"/><path d="m3 3 18 18"/>',
  bars: '<path d="M5 20V11M12 20V4M19 20v-6"/>',
  list: '<path d="M9 6h12M9 12h12M9 18h12"/><path d="M4 6h.01M4 12h.01M4 18h.01"/>',
  checkbox: '<rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="m8 12 3 3 5-6"/>',
  org: '<path d="M4 21V8l8-5 8 5v13"/><path d="M9 21v-6h6v6M9 10h.01M15 10h.01"/>', swap: '<path d="M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7"/>',
  mic2: '<circle cx="9.5" cy="9" r="5"/><path d="M6.6 5.6c1.8 1.4 4.2 1.4 6 0M6 9h7M6.6 12.4c1.8-1.4 4.2-1.4 6 0"/><path d="m13 12.5 6.5 6.5a1.7 1.7 0 0 1-2.4 2.4L10.6 14.8"/>',
  piano: '<rect x="2.5" y="5" width="19" height="14" rx="2.2"/><path d="M8.8 19v-5M15.2 19v-5M7 5v9h3.6V5M13.4 5v9H17V5"/>',
  keys: '<rect x="2" y="7" width="20" height="11" rx="2"/><path d="M6 10.5h3M11.5 10.5h1M15 10.5h3"/><path d="M8 18v-3.5M12 18v-3.5M16 18v-3.5"/>',
  drum: '<ellipse cx="12" cy="10" rx="8" ry="3"/><path d="M4 10v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/><path d="m8 12.5 1.5 5.5M16 12.5 14.5 18M12 13v6"/><path d="m5 3.5 5 4.2M19 3.5l-5 4.2"/>',
  note: '<path d="M10 17.5V4l8 2.5V10l-8-2.5"/><circle cx="7" cy="17.5" r="3.2"/>',
  mixer: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 7v10M12 7v10M16 7v10"/><path d="M6.5 10h3M10.5 14h3M14.5 9h3"/>',
  headphones: '<path d="M4 15.5V12a8 8 0 0 1 16 0v3.5"/><path d="M4 14.5h2.5a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H6a2 2 0 0 1-2-2zM20 14.5h-2.5a1 1 0 0 0-1 1v4a1 1 0 0 0 1 1h.5a2 2 0 0 0 2-2z"/>',
  speaker: '<rect x="5" y="2.5" width="14" height="19" rx="2.5"/><circle cx="12" cy="14.5" r="3.8"/><circle cx="12" cy="14.5" r="1"/><circle cx="12" cy="7" r="1.2"/>',
  vinyl: '<circle cx="12" cy="12" r="9.5"/><circle cx="12" cy="12" r="3"/><path d="M12 12v0"/><path d="M5.5 8.5A8 8 0 0 1 9 5M18.5 15.5A8 8 0 0 1 15 19"/>',
  sheet: '<path d="M6 2.5h9l4 4v15H6z"/><path d="M15 2.5v4h4"/><path d="M9 11h7M9 14h7M9 17h4"/>',
  choir: '<circle cx="12" cy="7.5" r="3"/><circle cx="5" cy="9.5" r="2.3"/><circle cx="19" cy="9.5" r="2.3"/><path d="M6.5 20v-2.5A5.5 5.5 0 0 1 12 12a5.5 5.5 0 0 1 5.5 5.5V20z"/><path d="M1.5 17.5v-1a3.5 3.5 0 0 1 4-3M22.5 17.5v-1a3.5 3.5 0 0 0-4-3"/>',
  heart: '<path d="M12 20.5s-8.5-5-8.5-11A4.7 4.7 0 0 1 12 7.2 4.7 4.7 0 0 1 20.5 9.5c0 6-8.5 11-8.5 11z"/>',
  cross: '<path d="M10 2.5h4v6h6v4h-6v9h-4v-9H4v-4h6z"/>',
  flame: '<path d="M12 21.5c-3.9 0-6.5-2.6-6.5-6.2 0-2.7 1.6-4.5 3-6 1-1.1 1.7-2.3 1.7-4.3 3.2 1.5 5.3 3.8 5.8 6.5.6-.4 1.1-1.1 1.3-2 1.2 1.4 1.7 3.1 1.7 4.6 0 3.6-3.1 7.4-7 7.4z"/><path d="M12 21.5c-1.7 0-2.8-1.2-2.8-2.8 0-1.3.9-2.1 1.6-3 .4-.5.7-1 .8-1.7 1.9 1.1 3.2 2.6 3.2 4.7 0 1.6-1.1 2.8-2.8 2.8z"/>',
  star: '<path d="m12 2.8 2.8 5.8 6.4.9-4.6 4.5 1.1 6.4L12 17.4 6.3 20.4l1.1-6.4L2.8 9.5l6.4-.9z"/>',
  video: '<rect x="2.5" y="6" width="13" height="12" rx="2.5"/><path d="m15.5 10.5 6-3.5v10l-6-3.5z"/>',
  user: '<circle cx="12" cy="8" r="3.8"/><path d="M4.5 20c.7-3.9 3.7-6 7.5-6s6.8 2.1 7.5 6"/>',
  userPlus: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.6 3.3-5.5 6.5-5.5s5.9 1.9 6.5 5.5"/><path d="M19 8v6M16 11h6"/>', upload: '<path d="M12 15V3m0 0L7.5 7.5M12 3l4.5 4.5"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>',
  church: '<path d="M12 2v4M10 4h4"/><path d="m12 6-5 4v11h10V10z"/><path d="M10 21v-5a2 2 0 0 1 4 0v5"/><path d="M7 12.5H2.5V21H7M17 12.5h4.5V21H17"/>',
  book: '<path d="M12 6.500C10 5 7.500 4.500 4 4.500v14c3.500 0 6 .5 8 2 2-1.500 4.500-2 8-2v-14c-3.500 0-6 .5-8 2z"/><path d="M12 6.500v14"/>',
};
export const icon = (name, cls = "") => `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ""}</svg>`;

// ---------------------------------------------------------------- componentes
export function initials(name) { return String(name || "?").trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase(); }
export function avatar(p, size = 44, ring = true) {
  const name = p?.display_name || p?.full_name || "";
  const inner = p?.avatar_url ? `<img src="${attr(p.avatar_url)}" alt="" loading="lazy">` : `<span>${esc(initials(name))}</span>`;
  // sem foto: cada pessoa ganha um tom terroso fixo (a partir do nome), em vez de um azul igual para todos
  const tones = ["#8c5b45", "#5f7b63", "#566a86", "#7e5a7d", "#98793e", "#4f7b7b", "#8b4f5c", "#6b6f4a"];
  const tone = tones[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % tones.length];
  return `<span class="av${ring ? " ring" : ""}" data-ini="${attr(initials(name))}" data-tone="${tone}" style="--s:${size}px${p?.avatar_url ? "" : `;background:${tone};color:#fff`}">${inner}</span>`;
}
export function teamBadge(t, size = 44) {
  const c = t?.accent_color || "var(--accent)";
  const inner = t?.logo_url ? `<img src="${attr(t.logo_url)}" alt="">` : `<span>${esc(initials(t?.name))}</span>`;
  return `<span class="tbadge" data-ini="${attr(initials(t?.name))}" style="--s:${size}px;--tc:${c}">${inner}</span>`;
}
// Imagem que não carrega (arquivo ausente ou sem rede): em vez do ícone quebrado, mostra as iniciais (foto/logo) ou a nota musical (capa).
// O evento "error" não sobe pela página, por isso o ouvinte fica na fase de captura.
if (typeof document !== "undefined") document.addEventListener("error", (e) => {
  const img = e.target;
  if (!img || img.tagName !== "IMG") return;
  const av = img.closest?.(".av"), tb = img.closest?.(".tbadge"), cv = img.closest?.(".cover");
  if (av) { av.style.background = av.dataset.tone || "var(--surface)"; av.style.color = "#fff"; av.innerHTML = `<span>${esc(av.dataset.ini || "?")}</span>`; }
  else if (tb) tb.innerHTML = `<span>${esc(tb.dataset.ini || "?")}</span>`;
  else if (cv) cv.innerHTML = icon("music");
}, true);
export function empty(iconName, title, text = "", action = "") {
  return `<div class="empty">${icon(iconName)}<b>${esc(title)}</b>${text ? `<p>${text}</p>` : ""}${action}</div>`;
}
// botões extras do cabeçalho de cada página (ex.: a lupa em Músicas), colocados antes do "+"
export function headerActions(html) { const el = document.getElementById("hdr-actions"); if (el) el.innerHTML = html; return el; }
export const spinner = () => `<div class="spin" role="status" aria-label="Carregando"></div>`;
// Sem piscada: dentro das telas, "carregando" não apaga o que já está na tela; o conteúdo antigo fica até o novo chegar.
// (a tela nova, ainda vazia, continua mostrando o "carregando" normalmente)
{
  const d = Object.getOwnPropertyDescriptor(Element.prototype, "innerHTML"), SP = spinner();
  if (d?.set) Object.defineProperty(Element.prototype, "innerHTML", { ...d, set(v) {
    if (v === SP && this.childElementCount && !(this.childElementCount === 1 && this.firstElementChild.classList.contains("spin")) && this.closest?.("main.view")) return;
    d.set.call(this, v);
  } });
}

export function toast(msg, kind = "") {
  const t = document.createElement("div");
  t.className = `toast ${kind}`;
  t.textContent = msg;
  document.body.appendChild(t);
  // vários avisos ao mesmo tempo ficam um em cima do outro (empilhados), nunca sobrepostos
  const old = [...document.querySelectorAll(".toast")].filter((x) => x !== t);
  const h = t.getBoundingClientRect().height + 8;
  for (const o of old) o.style.marginBottom = (parseFloat(o.style.marginBottom || "0") + h) + "px";
  const ms = 2600 + Math.min(msg.length, 160) * 25;   // aviso mais longo fica mais tempo na tela
  setTimeout(() => t.classList.add("out"), ms);
  setTimeout(() => t.remove(), ms + 400);
}
export function errMsg(e) {
  if (String(e?.message).includes("only_admin_sets_leader")) return "Somente o administrador da igreja define os líderes.";
  if (String(e?.message).includes("participant_unavailable")) return "Participante indisponível: tem um bloqueio nesta data.";
  if (String(e?.message).includes("not_church_member")) return "Este time recebe apenas membros cadastrados da igreja.";
  if (String(e?.message).includes("team_has_guests")) return "Remova os convidados antes de tornar este time um ministério.";
  const m = e?.message || String(e || "");
  const map = {
    forbidden: "Você não tem permissão para isso.", last_admin: "A igreja precisa de pelo menos um administrador geral.",
    invite_expired: "Este convite expirou ou foi cancelado.", invite_not_found: "Convite não encontrado.",
    not_authenticated: "Faça login para continuar.", "Invalid login credentials": "E-mail ou senha incorretos.",
    "User already registered": "Este e-mail já tem conta. Faça login.", protected_fields: "Este campo é controlado pelo sistema.",
    drive_managed_fields: "Título, artista, tom e BPM desta música vêm do nome do projeto no Drive.",
    "Email not confirmed": "Confirme seu e-mail pelo link que enviamos antes de entrar.",
  };
  for (const k in map) if (m.includes(k)) return map[k];
  if (/duplicate key/.test(m)) return "Já existe um registro igual.";
  if (/row-level security|permission denied/.test(m)) return "Você não tem permissão para isso.";
  if (/Failed to fetch|NetworkError/.test(m)) return "Sem conexão. Verifique a internet.";
  return m || "Algo deu errado.";
}
export async function must(p) { const r = await p; if (r.error) throw r.error; return r.data; }

// Folha inferior (bottom sheet) reutilizável. Retorna { el, close }.
// Regra do app: lista extensa começa com campo de busca. Em qualquer folha, uma lista com 8 itens ou mais ganha a busca sozinha
// (folhas que já têm o próprio campo de busca ficam como estão; use data-nosearch na lista para dispensar).
const norm = (t) => (t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
function autoSearch(wrap) {
  if (wrap.querySelector("input[type=search], .psearch, .search")) return;
  for (const list of wrap.querySelectorAll(".sheet .list:not([data-nosearch])")) {
    const rows = [...list.children].filter((r) => r.classList.contains("li"));
    if (rows.length < 8) continue;
    const box = document.createElement("label"); box.className = "psearch";
    box.innerHTML = `${icon("search")}<input type="search" placeholder="Buscar pelo nome" autocomplete="off" aria-label="Buscar na lista">`;
    const none = document.createElement("p"); none.className = "small muted"; none.textContent = "Nada encontrado."; none.hidden = true;
    list.before(box); list.after(none);
    box.querySelector("input").addEventListener("input", (e) => {
      const q = norm(e.target.value.trim()); let n = 0;
      for (const r of rows) { const ok = !q || norm(r.textContent).includes(q); r.hidden = !ok; if (ok) n++; }
      none.hidden = n > 0;
    });
  }
}
export function sheet(html, { onClose, wide = false } = {}) {
  const wrap = document.createElement("div");
  wrap.className = "sheet-wrap";
  wrap.innerHTML = `<div class="sheet${wide ? " wide" : ""}" role="dialog" aria-modal="true"><div class="grab"></div>${html}</div>`;
  document.body.appendChild(wrap);
  document.body.classList.add("noscroll");
  autoSearch(wrap);
  // teclado na tela: a folha acompanha a área realmente visível, para nada ficar escondido atrás dele
  const vv = window.visualViewport;
  const fit = () => {
    if (!vv) return;
    const kb = window.innerHeight - vv.height - vv.offsetTop > 80 || window.innerHeight - vv.height > 120;
    if (kb) {
      Object.assign(wrap.style, { top: vv.offsetTop + "px", left: vv.offsetLeft + "px", width: vv.width + "px", height: vv.height + "px", bottom: "auto", right: "auto" });
      wrap.style.setProperty("--vvh", vv.height + "px");
      wrap.classList.add("kb");
    } else {
      for (const k of ["top", "left", "width", "height", "bottom", "right"]) wrap.style[k] = "";
      wrap.style.removeProperty("--vvh"); wrap.classList.remove("kb");
    }
  };
  vv?.addEventListener("resize", fit); vv?.addEventListener("scroll", fit);
  const close = () => { wrap.classList.add("out"); document.body.classList.remove("noscroll"); setTimeout(() => wrap.remove(), 200); onClose?.(); window.removeEventListener("hashchange", close); vv?.removeEventListener("resize", fit); vv?.removeEventListener("scroll", fit); };
  wrap.addEventListener("click", (e) => { if (e.target === wrap || e.target.closest("[data-close]")) close(); });
  window.addEventListener("hashchange", close);
  setTimeout(() => wrap.querySelector("input:not([type=hidden]):not([type=file]),textarea")?.focus({ preventScroll: true }), 150);
  return { el: wrap.querySelector(".sheet"), close };
}
export function confirmDialog(text, okLabel = "Confirmar", danger = false) {
  return new Promise((res) => {
    const s = sheet(`<h3>${esc(text)}</h3><div class="row gap end mt"><button class="btn ghost" data-close>Cancelar</button><button class="btn ${danger ? "danger" : "primary"}" data-ok>${esc(okLabel)}</button></div>`, { onClose: () => res(false) });
    s.el.querySelector("[data-ok]").onclick = () => { res(true); s.close(); };
  });
}
export function busy(btn, on = true) { if (!btn) return; btn.disabled = on; btn.classList.toggle("loading", on); }
export function formData(form) { return Object.fromEntries(new FormData(form).entries()); }

// Envio de imagem com redução de tamanho no próprio aparelho
export async function shrinkImage(file, max = 1200, quality = 0.85) {
  if (!file.type.startsWith("image/") || file.type === "image/gif" || file.type === "image/svg+xml") return file;
  const img = await createImageBitmap(file).catch(() => null);
  if (!img) return file;
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement("canvas"); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  const blob = await new Promise((r) => c.toBlob(r, "image/jpeg", quality));
  return blob ? new File([blob], file.name.replace(/\.\w+$/, ".jpg"), { type: "image/jpeg" }) : file;
}
export async function uploadPublic(path, file, max = 1200) {
  const f = await shrinkImage(file, max);
  const fullPath = `${path}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${(f.name.split(".").pop() || "jpg").toLowerCase()}`;
  const r = await sb.storage.from("media").upload(fullPath, f, { upsert: true });
  if (r.error) throw r.error;
  return sb.storage.from("media").publicUrl(fullPath);
}
export function pickFile(accept = "image/*", capture) {
  return new Promise((res) => {
    const i = document.createElement("input");
    i.type = "file"; i.accept = accept; if (capture) i.setAttribute("capture", capture);
    i.onchange = () => res(i.files?.[0] || null);
    i.click();
  });
}

// ---------------------------------------------------------------- tema
export function hexToRgb(h) { const m = /^#?([0-9a-f]{6})$/i.exec(h || ""); if (!m) return null; const n = parseInt(m[1], 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
// ---------------------------------------------------------------- aparência (escuro é o padrão; claro é opcional e fica salvo neste aparelho)
const THEME_KEY = "somos.theme";
export const getTheme = () => { try { return localStorage.getItem(THEME_KEY) === "light" ? "light" : "dark"; } catch { return "dark"; } };
export function applyTheme(t = getTheme()) {
  const root = document.documentElement;
  if (t === "light") root.setAttribute("data-theme", "light"); else root.removeAttribute("data-theme");
  const meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.setAttribute("content", t === "light" ? "#f4f5f9" : "#121318");
}
export function setTheme(t) { try { localStorage.setItem(THEME_KEY, t === "light" ? "light" : "dark"); } catch {} applyTheme(t); applyOrgTheme(); document.dispatchEvent(new CustomEvent("theme-changed", { detail: t })); }
// logo da marca nas duas versões (a que não é do tema atual fica escondida pelo CSS)
export const brandLogo = (cls = "") => `<img class="logo-img lg-dark ${cls}" src="app/assets/brand/logo-dark.png" alt="Somos"><img class="logo-img lg-light ${cls}" src="app/assets/brand/logo-light.png" alt="Somos">`;

const LEGACY_ACCENTS = new Set(["#3d8bff", "#1ea7ff"]);   // cores padrão antigas: contam como "sem cor própria" e usam a identidade Somos
export function applyAccent(el, hex) {
  const rgb = !LEGACY_ACCENTS.has(String(hex || "").toLowerCase()) && hexToRgb(hex);
  const st = el.style;
  if (!rgb) { for (const k of ["--accent", "--accent-rgb", "--accent-ink", "--grad-btn", "--glow-1", "--glow-2"]) st.removeProperty(k); return; }
  const light = getTheme() === "light", c = `rgb(${rgb.join(",")})`;
  st.setProperty("--accent", c); st.setProperty("--accent-rgb", rgb.join(","));
  st.setProperty("--accent-ink", light ? `color-mix(in srgb, ${c} 78%, #000)` : `color-mix(in srgb, ${c} 62%, #fff)`);
  st.setProperty("--grad-btn", `linear-gradient(135deg, color-mix(in srgb, ${c} 82%, #fff), ${c})`);
  st.setProperty("--glow-1", `rgba(${rgb.join(",")}, ${light ? .12 : .34})`); st.setProperty("--glow-2", `rgba(${rgb.join(",")}, ${light ? .06 : .12})`);
}
export function applyOrgTheme() {
  const t = state.space;
  applyAccent(document.documentElement, (t?.apply_theme && t.accent_color) || state.org?.accent_color || "");
}

// ---------------------------------------------------------------- dados da sessão
export async function loadSession() {
  state.user = sb.auth.user;
  if (!state.user) return;
  const [p, orgs] = await Promise.all([
    sb.from("profiles").select("*").eq("id", state.user.id).maybeSingle(),
    sb.from("org_members").select("org_id,role,display_name,birth_date,organizations(*)").eq("user_id", state.user.id),
  ]);
  state.profile = p.data;
  let orgRows = orgs.data || [];
  if (p.data?.is_developer) {   // desenvolvedor: todas as igrejas, para testar os ambientes (o servidor confere a marca)
    try { const all = await sb.rpc("dev_orgs"); if (!all.error) for (const o of all.data || []) if (!/\(Demonstração\)$/.test(o.name) && !orgRows.some((r) => r.org_id === o.id)) orgRows = [...orgRows, { org_id: o.id, role: "admin", display_name: null, organizations: o, via_dev: true }]; } catch {}
  }
  state.orgs = orgRows.filter((o) => o.organizations).sort((a, b) => a.organizations.name.localeCompare(b.organizations.name));
  let sel = null;
  try { sel = localStorage.getItem("louvor.org"); } catch {}
  await selectOrg(state.orgs.find((o) => o.org_id === sel)?.org_id || state.orgs[0]?.org_id || null, false);
}
// "Ver como" (só desenvolvedor): simula na interface o ponto de vista de visitante, servo, líder ou administrador.
// Muda apenas o que o app mostra; os dados continuam sendo lidos com o acesso do desenvolvedor.
const VC_KEY = "somos.verComo";
// a conta de demonstração começa como membro geral da igreja (SOMOS Um); dali a pessoa escolhe a visão que quer apresentar
export function getVerComo() { let v = null; try { v = JSON.parse(localStorage.getItem(VC_KEY) || "null"); } catch { /* sem armazenamento */ } return v || (isDemoAdmin() ? { tipo: "visitante" } : null); }
export function setVerComo(v) { if (!v && isDemoAdmin()) v = { tipo: "admin" }; try { v ? localStorage.setItem(VC_KEY, JSON.stringify(v)) : localStorage.removeItem(VC_KEY); } catch { /* sem armazenamento */ } }
export function verComoLabel(v = state.verComo) {
  if (!v) return "";
  const t = v.team === "all" ? "todos os ministérios" : (state.orgTeams || []).find((x) => x.id === v.team)?.name || "";
  return v.tipo === "lider" ? (v.team === "all" ? "Líder de todos os ministérios" : `Líder · ${t}`) : v.tipo === "servo" ? (v.team === "all" ? "Servo de todos os ministérios" : `Servo · ${t}`) : v.tipo === "admin" ? "Administrador da igreja" : v.tipo === "pastor" ? "Pastor (SOMOS Chamados)" : v.tipo === "agenda" ? "Coordenador da agenda" : v.tipo === "diretor" ? "Diretor de culto" : "Membro sem ministério (SOMOS Um)";
}
function applyVerComo() {
  state.verComo = null;
  const v = canVerComo() ? getVerComo() : null;
  if (!v || !state.org) return;
  const all = v.team === "all";   // líder/servo de todos os ministérios: dá para entrar em qualquer time da igreja
  const team = all ? null : (state.orgTeams || []).find((x) => x.id === v.team);
  if ((v.tipo === "lider" || v.tipo === "servo") && !team && !all) return;   // time de outra igreja: ignora
  state.verComo = v;
  const mine = all ? (state.orgTeams || []).map((x) => ({ ...x, is_leader: v.tipo === "lider" })) : team ? [{ ...team, is_leader: v.tipo === "lider" }] : [];
  state.role = v.tipo === "admin" ? "admin" : "member";
  state.myTeams = mine; state.leaderOf = new Set(mine.filter((x) => x.is_leader).map((x) => x.id)); state.agendaCoord = v.tipo === "agenda"; state.isDirector = v.tipo === "diretor";
  const pastor = v.tipo === "pastor";   // liderança geral: sem administrar a igreja, com cuidado e pessoas
  state.access = { developer: false, admin: v.tipo === "admin", member: true, general_leader: pastor ? { actions: ["view", "create", "edit", "approve", "manage"] } : null, secretary: null,
    people: pastor ? ["people_view", "people_edit", "people_approve", "people_welcome"] : [], networks: [],
    leader_of: [...state.leaderOf], member_of: mine.map((x) => x.id) };
  state.menu = menuForVerComo(state.menu);
}
export function menuForVerComo(m) {
  const v = state.verComo; if (!v) return m;
  const inTeam = v.tipo === "servo" || v.tipo === "lider";
  return { ...(m || {}), scales: inTeam, rosters: inTeam };
}
export async function selectOrg(orgId, persist = true) {
  const m = state.orgs.find((o) => o.org_id === orgId);
  state.org = m?.organizations || null;
  state.role = m?.role || null;
  state.myTeams = []; state.leaderOf = new Set(); state.agendaCoord = false; state.isDirector = false; state.access = null; state.mods = null; state.menu = null; state.verComo = null;
  if (persist) try { localStorage.setItem("louvor.org", orgId || ""); } catch {}
  if (state.org) {
    // coluna nova: se a atualização do banco ainda não foi aplicada, segue sem ela
    const ac = await sb.from("org_members").select("agenda_coordinator,worship_director").eq("user_id", state.user.id).eq("org_id", state.org.id).maybeSingle();
    state.agendaCoord = !ac.error && !!ac.data?.agenda_coordinator; state.isDirector = !ac.error && !!ac.data?.worship_director;
    const t = await sb.from("team_members").select("team_id,is_leader,teams(*)").eq("user_id", state.user.id).eq("org_id", state.org.id);
    state.myTeams = (t.data || []).filter((x) => x.teams).map((x) => ({ ...x.teams, is_leader: x.is_leader })).sort((a, b) => a.name.localeCompare(b.name));
    state.leaderOf = new Set(state.myTeams.filter((x) => x.is_leader).map((x) => x.id));
    state.orgTeams = (await sb.from("teams").select("*").eq("org_id", state.org.id).order("name")).data || [];
    // ambientes e funções (se a atualização do banco ainda não foi aplicada, segue sem eles)
    try { const a = await sb.rpc("my_access", { p_org: state.org.id }); state.access = a.error ? null : a.data; } catch { state.access = null; }
    // módulos novos (células, programações, escalas...): se a atualização do banco ainda não foi aplicada, segue sem eles
    try { const m = await sb.rpc("my_modules", { p_org: state.org.id }); state.mods = m.error ? null : m.data; } catch { state.mods = null; }
    // atalhos pessoais do menu por público (se a atualização do banco ainda não foi aplicada, o menu fica como antes)
    try { const m = await sb.rpc("my_menu", { p_org: state.org.id }); state.menu = m.error ? null : m.data; } catch { state.menu = null; }
    await loadRoleIcons();
    applyVerComo();
  }
  if (state.space) state.space = findTeam(state.space.id); // dados atualizados do time
  if (persist || !state.space || state.verComo) restoreSpace();
  applyOrgTheme();
  document.dispatchEvent(new CustomEvent("org-changed"));
}
export function orgMember() { return state.orgs.find((o) => o.org_id === state.org?.id); }
export function myName() { return orgMember()?.display_name || state.profile?.full_name || ""; }

// ---------------------------------------------------------------- rotas
const routes = [];
export function route(pattern, handler, opts = {}) {
  const keys = [];
  const re = new RegExp("^" + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return "([^/]+)"; }) + "/?$");
  routes.push({ re, keys, handler, opts });
}
// Telas de edição (formulários) não entram no fluxo do "voltar": sair delas volta ao ponto de onde se entrou
// (ou troca a entrada do histórico), então o voltar nunca reabre uma edição.
const EDIT_RE = /\/editar$|\/nova(\/|$)|\/novo(\/|$)|^\/times\/[^/]+\/(aviso|servico)$|^\/times\/[^/]+\/letras\/(?!biblioteca$)(?![^/]+\/simulador$)[^/]+$/;
export const isEditPath = (p) => EDIT_RE.test(String(p || "").split("?")[0]);
const trail = { list: [], idx: -1 };
// chamado a cada navegação: mantém um espelho da pilha do histórico (índice guardado em history.state)
export function trackNav(path) {
  const st = history.state;
  if (st && typeof st.i === "number") { trail.idx = st.i; trail.list[st.i] = path; }
  else { trail.idx += 1; trail.list.length = trail.idx; trail.list[trail.idx] = path; try { history.replaceState({ ...(history.state || {}), i: trail.idx }, ""); } catch { /* ok */ } }
}
export function leaveEdit(path) {
  if (trail.idx > 0 && trail.list[trail.idx - 1] === path.split("?")[0]) { history.back(); return; }
  location.replace("#" + path);
}
// Link do botão voltar de uma página que pode ser aberta de vários lugares (ex.: a música, vinda da escala ou do repertório):
// volta para a tela de onde a pessoa veio; se não houver (abriu direto), vai para a tela padrão.
// há uma tela anterior (do app) para onde o voltar pode ir? Telas de edição já fechadas não contam.
export const canGoBack = () => trail.idx > 0 && !!trail.list[trail.idx - 1] && !isEditPath(trail.list[trail.idx - 1]);
export const backHref = (fallback, avoid) => (trail.idx > 0 && trail.list[trail.idx - 1] && !isEditPath(trail.list[trail.idx - 1]) && !(avoid && avoid.test(trail.list[trail.idx - 1])) ? "javascript:history.back()" : "#" + fallback);
export const go = (path) => {
  const cur = location.hash.replace(/^#/, "") || "/";
  if (isEditPath(cur) && !isEditPath(path) && cur.split("?")[0] !== path.split("?")[0]) return leaveEdit(path);
  if (location.hash !== "#" + path) location.hash = path; else window.dispatchEvent(new HashChangeEvent("hashchange"));
};
export function matchRoute(path) {
  for (const r of routes) {
    const m = r.re.exec(path);
    if (m) return { ...r, params: Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])])) };
  }
  return null;
}

// ---------------------------------------------------------------- pessoas da organização (cache por org)
let peopleCache = { org: null, at: 0, map: new Map() };
export function invalidatePeople() { peopleCache.at = 0; }  // força nova busca (a lista antiga só é usada quando a busca está em andamento)
export async function people(force = false) {
  if (!state.org) return new Map();
  if (!force && peopleCache.org === state.org.id) {
    const age = Date.now() - peopleCache.at;
    if (age < 60_000) return peopleCache.map;
    if (peopleCache.at && age < 30 * 60_000) { if (!peopleCache.busy) { peopleCache.busy = true; people(true).catch(() => {}).finally(() => { peopleCache.busy = false; }); } return peopleCache.map; }
  }
  const om = await must(sb.from("org_members").select("user_id,role,display_name,birth_date,joined_at").eq("org_id", state.org.id));
  const ids = om.map((m) => m.user_id);
  const pr = ids.length ? await must(sb.from("profiles").select("id,full_name,avatar_url,phone,birth_date,city").in("id", ids)) : [];
  const pm = new Map(pr.map((p) => [p.id, p]));
  const map = new Map(om.map((m) => {
    const p = pm.get(m.user_id) || {};
    return [m.user_id, { id: m.user_id, role: m.role, full_name: p.full_name || "", display_name: m.display_name || p.full_name || "Sem nome",
      avatar_url: p.avatar_url, phone: p.phone, birth_date: m.birth_date || p.birth_date, city: p.city, joined_at: m.joined_at }];
  }));
  peopleCache = { org: state.org.id, at: Date.now(), map };
  return map;
}
export const personName = (map, id) => map.get(id)?.display_name || "Ex-integrante";
export function waLink(phone, text = "") {
  const d = String(phone || "").replace(/\D/g, "");
  if (!d) return null;
  const full = d.length <= 11 ? "55" + d : d;
  return `https://wa.me/${full}${text ? "?text=" + encodeURIComponent(text) : ""}`;
}
// ícones que dá para escolher ao criar uma função (louvor e música primeiro)
export const ROLE_ICONS = [["mic", "Microfone"], ["mic2", "Microfone de mão"], ["guitar", "Violão"], ["piano", "Piano"], ["keys", "Teclado"], ["drum", "Bateria"], ["music", "Música"], ["note", "Nota"], ["wave", "Ondas"], ["mixer", "Mesa de som"], ["headphones", "Fones"], ["speaker", "Caixa de som"], ["vinyl", "Disco"], ["sheet", "Partitura"], ["choir", "Coral"], ["heart", "Coração"], ["cross", "Cruz"], ["flame", "Chama"], ["star", "Estrela"], ["crown", "Coroa"], ["sparkle", "Brilho"], ["bell", "Sino"], ["church", "Igreja"], ["book", "Bíblia"], ["camera", "Câmera"], ["video", "Vídeo"]];
export const roleIcons = new Map(); // nome da função -> ícone escolhido
export function roleIcon(name = "") {
  const chosen = roleIcons.get(name); if (chosen && P[chosen]) return chosen;
  const n = name.toLowerCase();
  if (/guitarra|viol|baixo|ukul|cavaq/.test(n)) return "guitar";
  if (/vocal|voz|ministro|soprano|contralto|tenor|back|volante|coral|coro/.test(n)) return "mic";
  if (/bateria|perc|cajon/.test(n)) return "drum";
  if (/teclado|synth|keys|órgão|orgao/.test(n)) return "keys";
  if (/piano/.test(n)) return "piano";
  return "music";
}
export const roleIconPicker = (sel = "") => `<div class="field"><span>Ícone</span><input type="hidden" name="icon" value="${sel || ""}">
  <div class="iconpick">${ROLE_ICONS.map(([k, l]) => `<button type="button" class="${k === sel ? "on" : ""}" data-ico="${k}" title="${l}" aria-label="${l}">${icon(k)}</button>`).join("")}</div></div>`;
export function bindRoleIconPicker(root) {
  root.querySelectorAll("[data-ico]").forEach((b) => b.addEventListener("click", () => {
    const on = b.classList.contains("on");
    root.querySelectorAll("[data-ico]").forEach((x) => x.classList.remove("on"));
    if (!on) b.classList.add("on");
    root.querySelector("input[name=icon]").value = on ? "" : b.dataset.ico;
  }));
}
export async function loadRoleIcons() {
  if (!state.org) return;
  const r = await sb.from("music_roles").select("name,icon").eq("org_id", state.org.id); // sem a coluna (SQL pendente), segue com os ícones automáticos
  roleIcons.clear();
  if (!r.error) for (const x of r.data || []) if (x.icon) roleIcons.set(x.name, x.icon);
}

// atalhos redondos (como na referência visual): ícone em círculo + rótulo
export function quickRow(items) {
  const on = items.filter(Boolean);
  return on.length ? `<nav class="quick" aria-label="Atalhos">${on.map(([ic, label, href]) => `<a class="qc-${ic}" href="${href}"><i>${icon(ic)}</i><span>${esc(label)}</span></a>`).join("")}</nav>` : "";
}
