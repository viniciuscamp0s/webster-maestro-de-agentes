#!/usr/bin/env node
// GANCHO RETOMADA CARA (UserPromptSubmit do Claude Code): protege a cota antes de acordar uma sessão grande parada.
//
// POR QUÊ. Depois de 1 h sem resposta, o cache do Claude venceu e a próxima mensagem reescreve o contexto inteiro
// na cota da assinatura. Sessão de 200 mil tokens ou mais, parada há mais de 1 h, custa muito mais para acordar do
// que uma sessão nova que recebe um resumo. Sem IA e sem custo: o resumo é montado pelo próprio gancho.
//
// O QUE FAZ, quando a sessão está parada há mais de 1 h, com 200 mil tokens ou mais de contexto e sem ter sido
// compactada depois da última resposta:
//   - segura a mensagem e grava o resumo de passagem em <pastaEstado>/retomadas/<sessão>.md (os últimos pedidos, a
//     mensagem segurada e a última resposta);
//   - NUM CHAT DO ORCA: dispara, destacado, ferramentas/trocar-sessao-orca.mjs. Ele abre um chat novo na mesma
//     pasta e no mesmo modelo, com o resumo e a mensagem, e fecha o antigo. Quem manda a mensagem não faz nada;
//   - FORA DO ORCA (terminal, VS Code): mostra o aviso com duas saídas. 1) enviar qualquer texto nos 15 min
//     seguintes, e a mensagem segurada volta junto, sem digitar de novo, nesta sessão mesmo; 2) abrir sessão nova
//     na pasta e colar a linha que manda ler o resumo.
//   - Mensagem do vigia ("Maestro (vigia)...") passa: ele já decidiu retomar.
// FALHA ABERTA: qualquer erro deixa a mensagem seguir, e se a troca no Orca não puder ser disparada o aviso
// de duas saídas aparece no lugar.
//
// Registro: ver .claude/settings.json (hook UserPromptSubmit). Teste: node --test ferramentas/testes/retomada-cara.test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { RAIZ, carregarConfig } from '../config.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
export const PARADA_MIN_MS = 60 * 60_000;
export const CONTEXTO_MIN = 200_000;
export const JANELA_MS = 15 * 60_000;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

// <pastaEstado>/retomadas (a pasta de estado vem do maestro.config.json; sem ele, estado/ na raiz do repositório).
// MAESTRO_RETOMADAS troca a pasta inteira (usado pelos testes).
export function pastaPadrao() {
  if (process.env.MAESTRO_RETOMADAS) return path.resolve(process.env.MAESTRO_RETOMADAS);
  let estado = path.join(RAIZ, 'estado');
  try { estado = carregarConfig()?.pastaEstado ?? estado; } catch { /* configuração ilegível: usa o padrão */ }
  return path.join(estado, 'retomadas');
}

function lerFim(arq, bytes = 768 * 1024) {
  const fd = fs.openSync(arq, 'r');
  try {
    const tam = fs.fstatSync(fd).size;
    const ini = Math.max(0, tam - bytes);
    const buf = Buffer.alloc(tam - ini);
    fs.readSync(fd, buf, 0, buf.length, ini);
    return buf.toString('utf8');
  } finally { fs.closeSync(fd); }
}

// A última resposta do modelo (hora e contexto) e, para o resumo, os últimos pedidos e o último texto do modelo.
export function situacaoDaTranscricao(texto) {
  const linhas = String(texto).split('\n');
  let ultima = null; let compactadaDepois = false; const pedidos = []; let ultimoTexto = ''; let modelo = '';
  for (const l of linhas) {
    if (l.length < 2) continue;
    let j; try { j = JSON.parse(l); } catch { continue; }
    if (j.type === 'assistant' && j.message?.usage) {
      const u = j.message.usage;
      ultima = { ms: Date.parse(j.timestamp ?? ''), contexto: (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0) };
      compactadaDepois = false;
      if (/^claude-/.test(j.message.model ?? '')) modelo = j.message.model;
      const t = (Array.isArray(j.message.content) ? j.message.content : []).filter((b) => b?.type === 'text').map((b) => b.text).join('\n').trim();
      if (t) ultimoTexto = t;
    } else if (j.type === 'user') {
      if (j.isCompactSummary) compactadaDepois = true;
      const c = j.message?.content;
      const t = typeof c === 'string' ? c : Array.isArray(c) ? c.filter((b) => b?.type === 'text').map((b) => b.text).join(' ') : '';
      if (t && !j.isMeta && !/^<(task-notification|command-|local-command)/.test(t.trim())) pedidos.push(t.trim());
    }
  }
  return { ultima, compactadaDepois, pedidos: pedidos.slice(-8), ultimoTexto, modelo };
}

