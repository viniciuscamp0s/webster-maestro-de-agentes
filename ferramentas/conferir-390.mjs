// CONFERÊNCIA DE TELA A 390 PX — sem IA e sem dependência. Dirige o Microsoft Edge (ou o Chrome) pelo Chrome DevTools
// Protocol, com o WebSocket global do Node (24 ou mais), e mede a tela em 4 rodadas: 390 e 1440 de largura, claro e escuro.
// Acusa rolagem horizontal, texto cortado, alvo de toque abaixo de 44 px (só no celular) e número partido em duas linhas.
// Avisa também: campo com fonte pequena no celular, recurso que não carregou e erro de JavaScript na carga.
// Uso: node ferramentas/conferir-390.mjs <url> [--login <urlDoLogin> --email <email> --senha-env <VARIAVEL>]
//        [--cookie nome=valor]... [--saida <pasta>] [--espera <ms>] [--navegador <exe>]
// Saída: <saida>/relatorio.json, um PNG por rodada e um resumo no terminal. Exit 0 sem achado, 1 com achado, 2 erro.
// A senha só vem por variável de ambiente (--senha-env) e nunca é impressa nem gravada.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const NAVEGADORES = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
];
const LIMITE_POR_TIPO = 15;
const RODADAS = [
  { largura: 390, altura: 844, mobile: true, fator: 2 },
  { largura: 1440, altura: 900, mobile: false, fator: 1 },
];
const TEMAS = ['claro', 'escuro'];

export const USO = `Uso: node ferramentas/conferir-390.mjs <url> [--login <urlDoLogin> --email <email> --senha-env <VARIAVEL>]
       [--cookie nome=valor]... [--saida <pasta>] [--espera <ms>] [--navegador <exe>]
Mede a tela a 390 e 1440 px, em claro e escuro: rolagem horizontal, texto cortado, alvo de toque < 44 px (celular) e número partido.
A senha só vem por variável de ambiente (--senha-env). Exit 0 sem achado, 1 com achado, 2 erro de uso ou de ambiente.`;

export function lerArgumentos(argv) {
  const a = { url: null, login: null, email: null, senhaEnv: null, cookies: [], saida: null, espera: 1500, navegador: null, ajuda: false };
  const valor = (i, nome) => {
    if (i + 1 >= argv.length) throw new Error(`${nome} pede um valor`);
    return argv[i + 1];
  };
  for (let i = 0; i < argv.length; i++) {
    const x = argv[i];
    if (x === '--help' || x === '-h') a.ajuda = true;
    else if (x === '--senha' || x.startsWith('--senha=')) throw new Error('senha direta no argumento não é aceita: use --senha-env <NOME_DA_VARIAVEL>');
    else if (x === '--login') a.login = valor(i++, x);
    else if (x === '--email') a.email = valor(i++, x);
    else if (x === '--senha-env') a.senhaEnv = valor(i++, x);
    else if (x === '--saida') a.saida = valor(i++, x);
    else if (x === '--navegador') a.navegador = valor(i++, x);
    else if (x === '--espera') {
      a.espera = Number(valor(i++, x));
      if (!Number.isFinite(a.espera) || a.espera < 0) throw new Error('--espera pede um número de milissegundos');
    } else if (x === '--cookie') {
      const c = valor(i++, x);
      const p = c.indexOf('=');
      if (p < 1) throw new Error('--cookie pede nome=valor');
      a.cookies.push({ nome: c.slice(0, p), valor: c.slice(p + 1) });
    } else if (x.startsWith('--')) throw new Error(`opção desconhecida: ${x}`);
    else if (!a.url) a.url = x;
    else throw new Error(`argumento a mais: ${x}`);
  }
  if (a.ajuda) return a;
  if (!a.url) throw new Error('falta a url');
  for (const [nome, u] of [['url', a.url], ['--login', a.login]]) {
    if (!u) continue;
    let p;
    try { p = new URL(u); } catch { throw new Error(`${nome} não é uma url válida`); }
    if (p.protocol !== 'http:' && p.protocol !== 'https:') throw new Error(`${nome}: só http: e https: são aceitos`);
  }
  if (a.login && (!a.email || !a.senhaEnv)) throw new Error('--login pede --email e --senha-env');
  return a;
}

