# Integração do Somos com programas de projeção (ProPresenter e Holyrics)

Status: **rascunho de requisitos, nada implementado.** O dono quer acrescentar mais pontos antes de fecharmos o desenho definitivo. Não construir antes disso. Tabelas novas no banco só com aprovação.

## Contexto
- Igreja do dono: ProPresenter 7 em Mac. Outras igrejas: Holyrics. Também precisa funcionar em Windows.
- O time de multimídia já tem a simulação do ProPresenter em `app/views/letras.js`.
- O Somos **não** deve mandar letras de forma geral para os programas. Ele faz os programas entenderem quais são as músicas da escala e abrirem as que já existem. Só as músicas que ainda não existem lá vão com a letra.

## Fluxo desejado (definido pelo dono em 07/12/2026)
1. **O Somos lê a pasta da biblioteca do programa:** nome, letra e divisão em partes (verso, refrão, ponte) de cada música. Fica atualizado mesmo que ninguém abra o Somos no computador da igreja. Não basta ler os nomes.
2. **Em casa, no celular, a pessoa escalada abre a escala:**
   - vê o status de cada música: está na pasta ou falta;
   - ao tocar numa música que existe, ela abre no simulador com a letra que está no programa;
   - ela ajusta **só para aquela escala** (ex.: repetir o refrão 3 vezes, tirar uma parte, mudar a ordem). A música original da pasta nunca é alterada;
   - ao tocar numa música que falta, cadastra a letra do zero.
3. **Na igreja, com um toque,** o Somos gera o arquivo da escala já com tudo o que foi ajustado em casa, e o programa abre. Objetivo central do Somos: o serviço já chega adiantado.

## Decisões técnicas e pontos em aberto
- Como o Somos lê a pasta sem ninguém no computador:
  - **A.** programa pequeno (conector) para Mac e Windows, em segundo plano, que envia nome e conteúdo ao Somos (serve também para o Holyrics);
  - **B.** pasta do ProPresenter sincronizada pelo Google Drive para computador, lida pela integração de Drive que o Somos já usa.
  - Recomendação: testar B primeiro; se não servir, A. Pergunta aberta: o Mac da igreja tem Google Drive para computador com a conta usada pelo Somos?
- As músicas ajustadas precisam ir **embutidas** no arquivo da escala (`.proplaylist`, ZIP com músicas `.pro` em protobuf). Se o arquivo só referenciar a música, o programa abre a versão antiga da pasta e perde o ajuste.
- **Desconhecido:** o que o ProPresenter faz ao importar música embutida com o mesmo nome de uma existente (pergunta, cria cópia, mantém a antiga?). Só se descobre testando no Mac real.
- Holyrics: API Server (token, porta padrão 8091, permissões por ação); biblioteca cifrada, então acesso só pela API.
- ProPresenter 7.9+ tem API pública (porta padrão 50000); existem bibliotecas da comunidade para ler `.pro`.
- Armazenamento previsto (precisa de aprovação antes): índice da biblioteca por igreja (nome, letra, partes) e os ajustes por escala. Conteúdo é texto leve, sem peso de egress.

## O que falta do dono
- Versão exata do ProPresenter (menu ProPresenter, Sobre).
- Uma escala exportada pequena (2 ou 3 músicas, uma com refrão repetido) e um arquivo `.pro` avulso da pasta.
- Confirmação sobre o Google Drive para computador no Mac da igreja.
- Os pontos extras que ele ainda quer acrescentar.

## Acréscimo (07/12/2026): partes e arranjos
- O Somos precisa que o programa entenda a música **por partes** (verso, refrão, ponte...) e a **ordem** montada para o culto (ex.: verso, refrão, refrão, ponte, refrão). O programa deve ler essa ordem sozinho ao abrir a escala, sem ninguém remontar.
- Ideia: no ProPresenter 7 a música tem **grupos** (as partes, com nome) e **arranjos** (uma ordem dos grupos, que pode repetir). O arranjo montado no Somos para aquela escala vira um arranjo da música dentro do arquivo da escala. A confirmar no teste com arquivos reais.
- Se as músicas atuais da igreja estão salvas como slides soltos, sem grupos nomeados, será preciso uma **conversão única** (dono aceita atualizar o jeito como as letras são salvas na igreja). O Somos pode propor a divisão em partes automaticamente e a pessoa confere.
- Holyrics: verificar se tem equivalente de partes/ordem.

## Acréscimo (07/12/2026): sincronização nos dois sentidos
- O dono precisa **editar as músicas em casa** (salvar com os grupos certos, converter as músicas antigas) sem depender de estar na igreja. Logo a sincronização é de **ida e volta**: biblioteca do programa -> Somos (leitura) e Somos -> biblioteca do programa (as músicas corrigidas voltam).
- Caminhos: **A.** conector no computador da igreja (lê a pasta, aplica no programa as mudanças aprovadas no Somos, com cópia de segurança do original e sem sobrescrever sem registro); **B.** pasta da biblioteca dentro do Google Drive para computador (só serve se o ProPresenter aceitar a biblioteca nessa pasta; a confirmar). Recomendação atual: A, por ser mais seguro para escrita.
- Regras de segurança: nunca sobrescrever sem cópia do original; guardar versões; se a música mudou dos dois lados, mostrar conflito e pedir escolha; o programa pode só enxergar a mudança ao reiniciar ou reabrir a biblioteca (a confirmar).
- A API oficial do ProPresenter provavelmente não edita músicas da biblioteca; a escrita seria em arquivo (`.pro`). A confirmar.