export function resumoDePassagem({ sessionId, cwd, transcricao, situacao, promptSegurado = '' }) {
  const corta = (s, n) => (s.length > n ? `${s.slice(0, n)}…` : s);
  return [
    `# Passagem sem IA da sessão ${sessionId}`,
    '',
    `Pasta: ${cwd ?? '?'}. Transcrição antiga (ler só por trecho, com busca, nunca inteira): ${transcricao}`,
    '',
    '## Últimos pedidos (do mais antigo ao mais novo)',
    ...situacao.pedidos.map((p) => `- ${corta(p.replace(/\s+/g, ' '), 600)}`),
    ...(promptSegurado.trim() ? [`- (agora, segurada pelo aviso) ${corta(promptSegurado.replace(/\s+/g, ' '), 600)}`] : []),
    '',
    '## Última resposta da sessão',
    corta(situacao.ultimoTexto, 4000),
    '',
    '## Como seguir',
    'Confira o estado real (git status, arquivos, processos) antes de repetir qualquer passo. Se a demanda tem fila do vigia, o arquivo de estado dela (estado/<fila>/<etapa>.json) vale mais que este resumo.',
  ].join('\n');
}

// Dispara a troca destacada: o gancho termina já, a troca segue sozinha (log em <pastaEstado>/retomadas/trocas.log).
export function trocarNoOrca(args) {
  const filho = spawn(process.execPath, [path.resolve(AQUI, '..', 'trocar-sessao-orca.mjs'), ...args], { detached: true, stdio: 'ignore', windowsHide: true });
  filho.on('error', () => {}); // falha ao subir o processo não derruba o gancho
  filho.unref();
}

export function decidir(entrada, { agora = Date.now(), pasta = pastaPadrao(), env = process.env, trocar = trocarNoOrca } = {}) {
  const sid = String(entrada?.session_id ?? '');
  if (!UUID.test(sid) || !entrada?.transcript_path) return null;
  const marca = path.join(pasta, `${sid}.json`);
  // segunda mensagem dentro da janela: segue aqui e devolve a mensagem segurada
  if (fs.existsSync(marca)) {
    let m = null; try { m = JSON.parse(fs.readFileSync(marca, 'utf8')); } catch { /* marca ilegível: apaga e segue */ }
    try { fs.unlinkSync(marca); } catch { /* já apagada */ }
    if (m && agora - m.em < JANELA_MS && m.prompt) {
      return { hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: `Mensagem que o dono mandou antes do aviso de retomada cara (vale como parte desta): ${m.prompt}` } };
    }
  }
  const prompt = String(entrada.prompt ?? '');
  if (/^Maestro \(vigia\)/.test(prompt.trim())) return null;
  const situacao = situacaoDaTranscricao(lerFim(entrada.transcript_path));
  const u = situacao.ultima;
  if (!u || !Number.isFinite(u.ms) || situacao.compactadaDepois) return null;
  const parada = agora - u.ms;
  if (parada < PARADA_MIN_MS || u.contexto < CONTEXTO_MIN) return null;
  fs.mkdirSync(pasta, { recursive: true });
  const arqPassagem = path.join(pasta, `${sid}.md`);
  fs.writeFileSync(arqPassagem, resumoDePassagem({ sessionId: sid, cwd: entrada.cwd, transcricao: entrada.transcript_path, situacao, promptSegurado: prompt }));
  const mil = Math.round(u.contexto / 1000);
  const chatOrca = env.ORCA_STRUCTURED_SESSION === '1' && UUID.test(String(env.ORCA_AGENT_SESSION_ID ?? '')) && entrada.cwd;
  if (chatOrca) {
    const args = ['--antiga', env.ORCA_AGENT_SESSION_ID, '--pasta', entrada.cwd, '--passagem', arqPassagem];
    if (situacao.modelo) args.push('--modelo', situacao.modelo);
    try {
      trocar(args);
      return {
        decision: 'block',
        reason: `Esta sessão ficou parada mais de 1 h com cerca de ${mil} mil tokens de contexto; responder aqui reescreveria tudo na cota. `
          + 'Estou abrindo uma sessão nova, com o mesmo nome, nesta mesma pasta, com o resumo e a sua mensagem: ela já vai responder e esta aba fecha sozinha. '
          + `Se a nova não aparecer em 1 minuto, esta aba continua aberta e o resumo está em ${arqPassagem.replaceAll('\\', '/')}.`,
      };
    } catch { /* não deu para disparar a troca: cai no aviso de duas saídas, logo abaixo */ }
  }
  fs.writeFileSync(marca, JSON.stringify({ em: agora, prompt }));
  const horas = (parada / 3_600_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  const caminho = arqPassagem.replaceAll('\\', '/');
  return {
    decision: 'block',
    reason: `Sessão parada há ${horas} h com cerca de ${mil} mil tokens de contexto. O cache venceu: responder aqui reescreve esses ${mil} mil tokens na cota da assinatura. `
      + `1) Para seguir aqui mesmo, envie qualquer texto (ex.: siga) nos próximos 15 min: sua mensagem volta junto, sem digitar de novo. `
      + `2) Para economizar, abra uma sessão nova nesta pasta e cole: Leia ${caminho} e siga a demanda de onde parou. O resumo já está pronto, sem IA.`,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let texto = '';
  process.stdin.on('data', (d) => { texto += d; });
  process.stdin.on('end', () => {
    try {
      const r = decidir(JSON.parse(texto || '{}'));
      if (r) process.stdout.write(JSON.stringify(r));
    } catch { /* falha aberta: a mensagem segue */ }
  });
}
