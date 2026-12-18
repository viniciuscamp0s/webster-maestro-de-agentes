# Régua de qualidade: o que reprova uma entrega

> O que faz uma entrega voltar. Vale para qualquer ofício.

## Reprova na hora

**Número sem origem.** Nenhum número entra em proposta, relatório ou mensagem sem a fonte e o período.
Estimativa é dita como estimativa.

**Simulação de qualquer tipo.** Tela, relatório e painel mostram só atividade e número reais. O que está
em construção aparece como em construção.

**Entrega parcial apresentada como pronta.** Se metade foi feita, dizer qual metade. "Pronto" só quando
está pronto e verificado.

**Automação que escreve sozinha, sem o dono ter visto o texto.** Mensagem que o sistema monta sozinho e cujo texto ou
formato o dono ainda não aprovou se mostra a ele na conversa, nunca num grupo nem num canal compartilhado. O que ele já
aprovou (roteiro, texto, arte, vídeo) vai direto ao destino: o envio se confere sem mandar nada (modo de ensaio que só
valida destino, arquivo e horário), nunca como teste do agendamento ou da ferramenta nova. **Exceção que o dono pode
dar por escrito: ata de reunião com cliente.** A IA corrige erro de transcrição sozinha e envia sem revisão dele; só
fica retida, avisando-o, quando há dúvida de peso (valor, prazo, responsável, verba ou trecho que não dá para entender).

**O canal de alertas recebe só bug e erro de sistema ativo.** Nenhuma prova, ensaio, amostra, resumo de rotina ou aviso
que já chega por outro canal. Uma falha é um aviso, nunca três, e ensaio só registra ou mostra na tela. Canal que mistura
rotina e erro deixa de ser lido, e o erro real se perde no meio.

**Editado mas não publicado.** Mexer no arquivo não é entregar. O que vale é o que roda em produção:
arquivo corrigido com produção rodando código velho é o defeito mais caro que existe.

**Oficializado antes de aprovado.** Documento entregue, página publicada e deploy só recebem a versão
final aprovada.

**Emoji em arte ou site.** Criativo, post, carrossel, vídeo, landing page e tela de sistema não levam emoji
no texto: emoji é a marca de texto feito por IA sem cuidado. Destaque se faz com tipografia, cor, ícone
desenhado ou forma. Exemplo: uma arte de vaga com "Faça parte da equipe 🏆" reprova; sem o troféu, passa.

**Foto que contradiz o texto ou mostra risco.** Toda frase casa com o que a imagem mostra ("obra entregue" só em foto da
obra pronta), e pessoa em situação de risco só aparece com o equipamento de segurança; na dúvida, a foto fica de fora.

**Recorte malfeito.** Pessoa recortada sem falha na borda (cabelo inclusive), sem parte do corpo decepada e nunca com o
rosto pela metade; o fundo tem textura, e a informação de ação (endereço, contato, chamada) tem destaque.

## Reprova por acomodação

**Diagnóstico raso.** Apontar o sintoma sem ir na causa. Detector de problema não é solução.

**Herdar sem auditar.** Copiar estrutura antiga trazendo junto regra já aposentada.

**Resolver num lugar só.** Se a mesma regra vive em três arquivos, corrigir um é não ter corrigido.

## O padrão de "bom"

- **Minucioso no detalhe.** Cada elemento é decidido, não padrão.
- **Autossuficiente.** A entrega se explica sozinha, sem o leitor preencher lacuna.
- **Com o racional junto.** Nunca só o número ou só a conclusão: o porquê vem junto.
- **Impossível de ignorar.** Vale para proposta, apresentação e peça de comunicação: se dá para passar
  batido, falhou.
- **Verificado.** Teste rodado, tela conferida, versão publicada conferida, com a prova na mensagem. Tela de sistema se confere por
  comando (`node ferramentas/conferir-390.mjs <url>`) a 390 e 1440 px, claro e escuro, e só se diz pronta com zero achado.