## Revisão (07/12/2026): ordem dos caminhos
- Recomendação revisada: **testar B primeiro** (biblioteca do ProPresenter dentro de pasta do Google Drive para computador, em modo espelhado), se o ProPresenter aceitar mudar o local da biblioteca. A fica como plano B (também necessário para o Holyrics, cuja biblioteca é cifrada).
- Riscos do B a testar: Drive em modo "stream" deixa arquivo só online (usar espelhar); conflito de edição gera cópia "conflicted" sem aviso; Somos gravando enquanto o programa tem a música aberta; sincronização lenta/offline. Vantagens do B: nada para instalar/manter, histórico de versões do Drive como cópia de segurança.

## Princípio (07/12/2026): sem instalar programa nosso
- Outras igrejas não vão instalar programa. Solução precisa ser prática para qualquer igreja. **Evitar o conector (A)** como caminho principal.
- Camadas, da mais universal para a mais automática:
  1. **Arquivo:** o Somos gera o arquivo da escala (e músicas ajustadas) para importar no programa; e lê arquivos exportados. Serve a qualquer programa, sem instalar nada.
  2. **Pasta pelo navegador:** o próprio Somos, aberto no Chrome/Edge do computador da projeção, pede permissão uma vez para a pasta da biblioteca; lê, grava as correções aprovadas em casa (com cópia do original) e atualiza o índice. Sem instalação, Mac e Windows. Limites: só Chrome/Edge (não Safari, não celular); só sincroniza enquanto o Somos está aberto nesse computador (o multimídia já abre a escala no culto).
  3. **Pasta no Google Drive** (se o programa aceitar a biblioteca lá): sincroniza sem ninguém abrir o Somos.
  4. **Holyrics:** verificar se a API local pode ser usada a partir do navegador (https -> http local, CORS); senão, arquivo.
- Consequência aceita: em casa o Somos mostra a **última sincronização** (a biblioteca muda pouco); as correções feitas em casa chegam ao programa na próxima vez que o Somos abrir no computador da projeção.

## Pesquisa (07/12/2026): formato do ProPresenter é documentado pela comunidade
- `.pro` = protobuf (`rv.data.Presentation`): `cue_groups` (partes, com nome), `cues` (slides), `arrangements` (ordem dos grupos). `.proplaylist` = ZIP64 sem compressão com um arquivo `data` (protobuf da lista) + os `.pro` embutidos. Definições: github.com/greyshirtguy/ProPresenter7-Proto (MIT); implementação de leitura/geração em PHP: propresenter-php (stadtmission-butzbach).
- Limite conhecido: as definições são engenharia reversa e incompletas; decodificar e recodificar um `.pro` existente **perde campos desconhecidos**. Regra: nunca regravar por cima de música existente da igreja por decodificar/recodificar; gerar música nova/embutida, ou alterar só os bytes necessários. Validar tudo com arquivos reais da igreja antes de confiar.
- Estado atual do Somos: letras já têm partes (`songs.lyrics.blocks`: id, label, text) e a mídia tem sua versão por time (`lyric_slides`: team_id, song_id, blocks, style). Falta: arranjo **por escala** (ordem e repetições) -> exige tabela nova (aguarda aprovação).

## Pesquisa (07/12/2026): como o Planning Center faz com o ProPresenter
- Quem faz o trabalho é o **próprio ProPresenter** (recurso nativo, conectado à conta do Planning Center): importa o plano como escala, casa as músicas pelo **mesmo nome** que já existem na biblioteca e vincula.
- A "sequência" do Planning Center (ordem dos grupos) vira **um arranjo adicionado à música que já existe na biblioteca** (a entrada da biblioteca é atualizada; não cria música nova). Há opção "Make Arrangements from Sequences". Sequência própria do plano tem prioridade sobre a padrão; música repetida no plano ganha um arranjo por sequência, e o certo é selecionado na escala.
- Os nomes dos grupos precisam ser **idênticos** (inclusive maiúsculas). Se faltar grupo, o arranjo **não é criado**.
- Arquivos `.pro` anexados ao item do plano são enviados/baixados e adicionados à biblioteca (canal na nuvem para os arquivos).
- Lições para o Somos: (1) arranjo adicionado à música existente, nunca cópia, é o padrão do mercado; (2) casar por nome e validar grupos antes de gerar; (3) o Somos não tem esse recurso nativo dentro do programa, então a entrega precisa ser por arquivo/pasta; (4) se a igreja usa Planning Center, pode ser um caminho nativo (a investigar).
