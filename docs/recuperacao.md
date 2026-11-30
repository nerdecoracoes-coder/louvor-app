# Plano de recuperação (se o Supabase bloquear de novo)

Situação de 2026-11: o Supabase bloqueou todos os projetos de uma organização porque a cota gratuita de tráfego (5 GB/mês) estourou.
Aprendizados e o que já está automatizado:

## O que já protege o projeto
- **Causa raiz corrigida:** o sincronismo do Drive reprocessava para sempre as músicas com pasta incompleta e chamava a si mesmo sem parar. Agora pasta incompleta só é revista quando muda (ou a cada 6 h), e a fila só continua se houve progresso (teto de 20 continuações).
- **Vigilância diária** (`Vigiar consumo`): falha e o GitHub avisa por e-mail se houver mais de 40 mil requisições em 6 h (normal: menos de 5 mil), banco acima de 400 MB ou laço do sync (mais de 12 rodadas por hora; o normal é 4).
- **Backup semanal criptografado** (`Backup semanal`, domingo 03h17): banco, usuários e arquivos do Storage do Somos e do Evolute, guardados por 90 dias em *Actions → Backup semanal → Artifacts*.
- **Cada app em uma organização separada** no Supabase (cota separada): Somos e Evolute.
- Mensagem em português no login quando o servidor estiver indisponível.

## Se bloquear de novo (leva ~30 minutos)
O acesso direto ao banco (Session pooler) continua funcionando mesmo com o projeto bloqueado; só a API (login, REST, Storage) para.
1. Crie um projeto novo e gratuito (outra organização/conta se necessário) e copie o endereço *Session pooler* para o segredo `NEW_DB_URL`.
2. Rode, nesta ordem: `Migrar banco para o projeto novo` (modo `copiar`) → `Migrar Storage e agendamentos` → `Corrigir tempo real do projeto novo` → `Publicar funções (supabase.yml)` → `Configurar login do projeto novo`.
3. Troque o endereço e a chave pública em `config.js` (e no app In Play) e publique.
4. Imagens do Storage: o projeto bloqueado não deixa baixar. Se existir backup recente, restaure dele; senão rode `Migrar imagens e endereços` quando o bloqueio acabar.

## Restaurar um backup semanal
```bash
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass pass:'SUA_SENHA' -in backup-somos-AAAA-MM-DD.tgz.enc | tar xz
pg_restore --no-owner -d "ENDERECO_DO_BANCO_NOVO" auth.dump     # usuários
pg_restore --no-owner -d "ENDERECO_DO_BANCO_NOVO" public.dump   # dados e estrutura
# arquivos: pasta storage/<bucket>/... (enviar de volta ao Storage do projeto novo)
```
A senha (`BACKUP_PASSPHRASE`) deve ter uma cópia guardada fora do GitHub.

## Pendências combinadas (atualizado em 30/11/2026)
- **2/dez:** proteger a conta nova do Supabase (verificação em duas etapas e segundo dono nas organizações Somos e Evolute).
- **4/dez:** renovar o token da conta nova (segredo `SUPABASE_ACCESS_TOKEN`, expira em 06/12/2026).
- **8/dez:** copiar a mídia do Somos e o Storage do Evolute, revogar o token da conta antiga (`EVO_OLD_TOKEN`) e pausar os projetos antigos.
- Lembretes agendados para cada uma dessas datas.
