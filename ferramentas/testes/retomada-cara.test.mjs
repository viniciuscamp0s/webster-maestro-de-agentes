// Teste do gancho de retomada cara (ferramentas/ganchos/retomada-cara.mjs) e da troca de sessão no Orca
// (ferramentas/trocar-sessao-orca.mjs). O gancho roda também como processo (stdin JSON), como no Claude Code.
// Rodar: node --test ferramentas/testes/retomada-cara.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { caminhoDoRuntimeOrca } from '../abridor.mjs';
import { decidir, resumoDePassagem } from '../ganchos/retomada-cara.mjs';
import { instrucao, trocar } from '../trocar-sessao-orca.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SID = '1111aaaa-2222-3333-4444-bbbb77778888';
const ORCA_ID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';

function pastaTemp() { return fs.mkdtempSync(path.join(os.tmpdir(), 'retomada-')); }

function transcricao(dir, { minutosAtras, contexto, compactada = false, modelo = 'claude-opus-5-5' }) {
  const ts = new Date(Date.now() - minutosAtras * 60_000).toISOString();
  const linhas = [
    { type: 'user', message: { content: 'faça o relatório da semana' }, timestamp: ts },
    { type: 'assistant', timestamp: ts, message: { model: modelo, content: [{ type: 'text', text: 'Relatório pronto em x.html.' }], usage: { input_tokens: 10, cache_read_input_tokens: contexto - 1010, cache_creation_input_tokens: 1000 } } },
  ];
  if (compactada) linhas.push({ type: 'user', isCompactSummary: true, message: { content: 'resumo' }, timestamp: ts });
  const arq = path.join(dir, 'sessao.jsonl');
  fs.writeFileSync(arq, `${linhas.map((l) => JSON.stringify(l)).join('\n')}\n`);
  return arq;
}

test('fora do Orca: segura a mensagem uma vez, mostra as duas saídas e devolve a mensagem na seguinte', () => {
  const dir = pastaTemp();
  const pasta = path.join(dir, 'retomadas');
  const t = transcricao(dir, { minutosAtras: 90, contexto: 300_000 });
  const chamadas = [];
  const bloqueio = decidir({ session_id: SID, transcript_path: t, prompt: 'e agora o mês', cwd: dir }, { pasta, env: {}, trocar: (a) => chamadas.push(a) });
  assert.equal(bloqueio.decision, 'block');
  assert.match(bloqueio.reason, /parada há 1,5 h/);
  assert.match(bloqueio.reason, /300 mil tokens/);
  assert.match(bloqueio.reason, /envie qualquer texto/);
  assert.match(bloqueio.reason, /abra uma sessão nova/);
  assert.equal(chamadas.length, 0, 'fora do Orca nada é aberto nem fechado');
  const passagem = fs.readFileSync(path.join(pasta, `${SID}.md`), 'utf8');
  assert.match(passagem, /segurada pelo aviso\) e agora o mês/);
  assert.match(passagem, /faça o relatório da semana/);
  assert.match(passagem, /Relatório pronto em x\.html/);
  assert.ok(fs.existsSync(path.join(pasta, `${SID}.json`)), 'a mensagem segurada fica marcada por 15 min');
  const segue = decidir({ session_id: SID, transcript_path: t, prompt: 'siga' }, { pasta, env: {} });
  assert.match(segue.hookSpecificOutput.additionalContext, /e agora o mês/);
  assert.equal(fs.existsSync(path.join(pasta, `${SID}.json`)), false);
});

test('fora do Orca, com a marca já vencida (mais de 15 min), a mensagem segurada não volta', () => {
  const dir = pastaTemp();
  const pasta = path.join(dir, 'retomadas');
  const t = transcricao(dir, { minutosAtras: 90, contexto: 300_000 });
  decidir({ session_id: SID, transcript_path: t, prompt: 'antiga', cwd: dir }, { pasta, env: {}, agora: Date.now() - 20 * 60_000 });
  const r = decidir({ session_id: SID, transcript_path: t, prompt: 'nova', cwd: dir }, { pasta, env: {} });
  assert.equal(r.decision, 'block'); // a sessão continua parada e grande: avisa de novo, não devolve a antiga
  assert.doesNotMatch(JSON.stringify(r), /antiga/);
});

