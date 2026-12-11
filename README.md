# Maestro para Claude Code

Um jeito de trabalhar com o Claude Code em que **você fala com um agente só, o Maestro**, e ele organiza
o resto: entende o pedido, divide em etapas, escolhe o modelo certo para cada etapa (o mais forte só onde
precisa, o mais barato onde dá), abre as sessões de trabalho, acompanha cada uma até o fim e devolve a
você só o que é decisão sua.

Junto vem o **vigia**: um script sem IA (custo zero) que roda a cada 10 minutos e retoma sozinho qualquer
sessão que caiu no meio (internet, falta de memória, computador reiniciado, erro da API), do ponto onde
parou.

## O que tem aqui

| Peça | Para que serve |
|---|---|
| `CLAUDE.md` | A constituição: regras que o Claude segue em toda sessão aberta nesta pasta |
| `MAESTRO/maestro.md` | O papel do Maestro: como enquadra, divide, escolhe modelo, abre e fecha sessões |
| `MAESTRO/como-penso.md` | As regras universais de como o dono pensa (cresce com as suas regras) |
| `MAESTRO/como-falar-comigo.md` | Como o Maestro fala com você |
| `MAESTRO/regua-de-qualidade.md` | O que reprova uma entrega |
| `MAESTRO/formato-das-entregas.md` | Como cada tipo de entrega chega a você |
| `MAESTRO/sobre-o-dono.md` | Quem você é e o seu negócio: o Maestro preenche na primeira sessão, com o perfil que a IA que você mais usa gera |
| `MAESTRO/projetos.md` | Seus projetos, onde mora o código e os comandos de teste e build: o Maestro preenche sozinho |
| `DIARIO.md` | Estado atual e diário de decisões |
| `ferramentas/vigia.mjs` | O vigia (retoma sessões, fecha as abas do que terminou) |
| `ferramentas/conferir-390.mjs` | Confere a tela a 390 e 1440 px, claro e escuro, sem IA: acusa rolagem horizontal, texto cortado, alvo de toque menor que 44 px e número partido, e salva os prints |
| `ferramentas/trava.sh` | Um trabalho pesado por vez na máquina (testes, build, publicação) |
| `ferramentas/abridor.mjs` | O único arquivo que depende do Orca |
| `ferramentas/ganchos/retomada-cara.mjs`, `ferramentas/trocar-sessao-orca.mjs` | Gancho que protege a cota: sessão grande parada há mais de 1 h não é acordada, é trocada por uma nova com o resumo (registrado em `.claude/settings.json`) |
| `ferramentas/publicar.mjs`, `ferramentas/varredura.mjs` | Publicar no GitHub sem vazar dado privado (varredura sem IA + gancho de push) |
| `ferramentas/filas/`, `ferramentas/prompts/` | Filas de trabalho e prompts (com exemplos) |
| `ferramentas/instalar/` | Instaladores do vigia: Windows (Agendador de Tarefas) e Mac (launchd) |
| `.claude/skills/route/` | Skill `/route` (opcional): o Claude planeja e revisa, o GPT (Codex) escreve o código |
| `.claude/skills/gpt-image2-ratos/` | Skill de imagem (opcional): o gpt-image-2 gera a imagem na sua assinatura do ChatGPT, sem chave de API |
| `guias/meta-ads-e-postagem.md`, `ferramentas/meta/ligar-instagram.py`, `ferramentas/meta/publicar-instagram.py` | Guia para a sua IA integrar o Gerenciador de Anúncios da Meta (com travas de verba) e publicar no Instagram sozinha: Reels num perfil, ou vários perfis com um login só (foto, carrossel, Reels e Stories, com agenda) |

## Requisitos

- **Claude Code** instalado e logado (`claude` funcionando no terminal): https://docs.claude.com/claude-code
- **Node.js 20 ou mais novo**: https://nodejs.org
- **Git**. No Windows, instale o **Git for Windows** (traz o Git Bash, que a trava usa): https://git-scm.com
- **Orca** (recomendado, para o Maestro abrir e fechar abas sozinho). Sem Orca funciona no VS Code, com
  menos automação (tabela mais abaixo).
- **Windows 10/11 ou macOS.**

## Instalação, passo a passo

1. **O repositório é público:** não precisa de convite nem de conta especial no GitHub.
2. **Escolha a pasta-mãe** onde vão morar os seus projetos (exemplo: `Documentos/Maestro`). O Maestro vale
   para toda sessão aberta nela e nas subpastas.
3. **Clone o repositório nessa pasta.** Abra o terminal (no Windows, o Git Bash; no Mac, o Terminal) e rode:

   ```
   git clone https://github.com/viniciuscamp0s/webster-maestro-de-agentes.git Maestro
   cd Maestro
   ```

