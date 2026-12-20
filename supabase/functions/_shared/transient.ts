// Erro passageiro do Google Drive: limite por minuto, excesso de pedidos, falha do servidor ou da rede.
// Nesses casos é só esperar e tentar de novo; NÃO significa que o arquivo esteja ruim.
// Erro de verdade (arquivo corrompido, sem permissão, não encontrado, formato inválido) fica de fora.
const PASSAGEIRO = [
  /quota exceeded/i, /rate ?limit/i, /userRateLimitExceeded/i, /rateLimitExceeded/i, /too many requests/i,
  /Units per minute/i, /Total Query Cost/i,
  /Google Drive (429|500|502|503|504)\b/i, /\b(429|502|503|504)\b.*(drive|google)/i,
  /timeout|timed out|ETIMEDOUT|ECONNRESET|ECONNREFUSED|EAI_AGAIN|socket hang up|fetch failed|network|aborted|The operation was aborted/i,
  /Google OAuth/i,
];
export function isTransientDriveError(e: unknown): boolean {
  const msg = typeof e === "string" ? e : String((e as { message?: unknown })?.message ?? e ?? "");
  const status = Number((e as { status?: unknown })?.status);
  if (status === 429 || (status >= 500 && status < 600)) return true;
  return PASSAGEIRO.some((r) => r.test(msg));
}
