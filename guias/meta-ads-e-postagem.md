# Guia: Meta Ads (Gerenciador de Anúncios) e postagem automática no Instagram

> **Para a IA (Claude Code) ler e executar com você.** Peça numa sessão aberta na pasta do Maestro:
> *"leia `guias/meta-ads-e-postagem.md` e me guie na Parte 1"* (depois a Parte 2: Reels num perfil; ou a Parte 3:
> vários Instagrams com foto, carrossel, Reels e Stories).
> A IA faz tudo que é comando e código; você faz só o que é tela da Meta e login.
> É o mesmo desenho que usamos em produção, sem nenhum dado nosso.

## Regras que valem para as duas partes (a IA segue sempre)

1. **Segredo mora no `.env` da pasta do Maestro** (já recusado pelo `.gitignore`). Nunca no chat, em log, em commit
   ou em print. A IA cria o campo vazio na última linha (`NOME=`), abre o arquivo no Bloco de Notas e você só cola o
   valor depois do `=`.
2. **Nunca imprimir a resposta crua de uma lista da Graph API:** o `paging.next` traz o token dentro da URL.
   Todo script descarta `paging` antes de mostrar qualquer coisa.
3. **O retorno de uma escrita não confirma nada.** Toda escrita (pausar, criar, publicar) se confirma com uma
   leitura separada, de preferência do objeto pai (ex.: listar os conjuntos da campanha, não reler o conjunto).
4. **Use os seus próprios scripts, não um MCP de terceiro para anúncios:** você controla o que roda, a trava fica
   no código e nada passa por servidor alheio.
5. Antes de usar um campo da API, conferir o nome no changelog oficial da Meta: a Meta muda campos sem aviso.

---

## Parte 1: Gerenciador de Anúncios (ler, analisar e, com travas, mexer em campanhas)

### O que você vai ter no fim
A IA lê suas contas de anúncio (campanhas, conjuntos, anúncios, gasto, leads, CPL, frequência), faz diagnóstico
diário e, quando você mandar, pausa, ativa ou duplica estrutura. Orçamento nunca muda sem o seu "sim".

### 1.1 Pré-requisitos (você)
- Um **Portfólio empresarial** (antigo Business Manager) em business.facebook.com, dono das contas de anúncio.
- **Python 3.9+** instalado.
- Seu perfil do Facebook verificado (a Meta pede para criar app).

### 1.2 Criar o app (você, ~5 min)
1. Abra https://developers.facebook.com → **Meus apps** → **Criar app**.
2. Tipo **Negócios** (ou "Outro"). Nome livre (ex.: "Minha automação de ads"). Vincule ao seu Portfólio.
3. No app, **Adicionar produto** → **Marketing API** → Configurar.
4. Em **Configurações do app → Básico**: preencha a URL de política de privacidade (pode ser a de qualquer página
   sua) e a categoria. Anote o **ID do app** e a **Chave secreta**.

### 1.3 Gerar o token que não expira: usuário do sistema (você, ~5 min)
Token do Graph API Explorer vence em 1 h (estendido, em 60 dias). O certo para automação é o **usuário do sistema**:
1. business.facebook.com → **Configurações** → **Usuários** → **Usuários do sistema** → **Adicionar**.
   Nome "automacao", função **Administrador**.
2. **Atribuir ativos**: cada **conta de anúncio** que a IA vai operar (controle total) e as **Páginas** dos anúncios.
3. **Gerar token** → escolha o app do passo 1.2 → validade **Nunca** → marque as permissões:
   `ads_read`, `ads_management`, `business_management`, `pages_show_list`, `pages_read_engagement`, `read_insights`
   (e `pages_manage_ads` + `leads_retrieval` se for usar formulário de cadastro).
4. Copie o token **direto para o `.env`** no campo `META_ADS_TOKEN=` que a IA criou. Nunca cole no chat.

### 1.4 O que a IA constrói (IA)
1. `pip install facebook-business requests` e um `.env` com `META_ADS_TOKEN`, `META_APP_ID`, `META_APP_SECRET`.
2. Uma pasta de skill, ex. `.claude/skills/trafego/`, com:
   - `scripts/ler.py`: contas, campanhas, conjuntos, anúncios (com `effective_status`), criativos.
   - `scripts/metricas.py`: insights por conta/campanha/conjunto/anúncio e período.
   - `scripts/escrever.py`: pausar, ativar, renomear, duplicar. **Toda escrita passa por uma função única de
     transporte**, onde moram as travas (abaixo), com teste provando cada uma.
   - `contas-autorizadas.md`: **a única lista** de contas que a IA pode tocar (ID da conta, Página, Instagram,
     nicho). Conta fora da lista é invisível, mesmo que o token enxergue.
   - `aprendizados.md`: toda lição nova de uso real entra aqui, com data. A IA lê antes de qualquer trabalho.