4. **Instale o vigia.**
   - Windows (PowerShell, dentro da pasta do Maestro):
     ```
     powershell -NoProfile -ExecutionPolicy Bypass -File ferramentas\instalar\windows.ps1
     ```
   - Mac (Terminal, dentro da pasta do Maestro):
     ```
     bash ferramentas/instalar/mac.sh
     ```
   O instalador cria o `maestro.config.json` a partir do exemplo, se ainda não existir.
5. **Confira:**
   ```
   npm test
   node ferramentas/vigia.mjs --check
   ```
   O primeiro tem que terminar com `fail 0`. O segundo mostra o que o vigia faria agora, sem fazer nada.
6. **Abra uma sessão do Claude Code na pasta do Maestro** (no Orca ou no VS Code) e peça qualquer coisa.
   Ela já nasce como Maestro. **A primeira resposta dele é um prompt "quem sou eu"**: você cola na IA que
   mais usa hoje (ChatGPT, Claude no site ou no app, Gemini), que já te conhece pelas conversas de vocês, e
   cola a resposta de volta. Nada de entrevista. Com isso ele preenche quem você é e os seus negócios, levanta
   sozinho o seu sistema, as ferramentas e os projetos (com os comandos de teste e build), **monta a barra
   lateral do Orca** (o projeto Maestro em primeiro, um projeto por negócio e as worktrees das suas
   prioridades) e te explica como usar: **fale com o Maestro só pela main do projeto Maestro**, e **abra uma
   sessão separada para cada assunto**, que é o que economiza tokens. Como ele fala com você, dá prazo e
   cota, decide e entrega já vem configurado.
   O ideal é cada projeto ser uma subpasta da pasta-mãe (exemplo: `Maestro/meu-saas`), cada um com o
   próprio git.

> **Para valer em qualquer pasta** (projetos fora da pasta-mãe), acrescente esta linha ao seu
> `~/.claude/CLAUDE.md`, trocando pelo caminho real: `@<caminho da pasta do Maestro>/CLAUDE.md`

## Skill /route: o GPT e o Gemini como colaboradores do Claude (opcional)

Com ela, o Claude escreve um plano curto, o Codex (o GPT, na sua assinatura do ChatGPT) escreve o código e
o Claude revisa como adversário até aprovar. O código, que é a parte mais longa, sai da assinatura do
ChatGPT, e a do Claude fica com o plano e a revisão.

1. Instale o Codex CLI:
   - Mac ou Linux: `curl -fsSL https://chatgpt.com/codex/install.sh | sh`
   - Windows ou qualquer sistema com Node: `npm install -g @openai/codex`
2. Entre com a sua conta do ChatGPT: `codex login`. Confira com `codex --version`.
3. Pronto. A skill já vem neste repositório (`.claude/skills/route/`) e vale em toda sessão aberta na pasta
   do Maestro. Para usar em qualquer pasta da máquina, copie a pasta para `~/.claude/skills/route/`.
4. Para usar, numa sessão do Claude Code, dentro de um projeto com git: `/route "<a tarefa, bem delimitada>"`.

**Gemini, o segundo executor (opcional).** Com Node 20 ou mais novo: `npm install -g @google/gemini-cli`, depois
coloque a chave de API do Google AI Studio na variável
`GEMINI_API_KEY` (ou use a licença empresarial do Gemini Code Assist). Conta Google pessoal não entra mais no Gemini CLI
desde 18/06/2026, e a chave tem cobrança própria: confira antes. O caminho pela assinatura continua sendo o Codex. Use `/route gemini "<a tarefa>"`. Com os dois instalados, quando
o limite do Codex acaba o Gemini assume sozinho.

Serve para implementação com escopo claro (uma validação, uma rota, um conjunto de testes). Discussão de
arquitetura e tarefa vaga ficam com o Claude.

## Skill gpt-image2-ratos: o GPT gerando imagem na sua assinatura do ChatGPT (opcional)

Com ela, o Claude escreve o prompt e gera a imagem no **gpt-image-2**, usando o login da sua assinatura do
ChatGPT (Plus, Pro, Business ou superior): **sem chave de API e sem custo por imagem**, só o limite do plano.
Skill original de duduesh (github.com/duduesh), com as correções que testamos em produção no topo do `SKILL.md`.

1. Tenha o **Node.js 20+** e o **Python 3.9+** instalados (`node --version`, `python --version`).
2. Faça o login do Codex com a conta do ChatGPT, uma vez (abre o navegador):
   ```
   npx @openai/codex login
   ```
   Se você já instalou o Codex para a skill /route, o mesmo login serve. O token fica em `~/.codex/auth.json`.
