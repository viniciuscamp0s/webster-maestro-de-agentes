// A aba de sessão aberta pelo Maestro nunca fica na main (MAESTRO/maestro.md, "A main é do dono").
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { nomeDeWorktree, pastaDaAba } from '../aba-fora-da-main.mjs';

const WK = 'C:/MAESTRO';
const chamadas = [];
const o2 = (a) => { chamadas.push(a); return a[0] === 'worktree' ? { worktree: { path: fs.mkdtempSync(path.join(os.tmpdir(), 'wt-')) } } : {}; };

test('pasta no repositório do Maestro: aba no item filas, pasta igual', () => {
  const r = pastaDaAba({ pasta: WK, nome: 'x' }, { orca: o2, raizMaestro: WK, onde: () => ({ raiz: WK, principal: true }) });
  assert.equal(r.seletor, 'path:C:/MAESTRO/ferramentas/filas');
  assert.equal(r.criada, false);
});

test('worktree já existente: aba nela', () => {
  const r = pastaDaAba({ pasta: 'C:/R/_wt-a', nome: 'x' }, { orca: o2, raizMaestro: WK, onde: () => ({ raiz: 'C:/R/_wt-a', principal: false }) });
  assert.equal(r.seletor, 'path:C:/R/_wt-a');
});

test('principal de sistema, etapa nova: cria worktree com o nome da etapa', () => {
  chamadas.length = 0;
  const r = pastaDaAba({ pasta: 'C:/R/main', nome: 'Master · painel' }, { orca: o2, raizMaestro: WK, onde: () => ({ raiz: 'C:/R/main', principal: true }) });
  assert.equal(r.criada, true);
  assert.ok(chamadas.some((a) => a[0] === 'worktree' && a.includes('master-painel')));
  assert.notEqual(r.seletor, 'path:C:/R/main');
});

test('principal de sistema, retomada: pasta igual, aba fora da main', () => {
  const r = pastaDaAba({ pasta: 'C:/R/main', nome: 'x', semCriar: true }, { orca: o2, raizMaestro: WK, onde: () => ({ raiz: 'C:/R/main', principal: true }) });
  assert.equal(r.pasta, 'C:/R/main');
  assert.equal(r.seletor, 'path:C:/MAESTRO/ferramentas/filas');
});

test('nome de worktree sem acento nem espaço', () => assert.equal(nomeDeWorktree('Master · painel lateral'), 'master-painel-lateral'));
