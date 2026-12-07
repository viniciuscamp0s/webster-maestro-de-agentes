// Onde fica, no Orca, a aba de uma sessão aberta pelo Maestro: NUNCA na main de um projeto. A main é das sessões que o
// dono abre (e das que o Maestro troca por economia de cota, trocar-sessao-orca.mjs, que reabre na mesma pasta de
// propósito). Regra em MAESTRO/maestro.md ("A main é do dono").
//
// pastaDaAba({ pasta, nome, semCriar }) devolve { pasta, seletor, criada }:
//   - pasta numa worktree que não é a principal: a aba vai para ela (worktree criada fora do Orca passa a aparecer na
//     barra lateral: externalWorktreeVisibility=show no repositório);
//   - pasta na principal de um projeto, etapa nova: cria a worktree do Orca com o nome da etapa, a partir da main, com o
//     .env copiado e o node_modules ligado por junção; quem chama grava a pasta nova na fila;
//   - retomada de etapa que já roda na principal (semCriar), ou pasta no próprio repositório do Maestro (as regras dele
//     precisam cair na main na hora): a pasta fica e só a aba sai da main, para o item "filas" (ferramentas/filas).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { RAIZ } from './config.mjs';

const barra = (p) => p.replaceAll('\\', '/');
const igual = (a, b) => barra(path.resolve(a)).toLowerCase() === barra(path.resolve(b)).toLowerCase();
const git = (pasta, ...args) => execFileSync('git', ['-C', pasta, ...args], { encoding: 'utf8', windowsHide: true }).trim();

export function nomeDeWorktree(nome) {
  return String(nome ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'frente';
}

export function ondeEsta(pasta) {
  const raiz = git(pasta, 'rev-parse', '--show-toplevel');
  const gitDir = path.resolve(pasta, git(pasta, 'rev-parse', '--git-dir'));
  const comum = path.resolve(pasta, git(pasta, 'rev-parse', '--git-common-dir'));
  return { raiz, principal: igual(gitDir, comum) };
}

// orca(argv) chama o CLI do Orca e devolve o result (o abridor.mjs passa o dele).
export function pastaDaAba({ pasta, nome, semCriar = false }, { orca, raizMaestro = RAIZ, onde = ondeEsta }) {
  const { raiz, principal } = onde(pasta);
  if (igual(raiz, raizMaestro) || (principal && semCriar)) {
    const item = path.join(raizMaestro, 'ferramentas', 'filas');
    try { orca(['repo', 'add', '--path', barra(item), '--kind', 'folder']); } catch {} // já registrado: segue
    return { pasta, seletor: `path:${barra(item)}`, criada: false };
  }
  if (!principal) {
    try { orca(['repo', 'set', '--repo', `path:${barra(raiz)}`, '--external-worktree-visibility', 'show']); } catch {}
    return { pasta, seletor: `path:${barra(raiz)}`, criada: false };
  }
  const r = orca(['worktree', 'create', '--repo', `path:${barra(raiz)}`, '--name', nomeDeWorktree(nome), '--base-branch', 'main', '--no-parent', '--setup', 'skip']);
  const nova = r?.worktree?.path ?? r?.path;
  if (!nova || !fs.existsSync(nova)) throw new Error(`worktree não criada para ${nome} em ${raiz}`);
  if (fs.existsSync(path.join(raiz, '.env'))) fs.copyFileSync(path.join(raiz, '.env'), path.join(nova, '.env'));
  if (fs.existsSync(path.join(raiz, 'node_modules')) && !fs.existsSync(path.join(nova, 'node_modules'))) {
    fs.symlinkSync(path.join(raiz, 'node_modules'), path.join(nova, 'node_modules'), 'junction');
  }
  return { pasta: barra(path.join(nova, path.relative(raiz, pasta))), seletor: `path:${barra(nova)}`, criada: true };
}