test('num chat do Orca: dispara a troca (nova com a passagem, antiga fechada), sem marca de 15 min', () => {
  const dir = pastaTemp();
  const pasta = path.join(dir, 'retomadas');
  const chamadas = [];
  const env = { ORCA_STRUCTURED_SESSION: '1', ORCA_AGENT_SESSION_ID: ORCA_ID };
  const r = decidir({ session_id: SID, transcript_path: transcricao(dir, { minutosAtras: 90, contexto: 300_000 }), prompt: 'e o mês?', cwd: dir }, { pasta, env, trocar: (a) => chamadas.push(a) });
  assert.equal(r.decision, 'block');
  assert.match(r.reason, /abrindo uma sessão nova/);
  assert.equal(chamadas.length, 1);
  assert.deepEqual(chamadas[0].slice(0, 4), ['--antiga', ORCA_ID, '--pasta', dir]);
  assert.equal(chamadas[0][4], '--passagem');
  assert.equal(chamadas[0][5], path.join(pasta, `${SID}.md`));
  assert.deepEqual(chamadas[0].slice(6), ['--modelo', 'claude-opus-5-5']);
  assert.match(fs.readFileSync(path.join(pasta, `${SID}.md`), 'utf8'), /segurada pelo aviso\) e o mês\?/);
  assert.equal(fs.existsSync(path.join(pasta, `${SID}.json`)), false);
});

test('chat do Orca sem modelo na transcrição: a troca não leva --modelo (o Orca usa o padrão)', () => {
  const dir = pastaTemp();
  const chamadas = [];
  const env = { ORCA_STRUCTURED_SESSION: '1', ORCA_AGENT_SESSION_ID: ORCA_ID };
  const t = transcricao(dir, { minutosAtras: 90, contexto: 300_000, modelo: '<synthetic>' });
  decidir({ session_id: SID, transcript_path: t, prompt: 'x', cwd: dir }, { pasta: path.join(dir, 'r'), env, trocar: (a) => chamadas.push(a) });
  assert.equal(chamadas.length, 1);
  assert.equal(chamadas[0].includes('--modelo'), false);
});

test('Orca sem como disparar a troca: cai no aviso de duas saídas, a mensagem não se perde', () => {
  const dir = pastaTemp();
  const pasta = path.join(dir, 'retomadas');
  const env = { ORCA_STRUCTURED_SESSION: '1', ORCA_AGENT_SESSION_ID: ORCA_ID };
  const r = decidir({ session_id: SID, transcript_path: transcricao(dir, { minutosAtras: 90, contexto: 300_000 }), prompt: 'oi', cwd: dir }, { pasta, env, trocar: () => { throw new Error('sem node'); } });
  assert.match(r.reason, /envie qualquer texto/);
  assert.ok(fs.existsSync(path.join(pasta, `${SID}.json`)));
});

test('variáveis do Orca incompletas (sem chat estruturado ou sem id válido) valem como fora do Orca', () => {
  for (const env of [{ ORCA_STRUCTURED_SESSION: '0', ORCA_AGENT_SESSION_ID: ORCA_ID }, { ORCA_STRUCTURED_SESSION: '1', ORCA_AGENT_SESSION_ID: 'nao-e-uuid' }, { ORCA_STRUCTURED_SESSION: '1' }]) {
    const dir = pastaTemp();
    const chamadas = [];
    const r = decidir({ session_id: SID, transcript_path: transcricao(dir, { minutosAtras: 90, contexto: 300_000 }), prompt: 'x', cwd: dir }, { pasta: path.join(dir, 'r'), env, trocar: (a) => chamadas.push(a) });
    assert.match(r.reason, /envie qualquer texto/);
    assert.equal(chamadas.length, 0);
  }
});

test('passa: cache quente, contexto menor que 200 mil, sessão compactada, mensagem do vigia e entrada inválida', () => {
  const dir = pastaTemp();
  const pasta = path.join(dir, 'retomadas');
  const env = { ORCA_STRUCTURED_SESSION: '1', ORCA_AGENT_SESSION_ID: ORCA_ID };
  const chamadas = [];
  const d = (t, prompt = 'x', e = env) => decidir({ session_id: SID, transcript_path: t, prompt, cwd: dir }, { pasta, env: e, trocar: (a) => chamadas.push(a) });
  assert.equal(d(transcricao(dir, { minutosAtras: 30, contexto: 400_000 })), null);
  assert.equal(d(transcricao(dir, { minutosAtras: 300, contexto: 150_000 })), null);
  assert.equal(d(transcricao(dir, { minutosAtras: 300, contexto: 400_000, compactada: true })), null);
  assert.equal(d(transcricao(dir, { minutosAtras: 300, contexto: 400_000 }), 'Maestro (vigia), em nome do dono: retome'), null);
  assert.equal(decidir({ session_id: 'x', transcript_path: 'y', prompt: 'x' }, { pasta, env }), null);
  assert.equal(decidir({}, { pasta, env }), null);
  assert.equal(chamadas.length, 0);
  assert.equal(fs.existsSync(pasta), false, 'nada foi gravado');
});