// Roda dentro da página (serializada por toString): devolve só medidas brutas, sem decisão.
// larg = a largura emulada: no modo celular o navegador alarga o innerWidth até o conteúdo que estoura, então ele não serve de régua.
function medirNaPagina(larg) {
  const cs = (el) => getComputedStyle(el);
  const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
  const sel = (el) => {
    let s = el.tagName.toLowerCase();
    if (el.id) s += `#${CSS.escape(el.id)}`;
    else {
      const c = [...el.classList].slice(0, 2);
      if (c.length) s += `.${c.map((x) => CSS.escape(x)).join('.')}`;
    }
    if (el.parentElement) s += `:nth-child(${[...el.parentElement.children].indexOf(el) + 1})`;
    return s.slice(0, 80);
  };
  const visivel = (el) => {
    const r = el.getBoundingClientRect();
    const c = cs(el);
    return r.width > 0 && r.height > 0 && c.visibility !== 'hidden' && c.display !== 'none' && c.opacity !== '0';
  };
  const textoProprio = (el) => norm([...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(' '));
  const emRolagem = (el) => {
    for (let p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
      const o = cs(p).overflowX;
      if (o === 'auto' || o === 'scroll') return true;
    }
    return false;
  };
  const todos = [...document.body.querySelectorAll('*')].filter((el) => !['SCRIPT', 'STYLE', 'NOSCRIPT', 'HEAD'].includes(el.tagName));
  const cortados = [];
  const vazando = [];
  for (const el of todos) {
    const t = textoProprio(el);
    if (!t || !visivel(el)) continue;
    const c = cs(el);
    if (c.overflowX !== 'visible' && el.scrollWidth > el.clientWidth + 2 && c.textOverflow !== 'ellipsis' && !emRolagem(el)) {
      cortados.push({ seletor: sel(el), texto: t.slice(0, 60), scrollWidth: el.scrollWidth, clientWidth: el.clientWidth, overflowX: c.overflowX });
    }
    const direita = el.getBoundingClientRect().right;
    if (direita > larg + 1 && !emRolagem(el)) vazando.push({ seletor: sel(el), texto: t.slice(0, 60), direita: Math.round(direita) });
  }
  const alvos = [];
  for (const el of document.querySelectorAll('a[href], button, input, select, textarea, [role=button], [onclick], summary')) {
    if (el.tagName === 'INPUT' && el.type === 'hidden') continue;
    if (!visivel(el)) continue;
    if (el.tagName === 'A' && cs(el).display === 'inline' && el.parentElement
      && [...el.parentElement.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
    const r = el.getBoundingClientRect();
    alvos.push({ seletor: sel(el), texto: norm(el.textContent || el.value || el.getAttribute('aria-label')).slice(0, 60), largura: Math.round(r.width), altura: Math.round(r.height) });
  }
  const numeros = [];
  const re = /R\$\s*\d[\d.,]*|\d[\d.,]*\s?(?:%|kWh|kW|kWp|mil|m²|km|h)?/g;
  const andador = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = andador.nextNode(); n; n = andador.nextNode()) {
    const pai = n.parentElement;
    if (!pai || ['SCRIPT', 'STYLE', 'NOSCRIPT'].includes(pai.tagName) || !visivel(pai)) continue;
    for (const m of n.textContent.matchAll(re)) {
      const trecho = m[0].trim();
      if (trecho.length < 3) continue;
      const rg = document.createRange();
      rg.setStart(n, m.index);
      rg.setEnd(n, m.index + m[0].length);
      const tops = [...rg.getClientRects()].filter((r) => r.width > 0).map((r) => r.top);
      if (tops.length > 1 && Math.max(...tops) - Math.min(...tops) > 4) numeros.push({ seletor: sel(pai), trecho: trecho.slice(0, 40), linhas: new Set(tops.map((t) => Math.round(t / 4))).size });
    }
  }
  // campo com fonte abaixo de 16 px: o iPhone dá zoom ao tocar. Ideia das checagens do unprompted v4
  // (mocasus/unprompted, MIT), reescrita aqui, assim como os avisos de recurso que falhou e erro de JavaScript.
  const camposPequenos = [];
  const tiposIgnorados = new Set(['hidden', 'checkbox', 'radio', 'range', 'color', 'file', 'submit', 'button', 'image', 'reset']);
  for (const el of document.querySelectorAll('input, textarea, select')) {
    const estilo = getComputedStyle(el);
    if (!el.getClientRects().length || estilo.visibility === 'hidden' || (el.tagName === 'INPUT' && tiposIgnorados.has(el.type))) continue;
    const tamanho = parseFloat(estilo.fontSize);
    if (tamanho < 16) camposPequenos.push({ seletor: el.id ? `#${el.id}` : el.name ? `${el.tagName.toLowerCase()}[name=${el.name}]` : el.tagName.toLowerCase(), tamanho: Math.round(tamanho * 10) / 10 });
  }
  return {
    innerWidth: larg, docScrollWidth: document.documentElement.scrollWidth, bodyScrollWidth: document.body.scrollWidth,
    cortados, vazando, alvos, numeros, camposPequenos,
  };
}

// Decisão pura sobre a medição bruta (é a que o teste cobre).
export function achados(medicao, { largura }) {
  const lista = [];
  const limitar = (tipo, itens, detalhe, onde) => {
    for (const it of itens.slice(0, LIMITE_POR_TIPO)) lista.push({ tipo, gravidade: 'erro', detalhe: detalhe(it), onde: onde(it), total: itens.length });
  };
  const maior = Math.max(medicao.docScrollWidth ?? 0, medicao.bodyScrollWidth ?? 0);
  if (maior > medicao.innerWidth + 1) {
    lista.push({ tipo: 'rolagem-horizontal', gravidade: 'erro', detalhe: `a página tem ${maior} px de largura e a janela ${medicao.innerWidth} px`, onde: 'documento', total: 1 });
  }
  const cortes = [
    ...(medicao.cortados ?? []).map((c) => ({ onde: c.seletor, detalhe: `texto cortado (${c.scrollWidth} px em ${c.clientWidth} px): ${c.texto}` })),
    ...(medicao.vazando ?? []).map((v) => ({ onde: v.seletor, detalhe: `texto passa da borda direita (${v.direita} px): ${v.texto}` })),
  ];
  limitar('texto-cortado', cortes, (c) => c.detalhe, (c) => c.onde);
  if (largura <= 600) {
    const pequenos = (medicao.alvos ?? []).filter((a) => a.largura < 44 || a.altura < 44);
    limitar('alvo-pequeno', pequenos, (a) => `alvo de ${a.largura}x${a.altura} px (mínimo 44): ${a.texto}`, (a) => a.seletor);
  }
  limitar('numero-partido', medicao.numeros ?? [], (n) => `número em ${n.linhas} linhas: ${n.trecho}`, (n) => n.seletor);
  const avisar = (tipo, itens, detalhe, onde) => {
    for (const it of itens.slice(0, LIMITE_POR_TIPO)) lista.push({ tipo, gravidade: 'aviso', detalhe: detalhe(it), onde: onde(it), total: itens.length });
  };
  if (largura <= 600) avisar('campo-fonte-pequena', medicao.camposPequenos ?? [], (c) => `campo com fonte de ${c.tamanho} px; abaixo de 16 o iPhone dá zoom ao tocar`, (c) => c.seletor);
  avisar('recurso-falhou', medicao.recursosFalhos ?? [], (r) => `recurso que não carregou (${r.motivo}): ${r.url}`, (r) => r.tipo);
  avisar('erro-javascript', medicao.errosJs ?? [], (m) => `erro de JavaScript não tratado: ${m}`, () => 'console');
  return lista;
}

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

function acharNavegador(explicito) {
  if (explicito) return fs.existsSync(explicito) ? explicito : null;
  return NAVEGADORES.find((c) => fs.existsSync(c)) ?? null;
}

class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.prox = 1;
    this.pend = new Map();
    this.ouvintes = [];
    ws.addEventListener('message', (e) => {
      const m = JSON.parse(e.data);
      if (m.id && this.pend.has(m.id)) {
        const { ok, falha } = this.pend.get(m.id);
        this.pend.delete(m.id);
        if (m.error) falha(new Error(`${m.error.message}`.slice(0, 200)));
        else ok(m.result);
      } else if (m.method) for (const o of this.ouvintes) o(m);
    });
  }
  enviar(metodo, params = {}) {
    const id = this.prox++;
    return new Promise((ok, falha) => {
      this.pend.set(id, { ok, falha });
      this.ws.send(JSON.stringify({ id, method: metodo, params }));
    });
  }
  // espera um evento (ou o limite de tempo, sem erro) — arma antes de navegar
  esperarEvento(metodo, ms) {
    return new Promise((ok) => {
      const t = setTimeout(() => { this.ouvintes = this.ouvintes.filter((o) => o !== f); ok(false); }, ms);
      const f = (m) => { if (m.method === metodo) { clearTimeout(t); this.ouvintes = this.ouvintes.filter((o) => o !== f); ok(true); } };
      this.ouvintes.push(f);
    });
  }
  async avaliar(expressao) {
    const r = await this.enviar('Runtime.evaluate', { expression: expressao, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error('erro ao avaliar na página');
    return r.result.value;
  }
}

async function abrirNavegador(exe, perfil) {
  const proc = spawn(exe, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${perfil}`, '--no-first-run', '--disable-gpu', 'about:blank'], { stdio: 'ignore', windowsHide: true });
  let falhou = null;
  proc.on('error', (e) => { falhou = e; });
  const arq = path.join(perfil, 'DevToolsActivePort');
  let porta = null;
  for (let i = 0; i < 100 && !porta; i++) {
    if (falhou) throw new Error(`o navegador não abriu: ${falhou.message}`);
    try { porta = Number(fs.readFileSync(arq, 'utf8').split('\n')[0]) || null; } catch { /* ainda não gravou */ }
    if (!porta) await dormir(150);
  }
  if (!porta) throw new Error('o navegador não abriu a porta de controle em 15 s');
  let alvo = null;
  for (let i = 0; i < 40 && !alvo; i++) {
    try { alvo = (await (await fetch(`http://127.0.0.1:${porta}/json`)).json()).find((t) => t.type === 'page'); } catch { /* tenta de novo */ }
    if (!alvo) await dormir(150);
  }
  if (!alvo) throw new Error('o navegador não abriu nenhuma página');
  const ws = new WebSocket(alvo.webSocketDebuggerUrl);
  await new Promise((ok, falha) => { ws.addEventListener('open', ok, { once: true }); ws.addEventListener('error', () => falha(new Error('não conectou ao navegador')), { once: true }); });
  return { proc, cdp: new Cdp(ws), ws };
}

async function navegar(cdp, url, espera) {
  const carregou = cdp.esperarEvento('Page.loadEventFired', 30_000);
  await cdp.enviar('Page.navigate', { url });
  if (!(await carregou)) throw new Error('a página não terminou de carregar em 30 s');
  await dormir(espera);
}

async function entrar(cdp, { login, email, senha }) {
  await navegar(cdp, login, 500);
  const foco = (seletores) => `(() => { for (const s of ${JSON.stringify(seletores)}) { const el = document.querySelector(s); if (el) { el.focus(); el.select?.(); return true; } } return false; })()`;
  if (!(await cdp.avaliar(foco(['input[type=email]', 'input[name=email]', 'input[type=text]'])))) throw new Error('não achei o campo de e-mail no login');
  await cdp.enviar('Input.insertText', { text: email });
  if (!(await cdp.avaliar(foco(['input[type=password]'])))) throw new Error('não achei o campo de senha no login');
  await cdp.enviar('Input.insertText', { text: senha });
  const antes = await cdp.avaliar('location.href');
  const clicou = await cdp.avaliar("(() => { const b = document.querySelector('button[type=submit]'); if (b) { b.click(); return true; } return false; })()");
  if (!clicou) {
    for (const tipo of ['keyDown', 'keyUp']) await cdp.enviar('Input.dispatchKeyEvent', { type: tipo, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: tipo === 'keyDown' ? '\r' : undefined });
  }
  for (let i = 0; i < 60; i++) {
    await dormir(250);
    try {
      if ((await cdp.avaliar('location.href')) !== antes && (await cdp.avaliar('document.readyState')) === 'complete') return;
    } catch { /* navegando */ }
  }
}

function semSegredo(u) {
  const p = new URL(u);
  p.username = '';
  p.password = '';
  p.search = '';
  p.hash = '';
  return p.toString();
}

export async function conferir({ url, login = null, email = null, senhaEnv = null, cookies = [], saida = null, espera = 1500, navegador = null, env = process.env }) {
  const exe = acharNavegador(navegador);
  if (!exe) throw new Error('não achei o Edge nem o Chrome (use --navegador <exe>)');
  const pasta = saida ?? path.join(os.tmpdir(), 'conferir-390', new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15));
  fs.mkdirSync(pasta, { recursive: true });
  const perfil = fs.mkdtempSync(path.join(os.tmpdir(), 'conferir-390-perfil-'));
  let aberto = null;
  try {
    aberto = await abrirNavegador(exe, perfil);
    const { cdp } = aberto;
    await cdp.enviar('Page.enable');
    await cdp.enviar('Network.enable');
    for (const c of cookies) await cdp.enviar('Network.setCookie', { name: c.nome, value: c.valor, url });
    if (login) {
      const senha = env[senhaEnv];
      if (!senha) throw new Error(`a variável de ambiente ${senhaEnv} está vazia ou não existe`);
      await entrar(cdp, { login, email, senha });
    }
    await cdp.enviar('Runtime.enable');
    let recursos = [];
    let erros = [];
    const requisicoes = new Map();
    const registrarRecurso = (u, motivo, tipo) => {
      if (!u || u.startsWith('data:') || u.startsWith('blob:')) return;
      let limpa;
      try { limpa = semSegredo(u).slice(0, 120); } catch { return; }
      if (!recursos.some((x) => x.url === limpa)) recursos.push({ url: limpa, motivo, tipo: (tipo ?? 'outro').toLowerCase() });
    };
    cdp.ouvintes.push(({ method, params }) => {
      if (method === 'Network.requestWillBeSent') requisicoes.set(params.requestId, { url: params.request.url, tipo: params.type });
      else if (method === 'Network.responseReceived' && params.response.status >= 400) {
        registrarRecurso(params.response.url, `status ${params.response.status}`, params.type);
      } else if (method === 'Network.loadingFailed' && !params.canceled) {
        const req = requisicoes.get(params.requestId);
        registrarRecurso(req?.url, params.blockedReason ?? params.errorText, req?.tipo);
      } else if (method === 'Runtime.exceptionThrown') {
        const mensagem = String(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text).split(/\r?\n/, 1)[0].slice(0, 160);
        if (!erros.includes(mensagem)) erros.push(mensagem);
      }
    });
    const rodadas = [];
    for (const r of RODADAS) {
      for (const tema of TEMAS) {
        await cdp.enviar('Emulation.setDeviceMetricsOverride', { width: r.largura, height: r.altura, deviceScaleFactor: r.fator, mobile: r.mobile });
        await cdp.enviar('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: tema === 'claro' ? 'light' : 'dark' }] });
        recursos = [];
        erros = [];
        await navegar(cdp, url, espera);
        const medicao = await cdp.avaliar(`(${medirNaPagina.toString()})(${r.largura})`);
        medicao.recursosFalhos = [...recursos];
        medicao.errosJs = [...erros];
        const png = (await cdp.enviar('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true })).data;
        const arquivo = path.join(pasta, `${r.largura}-${tema}.png`);
        fs.writeFileSync(arquivo, Buffer.from(png, 'base64'));
        rodadas.push({ largura: r.largura, tema, medicao, achados: achados(medicao, { largura: r.largura }), print: arquivo });
      }
    }
    const relatorio = { url: semSegredo(url), data: new Date().toISOString(), rodadas };
    fs.writeFileSync(path.join(pasta, 'relatorio.json'), JSON.stringify(relatorio, null, 2));
    return { relatorio, saida: pasta, totalAchados: rodadas.reduce((n, r) => n + r.achados.length, 0) };
  } finally {
    try { aberto?.ws.close(); } catch { /* já fechado */ }
    try { aberto?.proc.kill(); } catch { /* já saiu */ }
    await dormir(500);
    try { fs.rmSync(perfil, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch { /* o sistema ainda segura um arquivo */ }
  }
}

async function main() {
  let args;
  try { args = lerArgumentos(process.argv.slice(2)); } catch (e) { console.error(`${e.message}\n\n${USO}`); process.exit(2); }
  if (args.ajuda) { console.log(USO); return; }
  let r;
  try { r = await conferir(args); } catch (e) { console.error(`erro: ${e.message}`); process.exit(2); }
  for (const x of r.relatorio.rodadas) {
    console.log(`${x.largura} ${x.tema}: ${x.achados.length} achados`);
    for (const a of x.achados.slice(0, 8)) console.log(`  [${a.tipo}] ${a.onde} — ${a.detalhe}`);
  }
  console.log(`Prints e relatório: ${r.saida}`);
  process.exit(r.totalAchados ? 1 : 0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
