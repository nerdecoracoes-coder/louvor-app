// Tema do ano de cada igreja: arte em destaque no início da página da igreja.
// Para trocar o tema (ou incluir outra igreja): ponha a arte em app/assets/temas/ e ajuste a linha da igreja abaixo.
const TEMAS = {
  "e9c846ac-e85c-4242-8687-15296005b6d6": { ano: 2027, nome: "Avanço", arte: "app/assets/temas/avanco-2027.svg" },   // Nova Vida da Tijuca
};
export const temaDoAno = (orgId) => TEMAS[orgId] || null;
export const temaBanner = (orgId) => {
  const t = temaDoAno(orgId); if (!t) return "";
  return `<section class="temaano" aria-label="Tema de ${t.ano}"><span class="ano">${t.ano}</span><img src="${t.arte}" alt="${t.nome}" decoding="async"></section>`;
};