3. Pronto. A skill já vem neste repositório (`.claude/skills/gpt-image2-ratos/`). Para usar em qualquer pasta
   da máquina, copie a pasta para `~/.claude/skills/gpt-image2-ratos/`.
4. Para usar, numa sessão do Claude Code: "gere uma imagem de ..." ou `/gpt-image2-ratos <o que você quer>`.
   Na primeira vez ele confere o login e pergunta o estilo.

Bom saber: cada imagem leva de 40 s a 2 min; gere **uma por vez** (em paralelo dá erro); peça **uma prova antes
do lote** e só gere o resto depois de aprovar. Se o proxy não subir com "HTTP 401", refaça o `npx @openai/codex login`.

## Meta Ads e postagem automática no Instagram (opcional)

O passo a passo completo está em `guias/meta-ads-e-postagem.md`, escrito para a sua IA seguir com você. Numa sessão
na pasta do Maestro, peça: *"leia `guias/meta-ads-e-postagem.md` e me guie na Parte 1"* (anúncios) e depois na
Parte 2 (Reels). Para **vários Instagrams com um login só** (foto, carrossel, Reels e Stories, na hora ou por uma
agenda única), peça a **Parte 3**. Você faz só as telas da Meta e o login; ela faz o resto, com o token sempre fora
do chat.

## O que funciona no Orca e no VS Code

| | Orca | VS Code (sem Orca) |
|---|---|---|
| O Maestro enquadra, divide em etapas, escolhe o modelo, dá previsão | Sim | Sim |
| Abre sessões de execução sozinho, uma aba por etapa | Sim | Não: executa na própria sessão e usa subagentes para leitura em volume |
| Troca de modelo no meio do trabalho | Abre a etapa nova no modelo certo | Recomenda `/model` na hora |
| Vigia retoma sessão que caiu | Sim, numa aba nova do Orca | Sim, numa janela de terminal solta |
| Vigia cutuca sessão viva que parou sem motivo | Sim, digitando na aba | Não: registra em `estado/ultima-rodada.json` e o Maestro avisa você |
| Aceita a tela "confia nesta pasta?" sozinho | Sim | Não: abra cada pasta de projeto uma vez com `claude` e aceite |
| Fecha a aba quando a etapa termina | Sim | Não se aplica |
| Trava de trabalho pesado | Sim | Sim |
| Sessão grande parada mais de 1 h | Troca sozinha por uma nova com o resumo | Aviso com o resumo pronto |

Tudo que depende do Orca mora em `ferramentas/abridor.mjs`. Para usar outra ferramenta de abas no lugar
dele, é esse o único arquivo a mudar (a troca de sessão do chat, `ferramentas/trocar-sessao-orca.mjs`, só
roda dentro do Orca e usa o executável que o abridor acha).

**Sessão grande parada mais de 1 h.** Depois de 1 h sem resposta o cache do Claude vence, e a mensagem seguinte
reescreve o contexto inteiro na cota da assinatura. O gancho `ferramentas/ganchos/retomada-cara.mjs` (já ligado
em `.claude/settings.json`, sem IA e sem custo) age quando a sessão tem 200 mil tokens ou mais de contexto e não foi
compactada. No Orca, abre um chat novo na mesma pasta e no mesmo modelo com um resumo (em `estado/retomadas/`) e a sua
mensagem, e fecha o antigo. Fora do Orca, segura a mensagem e mostra as duas saídas: enviar qualquer texto em 15 min
para seguir ali mesmo (a mensagem volta junto), ou abrir sessão nova e colar a linha que manda ler o resumo.
Para valer em qualquer pasta, copie o bloco `hooks` de `.claude/settings.json` para o `~/.claude/settings.json`,
trocando `$CLAUDE_PROJECT_DIR` pelo caminho da pasta do Maestro.

## Como o Maestro trabalha com você

- Você pede; na primeira resposta ele dá um nome à demanda, a **previsão de entrega** (dia e hora) e o
  **consumo estimado da cota semanal** da sua assinatura, em %. Se um dos dois for estourar, ele avisa antes.
- Toda resposta final vem em linguagem simples, em cinco blocos (contexto, situação atual, resolução, próximos passos e o resumo em uma linha no fim), e
  termina repetindo tudo que está pendente com você: você nunca precisa procurar nada mais para cima no chat.
- O que cabe em poucas respostas ele resolve ali. O que é maior vira uma **fila** em
  `ferramentas/filas/<demanda>.json`, com uma etapa por entrega, e o vigia abre e acompanha cada uma.
- Ele só te pergunta **decisão** (dinheiro, escopo, prioridade, texto que vai para cliente), sempre com o
  trecho exato e uma recomendação. Acesso, permissão e pasta ele resolve.
- Quando você diz "sempre" ou "nunca", ele grava a regra em `MAESTRO/como-penso.md` na hora.

