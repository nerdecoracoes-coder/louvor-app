# Guia visual do Somos

Referência: `referencia-visual.jpg` (3 celulares: Testemunhos, Início, Edificação/Trilhas). Enviada pelo dono em 23/11/2026 como o estilo desejado para o app. Vale para o tema claro e para o escuro.

## Cores
- Marca (da logo): laranja #FA6141 → magenta #B1468A → roxo #6B42BC → azul #3753D1.
- **Azul #3753D1 é a cor de ação**: links, abas ativas, ícones ativos, botões, barras de progresso. Escuro: texto de ação #8EA6FF. Claro: #2B44B8.
- Roxo/lilás: o dono não gosta; não usar em textos nem botões.
- Apoio: verde (progresso concluído / ok), amarelo (progresso em andamento / aviso), cinza para placeholders.
- Tokens em `app/styles.css` (`:root` e `:root[data-theme="light"]`).

## Padrões da referência a reutilizar
1. **Saudação**: "Olá, Nome 👋" grande, avatar à esquerda, busca e sino à direita.
2. **Faixa de humor/ação**: barra arredondada de uma linha com emoji, texto e seta (ex.: "Como está se sentindo hoje?").
3. **Atalhos redondos**: círculo com ícone de traço fino e rótulo pequeno embaixo, rolagem horizontal (`quickRow()` em `core.js`, classe `.quick`).
4. **Carrossel de destaque**: imagem grande arredondada com pontos de paginação (azul no ativo).
5. **Cartão de aviso/versículo do dia**: ícone azul + título, texto cinza, referência pequena, botão fechar (X) no topo e compartilhar embaixo à direita.
6. **Mini player fixo**: barra com ícone de onda + rótulo à esquerda; anterior / play (círculo azul contornado) / próximo à direita.
7. **Cabeçalho de seção**: título em negrito à esquerda e ação em maiúsculas pequenas à direita ("OCULTAR", "VER TODOS", "EXPANDIR") com seta.
8. **Cartões de feed (Testemunhos)**: abas de texto no topo (Todos, Gratidão, Finanças, Saúde…) com a ativa em azul sublinhada; cartão com avatar + nome, etiqueta arredondada de categoria, texto citado truncado, rodapé com botão de coração azul e "Você e N pessoas celebraram".
9. **Lista de vídeos/cursos**: miniatura grande com ícone de play, título, autor em cinza; grade de 2 colunas menores com título e série.
10. **Trilhas/progresso**: cartão com miniatura pequena, título, barra fina (amarela em andamento, verde ao concluir) e "50% completo".
11. Cartões brancos (claro) / superfície elevada (escuro), borda fina, cantos 14–22px, sombra suave, muito espaço em branco, ícones de traço fino.

## Regras ao implementar
- Sempre testar nos dois temas (`E2E_THEME=light` no e2e).
- Reaproveitar componentes existentes antes de criar novos; se criar, deixe genérico para outras telas.
- Não mudar o comportamento do Ministério de Louvor.

## Decisões do dono (23/11/2026)
- **Cantos**: cartões levemente arredondados (≈12px; tokens `--r-lg` 12, `--r` 10, `--r-sm` 8). Nada de cantos muito redondos em cartões; só bolhas de chat, chips e botões-pílula ficam redondos.
- **Atalhos redondos** (`quickRow`) não podem repetir a barra de navegação (Início, Times/Escalas, Agenda, Músicas, Chat). Usam as funções do menu lateral: Avisos, Minhas escalas, Aniversários, Tutoriais, Panorama, Estúdio, Metrônomo. "Indisponibilidades" (bloqueio de datas) mora só no menu lateral, na seção Serviço, e só aparece dentro de um time (nunca na visão geral da igreja); não é atalho do Início. Para o líder do time o mesmo lugar do menu se chama "Disponibilidade" (tela `#/disponibilidade`: lista do mês por pessoa e calendário com o número de pessoas por dia); o líder não marca indisponibilidade própria. Na montagem da escala, quem marcou o dia aparece apagado com "Participante indisponível" em vermelho.
- **Navegação do servo (time)**: barra = Início, Chat, Time, Igreja (ícone de igreja), Ajustes (+ Pedidos/Crianças/Visitantes quando o time tem). Escalas e Músicas ficam nos atalhos redondos do Início. Panorama de escalas só aparece para líder (menu lateral e página de Escalas).