3. Conferência: `python scripts/ler.py contas` lista só as contas autorizadas.

### 1.5 As travas (no código, não em texto)
- **Orçamento e limite de gasto da conta: só com o seu "sim" explícito** naquela conversa. A função de transporte
  recusa `daily_budget`, `lifetime_budget`, `spend_cap` e exclusão sem uma variável de liberação que só você dá.
- **Escrita só em conta da lista autorizada.**
- **Modo só leitura por variável de ambiente** (ex.: `ADS_SOMENTE_LEITURA=1`) para sessões automáticas.
- **Tudo que a IA cria nasce com a campanha PAUSADA** e conjuntos e anúncios já ativos: ligar é **um clique seu, na
  campanha**. Um interruptor só, sem risco de esquecer um anúncio desligado.

### 1.6 Lições de produção (a IA copia para o `aprendizados.md` dela)
- **O que está no ar de verdade se lê no nível do ANÚNCIO** (`effective_status=ACTIVE`). Campanha "ativa" pode ter
  tudo pausado ou reprovado por baixo.
- **"Parou de rodar":** gasto de ontem = 0 e gasto de 7 dias > 0 → quase sempre saldo ou pagamento.
- **`date_preset=last_3d` (e todo `last_Nd`) não inclui hoje.**
- **Conversão personalizada não mora em `actions`, mora em `conversions`** (`offsite_conversion.fb_pixel_custom.<Nome>`).
  Antes de reportar "zero", confronte com o que aparece no Gerenciador.
- **Preferir duplicar a criar do zero:** você monta o molde no Gerenciador e a IA duplica conjunto/anúncio.
  Criação em volume do zero pela API já causou bloqueio de perfil.
- **Nunca trocar o criativo de anúncio que já tem histórico de veiculação:** perde a prova social e o aprendizado.
  Criativo novo = anúncio novo. **Campanha nova (oferta nova) = estrutura nova**; a antiga pausa intacta.
- **Erro 2490585 ("não há permissão de gravação")** com o usuário administrador do Portfólio: falta atribuir a conta.
  `POST /<conta>/assigned_users` (conta = o ID da conta de anúncio com o prefixo "act" e sublinhado) com `user`, `tasks=["MANAGE","ADVERTISE","ANALYZE"]`, `business`.
- **Conjunto novo no Brasil pode voltar "O anunciante está ausente" (subcode 3858634):** mande no próprio conjunto
  `regional_regulated_categories=["VOLUNTARY_VERIFICATION"]` e
  `regional_regulation_identities={"universal_beneficiary": <id>, "universal_payer": <id>}`, com o ID do Portfólio
  verificado **dono da Página** (`GET /<page_id>?fields=business`). Teste antes com
  `execution_options=["validate_only"]`, que não grava nada.
- **Instagram nos posicionamentos exige `instagram_user_id` no criativo** (subcode 1772103), e o Instagram precisa
  estar no Portfólio **e** conectado à conta de anúncios, não só "conectado à Página".
- **Erro de "Termos de Serviço" ao ligar criativo a formulário de cadastro** costuma ser falta de `pages_manage_ads`
  no token. Confira com `debug_token` antes de culpar a Página.
- **Upload de imagem no SDK 25+:** `create_ad_image(params={"bytes": <base64>})`; `files=` quebra.
- **Negócio local (atende uma região):** evite o público e o posicionamento Advantage+ automáticos, que espalham o
  anúncio além do raio e trazem lead inútil. Fixe a localização e os posicionamentos.
- **CPL mais alto não é motivo para pausar sozinho:** o criativo de qualidade pode custar 2× e trazer o lead que
  fecha. Decida pelo resultado no comercial, não só pelo custo.
- **Limite de gastos da conta com folga**, para o limite nunca parar a campanha antes do orçamento.

### 1.7 Rotina sugerida
- Diário (5 min): por conta, gasto e leads de ontem e 7 dias, CPL, anúncios com frequência > 2,5 (saturado),
  conta que parou. A IA mostra em tabela e propõe; você decide.