test('como processo: stdin JSON, aviso na saída; entrada ruim passa calado (falha aberta)', () => {
  const dir = pastaTemp();
  const t = transcricao(dir, { minutosAtras: 90, contexto: 300_000 });
  const rodar = (entrada, texto) => spawnSync(process.execPath, [path.join(RAIZ, 'ferramentas', 'ganchos', 'retomada-cara.mjs')], {
    input: texto ?? JSON.stringify(entrada), encoding: 'utf8', env: { ...process.env, ORCA_STRUCTURED_SESSION: '', MAESTRO_RETOMADAS: path.join(dir, 'retomadas') },
  });
  const ok = rodar({ session_id: SID, transcript_path: t, prompt: 'oi', cwd: dir });
  assert.equal(ok.status, 0);
  assert.equal(JSON.parse(ok.stdout).decision, 'block');
  assert.ok(fs.existsSync(path.join(dir, 'retomadas', `${SID}.md`)));
  const ruim = rodar(null, 'isto não é json');
  assert.equal(ruim.status, 0);
  assert.equal(ruim.stdout, '');
});

test('a passagem leva os últimos pedidos, a mensagem segurada e a última resposta, sem dado da máquina', () => {
  const md = resumoDePassagem({ sessionId: 's', cwd: 'pasta', transcricao: 't.jsonl', situacao: { pedidos: ['antes'], ultimoTexto: 'fim' }, promptSegurado: 'novamente tudo parado?' });
  assert.match(md, /Últimos pedidos/);
  assert.match(md, /- antes/);
  assert.match(md, /segurada pelo aviso\) novamente tudo parado\?/);
  assert.match(md, /Última resposta da sessão\nfim/);
});

// ---------- troca de sessão no Orca ----------
function depsFalsas({ falhaAoAbrir = false, semIdNovo = false, falhaAoFechar = false, titulo = 'Projeto · assunto' } = {}) {
  const f = { chamadas: [], fechadas: [], logs: [] };
  f.deps = {
    dormir: async () => {},
    log: (o) => f.logs.push(o),
    orca: (args) => {
      f.chamadas.push(args);
      if (args[0] === 'agent' && args[1] === 'list') return { result: { agents: [{ orcaSessionId: ORCA_ID, title: titulo }] } };
      if (args[0] === 'agent' && args[1] === 'launch') {
        if (falhaAoAbrir) throw new Error('orca fora do ar');
        return { result: semIdNovo ? {} : { outcome: { sessionId: 'novo-chat' } } };
      }
      return {};
    },
    fecharChat: async (id) => { if (falhaAoFechar) throw new Error('cliente não encontrado'); f.fechadas.push(id); },
  };
  return f;
}

function passagemTemp() {
  const dir = pastaTemp();
  const arq = path.join(dir, 'p.md');
  fs.writeFileSync(arq, '# passagem');
  return { dir, arq };
}

test('troca: abre o chat novo na mesma pasta e modelo, dá o nome da aba antiga a ele e só então fecha o antigo', async () => {
  const f = depsFalsas();
  const { dir, arq } = passagemTemp();
  const r = await trocar({ antiga: ORCA_ID, pasta: dir, passagem: arq, modelo: 'claude-opus-5-5' }, f.deps);
  assert.equal(r.ok, true);
  assert.equal(r.nova, 'novo-chat');
  const abrir = f.chamadas.find((a) => a[1] === 'launch');
  assert.ok(abrir.join(' ').includes(`path:${dir}`));
  assert.equal(abrir[abrir.indexOf('--model') + 1], 'claude-opus-5-5');
  assert.equal(abrir[abrir.indexOf('--surface') + 1], 'chat');
  assert.match(abrir[abrir.indexOf('--prompt') + 1], /segurada pelo aviso/);
  assert.deepEqual(f.chamadas.find((a) => a[0] === 'chat'), ['chat', 'rename', '--session', 'novo-chat', '--name', 'Projeto · assunto']);
  assert.deepEqual(f.fechadas, [ORCA_ID]);
  assert.ok(f.chamadas.findIndex((a) => a[1] === 'launch') < f.chamadas.findIndex((a) => a[0] === 'chat'));
});

