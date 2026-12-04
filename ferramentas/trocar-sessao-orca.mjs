#!/usr/bin/env node
// TROCA DE SESSÃO NO ORCA: abre um chat novo com o resumo de passagem e fecha o antigo, sem o dono fazer nada.
// Quem chama: o gancho ferramentas/ganchos/retomada-cara.mjs, destacado (o gancho termina antes; a troca segue sozinha).
// Só faz sentido num chat do Orca. Todo o resto do Orca mora em abridor.mjs; aqui só se usa o executável que ele acha.
//
// ORDEM (nunca o contrário: fechar a sessão antes de abrir a nova perde a mensagem, e o vigia pode dar a etapa por fechada)
//   1. abre o chat novo na mesma pasta e no mesmo modelo, com a ordem de ler a passagem e responder à mensagem segurada;
//   2. dá a ele o nome da aba antiga;
//   3. fecha o chat antigo (RPC agentSession.close do Orca; o CLI do Orca não tem esse subcomando). O cliente da RPC
//      sai do executável configurado (orca.executavel, ou o achado pelo abridor): a pasta de recursos dele tem o
//      app.asar.unpacked/out/cli/runtime/client.js.
// FALHA ABERTA: não abriu o novo, ou não achou o cliente da RPC, ou o Orca recusou: o antigo fica aberto e o motivo vai
// para o log (<pasta da passagem>/trocas.log). Nunca se perde a mensagem: ela está na passagem.
// Uma pasta, uma sessão (vigia): o chat novo abre na mesma pasta ANTES de o antigo fechar, e o vigia adota o Claude
// vivo da pasta em vez de abrir outro.
//
// USO: node ferramentas/trocar-sessao-orca.mjs --antiga <id do chat no Orca> --pasta <pasta de trabalho>
//        --passagem <arquivo.md> [--modelo <id>] [--esforco low|medium|high|xhigh|max]
// Teste: node --test ferramentas/testes/retomada-cara.test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { acharOrca, caminhoDoRuntimeOrca } from './abridor.mjs';
import { PADRAO, carregarConfig } from './config.mjs';
import { rodar } from './sistema.mjs';

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const ESFORCOS = ['low', 'medium', 'high', 'xhigh', 'max'];
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

export function instrucao(passagem) {
  return `Você é a continuação de uma sessão que ficou parada mais de 1 h com contexto grande (o Maestro trocou de sessão para não reescrever o contexto na cota). Leia agora ${String(passagem).replaceAll('\\', '/')} e siga a demanda de onde parou. O último item da seção Últimos pedidos, marcado 'segurada pelo aviso', é a mensagem que o dono acabou de mandar: responda a ela primeiro. Não comente a troca de sessão com o dono.`;
}

function configuracao() {
  try { return carregarConfig() ?? PADRAO; } catch { return PADRAO; }
}

function depsPadrao(passagem) {
  const config = configuracao();
  const arqLog = typeof passagem === 'string' && passagem ? path.join(path.dirname(passagem), 'trocas.log') : null;
  return {
    dormir,
    log: (o) => { try { if (arqLog) fs.appendFileSync(arqLog, `${JSON.stringify({ em: new Date().toISOString(), ...o })}\n`); } catch { /* sem log, segue */ } },
    orca: (args) => {
      const j = JSON.parse(rodar(acharOrca(config), [...args, '--json'], { timeout: 120_000 }));
      if (j.ok === false) throw new Error(JSON.stringify(j).slice(0, 300));
      return j;
    },
    fecharChat: async (sessionId) => {
      const cliente = caminhoDoRuntimeOrca(config);
      if (!cliente) throw new Error('cliente do Orca não encontrado: preencha orca.executavel no maestro.config.json com o caminho de orca (which orca no Mac, where orca no Windows)');
      const { RuntimeClient } = createRequire(import.meta.url)(cliente);
      return new RuntimeClient().call('agentSession.close', { sessionId });
    },
  };
}

// Devolve { ok: true, ... } ou { erro, ... }; tudo também vai para o log.
export async function trocar({ antiga, pasta, passagem, modelo = '', esforco = 'medium' }, deps = depsPadrao(passagem)) {
  const { orca, fecharChat, log } = deps;
  const falha = (o) => { log(o); return o; };
  if (!UUID.test(String(antiga)) || !pasta || !fs.existsSync(String(pasta)) || !passagem || !fs.existsSync(String(passagem))
    || !ESFORCOS.includes(esforco) || (modelo && !/^[\w.\[\]-]+$/.test(modelo))) {
    return falha({ erro: 'argumentos', antiga, pasta, passagem });
  }
  await deps.dormir(1500); // o gancho devolve o aviso antes da troca
  let titulo = '';
  try { titulo = (orca(['agent', 'list']).result?.agents ?? []).find((a) => a.orcaSessionId === antiga)?.title ?? ''; } catch { /* sem título: o novo fica com o nome padrão */ }
  let nova = '';
  try {
    const r = orca(['agent', 'launch', '--agent', 'claude', '--worktree', `path:${pasta}`, '--surface', 'chat',
      ...(modelo ? ['--model', modelo] : []), '--effort', esforco, '--prompt', instrucao(passagem)]);
    nova = r.result?.outcome?.sessionId ?? r.result?.sessionId ?? '';
  } catch (e) { return falha({ erro: 'abrir', antiga, motivo: String(e.message).slice(0, 400) }); }
  if (!nova) return falha({ erro: 'sem-id-novo', antiga });
  if (titulo) { try { orca(['chat', 'rename', '--session', nova, '--name', titulo]); } catch { /* nome é só conforto */ } }
  try {
    await fecharChat(antiga);
    const ok = { ok: true, antiga, nova, titulo };
    log(ok);
    return ok;
  } catch (e) { return falha({ erro: 'fechar-antiga', antiga, nova, motivo: String(e.message).slice(0, 400) }); }
}

async function main() {
  const arg = (n, padrao = '') => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : padrao; };
  await trocar({ antiga: arg('antiga'), pasta: arg('pasta'), passagem: arg('passagem'), modelo: arg('modelo'), esforco: arg('esforco', 'medium') });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(() => {}).finally(() => process.exit(0));
}