- Pode virar tarefa agendada sem IA (script puro manda o resumo), com a IA entrando só para analisar.

---

## Parte 2: Postagem automática no Instagram (Reels)

### O que você vai ter no fim
Um script no seu PC publica Reels no seu Instagram pela API oficial, no horário que você definir, a partir de
vídeos numa pasta, com legenda, e registra cada post. Sem serviço pago de agendamento.

### 2.1 Pré-requisitos (você)
- Instagram **profissional** (Empresa ou Criador de conteúdo), **vinculado a uma Página do Facebook**, e os dois no
  seu Portfólio.
- Python 3.9+ e ffmpeg (a IA instala).

### 2.2 Configurar o app (você, ~10 min)
Pode ser o mesmo app da Parte 1 ou um separado (recomendado: separado, para isolar permissões de anúncio).
1. developers.facebook.com → seu app → **Casos de uso** → adicione o de **gerenciar conteúdo e mensagens do
   Instagram com o login do Facebook** (nome varia; é o que oferece `instagram_content_publish`).
2. Em **Login do Facebook → Configurações**, adicione a URL de redirecionamento
   `http://localhost:8765/retorno`.
3. O app pode ficar em **modo desenvolvimento** para postar no **seu próprio** perfil (você é administrador do app).
   Para postar em perfil de terceiros, precisa de revisão da Meta.
4. Anote **ID do app** e **Chave secreta** → a IA cria `META_APP_ID=` e `META_APP_SECRET=` no `.env` e você cola.

### 2.3 Ligar o Instagram sem o token aparecer (IA + você, 1 min)
A IA roda `py -I ferramentas/meta/ligar-instagram.py @seu_perfil`. Ele abre o login do Facebook no navegador; você
autoriza; o script troca o código por um **token de Página (não expira)** e grava no `.env` `META_IG_PAGE_TOKEN` e
`META_IG_USER_ID`. Na tela aparece só o @ e o ID.

### 2.4 Como a publicação funciona (IA constrói `publicar.py`)
Fluxo oficial de Reels com upload do arquivo local (não precisa hospedar o vídeo):
1. `POST /{ig_user_id}/media` com `media_type=REELS`, `upload_type=resumable`, `caption` (até 2.200 caracteres),
   `share_to_feed=true` → devolve o ID do contêiner.
2. `POST https://rupload.facebook.com/ig-api-upload/<versão>/<contêiner>` com o arquivo, cabeçalhos
   `Authorization: OAuth <token>`, `offset: 0`, `file_size: <bytes>`.
3. `GET /<contêiner>?fields=status_code` até `FINISHED` (espere alguns segundos entre consultas; `ERROR` = falhou).
4. `POST /{ig_user_id}/media_publish?creation_id=<contêiner>` → ID do post. Confirme com uma leitura separada.

Regras do script:
- **Publicação ambígua (sem resposta, erro 5xx) nunca se repete sozinha:** pode ter saído. Criar contêiner pode
  repetir: contêiner não publicado expira sozinho.
- Vídeo 1080×1920, H.264 + AAC. **Meça o limite de duração da sua conta:** na nossa, em modo desenvolvimento,
  40 s passou e 42 s foi recusado no upload.
- Registro de cada post num `publicados.jsonl` (data, arquivo, ID do post), para não repostar o mesmo vídeo.
- Falha vai para um aviso seu (log, e-mail ou WhatsApp), nunca some calada.
- Opcional: **Reels de teste** (`trial_params` com `graduation_strategy: SS_PERFORMANCE`) mostram o vídeo primeiro só
  a quem não te segue; exige conta com mais de ~200 seguidores. Opcional: música pela Audio API (`GET /ig_audio`).
- Métricas do post: com `instagram_manage_insights`, `GET /<post_id>/insights`.

### 2.5 Agendar (IA)
A API do Instagram não agenda; quem agenda é o seu PC:
- **Windows:** Agendador de Tarefas, uma tarefa por horário (ou uma a cada hora que publica o que venceu numa fila
  `agenda.json`). **Mac/Linux:** `cron`.
- Espalhe os horários ao longo do dia; render e preparação pesada de madrugada, publicação leve durante o dia.
- O PC precisa estar ligado no horário. Para rodar com o PC desligado, o mesmo script vai para um servidor (VPS)
  depois.

### 2.6 Checklist de pronto
- [ ] `ligar-instagram.py` mostrou o seu @ e o `.env` tem os dois campos.
- [ ] Um Reel de teste publicado e conferido no app (e apagado, se quiser).
- [ ] `publicados.jsonl` registrou o post.
- [ ] Tarefa agendada rodou sozinha uma vez.
- [ ] Nenhum token apareceu no chat, em log ou em commit.

