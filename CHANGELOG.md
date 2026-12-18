# Changelog

## 2026-12-18

- `MAESTRO/como-falar-comigo.md`: uma conversa, um assunto; a mensagem final de uma entrega nunca cobra pendência de outro assunto.
- `MAESTRO/maestro.md`: pergunta de etapa parada chega ao dono no canal geral ou numa conversa do mesmo assunto, nunca numa aberta para outra entrega.
- `MAESTRO/regua-de-qualidade.md`: texto automático ainda não aprovado se mostra ao dono na conversa, nunca num grupo; ata de reunião com cliente pode sair sem revisão (exceção por escrito); o canal de alertas recebe só bug e erro.

## 2026-12-16

- `MAESTRO/regua-de-qualidade.md`: canal de teste só para mensagem que o sistema escreve sozinho e o dono ainda não
  aprovou; o que já foi aprovado vai direto ao cliente, com o envio conferido em ensaio, sem mandar nada.

## 2026-12-14

- `ferramentas/vigia.mjs`: o vigia não adota, não cutuca e não retoma a sessão de outra etapa (pela pasta ou pelo id),
  não retoma conversa que já está viva e lê o estado das dependências onde cada etapa o grava.
- `MAESTRO/como-penso.md`: coleção divulgada em vídeo tem a lista na legenda; gravação própria combina com o texto e
  só se repete quando falta material novo.

## 2026-12-13

- `MAESTRO/como-penso.md`: aprendizado feito à mão entra também na automação que faz o mesmo; conteúdo que divulga
  produto diz o que é, mostra e usa dado real; e-mail institucional sai da conta da empresa; trabalho sob medida de um
  cliente não vai para a versão compartilhada; faltando mais de um dia para a cota renovar, teto de 85%.
- `MAESTRO/maestro.md`: aprovação abre onde o dono está; quantas sessões pesadas abrem juntas segue a memória medida e
  o horário (o comando pesado segue um por vez); o Maestro cuida das demandas que venceram a hora e não abriram.
- `MAESTRO/regua-de-qualidade.md` e `formato-das-entregas.md`: foto casa com o texto, recorte de pessoa sem falha,
  vídeo de cliente sai com capa.
- Vigia: nota `ociosidade-sem-abrir`; ordem por prioridade, depois o que está em curso, depois o mais leve; estado
  gravado com `status` é lido como `estado`.
- Conferência de tela: avisa campo com fonte abaixo de 16 px no celular, recurso que não carregou e erro de JavaScript
  (ideia das checagens do [unprompted](https://github.com/mocasus/unprompted), licença MIT, reescrita aqui).

## 2026-12-12

- `MAESTRO/como-penso.md`: cota semanal gasta em ritmo proporcional aos dias (teto de N+1 sobre 7, prioridade passa na
  frente); palavras-atalho do dono ("fila" = ociosidade, "em confiança" = avançar sem a análise dele, com os limites);
  mudança num canal obriga a ajustar e conferir a cadeia inteira ligada a ele.
- `ferramentas/testes/trava.test.mjs`: prazos maiores nos testes da trava, que falhavam em computador lento ou carregado.