## Indisponibilidade por time (bloqueio total)
- Cada bloqueio pertence a um time (`unavailability.team_id`); bloqueios antigos sem time valem para todos os times da pessoa. A tela do servo (Indisponibilidades) e a do líder (Disponibilidade) só mostram o time aberto.
- Na escala, pessoa indisponível aparece opaca com "Participante indisponível" em vermelho e **não pode ser escolhida nem sugerida**; o banco também recusa (`participant_unavailable`). Se a pessoa retirar o bloqueio, volta a poder ser escalada.

## Ver como (só desenvolvedor)
- Menu lateral → "Ver como…": membro sem ministério (SOMOS Um), administrador, líder de um time ou servo de um time. Uma faixa flutuante "Vendo como: …" (Trocar / Sair) fica acima da barra de baixo enquanto a simulação está ligada.
- Só muda o que a interface mostra (`state.verComo` em `app/core.js`); os dados continuam lidos com o acesso de desenvolvedor.

## Demonstração (igreja fictícia)
- Entrada: usuário `admin` + senha (padrão `admin123`) na tela de login. Só essa conta aceita usuário sem e-mail. Ela e o desenvolvedor têm o "Ver como…".
- Interruptor (só desenvolvedor): Meu perfil → Demonstração (ligar, desligar, trocar senha). Roteiro e dados: `supabase/seed/demo-igreja.sql`, refeito pelo workflow "Montar igreja de demonstração".

## Repetição (escalas e agenda da igreja)
- Campo "Repetir" único em `app/lib/repeat-ui.js`, usado no editor de escalas (criar e editar) e no evento da igreja (criar e editar). Padrões: não repete, toda semana, a cada 2 semanas, todo mês (n-ésimo dia da semana) e **Personalizar…** (a cada N dias, semanas nos dias marcados, ou meses no mesmo dia). Sempre com "Até" e a prévia das datas; máximo de 60 por vez.
- Ao editar, a primeira data é o próprio item e as demais são cópias novas.

## Escalas: cartão, cores do calendário e "Copiar"
- O cartão **"Escala solicitada"** (evento da agenda pedido a um time, ainda sem escala) aparece só no início do próprio time e só para quem lidera. A página da igreja é comum a todos e não mostra assuntos de time.
- Calendário do time: **vermelho** = escala solicitada e não atendida (só líderes); **amarelo** = escala criada mas incompleta ou ainda rascunho; **verde** = publicada e completa. Completa = ao menos uma pessoa em cada função do palco do time (ou ao menos uma pessoa, se o palco não foi montado) + repertório nos times que usam repertório. Vale para todos do time (rascunhos só aparecem para quem lidera).
- **Copiar** (no editor, criar ou editar): leva ao calendário do time (`?copiar=1`); o líder escolhe uma escala e marca o que copiar (tudo, participantes, repertório, roteiro); volta ao editor com o que já tinha digitado e o que foi copiado. O rascunho fica em `sessionStorage` (`somos.copy`).

## Trocar o ícone do aplicativo (atualização automática)
- Troque os arquivos `icon-192.png`, `icon-512.png`, `icon-512-maskable.png` (e `icon.svg`) e **aumente o número `?v=` em `manifest.json` e `index.html`** (hoje `v=2`). O Chrome do Android confere o manifesto sozinho, vê o ícone novo e atualiza o ícone na tela inicial na próxima abertura do app (em até cerca de 1 dia), sem desinstalar.
- `manifest.json` e os ícones são servidos com `no-cache` (arquivo `_headers`) para o aparelho sempre ver a versão nova.
- No iPhone/iPad o sistema não atualiza o ícone da tela inicial sozinho: só reinstalando o atalho.