---

## Parte 3: Vários Instagrams com um login só (foto, carrossel, Reels e Stories)

> Peça à IA: *"leia `guias/meta-ads-e-postagem.md` e me guie na Parte 3"*. Serve para quem cuida de vários perfis
> (suas marcas, unidades, clientes) e quer postar em todos pelo PC, na hora ou por agenda.

### O que você vai ter no fim
Todos os seus Instagrams ligados com **um login do Facebook**. A IA publica foto, carrossel, Reels e Stories em
qualquer um deles, à mão ou por uma agenda única para todos os perfis, e registra cada post. Sem serviço pago de
agendamento.

| Parte | Situação |
|---|---|
| Ligar vários perfis com um login (token de Página por perfil) | usado em produção |
| Foto, carrossel e Reels | usados em produção |
| Stories de imagem (URL) e de vídeo (enviado do PC) | provado na API real com `--teste` (contêiner aceito e processado); a publicação é a mesma chamada da foto |
| Hospedagem da imagem no Supabase | opcional, ainda não usado em produção por nós: faça o `--teste` primeiro |

### 3.1 Pré-requisitos (você)
1. Cada Instagram precisa ser **profissional** (Empresa ou Criador de conteúdo) e **ligado a uma Página do Facebook**.
   Conferir: no app do Instagram, Editar perfil → Página. Sem Página: crie uma (2 min) e ligue em Configurações da
   Página → Contas vinculadas → Instagram.
2. O **seu** Facebook precisa administrar cada uma dessas Páginas. Perfil de outra pessoa (cliente, sócio): ela te dá
   acesso de administrador à Página, ou o Portfólio empresarial dela compartilha a Página com o seu. Se o acesso vem
   pelo Portfólio, atribua a Página a você: business.facebook.com → Configurações → Contas → Páginas → a Página →
   Atribuir pessoas → você, controle total.
3. O app da Parte 2: faça a **2.2** se ainda não fez (caso de uso do Instagram com login do Facebook e a URL de retorno
   `http://localhost:8765/retorno`). Um app serve para todos os perfis. Em modo desenvolvimento ele publica nos perfis
   cujas Páginas o seu Facebook administra, porque você é administrador do app.
4. Python 3.9+ e ffmpeg (a IA instala).

### 3.2 Ligar todos de uma vez (IA + você, 2 min)
1. A IA roda `py -I ferramentas/meta/ligar-instagram.py --todos` (Mac/Linux: `python3 -I`).
2. Abre o login do Facebook. **Clique em "Editar acesso" e marque todas as Páginas e todos os Instagrams.** Se clicar
   só em "Continuar", o Facebook repete a escolha antiga e os perfis novos não aparecem.
3. Na tela aparecem só os @ e os IDs. O `.env` recebe, por perfil, `META_IG_TOKEN_<PERFIL>` (token da Página, não
   expira) e `META_IG_ID_<PERFIL>`, mais a lista `META_IG_PERFIS`. Perfil faltando: a ferramenta diz quais viu e quais
   Páginas estão sem Instagram ligado; corrija o 3.1 e rode de novo.
4. Perfil novo depois: `py -I ferramentas/meta/ligar-instagram.py @perfil_novo` (ou `--todos` de novo).

O token de Página cai se você trocar a senha do Facebook, deixar de administrar a Página ou remover o app. Aí é só
ligar aquele perfil de novo.

### 3.3 Onde a imagem fica (só foto, carrossel e Stories de imagem)
A Meta busca a imagem num endereço **HTTPS público, em JPG**. Vídeo de Reels e de Stories sobe direto do PC.
- **A imagem já está numa URL https** (seu site, VPS, CDN): passe a URL em `--midia`.
- **A imagem está no PC:** use um bucket público grátis do Supabase. A ferramenta sobe a imagem, publica e apaga
  o arquivo do bucket logo depois. PNG e WEBP viram JPG sozinhos (com ffmpeg).
  1. supabase.com → New project (plano grátis).
  2. Storage → New bucket → nome `instagram`, **Public bucket ligado**.
  3. Project Settings → API Keys → copie a chave secreta (`service_role`, ou a secret key).
  4. A IA cria no fim do `.env` os campos `IG_SUPABASE_URL=` (o endereço do projeto, `https://<id>.supabase.co`),
     `IG_SUPABASE_KEY=` e `IG_SUPABASE_BUCKET=instagram`, e abre o arquivo para você colar os valores. A chave
     nunca vai para o chat.