## Filas, estado e vigia (para quem quer entender por dentro)

- **Fila** (`ferramentas/filas/*.json`): etapas em ordem. Etapa com `"paralela": true` roda junto com a
  anterior. Exemplo comentado em `ferramentas/filas/exemplo.json` (o vigia ignora arquivos com
  `"exemplo": true`).
- **Estado** (`estado/<fila>/<etapa>.json`): a sessão grava `fechada` (com a prova) ou `esperando-dono`
  (com a pergunta); o vigia grava `em-andamento` e nunca escreve por cima do que a sessão decidiu.
- **Vigia** (`ferramentas/vigia.mjs`): as regras completas estão no cabeçalho do arquivo. Log em
  `estado/vigia.log`; a situação de cada etapa em `estado/ultima-rodada.json`.
- **Trava** (`ferramentas/trava.sh`): `bash ferramentas/trava.sh pesada npm test` roda o comando quando
  for a vez dele; se outra sessão estiver usando, espera até 8 minutos.

## Ligar, desligar e remover o vigia

| | Windows | Mac |
|---|---|---|
| Desligar | `schtasks /Change /TN "Vigia do Maestro" /DISABLE` | `launchctl bootout gui/$(id -u)/com.maestro.vigia` |
| Religar | `schtasks /Change /TN "Vigia do Maestro" /ENABLE` | `bash ferramentas/instalar/mac.sh` |
| Remover | `powershell -NoProfile -ExecutionPolicy Bypass -File ferramentas\instalar\windows.ps1 -Remover` | `bash ferramentas/instalar/mac.sh --remover` |

## Segurança

- **Modo de permissão.** O padrão é `"modoPermissao": "acceptEdits"`: as sessões abertas pelo vigia
  editam arquivos sem perguntar, mas **pedem licença para rodar comando**. É o modo seguro para começar,
  com um custo: a sessão para esperando você quando precisa rodar um teste ou um build.
- **Autonomia total (`"bypassPermissions"`) é escolha sua, consciente.** Nesse modo a sessão não pede
  licença para nada e segue de madrugada sem você. Só ligue se as três coisas forem verdade:
  1. nenhuma credencial com poder de apagar ou cobrar (banco de produção, painel de pagamento, conta de
     anúncio) está ao alcance da sessão sem uma trava no próprio sistema;
  2. tudo que importa está no git e com cópia fora da máquina;
  3. de preferência, as sessões rodam num ambiente isolado (máquina virtual, contêiner ou usuário separado
     do sistema operacional).
  Para ligar: troque o valor no `maestro.config.json`. Para voltar: troque de novo.
- **Tela "confia nesta pasta?".** Com Orca, o vigia aceita essa tela sozinho, mas só nas pastas que você
  mesmo colocou nas filas. Nunca coloque numa fila uma pasta de origem desconhecida (código baixado da
  internet, por exemplo).
- **Segredos** moram num `.env` fora do git e nunca vão para o chat. O `.gitignore` já recusa `.env`,
  `maestro.config.json` e a pasta `estado/`.
- O vigia só abre as pastas listadas nas suas filas e recusa caminho, nome ou valor fora do formato antes
  de montar qualquer comando.
- **Compartilhar sem vazar.** Se você publica o seu Maestro num repositório (para a equipe, por exemplo),
  publique sempre por `node ferramentas/publicar.mjs "mensagem"`. Ele roda a varredura de privacidade
  (e-mail, telefone, caminho da sua pasta pessoal, IP, chave e token, mais os termos que você listar), os
  testes, o commit e o push, e liga o gancho `.githooks/pre-push`, que varre de novo cada commit antes de
  subir. Os seus termos privados (nomes de clientes, empresas, pessoas) e os arquivos de onde eles são
  lidos ficam no `publicar.local.json`, que nunca vai para o git: o formato está no cabeçalho de
  `ferramentas/varredura.mjs`.

## Problemas comuns

| Sintoma | O que fazer |
|---|---|
| `vigia: falta maestro.config.json` | Rode o instalador do passo 6 ou copie `maestro.config.exemplo.json` para `maestro.config.json` |
| `abridor-fora` no `estado/vigia.log` | O Orca está fechado ou o caminho dele mudou: abra o Orca, ou preencha `orca.executavel` com o caminho de `which orca` (Mac) / `where orca` (Windows) |
| `fila-com-erro ... não está em maestro.config.json` | O `projeto` da etapa não bate com nenhum `nome` em `projetos` |
| No Mac, o vigia não acha o `claude` | Rode o instalador de novo depois de instalar o Claude Code (ele grava o PATH no LaunchAgent) |
| No Windows, a trava não roda | Instale o Git for Windows e rode a trava pelo Git Bash |