test('troca sem modelo: não passa --model e o Orca usa o padrão', async () => {
  const f = depsFalsas();
  const { dir, arq } = passagemTemp();
  await trocar({ antiga: ORCA_ID, pasta: dir, passagem: arq }, f.deps);
  assert.equal(f.chamadas.find((a) => a[1] === 'launch').includes('--model'), false);
});

test('troca com falha aberta: sem conseguir abrir o novo, o antigo fica aberto e o motivo vai para o log', async () => {
  for (const opcoes of [{ falhaAoAbrir: true }, { semIdNovo: true }]) {
    const f = depsFalsas(opcoes);
    const { dir, arq } = passagemTemp();
    const r = await trocar({ antiga: ORCA_ID, pasta: dir, passagem: arq }, f.deps);
    assert.ok(r.erro);
    assert.deepEqual(f.fechadas, []);
    assert.equal(f.logs.length, 1);
  }
});

test('troca com falha aberta: sem achar o cliente do Orca, o novo abre, o antigo só fica aberto e o log diz por quê', async () => {
  const f = depsFalsas({ falhaAoFechar: true });
  const { dir, arq } = passagemTemp();
  const r = await trocar({ antiga: ORCA_ID, pasta: dir, passagem: arq }, f.deps);
  assert.equal(r.erro, 'fechar-antiga');
  assert.equal(r.nova, 'novo-chat');
  assert.match(f.logs.at(-1).motivo, /cliente não encontrado/);
});

test('troca recusa argumento inválido sem chamar o Orca', async () => {
  const { dir, arq } = passagemTemp();
  for (const a of [{ antiga: 'x' }, { pasta: path.join(dir, 'nao-existe') }, { passagem: path.join(dir, 'nao-existe.md') }, { esforco: 'enorme' }, { modelo: 'opus; rm -rf' }]) {
    const f = depsFalsas();
    const r = await trocar({ antiga: ORCA_ID, pasta: dir, passagem: arq, ...a }, f.deps);
    assert.equal(r.erro, 'argumentos');
    assert.equal(f.chamadas.length, 0);
  }
});

test('a instrução manda ler a passagem e responder primeiro à mensagem segurada, sem aspas duplas', () => {
  const t = instrucao('C:\\x\\p.md');
  assert.match(t, /C:\/x\/p\.md/);
  assert.match(t, /segurada pelo aviso/);
  assert.equal(t.includes('"'), false);
});

// ---------- onde está o cliente do Orca ----------
test('o cliente do Orca sai do executável configurado, no Windows e no Mac', () => {
  const dir = pastaTemp();
  const montar = (...partes) => {
    const exe = path.join(dir, ...partes, 'bin', partes.at(-1) === 'resources' ? 'orca.exe' : 'orca');
    const cliente = path.join(dir, ...partes, 'app.asar.unpacked', 'out', 'cli', 'runtime', 'client.js');
    fs.mkdirSync(path.dirname(exe), { recursive: true });
    fs.mkdirSync(path.dirname(cliente), { recursive: true });
    fs.writeFileSync(exe, '');
    fs.writeFileSync(cliente, '');
    return { exe, cliente };
  };
  const win = montar('orca', 'resources');
  const mac = montar('Orca.app', 'Contents', 'Resources');
  assert.equal(caminhoDoRuntimeOrca({ orca: { executavel: win.exe } }), win.cliente);
  assert.equal(caminhoDoRuntimeOrca({ orca: { executavel: mac.exe } }), mac.cliente);
});

test('sem o cliente do Orca ao lado do executável, devolve null (falha aberta)', () => {
  const dir = pastaTemp();
  const exe = path.join(dir, 'resources', 'bin', 'orca.exe');
  fs.mkdirSync(path.dirname(exe), { recursive: true });
  fs.writeFileSync(exe, '');
  assert.equal(caminhoDoRuntimeOrca({ orca: { executavel: exe } }), null);
});