### 3.4 Publicar (IA)
```
py -I ferramentas/meta/publicar-instagram.py perfis
py -I ferramentas/meta/publicar-instagram.py postar --perfil @perfil_a --tipo foto --midia post.jpg --legenda-arquivo legenda.txt
py -I ferramentas/meta/publicar-instagram.py postar --perfil @perfil_b --tipo carrossel --midia 1.jpg --midia 2.jpg --midia 3.jpg --legenda "texto"
py -I ferramentas/meta/publicar-instagram.py postar --perfil @perfil_a --tipo reels --midia video.mp4 --legenda "texto"
py -I ferramentas/meta/publicar-instagram.py postar --perfil @perfil_c --tipo stories --midia story.jpg
```
- `perfis` lista os perfis ligados e quanto cada um já usou do limite de publicações da Meta nas últimas 24 h.
- **`--teste`** cria tudo na Meta e **não publica** (o contêiner expira sozinho). A primeira vez de cada tipo em cada
  perfil sempre passa por ele.
- Formatos: foto e carrossel em 1080×1350 (4:5) ou 1080×1080, JPG; carrossel de 2 a 10 itens, todos na mesma
  proporção (pode misturar foto e vídeo); Reels e Stories em 1080×1920, vídeo H.264 + AAC; legenda até 2.200
  caracteres. Stories pela API não leva legenda, figurinha, link nem música.
- Cada post vai para `estado/instagram/publicados.jsonl` (data, perfil, tipo, link).

Regras que a IA segue:
1. **O @ do comando é conferido contra o pedido antes de publicar.** Post no perfil errado é o pior erro desta parte.
2. **Resultado ambíguo nunca se repete sozinho** (a ferramenta sai com código 3): pode ter saído. Confira no app
   antes de tentar de novo.
3. Espalhar os posts de um mesmo perfil ao longo do dia; nada de dezenas seguidas.
4. Texto e arte de cada perfil seguem a marca daquele perfil; a IA nunca copia a legenda de um perfil para outro sem
   você pedir.

### 3.5 Uma agenda para todos os perfis (IA)
Um arquivo `agenda.json` (fora do git, por exemplo em `estado/instagram/agenda.json`), com a hora local do PC:
```json
[
  {"quando": "2026-01-15T09:00", "perfil": "@perfil_a", "tipo": "foto", "midias": ["artes/a1.jpg"], "legenda": "texto"},
  {"quando": "2026-01-15T12:00", "perfil": "@perfil_b", "tipo": "carrossel", "midias": ["artes/b1.jpg", "artes/b2.jpg"], "legenda": "texto"},
  {"quando": "2026-01-15T18:00", "perfil": "@perfil_a", "tipo": "stories", "midias": ["artes/a-story.jpg"]}
]
```
- `py -I ferramentas/meta/publicar-instagram.py fila estado/instagram/agenda.json` publica tudo que já venceu e
  ainda não saiu (cada item sai uma vez só; `--teste` simula). Caminho de mídia relativo é relativo à pasta da agenda.
- **Windows:** uma tarefa no Agendador a cada 15 min. A IA cria com
  `schtasks /Create /SC MINUTE /MO 15 /TN "Instagram agenda" /TR "<caminho do py.exe> -I <pasta do Maestro>\ferramentas\meta\publicar-instagram.py fila <pasta do Maestro>\estado\instagram\agenda.json"`.
  **Mac/Linux:** `cron` com `*/15 * * * *`.
- O PC precisa estar ligado no horário. Para rodar com o PC desligado, a mesma ferramenta e a agenda vão para um
  servidor (VPS) depois.
- Falha não pode sumir calada: a IA confere o resumo da última rodada (publicados, erros, ambíguos) e te avisa.

### 3.6 Checklist de pronto
- [ ] `ligar-instagram.py --todos` mostrou todos os seus @.
- [ ] `publicar-instagram.py perfis` lista todos, com o limite.
- [ ] `--teste` passou em foto, carrossel, Reels e Stories em pelo menos um perfil.
- [ ] Um post real conferido no app (e apagado, se quiser).
- [ ] A agenda rodou sozinha uma vez e o `publicados.jsonl` registrou.
- [ ] Nenhum token nem chave apareceu no chat, em log ou em commit.
