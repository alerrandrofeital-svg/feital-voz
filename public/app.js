// Feital Voz — interface
import { formatarRoteiro, PERFIS, slug as fazerSlug, validarConexao } from './formatador.mjs';
import { lerFaixa, nomeDoBloco } from './importador.mjs';
import { PRESETS_PADRAO, sugerirPreset, perfilDe, ingredienteEmIngles, ingredientesNoTexto, montarPrompt, juntarPresets } from './presets-avatar.mjs';

const $ = (s) => document.querySelector(s);
const el = (tag, attrs = {}, ...filhos) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  }
  for (const f of filhos.flat()) if (f != null && f !== false) e.append(f.nodeType ? f : document.createTextNode(f));
  return e;
};
const api = async (rota, opts = {}) => {
  const r = await fetch(rota, { ...opts, headers: { 'Content-Type': 'application/json' }, body: opts.body && JSON.stringify(opts.body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.erro || `Erro ${r.status}`);
  return j;
};
function toast(msg, erro = false) {
  const t = $('#toast'); t.textContent = msg; t.className = 'toast' + (erro ? ' erro' : ''); t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), erro ? 6000 : 2600);
}

// ---------------------------------------------------------------- player compacto (um só áudio tocando no app inteiro)
const TOCADOR = new Audio();
let tocando = null;                // { src, ini, fim, raiz }
const fmtSeg = (s) => (s >= 60 ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : `${s.toFixed(1)}s`);
function pintarTocando() {
  for (const r of document.querySelectorAll('.mp')) {
    const eu = tocando && r.dataset.src === tocando.src && +r.dataset.ini === (tocando.ini || 0);
    r.classList.toggle('tocando', !!eu && !TOCADOR.paused);
    r.querySelector('.mp-btn').textContent = eu && !TOCADOR.paused ? '❚❚' : '▶';
    const dur = (tocando?.fim || TOCADOR.duration || 0) - (tocando?.ini || 0);
    r.querySelector('.mp-barra span').style.width = eu && dur > 0 ? `${Math.min(100, ((TOCADOR.currentTime - (tocando.ini || 0)) / dur) * 100)}%` : '0%';
    if (eu) r.querySelector('.mp-t').textContent = fmtSeg(Math.max(0, TOCADOR.currentTime - (tocando.ini || 0)));
  }
}
TOCADOR.addEventListener('timeupdate', () => { if (tocando?.fim && TOCADOR.currentTime >= tocando.fim) TOCADOR.pause(); pintarTocando(); });
for (const ev of ['play', 'pause', 'ended']) TOCADOR.addEventListener(ev, pintarTocando);
function tocar(src, ini = 0, fim = null, frac = null) {
  const mesmo = tocando && tocando.src === src && (tocando.ini || 0) === ini;
  if (mesmo && frac == null) { TOCADOR.paused ? TOCADOR.play() : TOCADOR.pause(); return; }
  if (!TOCADOR.src.endsWith(src)) TOCADOR.src = src;
  tocando = { src, ini, fim };
  const ir = () => { const d = (fim || TOCADOR.duration) - ini; TOCADOR.currentTime = ini + (frac != null && d > 0 ? d * frac : 0); TOCADOR.play(); };
  TOCADOR.readyState >= 1 ? ir() : TOCADOR.addEventListener('loadedmetadata', ir, { once: true });
}
// ▶ + barrinha fina + tempo. ini/fim tocam só um trecho (usado nas frases)
function miniPlayer(src, dur, ini = 0, fim = null) {
  const barra = el('div', { class: 'mp-barra', title: 'Clique para pular', onclick: (e) => {
    e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); tocar(src, ini, fim, (e.clientX - r.left) / r.width); } }, el('span'));
  const total = fim != null ? fim - ini : dur;
  return el('div', { class: 'mp', 'data-src': src, 'data-ini': ini },
    el('button', { class: 'mp-btn', onclick: (e) => { e.stopPropagation(); tocar(src, ini, fim); } }, '▶'),
    barra, el('span', { class: 'mp-t' }, total ? fmtSeg(total) : ''));
}

// créditos por caractere observados (eleven_v4 ≈ 0,4)
const CUSTO = { eleven_v4: 0.4, eleven_multilingual_v2: 1, eleven_flash_v2_5: 0.5 };

// ---------------------------------------------------------------- estado
let P = novoProjeto();
let vozes = [];
const vistaBloco = {};             // blocoId -> 'texto' | 'diff'
const gerando = new Set();
const conectando = new Set();
const propostas = {};              // blocoId -> { texto, val }
let ia = { ok: false };
let CFG = { recursos: { ffmpeg: true, whisper: true } };   // ⚙ configurações (chaves mascaradas + recursos deste PC)

function novoProjeto(nome = '') {
  const p = { nome, slug: '', pasta: '', texto: '', perfil: 'minimax', modo: 'criativo', protegidos: '', ajustes: {},
    blocos: [], versoes: {}, escolhidas: {}, voz: '', vozNome: '', modelo: 'eleven_v4', stability: 0.5, similarity: 0.75,
    mmVoz: localStorage.getItem('fv-mmVoz') || '', mmVozNome: localStorage.getItem('fv-mmVozNome') || '', mmModelo: 'speech-2.6-hd', mmSpeed: 1, mmEmocao: 'auto', mmIdioma: 'pt',
    roteiros: [], atual: '' };
  const r = novoRoteiro(p); p.roteiros.push(r); p.atual = r.id;
  return p;
}

// ---------------------------------------------------------------- roteiros (vários por projeto, em sequência)
const nn = (n) => String(n).padStart(2, '0');
function novoRoteiro(p) {
  const n = Math.max(0, ...p.roteiros.map((r) => r.n)) + 1;
  return { id: 'r' + n + '-' + Date.now().toString(36).slice(-4), n, nome: `Roteiro ${n}`, nomeAuto: true,
    texto: '', modo: p.modo || 'criativo', blocos: [], criado: new Date().toISOString(), riscado: false, prefixo: `r${n}-` };
}
const roteiroAtual = () => P.roteiros.find((r) => r.id === P.atual) || P.roteiros[0];
// o editor trabalha em P.texto/P.blocos; isto guarda de volta no roteiro ativo
function sincronizar() {
  const r = roteiroAtual(); if (!r) return;
  if (r.texto !== P.texto || r.blocos !== P.blocos) r.atualizado = new Date().toISOString();
  r.texto = P.texto; r.blocos = P.blocos; r.modo = P.modo;
}
function carregarRoteiro(id) {
  sincronizar();
  P.atual = id;
  const r = roteiroAtual();
  P.texto = r.texto; P.blocos = r.blocos; P.modo = r.modo || P.modo;
  aplicarNaTela(); desenharBlocos(); desenharRoteiros();
}
function desenharRoteiros() {
  const box = $('#roteiros');
  box.replaceChildren(
    ...P.roteiros.map((r) => el('button', {
      class: 'rot' + (r.id === P.atual ? ' sel' : '') + (r.riscado ? ' riscado' : ''),
      title: (r.riscado ? 'Riscado · ' : '') + 'Criado em ' + new Date(r.criado).toLocaleString('pt-BR'),
      onclick: () => r.id !== P.atual && carregarRoteiro(r.id),
    }, el('b', {}, nn(r.n)), ' ', r.nome)),
    el('button', { class: 'rot novo', title: 'Começar outro roteiro neste projeto', onclick: () => {
      sincronizar(); const r = novoRoteiro(P); P.roteiros.push(r); carregarRoteiro(r.id); $('#texto').focus(); salvarDepois();
    } }, '+ Roteiro'));
  const r = roteiroAtual();
  $('#nomeRoteiro').value = r?.nome || '';
  $('#riscar').textContent = r?.riscado ? '↺ Desriscar' : '✗ Riscar';
  desenharOrientacoes();
}

// ---------------------------------------------------------------- orientações (vêm do documento importado)
function desenharOrientacoes() {
  const r = roteiroAtual(); const o = r?.orientacoes;
  $('#painelOrient').hidden = !o && !r?.avisosDoc?.length;
  if ($('#painelOrient').hidden) return;
  const sec = (titulo, ...filhos) => el('div', { class: 'o-sec' }, el('div', { class: 'o-tit' }, titulo), ...filhos);
  const linkOuTexto = (s) => /^https?:\/\//.test(s) ? el('a', { href: s, target: '_blank', rel: 'noopener' }, s) : s;
  const partes = [];
  if (r.imagens?.length) partes.push(sec('🍌 Avatares (prompt para o Nano Banana)',
    el('button', { class: 'mini', style: 'float:right;margin-top:-22px', onclick: abrirEditorPresets }, '⚙ Presets'),
    ...r.imagens.filter((f) => !r.resultados?.includes(f)).map((f) => cartaoAvatar(r, f))));
  else partes.push(sec('🍌 Avatares', el('div', { class: 'dica fraca', style: 'margin:0' }, 'Cole aqui um print (Ctrl+V) para montar o prompt do avatar.')));
  if (o?.avatar || o?.avatarLinks?.length) partes.push(sec('Avatar', o.avatar || '', ...(o.avatarLinks || []).map((u) => el('div', {}, linkOuTexto(u)))));
  if (o?.formato) partes.push(sec('Formato', o.formato));
  if (o?.edicao?.length) partes.push(sec('Edição', el('ul', {}, ...o.edicao.map((e) => el('li', {}, e)))));
  if (o?.hooksNaoFalados?.length) partes.push(sec('Hooks que não são fala', ...o.hooksNaoFalados.map((h) =>
    el('div', {}, el('b', {}, h.parte + ': '), h.tipo === 'link' ? linkOuTexto(h.texto.match(/https?:\/\/\S+/)?.[0] || h.texto) : h.texto))));
  if (o?.comentarios?.length) partes.push(sec(`Comentários (${o.comentarios.length})`, ...o.comentarios.map((c) =>
    el('div', { class: 'o-com' }, el('i', {}, `${c.parte}${c.trecho ? ' · "' + c.trecho.slice(0, 120) + (c.trecho.length > 120 ? '…' : '') + '"' : ''}`), c.texto))));
  if (o?.foras?.length) partes.push(sec(`Fora da narração (${o.foras.length})`, ...o.foras.map((f) =>
    el('div', { class: 'o-com' }, el('i', {}, `${f.rotulo} · em ${f.parte}`), f.texto,
      el('div', { style: 'margin-top:6px' }, el('button', { class: 'mini', onclick: () => copiar(f.texto) }, 'Copiar texto'))))));
  if (r.avisosDoc?.length) partes.push(sec('Avisos', ...r.avisosDoc.map((a) => el('div', { class: 'o-av' }, '⚠ ' + a))));
  $('#orientacoes').replaceChildren(...partes);
}

// ---------------------------------------------------------------- avatar: presets → prompt → Flow → colar resultado
let PRESETS = PRESETS_PADRAO;
let avatarAtivo = null;            // { r, f } do cartão em que você mexeu por último (destino do Ctrl+V)
const urlArq = (f) => `/api/arquivo?slug=${P.slug}&rel=${encodeURIComponent(f)}`;
const abrirArq = (f) => api('/api/abrir', { method: 'POST', body: { pasta: P.pasta + '\\' + f.replace(/\//g, '\\') } });

function cfgAvatar(r, f) {
  r.avatarCfg ||= {};
  const cfg = r.avatarCfg[f];
  // cartão configurado numa versão antiga: completa os campos que surgiram depois (ex.: itens do lote)
  if (cfg && !cfg.vars.itens) { delete r.avatarCfg[f]; const novo = cfgAvatar(r, f); r.avatarCfg[f] = { ...novo, ...cfg, vars: { ...novo.vars, ...cfg.vars, itens: novo.vars.itens } }; }
  if (!r.avatarCfg[f]) {
    const o = r.orientacoes || {};
    // ingrediente: do código do bloco ou do nome do projeto ("C90_C94_... - ALECRIM - ...")
    const temaPt = P.codigo?.tema || P.nome.split(' - ')[1] || '';
    const ingr = temaPt ? ingredienteEmIngles(temaPt, PRESETS.ingredientes)
      : ingredientesNoTexto(`${r.texto} ${(o.comentarios || []).map((x) => x.texto).join(' ')} ${(o.edicao || []).join(' ')}`, PRESETS.ingredientes);
    const lista = ingr ? ingr.split(' and ') : [];
    r.avatarCfg[f] = {
      base: sugerirPreset(o, PRESETS), sugerido: sugerirPreset(o, PRESETS),
      mods: PRESETS.modificadores.filter((m) => m.padrao).map((m) => m.id),
      vars: { perfil: perfilDe(o), ingrediente: ingr || 'the main ingredient of the recipe', objeto: ingr ? `a cup of tea made with ${ingr}` : 'the product',
        itens: lista.length ? [...lista.map((x) => `holding ${x}`), `holding a cup of tea made with ${ingr}`].join('\n') : 'holding the product\nholding a cup of tea' },
      extra: '',
    };
  }
  return r.avatarCfg[f];
}

// linha do tempo do avatar: etapa 0 = print original; cada resultado colado lembra de qual etapa partiu
function avatarDe(r, f) {
  r.avatares ||= {};
  if (!r.avatares[f]) {
    const antigos = (r.resultados || []).filter((x) => r.origemResultado?.[x] === f);   // projetos de antes da linha do tempo
    r.avatares[f] = { fonte: 0, passos: [{ img: f, de: null, preset: 'original', data: r.criado }, ...antigos.map((img) => ({ img, de: 0, preset: 'resultado' }))] };
  }
  return r.avatares[f];
}
const nomePasso = (p, i) => i === 0 ? 'Original' : `${i} · ${PRESETS.bases.find((b) => b.id === p.preset)?.nome?.split(' (')[0] || p.preset}`;

function cartaoAvatar(r, f) {
  const c = cfgAvatar(r, f);
  const av = avatarDe(r, f);
  const fonte = av.passos[av.fonte] || av.passos[0];
  const ativo = () => { avatarAtivo = { r, f }; };
  const prompt = () => montarPrompt({ base: c.base, mods: c.mods, vars: c.vars, orient: r.orientacoes, extra: c.extra }, PRESETS);
  const ta = el('textarea', { class: 'prompt-av', rows: 7, spellcheck: 'false' });
  ta.value = c.promptEditado || prompt();
  ta.addEventListener('input', () => { c.promptEditado = ta.value; salvarDepois(); });
  const refazer = () => { c.promptEditado = ''; salvarDepois(); desenharOrientacoes(); };
  const bases = el('div', { class: 'chips-av' }, ...PRESETS.bases.map((b) => el('button', {
    class: 'chip-av' + (c.base === b.id ? ' sel' : ''), title: b.descricao,
    onclick: () => { c.base = b.id; c.baseManual = true; ativo(); refazer(); } }, `${b.emoji || ''} ${b.nome}${c.sugerido === b.id ? ' ⭐' : ''}`)));
  const mods = el('div', { class: 'chips-av' }, ...PRESETS.modificadores.map((m) => el('button', {
    class: 'chip-av mod' + (c.mods.includes(m.id) ? ' sel' : ''), title: m.prompt,
    onclick: () => { c.mods = c.mods.includes(m.id) ? c.mods.filter((x) => x !== m.id) : [...c.mods, m.id]; ativo(); refazer(); } }, m.nome)));
  const campo = (k, rot, dica) => el('label', { class: 'campo-av' }, rot,
    el('input', { value: c.vars[k] || '', placeholder: dica, onchange: (e) => { c.vars[k] = e.target.value; refazer(); } }));
  const itensLote = el('textarea', { rows: 4, spellcheck: 'false', placeholder: 'um item por linha (pode ser em português)' });
  itensLote.value = c.vars.itens || '';
  itensLote.addEventListener('change', () => { c.vars.itens = itensLote.value; refazer(); });

  // linha do tempo: clique numa etapa para partir dela
  const linha = el('div', { class: 'av-linha' }, ...av.passos.map((p, i) => el('button', {
    class: 'av-passo' + (i === av.fonte ? ' sel' : ''), title: (i === av.fonte ? 'Partindo desta. ' : 'Clique para partir desta. ') + (p.de != null ? `Veio da etapa ${p.de}.` : ''),
    onclick: (e) => { e.stopPropagation(); av.fonte = i; ativo(); salvarDepois(); desenharOrientacoes(); },
  }, el('img', { src: urlArq(p.img), alt: '' }), el('span', {}, nomePasso(p, i)))));
  const notaFonte = el('input', { value: fonte.nota || '', placeholder: 'nota desta imagem (ex.: orientação para o vídeo)', onchange: (e) => { fonte.nota = e.target.value; salvarDepois(); } });

  return el('div', { class: 'av-card', 'data-f': f, onclick: ativo },
    el('div', { class: 'o-tit' }, `Linha do tempo · partindo de: ${nomePasso(fonte, av.fonte)}`),
    linha,
    el('div', { class: 'av-fonte-acoes' },
      el('button', { class: 'mini', onclick: () => abrirArq(fonte.img) }, '🔍 Abrir'),
      ia.visao && el('button', { class: 'mini', disabled: analisando.has(r.id + f), title: 'A IA local olha esta imagem e preenche perfil, preset e pedido extra',
        onclick: (e) => { e.stopPropagation(); analisarAvatar(r, f); } }, analisando.has(r.id + f) ? '👁 Analisando…' : '👁 Analisar'),
      fonte.prompt && el('button', { class: 'mini', title: 'O prompt que gerou esta imagem', onclick: () => copiar(fonte.prompt) }, '📋 Prompt usado'),
      notaFonte),
    el('div', { class: 'av-cfg' },
      el('div', { class: 'o-tit' }, 'Próxima etapa: o que fazer'), bases,
      el('div', { class: 'o-tit' }, 'Ajustes'), mods,
      campo('perfil', 'Perfil', 'ex.: 65+ years old, woman'),
      ['objeto', 'mesa'].includes(c.base) && campo(c.base === 'mesa' ? 'ingrediente' : 'objeto', c.base === 'mesa' ? 'Ingrediente' : 'Objeto na mão', 'ex.: ramos de alecrim e um pote de mel'),
      c.base === 'lote' && el('label', { class: 'campo-av' }, 'Uma imagem para cada linha', itensLote),
      el('label', { class: 'campo-av' }, 'Pedido extra (pt)', el('input', { value: c.extra, placeholder: 'ex.: tirar o laptop da mesa', onchange: (e) => { c.extra = e.target.value; c.extraManual = true; refazer(); } }))),
    resumoAnalise(c.analise),
    ta,
    el('div', { class: 'av-acoes' },
      el('button', { class: 'mini gota', onclick: async () => { ativo(); await navigator.clipboard.writeText(ta.value); toast('Prompt copiado — cole no Flow junto com a imagem'); } }, '📋 Copiar prompt'),
      el('button', { class: 'mini', onclick: () => { ativo(); copiarImagem(fonte.img); } }, '🖼 Copiar imagem'),
      el('span', { class: 'dica fraca', style: 'margin:0' }, c.base === 'lote'
        ? 'Depois: cole cada resultado com Ctrl+V (todos saem desta mesma etapa).'
        : 'Depois: copie o resultado no Flow e aperte Ctrl+V aqui.')));
}

// ---------------------------------------------------------------- 👁 análise da imagem (IA local com visão)
const analisando = new Set();
function contextoDoc(r) {
  const o = r.orientacoes || {};
  return [o.formato && `Formato: ${o.formato}`, o.avatar && `Avatar: ${o.avatar}`, ...(o.edicao || []).map((e) => `Edição: ${e}`),
    ...(o.comentarios || []).filter((c) => /avatar|pessoa|rosto|cen|mesa|segur|mostr/i.test(c.texto)).map((c) => `Comentário: ${c.texto}`)].filter(Boolean).join('\n');
}
async function analisarAvatar(r, f, { redesenhar = true } = {}) {
  const c = cfgAvatar(r, f); const av = avatarDe(r, f); const fonte = av.passos[av.fonte] || av.passos[0];
  const chave = r.id + f; analisando.add(chave); if (redesenhar) desenharOrientacoes(); desenharBloco();
  try {
    const a = await api('/api/analisar-imagem', { method: 'POST', body: { slug: P.slug, rel: fonte.img, contexto: contextoDoc(r),
      presets: PRESETS.bases.filter((b) => b.id !== 'lote').map(({ id, nome, descricao }) => ({ id, nome, descricao })) } });
    c.analise = { ...a, de: fonte.img };
    c.vars.perfil = [a.genero !== 'indefinido' && (a.genero === 'mulher' ? 'woman' : 'man'), a.idade, a.aparencia].filter(Boolean).join(', ');
    if (a.local === 'carro') a.presetSugerido = 'carro';
    if (PRESETS.bases.some((b) => b.id === a.presetSugerido)) { c.sugerido = a.presetSugerido; if (!c.baseManual) c.base = a.presetSugerido; }
    if (a.pedidoExtra && !c.extraManual) c.extra = a.pedidoExtra;
    c.promptEditado = '';
    salvarDepois();
  } catch (e) { toast(e.message, true); }
  finally { analisando.delete(chave); if (redesenhar) desenharOrientacoes(); desenharBloco(); }
}
function resumoAnalise(a) {
  if (!a) return null;
  return el('div', { class: 'analise' },
    el('b', {}, '👁 '), `${a.genero}, ${a.idade} · ${a.local} · ${a.enquadramento}. Mãos: ${a.maos}.`,
    a.problemas?.length ? el('div', { class: 'o-av' }, '⚠ ' + a.problemas.join(' · ')) : null);
}

// ---------------------------------------------------------------- 🍌 modo bloco: todos os avatares, etapa global, prompt único
function avataresDoBloco() {
  const lista = [];
  for (const r of P.roteiros.filter((x) => !x.riscado)) for (const f of (r.imagens || []).filter((x) => !r.resultados?.includes(x))) lista.push({ r, f });
  return lista;
}
const profundidade = (av, i) => { let d = 0; while (i != null && av.passos[i]?.de != null) { d++; i = av.passos[i].de; } return d; };
let bloco = { mods: null, extra: '' };

function promptDoBloco(itens) {
  const mods = bloco.mods || PRESETS.modificadores.filter((m) => m.padrao).map((m) => m.id);
  const partes = [`I am attaching ${itens.length} images, in this order: ${itens.map((x, i) => `${i + 1} = ${x.r.nome}`).join(', ')}.`,
    `Edit each image separately, following its own instructions below, and return ${itens.length} new images: one for each original, in the same order. Never mix people, faces or scenes between images.`];
  itens.forEach(({ r, f }, i) => {
    const c = cfgAvatar(r, f);
    partes.push(`IMAGE ${i + 1} (${r.nome}):\n` + montarPrompt({ base: c.base, mods: [], vars: c.vars, orient: r.orientacoes, extra: [c.extra, bloco.extra].filter(Boolean).join('\n') }, PRESETS));
  });
  const regras = mods.map((id) => PRESETS.modificadores.find((m) => m.id === id)?.prompt).filter(Boolean);
  if (regras.length) partes.push('FOR ALL IMAGES:\n- ' + regras.join('\n- '));
  return partes.join('\n\n');
}

function desenharBloco() {
  const modal = $('#bloco'); if (!modal || modal.hidden) return;
  const itens = avataresDoBloco();
  const mods = bloco.mods || PRESETS.modificadores.filter((m) => m.padrao).map((m) => m.id);
  const ativoIdx = itens.findIndex((x) => avatarAtivo && x.r === avatarAtivo.r && x.f === avatarAtivo.f);
  const etapa = Math.max(0, ...itens.map(({ r, f }) => { const av = avatarDe(r, f); return profundidade(av, av.fonte); })) + 1;

  $('#blocoTopo').replaceChildren(
    el('div', { class: 'o-tit' }, `Etapa ${etapa} para todos — escolha o que fazer (cada avatar ainda pode ter o seu)`),
    el('div', { class: 'chips-av' }, ...PRESETS.bases.map((b) => el('button', { class: 'chip-av', title: b.descricao, onclick: () => {
      for (const { r, f } of itens) { const c = cfgAvatar(r, f); c.base = b.id; c.baseManual = true; c.promptEditado = ''; }
      salvarDepois(); desenharBloco(); } }, `${b.emoji || ''} ${b.nome}`))),
    el('div', { class: 'o-tit' }, 'Ajustes para todos'),
    el('div', { class: 'chips-av' }, ...PRESETS.modificadores.map((m) => el('button', { class: 'chip-av mod' + (mods.includes(m.id) ? ' sel' : ''), title: m.prompt, onclick: () => {
      bloco.mods = mods.includes(m.id) ? mods.filter((x) => x !== m.id) : [...mods, m.id]; desenharBloco(); } }, m.nome))),
    el('label', { class: 'campo-av' }, 'Pedido extra para todos (pt)', el('input', { value: bloco.extra, placeholder: 'ex.: todos sentados à mesa da cozinha', onchange: (e) => { bloco.extra = e.target.value; desenharBloco(); } })),
    el('div', { class: 'av-acoes' },
      ia.visao && el('button', { class: 'mini', onclick: async () => { for (const { r, f } of itens) await analisarAvatar(r, f, { redesenhar: false }); toast('Análise de todos concluída'); } },
        analisando.size ? `👁 Analisando… (${analisando.size})` : '👁 Analisar todos'),
      el('button', { class: 'mini', onclick: async () => {
        const r = await api('/api/avatar-etapa', { method: 'POST', body: { slug: P.slug, pasta: `etapa ${etapa}`,
          itens: itens.map(({ r, f }) => { const av = avatarDe(r, f); return { rel: (av.passos[av.fonte] || av.passos[0]).img, nome: r.nome }; }) } });
        await api('/api/abrir', { method: 'POST', body: { pasta: r.pasta } });
        toast(`${r.arquivos.length} imagens em avatar/etapa ${etapa} — arraste todas para o Flow`);
      } }, `📁 Juntar imagens da etapa ${etapa}`),
      el('button', { class: 'mini gota', onclick: () => copiar(promptDoBloco(itens)) }, '📋 Copiar prompt do bloco')),
    el('p', { class: 'dica fraca' }, 'Volta do Flow: clique no primeiro avatar e cole os resultados com Ctrl+V, na ordem. Depois de cada colagem, o próximo avatar já fica selecionado.'));

  $('#blocoGrade').replaceChildren(...itens.map(({ r, f }, i) => {
    const c = cfgAvatar(r, f); const av = avatarDe(r, f); const fonte = av.passos[av.fonte] || av.passos[0];
    const ocupado = analisando.has(r.id + f);
    return el('div', { class: 'bl-av' + (i === ativoIdx ? ' ativo' : ''), onclick: () => { avatarAtivo = { r, f }; desenharBloco(); } },
      el('div', { class: 'bl-cab' }, el('b', {}, `${i + 1} · ${r.nome}`), el('span', { class: 'meta' }, `${av.passos.length - 1} etapa(s)`),
        i === ativoIdx && el('span', { class: 'chip' }, 'Ctrl+V cola aqui')),
      el('img', { src: urlArq(fonte.img), title: fonte.img }),
      el('select', { onclick: (e) => e.stopPropagation(), onchange: (e) => { c.base = e.target.value; c.baseManual = true; c.promptEditado = ''; salvarDepois(); desenharBloco(); } },
        ...PRESETS.bases.map((b) => el('option', { value: b.id, selected: c.base === b.id }, `${b.emoji || ''} ${b.nome}${c.sugerido === b.id ? ' ⭐' : ''}`))),
      el('input', { value: c.extra || '', placeholder: 'pedido extra deste avatar', onclick: (e) => e.stopPropagation(),
        onchange: (e) => { c.extra = e.target.value; c.extraManual = true; c.promptEditado = ''; salvarDepois(); } }),
      ia.visao && el('button', { class: 'mini', disabled: ocupado, onclick: (e) => { e.stopPropagation(); analisarAvatar(r, f, { redesenhar: false }); } }, ocupado ? '👁 Analisando…' : '👁 Analisar'),
      resumoAnalise(c.analise));
  }));
}

async function copiarImagem(f) {
  try {
    const blob = await (await fetch(urlArq(f))).blob();
    let png = blob;
    if (blob.type !== 'image/png') {      // a área de transferência só aceita PNG
      const bmp = await createImageBitmap(blob); const cv = document.createElement('canvas');
      cv.width = bmp.width; cv.height = bmp.height; cv.getContext('2d').drawImage(bmp, 0, 0);
      png = await new Promise((ok) => cv.toBlob(ok, 'image/png'));
    }
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
    toast('Imagem copiada — cole no Flow (Ctrl+V)');
  } catch (e) { toast('Não consegui copiar a imagem: ' + e.message, true); }
}

// ---------------------------------------------------------------- editor de presets
function abrirEditorPresets() {
  const box = $('#listaPresets');
  const linha = (tipo, p, i) => el('div', { class: 'preset-ed' },
    el('div', { class: 'linha' },
      tipo === 'bases' && el('input', { value: p.emoji || '', style: 'width:48px', title: 'Emoji', oninput: (e) => (p.emoji = e.target.value) }),
      el('input', { value: p.nome, placeholder: 'Nome', oninput: (e) => (p.nome = e.target.value) }),
      tipo === 'modificadores' && el('label', { class: 'chk', style: 'margin:0;white-space:nowrap' },
        el('input', { type: 'checkbox', checked: !!p.padrao, onchange: (e) => (p.padrao = e.target.checked) }), 'ligado por padrão'),
      el('button', { class: 'mini', title: 'Apagar', onclick: () => { PRESETS[tipo].splice(i, 1); abrirEditorPresets(); } }, '🗑')),
    tipo === 'bases' && el('input', { value: p.descricao || '', placeholder: 'Descrição (aparece ao passar o mouse)', oninput: (e) => (p.descricao = e.target.value) }),
    tipo === 'bases' && el('input', { value: (p.palavras || []).join(', '), placeholder: 'Palavras que fazem o app sugerir este preset (separe por vírgula)',
      oninput: (e) => (p.palavras = e.target.value.split(',').map((s) => s.trim()).filter(Boolean)) }),
    (() => { const t = el('textarea', { rows: tipo === 'bases' ? 5 : 2, spellcheck: 'false' }); t.value = p.prompt; t.oninput = () => (p.prompt = t.value); return t; })());
  PRESETS = JSON.parse(JSON.stringify(PRESETS));
  box.replaceChildren(
    el('div', { class: 'o-tit' }, 'O que fazer (base) — use {perfil}, {ingrediente}, {objeto}'),
    ...PRESETS.bases.map((p, i) => linha('bases', p, i)),
    el('button', { class: 'mini', onclick: () => { PRESETS.bases.push({ id: 'p' + Date.now().toString(36), emoji: '✨', nome: 'Novo preset', descricao: '', palavras: [], prompt: 'Keep the same person...' }); abrirEditorPresets(); } }, '+ Preset'),
    el('div', { class: 'o-tit', style: 'margin-top:16px' }, 'Ajustes (somam ao prompt)'),
    ...PRESETS.modificadores.map((p, i) => linha('modificadores', p, i)),
    el('button', { class: 'mini', onclick: () => { PRESETS.modificadores.push({ id: 'm' + Date.now().toString(36), nome: 'Novo ajuste', padrao: false, prompt: '' }); abrirEditorPresets(); } }, '+ Ajuste'));
  $('#presets').hidden = false;
}
$('#salvarPresets')?.addEventListener('click', async () => {
  try { await api('/api/presets', { method: 'PUT', body: PRESETS }); $('#presets').hidden = true; desenharOrientacoes(); toast('Presets salvos'); }
  catch (e) { toast(e.message, true); }
});
$('#padraoPresets')?.addEventListener('click', () => { if (confirm('Voltar todos os presets ao padrão?')) { PRESETS = JSON.parse(JSON.stringify(PRESETS_PADRAO)); abrirEditorPresets(); } });
$('#fecharPresets')?.addEventListener('click', () => ($('#presets').hidden = true));

// Ctrl+V com imagem: vira resultado do avatar ativo (ou avatar novo do roteiro)
document.addEventListener('paste', async (e) => {
  const item = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith('image/'));
  if (!item) return;
  e.preventDefault();
  if (!P.slug) return toast('Crie ou abra um projeto antes de colar imagens', true);
  const noBloco = !$('#bloco').hidden;
  const r = noBloco && avatarAtivo ? avatarAtivo.r : roteiroAtual();
  const alvo = avatarAtivo?.r === r ? avatarAtivo.f : null;
  if (noBloco && !alvo) return toast('Clique no avatar que vai receber a imagem', true);
  const base = alvo ? (PRESETS.bases.find((b) => b.id === r.avatarCfg?.[alvo]?.base)?.id || 'resultado') : 'avatar';
  // o prompt que gerou esta imagem (do cartão aberto, ou a parte deste avatar no prompt do bloco)
  let promptAgora = '';
  if (alvo) {
    const c = cfgAvatar(r, alvo);
    promptAgora = document.querySelector(`.av-card[data-f="${CSS.escape(alvo)}"] .prompt-av`)?.value
      || montarPrompt({ base: c.base, mods: bloco.mods || [], vars: c.vars, orient: r.orientacoes, extra: [c.extra, bloco.extra].filter(Boolean).join('\n') }, PRESETS);
  }
  try {
    const { arquivo } = await (await fetch(`/api/avatar-colar?slug=${P.slug}&nome=${encodeURIComponent(`${r.nome} - ${base}`)}`, { method: 'POST', body: item.getAsFile() })).json();
    (r.imagens ||= []).push(arquivo);
    if (alvo) {
      (r.resultados ||= []).push(arquivo); (r.origemResultado ||= {})[arquivo] = alvo;
      const av = avatarDe(r, alvo);
      av.passos.push({ img: arquivo, de: av.fonte, preset: base, prompt: promptAgora, data: new Date().toISOString() });
      // lote: os próximos Ctrl+V continuam saindo da mesma etapa; nos outros, a nova imagem vira o ponto de partida
      if (base !== 'lote') av.fonte = av.passos.length - 1;
    }
    // no modo bloco, o próximo avatar já fica pronto para o próximo Ctrl+V
    if (noBloco && alvo) {
      const itens = avataresDoBloco(); const i = itens.findIndex((x) => x.r === r && x.f === alvo);
      if (i >= 0 && i + 1 < itens.length) avatarAtivo = itens[i + 1];
    }
    desenharBloco();
    r.orientacoes ||= {};
    desenharOrientacoes(); salvarDepois();
    toast(`Imagem salva: ${arquivo}`);
  } catch (err) { toast(err.message, true); }
});

// ---------------------------------------------------------------- importar documento do bloco
let IMP = null;                     // { id, arquivo, criativos }
const selImp = new Set();

async function lerDocumento(corpoReq, nome) {
  try {
    const r = await fetch('/api/importar?nome=' + encodeURIComponent(nome), { method: 'POST', body: corpoReq });
    const j = await r.json();
    if (!r.ok) throw new Error(j.erro || 'Não consegui ler o documento');
    IMP = j; selImp.clear();
    $('#impPasso1').hidden = true;
    if (j.tipo === 'livre') return mostrarLivre(j);
    $('#impResumo').textContent = `${j.arquivo}: ${j.criativos.length} criativos · ${j.comentarios} comentários · ${j.imagens} imagens.`;
    $('#impPasso2').hidden = false;
    $('#faixa').value = ''; desenharListaImp(); $('#faixa').focus();
  } catch (e) { toast(e.message, true); }
}

function desenharListaImp() {
  const box = $('#listaCriativos');
  box.replaceChildren(...IMP.criativos.map((c, i) => {
    const sel = selImp.has(i);
    return el('div', { class: 'cr' + (sel ? ' sel' : ''), onclick: () => { sel ? selImp.delete(i) : selImp.add(i); desenharListaImp(); } },
      el('input', { type: 'checkbox', checked: sel, tabindex: -1 }),
      el('b', {}, c.codigo),
      el('span', { class: 'prev', title: c.previa }, `${c.data} · ${c.previa}`),
      el('span', { class: 'sinais' },
        c.imagens.length && el('span', { title: 'Imagens' }, `🖼 ${c.imagens.length}`),
        c.orientacoes.comentarios.length && el('span', { title: 'Comentários' }, `💬 ${c.orientacoes.comentarios.length}`),
        c.avisos.length && el('span', { class: 'av', title: c.avisos.join('\n') }, `⚠ ${c.avisos.length}`)));
  }));
  atualizarNomeImp();
}

// documento livre (VSL): um roteiro só, uma seção por bloco, o que não é fala vai para as orientações
function mostrarLivre(j) {
  const d = j.documento; const o = d.orientacoes;
  $('#impLivre').hidden = false; $('#impPasso2').hidden = true;
  const total = d.secoes.reduce((s, x) => s + x.caracteres, 0);
  $('#livreResumo').textContent = `${j.arquivo}: não é um bloco de criativos, então li como documento livre (VSL). ` +
    `${d.secoes.length} seções · ${total.toLocaleString('pt-BR')} caracteres de fala · ${o.comentarios.length} orientações · ${o.foras.length} trecho(s) fora da narração.`;
  $('#livreNome').value = d.titulo;
  $('#livreSecoes').replaceChildren(...d.secoes.map((s, i) => el('div', { class: 'cr' }, el('span', {}, String(i + 1)), el('b', {}, s.titulo),
    el('span', { class: 'prev' }, `${s.linhas} linhas`), el('span', { class: 'sinais' }, `${s.caracteres.toLocaleString('pt-BR')} car.`))));
  const fora = [...o.foras.map((f) => `⤳ ${f.rotulo} (${f.parte}): ${f.texto}`), ...o.comentarios.map((c) => `✎ ${c.parte}: ${c.texto}`)];
  $('#livreFora').replaceChildren(...(fora.length ? fora.map((t) => el('div', { class: 'cr', style: 'grid-template-columns:1fr' }, el('span', { class: 'prev', title: t }, t)))
    : [el('div', { class: 'cr', style: 'grid-template-columns:1fr' }, el('span', { class: 'prev' }, 'Nada fora da fala.'))]));
}
async function criarDoLivre() {
  const d = IMP.documento; const nome = $('#livreNome').value.trim() || d.titulo;
  $('#criarDoLivre').disabled = true; $('#criarDoLivre').textContent = 'Criando…';
  try {
    sincronizar(); if (P.slug) await salvarAgora().catch(() => {});
    P = novoProjeto(nome);
    P.modo = 'paragrafos';
    const r = P.roteiros[0];
    Object.assign(r, { nome, nomeAuto: false, texto: d.texto, modo: 'paragrafos', orientacoes: d.orientacoes, avisosDoc: d.avisos, imagens: [],
      origem: { arquivo: IMP.arquivo, tipo: 'livre' } });
    P.atual = r.id; P.texto = r.texto; P.blocos = []; reformatar(); r.blocos = P.blocos;
    await garantirSalvo();
    if ($('#livreSalvarImgs').checked && d.imagens.length) {
      const itens = d.imagens.map((im, k) => ({ nome: im.nome, destino: `${nome} - imagem ${k + 1}` }));
      const { salvos } = await api('/api/importar-imagens', { method: 'POST', body: { id: IMP.id, slug: P.slug, itens } });
      r.imagens = salvos.map((s) => s.arquivo);
    }
    aplicarNaTela(); desenharBlocos(); desenharRoteiros();
    await salvarAgora();
    $('#importar').hidden = true;
    toast(`"${nome}" importado: ${d.secoes.length} seções prontas pra voz`);
  } catch (e) { toast(e.message, true); }
  finally { $('#criarDoLivre').disabled = false; $('#criarDoLivre').textContent = 'Criar projeto'; }
}

function selecionadosImp() { return [...selImp].sort((a, b) => a - b).map((i) => IMP.criativos[i]); }
function atualizarNomeImp() {
  const s = selecionadosImp();
  if (s.length && !$('#cMes').value) $('#cMes').value = s[0].mes || '';
  const nome = nomeDoBloco({ nums: s.map((c) => c.num), mes: $('#cMes').value, semana: $('#cSemana').value, bloco: $('#cBloco').value,
    produto: $('#cProduto').value, tema: $('#cTema').value, marca: $('#cMarca').value, formato: $('#cFormato').value });
  $('#nomePrevia').textContent = nome || '—';
  $('#criarDoDoc').disabled = !s.length;
  $('#criarDoDoc').textContent = s.length ? `Criar projeto com ${s.length} criativo${s.length > 1 ? 's' : ''}` : 'Escolha os criativos';
}

async function criarDoDocumento() {
  const sel = selecionadosImp(); if (!sel.length) return;
  const nome = $('#nomePrevia').textContent.replace(/^—$/, '') || 'Bloco ' + sel.map((c) => c.codigo).join('-');
  $('#criarDoDoc').disabled = true; $('#criarDoDoc').textContent = 'Criando…';
  try {
    sincronizar(); if (P.slug) await salvarAgora().catch(() => {});
    P = novoProjeto(nome);
    P.codigo = Object.fromEntries(['Mes', 'Semana', 'Bloco', 'Produto', 'Tema', 'Marca', 'Formato'].map((k) => [k.toLowerCase(), $('#c' + k).value.trim()]));
    P.roteiros = sel.map((c, i) => ({ id: `r${i + 1}-${Date.now().toString(36).slice(-4)}`, n: i + 1, nome: c.codigo, nomeAuto: false,
      texto: c.texto, modo: 'criativo', blocos: [], criado: new Date().toISOString(), riscado: false, prefixo: `r${i + 1}-`,
      orientacoes: c.orientacoes, avisosDoc: c.avisos, imagens: [], origem: { arquivo: IMP.arquivo, num: c.num, data: c.data } }));
    // formata cada criativo (mesmas regras do editor)
    for (const r of P.roteiros) { P.atual = r.id; P.texto = r.texto; P.blocos = []; reformatar(); r.blocos = P.blocos; }
    // o editor volta a apontar para o 1º criativo (senão o salvar copiaria o texto do último para ele)
    P.atual = P.roteiros[0].id; P.texto = P.roteiros[0].texto; P.blocos = P.roteiros[0].blocos;
    await garantirSalvo();
    // imagens → avatar/ ("C90 - avatar.png", "C93 - comentário.png")
    if ($('#salvarImgs').checked) {
      const itens = [];
      for (const [k, c] of sel.entries()) {
        const cont = {};
        for (const im of c.imagens) {
          const tipo = im.campo === 'avatar' ? 'avatar' : im.campo === 'comentario' ? 'comentário' : 'imagem';
          cont[tipo] = (cont[tipo] || 0) + 1;
          itens.push({ nome: im.nome, destino: `${c.codigo} - ${tipo}${cont[tipo] > 1 ? ' ' + cont[tipo] : ''}`, k });
        }
      }
      if (itens.length) {
        const { salvos } = await api('/api/importar-imagens', { method: 'POST', body: { id: IMP.id, slug: P.slug, itens } });
        for (const s of salvos) P.roteiros[itens[s.i].k].imagens.push(s.arquivo);
      }
    }
    carregarRoteiro(P.roteiros[0].id);
    await salvarAgora();
    $('#importar').hidden = true;
    toast(`${sel.length} criativos importados · pasta entrada/Feital Voz/${P.pasta.split(/[\\/]/).pop()}`);
  } catch (e) { toast(e.message, true); }
  finally { atualizarNomeImp(); }
}

// ---------------------------------------------------------------- formatação
function reformatar() {
  const r = roteiroAtual();
  const antigos = Object.fromEntries(P.blocos.map((b) => [b.id, b]));
  const novos = formatarRoteiro(P.texto, P.perfil, {
    modo: P.modo,
    protegidos: P.protegidos.split(',').map((s) => s.trim()).filter(Boolean),
    ajustes: P.ajustes,
  });
  P.blocos = novos.map((b0) => {
    const b = { ...b0, id: (r?.prefixo || '') + b0.id };
    const a = antigos[b.id];
    // edição manual sobrevive enquanto o original daquele bloco não mudar
    if (a?.editado && a.original === b.original) return { ...b, formatado: a.formatado, editado: true };
    return { ...b, editado: false };
  });
  // nome automático: o título do criativo ("CRIATIVO 40"), até você renomear
  if (r?.nomeAuto) {
    const grupos = [...new Set(P.blocos.map((b) => b.grupo).filter(Boolean))];
    r.nome = grupos.length ? (grupos.length > 1 ? `${grupos[0]} a ${grupos.at(-1)}` : grupos[0]) : `Roteiro ${r.n}`;
    desenharRoteiros();
  }
  desenharBlocos();
  salvarDepois();
}

// ---------------------------------------------------------------- diff por palavra
function diffPalavras(a, b) {
  const A = a.split(/(\s+)/), B = b.split(/(\s+)/);
  const n = A.length, m = B.length;
  if (n * m > 400000) return [['=', b]];
  const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--)
    L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out = []; let i = 0, j = 0;
  const push = (t, s) => { const u = out.at(-1); u && u[0] === t ? (u[1] += s) : out.push([t, s]); };
  while (i < n && j < m) {
    if (A[i] === B[j]) { push('=', A[i]); i++; j++; }
    else if (L[i + 1][j] >= L[i][j + 1]) push('-', A[i++]);
    else push('+', B[j++]);
  }
  while (i < n) push('-', A[i++]);
  while (j < m) push('+', B[j++]);
  return out;
}

// ---------------------------------------------------------------- desenho dos blocos
function desenharBlocos() {
  const box = $('#blocos');
  box.replaceChildren();
  if (!P.blocos.length) { box.append(el('p', { class: 'vazio' }, 'Cole um roteiro na coluna da esquerda.')); $('#resumo').textContent = ''; atualizarEstimativa(); return; }
  let grupo = null;
  for (const b of P.blocos) {
    if (b.grupo && b.grupo !== grupo) { grupo = b.grupo; box.append(el('div', { class: 'grupo-titulo' }, b.grupo)); }
    box.append(cartaoBloco(b));
  }
  const total = P.blocos.reduce((s, b) => s + b.formatado.length, 0);
  const mud = P.blocos.reduce((s, b) => s + b.mudancas.length, 0);
  $('#resumo').textContent = `${P.blocos.length} blocos · ${total.toLocaleString('pt-BR')} caracteres · ${mud} ajustes`;
  atualizarEstimativa();
}

function cartaoBloco(b) {
  const vista = vistaBloco[b.id] || 'texto';
  const card = el('div', { class: 'bloco' + (gerando.has(b.id) ? ' gerando' : ''), id: 'b-' + b.id });

  const btnVista = (v, rot) => el('button', { class: vista === v ? 'sel' : '', onclick: () => { vistaBloco[b.id] = v; card.replaceWith(cartaoBloco(b)); } }, rot);
  const acoes = el('div', { class: 'acoes' },
    !b.link && ia.ok && ia.instalado && el('button', { class: 'mini', disabled: conectando.has(b.id),
      title: 'IA local liga frases picotadas (só pontuação e conectivos curtos)', onclick: () => conectar(b) },
      conectando.has(b.id) ? 'Pensando…' : '✨ Conectar'),
    el('button', { class: 'mini', title: 'Copiar texto formatado', onclick: () => copiar(b.formatado) }, 'Copiar'),
    !b.link && el('button', { class: 'mini', title: 'Mandar este bloco para a fila de geração', onclick: () => adicionarNaFila([[roteiroAtual(), b]]) }, '⊕ Fila'),
    (P.perfil === 'elevenlabs' || (ehMM() && mm.ok)) && !b.link && el('button', { class: 'mini gota', disabled: gerando.has(b.id) || !vozAtual(), onclick: () => gerar(b) },
      gerando.has(b.id) ? 'Gerando…' : (P.versoes[b.id]?.length ? 'Gerar de novo' : 'Gerar')));
  card.append(el('div', { class: 'bloco-cab' },
    el('span', { class: 'parte ' + b.parte }, b.parte),
    b.link && el('span', { class: 'chip' }, '🔗 link'),
    el('span', { class: 'meta' }, `${b.formatado.length} caracteres`),
    b.editado && el('span', { class: 'editado', title: 'Você editou este bloco à mão' }, '✎ editado'),
    el('div', { class: 'vista' }, btnVista('texto', 'Texto'), btnVista('diff', 'O que mudou')),
    acoes));

  if (vista === 'diff') {
    const d = el('div', { class: 'diff' });
    for (const [t, s] of diffPalavras(b.original, b.formatado)) d.append(t === '=' ? s : el(t === '+' ? 'ins' : 'del', {}, s));
    card.append(d);
  } else {
    const ta = el('textarea', { class: 'formatado', spellcheck: 'true', lang: 'pt-BR' });
    ta.value = b.formatado;
    ta.addEventListener('input', () => {
      b.formatado = ta.value; b.editado = true;
      card.querySelector('.meta').textContent = `${b.formatado.length} caracteres`;
      salvarDepois(); atualizarEstimativa();
    });
    card.append(ta);
  }

  const prop = propostas[b.id];
  if (prop) {
    const d = el('div', { class: 'diff' });
    for (const [t, s] of diffPalavras(b.formatado, prop.texto)) d.append(t === '=' ? s : el(t === '+' ? 'ins' : 'del', {}, s));
    const fechar = () => { delete propostas[b.id]; redesenhar(b); };
    card.append(el('div', { class: 'proposta' + (prop.val.ok ? '' : ' recusada') },
      el('div', { class: 'proposta-cab' }, prop.val.igual ? '✨ A IA achou que não precisa ligar nada' :
        prop.val.ok ? '✨ Sugestão da IA (passou na trava)' : '⛔ A IA passou do limite'),
      !prop.val.igual && d,
      ...prop.val.problemas.map((p) => el('div', { class: 'problema' }, p)),
      el('div', { class: 'proposta-acoes' },
        !prop.val.igual && el('button', { class: prop.val.ok ? 'mini gota' : 'mini', onclick: () => {
          b.formatado = prop.texto; b.editado = true; delete propostas[b.id];
          redesenhar(b); salvarDepois(); atualizarEstimativa();
        } }, prop.val.ok ? 'Aceitar' : 'Aceitar mesmo assim'),
        el('button', { class: 'mini', onclick: fechar }, prop.val.igual ? 'Ok' : 'Descartar'))));
  }

  const chips = el('div', { class: 'chips' });
  const porTipo = {};
  for (const m of b.mudancas) porTipo[m.tipo] = (porTipo[m.tipo] || 0) + 1;
  for (const [t, n] of Object.entries(porTipo)) chips.append(el('span', { class: 'chip', title: b.mudancas.filter((m) => m.tipo === t).map((m) => `${m.de} → ${m.para}`).join('\n') }, `${t} ×${n}`));
  for (const a of b.avisos) chips.append(el('span', { class: 'chip aviso' }, '⚠ ' + a));
  if (chips.childNodes.length) card.append(chips);

  const vs = P.versoes[b.id] || [];
  if (vs.length) {
    const lista = el('div', { class: 'versoes' });
    for (const v of [...vs].reverse()) {
      const escolhida = P.escolhidas[b.id] === v.n;
      lista.append(el('div', { class: 'versao' + (escolhida ? ' escolhida' : '') },
        el('button', { class: 'estrela', title: escolhida ? 'Esta vai para a exportação' : 'Usar esta na exportação', onclick: () => escolher(b.id, v.n) }, escolhida ? '★' : '☆'),
        el('span', { class: 'info' }, `v${v.n} · ${v.vozNome || 'voz'}${v.duracao ? ' · ' + v.duracao.toFixed(1) + 's' : ''}${v.pontos ? ' · ' + v.pontos + ' pts' : ''}`),
        miniPlayer(`/audio/${P.slug}/${v.arquivo}`, v.duracao),
        CFG.recursos.whisper && CFG.recursos.ffmpeg && el('button', { class: 'mini' + (frasesAbertas === b.id + ':' + v.n ? ' sel' : ''), title: 'Ver as frases deste áudio e refazer só uma',
          onclick: () => { frasesAbertas = frasesAbertas === b.id + ':' + v.n ? null : b.id + ':' + v.n; redesenhar(b); } }, '≡ Frases'),
        v.base && el('span', { class: 'meta', title: `Feita a partir da v${v.base.de}` }, `↻ frase ${v.base.frase}`),
        v.texto !== b.formatado && el('span', { class: 'desatualizada', title: 'O texto do bloco mudou depois desta geração' }, 'texto antigo')));
      if (frasesAbertas === b.id + ':' + v.n) lista.append(painelFrases(b, v));
    }
    card.append(lista);
  }
  return card;
}

// ---------------------------------------------------------------- ≡ frases: ouvir uma por uma e refazer só a que ficou ruim
let frasesAbertas = null;           // "blocoId:n"
const frasesCache = {};             // "blocoId:n" -> [{i, texto, ini, fim}] | 'carregando' | {erro}
function painelFrases(b, v) {
  const k = b.id + ':' + v.n; const fr = frasesCache[k];
  const box = el('div', { class: 'frases' });
  if (!fr) {
    frasesCache[k] = 'carregando';
    api('/api/frases', { method: 'POST', body: { slug: P.slug, blocoId: b.id, n: v.n } })
      .then((r) => { frasesCache[k] = r.frases; }).catch((e) => { frasesCache[k] = { erro: e.message }; })
      .finally(() => redesenhar(b));
  }
  if (!fr || fr === 'carregando') return el('div', { class: 'frases' }, el('span', { class: 'meta' }, '⏳ Separando as frases (o whisper está ouvindo o áudio, uns 5–15 s)…'));
  if (fr.erro) return el('div', { class: 'frases' }, el('span', { class: 'o-av' }, '⚠ ' + fr.erro));
  const src = `/audio/${P.slug}/${v.arquivo}`;
  for (const f of fr) {
    const inp = el('input', { value: f.texto, spellcheck: 'true', lang: 'pt-BR', title: 'Pode corrigir o texto antes de refazer' });
    const btn = el('button', { class: 'mini gota', title: 'Gera só esta frase de novo (mesma voz) e cola no lugar, numa versão nova' }, '↻ Refazer');
    btn.onclick = async () => {
      btn.disabled = true; btn.textContent = 'Refazendo…';
      try {
        const nova = await api('/api/refazer-frase', { method: 'POST', body: { slug: P.slug, blocoId: b.id, n: v.n, i: f.i, texto: inp.value } });
        (P.versoes[b.id] ||= []).push(nova);
        if (v.texto === b.formatado && inp.value.trim() !== f.texto) { b.formatado = nova.texto; b.editado = true; salvarDepois(); }
        frasesAbertas = b.id + ':' + nova.n;
        if (nova.motor === 'minimax') atualizarPontosMM(); else atualizarCreditos();
        toast(`v${nova.n}: frase ${f.i + 1} refeita — compare com a v${v.n}`);
        redesenhar(b);
      } catch (e) { toast(e.message, true); btn.disabled = false; btn.textContent = '↻ Refazer'; }
    };
    box.append(el('div', { class: 'frase' }, el('span', { class: 'frase-n' }, f.i + 1), miniPlayer(src, null, f.ini, f.fim), inp, btn));
  }
  return box;
}

// ---------------------------------------------------------------- ações
async function copiar(txt) {
  await navigator.clipboard.writeText(txt);
  toast('Copiado');
}
const falados = () => P.blocos.filter((b) => !b.link);
const copiarTudo = () => copiar(falados().map((b) => b.formatado).join('\n\n'));

async function garantirSalvo() {
  if (!P.nome.trim()) { P.nome = 'Projeto ' + new Date().toLocaleString('pt-BR').replace(/[/:]/g, '-'); $('#nomeProj').value = P.nome; }
  if (!P.slug) P.slug = fazerSlug(P.nome) + '-' + Date.now().toString(36).slice(-4);
  await salvarAgora();
}

// "01 - CRIATIVO 40 - H1" (sem repetir o grupo quando ele já é o nome do roteiro)
function rotuloBloco(b, r = roteiroAtual()) {
  return [nn(r.n), r.nome, b.grupo !== r.nome && b.grupo, b.parte].filter(Boolean).join(' - ');
}

// configuração de geração: { motor, voz, vozNome, modelo, speed, emocao, stability, similarity }
const cfgAtual = () => ehMM()
  ? { motor: 'minimax', voz: P.mmVoz, vozNome: P.mmVozNome, modelo: P.mmModelo, speed: P.mmSpeed, emocao: P.mmEmocao, idioma: P.mmIdioma || 'pt' }
  : { motor: 'elevenlabs', voz: P.voz, vozNome: P.vozNome, modelo: P.modelo, stability: P.stability, similarity: P.similarity };

// gera um bloco de qualquer roteiro com qualquer configuração (usado pelo botão Gerar e pela fila)
async function gerarBloco(r, b, cfg) {
  if (!cfg.voz) throw new Error('Escolha uma voz');
  const comum = { slug: P.slug, blocoId: b.id, texto: b.formatado, rotulo: rotuloBloco(b, r), roteiroId: r.id };
  const v = await api('/api/gerar', { method: 'POST', body: cfg.motor === 'minimax'
    ? { ...comum, motor: 'minimax', voz: cfg.voz, vozNome: cfg.vozNome, modelo: cfg.modelo, speed: cfg.speed, emotion: cfg.emocao, idioma: cfg.idioma || P.mmIdioma || 'pt' }
    : { ...comum, motor: 'elevenlabs', voz: cfg.voz, vozNome: cfg.vozNome, modelo: cfg.modelo, stability: cfg.stability, similarity: cfg.similarity } });
  (P.versoes[b.id] ||= []).push(v);
  if (!P.escolhidas[b.id]) P.escolhidas[b.id] = v.n;
  if (v.motor === 'minimax') atualizarPontosMM(); else atualizarCreditos();
  if (r.id === P.atual) redesenhar(b);
  return v;
}

// motor que gera de verdade: MiniMax (pela API) ou ElevenLabs
const ehMM = () => P.perfil === 'minimax';
const vozAtual = () => (ehMM() ? P.mmVoz : P.voz);
const nomeVozAtual = () => (ehMM() ? P.mmVozNome : P.vozNome);
// US$ por 1.000 caracteres (MiniMax, pagamento por uso) — no pacote vira "pontos"
const MM_USD = { 'speech-2.6-hd': 0.1, 'speech-2.8-hd': 0.1, 'speech-02-hd': 0.1, 'speech-2.6-turbo': 0.06, 'speech-2.8-turbo': 0.06 };

async function gerar(b) {
  if (!vozAtual()) return toast('Escolha uma voz primeiro', true);
  await garantirSalvo();
  gerando.add(b.id); redesenhar(b);
  try { await gerarBloco(roteiroAtual(), b, cfgAtual()); }
  catch (e) { toast(e.message, true); throw e; }
  finally { gerando.delete(b.id); redesenhar(b); }
}

// ---------------------------------------------------------------- 🧾 fila de geração (estilo encoder)
let filaRodando = false, filaPausar = false;
const achar = (it) => { const r = P.roteiros.find((x) => x.id === it.roteiroId); return [r, r?.blocos?.find((b) => b.id === it.blocoId)]; };
const chaveVoz = (c) => `${c.motor === 'minimax' ? 'mm' : 'el'}:${c.voz}`;
function cfgDaChave(ch, base = {}) {
  const [m, ...resto] = ch.split(':'); const id = resto.join(':');
  if (m === 'mm') {
    const v = [...mm.clones, ...(mm.extras || []), ...(mm.catalogo || []), ...mm.sistema].find((x) => x.id === id);
    return { motor: 'minimax', voz: id, vozNome: v ? (v.nome || rotuloClone(v)) : id,
      modelo: base.motor === 'minimax' ? base.modelo : P.mmModelo, speed: base.speed ?? P.mmSpeed, emocao: base.emocao ?? P.mmEmocao, idioma: idiomaDaVoz(id) || P.mmIdioma || 'pt' };
  }
  const v = vozes.find((x) => x.id === id);
  return { motor: 'elevenlabs', voz: id, vozNome: v?.nome || id, modelo: base.motor === 'elevenlabs' ? base.modelo : P.modelo, stability: P.stability, similarity: P.similarity };
}
function seletorVoz(valor, onchange) {
  const op = (ch, nome) => el('option', { value: ch, selected: ch === valor }, nome);
  const favs = (mm.catalogo || []).filter((v) => v.id in (mm.favoritas || {}));
  return el('select', { onchange: (e) => onchange(e.target.value) },
    mm.ok && el('optgroup', { label: 'MiniMax · suas vozes' }, ...mm.clones.filter((v) => v.nome).map((v) => op('mm:' + v.id, v.nome)), ...(mm.extras || []).map((v) => op('mm:' + v.id, v.nome))),
    favs.length && el('optgroup', { label: 'MiniMax · ★ favoritas' }, ...favs.map((v) => op('mm:' + v.id, v.nome))),
    mm.ok && el('optgroup', { label: 'MiniMax · prontas' }, ...(mm.catalogo || []).map((v) => op('mm:' + v.id, v.nome))),
    vozes.length && el('optgroup', { label: 'ElevenLabs' }, ...vozes.map((v) => op('el:' + v.id, v.nome))));
}
function adicionarNaFila(pares) {
  P.fila ||= [];
  let n = 0;
  for (const [r, b] of pares) {
    if (b.link || P.fila.some((x) => x.blocoId === b.id && x.status === 'aguardando')) continue;
    P.fila.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), roteiroId: r.id, blocoId: b.id,
      cfg: { ...(r.cfgFila || cfgAtual()) }, status: 'aguardando' });
    n++;
  }
  salvarDepois(); atualizarBotaoFila(); if (!$('#fila').hidden) desenharFila();
  toast(n ? `${n} na fila` : 'Esses blocos já estão na fila');
}
const paresDoRoteiro = (r) => (r.blocos || []).filter((b) => !b.link).map((b) => [r, b]);
function atualizarBotaoFila() {
  const n = (P.fila || []).filter((x) => x.status === 'aguardando').length;
  $('#btnFila').textContent = filaRodando ? `🧾 Fila (gerando… ${n})` : `🧾 Fila${n ? ` (${n})` : ''}`;
}
function custoItem(it, b) {
  const c = b?.formatado.length || 0;
  return it.cfg.motor === 'minimax' ? { pts: Math.round(c * (/turbo/.test(it.cfg.modelo) ? 0.6 : 1)) } : { cred: Math.round(c * (CUSTO[it.cfg.modelo] ?? 1)) };
}

function desenharFila() {
  const fila = P.fila || [];
  const esperando = fila.filter((x) => x.status === 'aguardando');
  let pts = 0, cred = 0, chars = 0;
  for (const it of esperando) { const [, b] = achar(it); const c = custoItem(it, b); pts += c.pts || 0; cred += c.cred || 0; chars += b?.formatado.length || 0; }
  $('#filaResumo').textContent = esperando.length
    ? `${esperando.length} aguardando · ${chars.toLocaleString('pt-BR')} caracteres · ${pts ? pts.toLocaleString('pt-BR') + ' pontos MiniMax' : ''}${pts && cred ? ' + ' : ''}${cred ? cred.toLocaleString('pt-BR') + ' créditos ElevenLabs' : ''}`
    : 'Nada aguardando.';
  $('#filaGerar').textContent = filaRodando ? '⏸ Pausar depois deste' : '▶ Gerar fila';
  $('#filaGerar').disabled = !filaRodando && !esperando.length;

  const ST = { aguardando: '⏳ aguardando', gerando: '⚙ gerando…', pronto: '✓ pronto', erro: '⚠ erro' };
  $('#filaLista').replaceChildren(...(fila.length ? fila.map((it) => {
    const [r, b] = achar(it);
    if (!r || !b) return el('div', { class: 'fila-item erro' }, 'Bloco não existe mais', el('button', { class: 'mini', onclick: () => { P.fila = P.fila.filter((x) => x !== it); desenharFila(); salvarDepois(); } }, '✕'));
    const v = it.n ? (P.versoes[b.id] || []).find((x) => x.n === it.n) : null;
    const editavel = it.status === 'aguardando' || it.status === 'erro';
    const modelos = it.cfg.motor === 'minimax'
      ? [['speech-2.6-hd', '2.6 HD'], ['speech-2.6-turbo', '2.6 Turbo'], ['speech-2.8-hd', '2.8 HD'], ['speech-2.8-turbo', '2.8 Turbo'], ['speech-02-hd', '02 HD']]
      : [['eleven_v4', 'v4'], ['eleven_multilingual_v2', 'Multilingual v2'], ['eleven_flash_v2_5', 'Flash 2.5']];
    return el('div', { class: `fila-item ${it.status}` },
      el('div', { class: 'fila-quem' }, el('b', {}, `${r.nome} · ${b.parte}`), el('small', {}, `${b.formatado.length} car.`)),
      editavel ? seletorVoz(chaveVoz(it.cfg), (ch) => {
        it.cfg = cfgDaChave(ch, it.cfg);
        // a voz vale para o criativo inteiro (um avatar = uma voz)
        if ($('#filaPorCriativo').checked) for (const o of fila) if (o.roteiroId === it.roteiroId && o.status === 'aguardando') o.cfg = { ...it.cfg };
        r.cfgFila = { ...it.cfg }; salvarDepois(); desenharFila();
      }) : el('span', { class: 'meta' }, it.cfg.vozNome),
      editavel ? el('select', { onchange: (e) => { it.cfg.modelo = e.target.value; salvarDepois(); desenharFila(); } },
        ...modelos.map(([val, rot]) => el('option', { value: val, selected: it.cfg.modelo === val }, rot))) : el('span', { class: 'meta' }, it.cfg.modelo),
      el('span', { class: 'fila-st', title: it.erro || '' }, ST[it.status] + (it.erro ? ': ' + it.erro.slice(0, 60) : '')),
      v ? el('div', { class: 'fila-res' }, miniPlayer(`/audio/${P.slug}/${v.arquivo}`, v.duracao),
        el('button', { class: 'estrela', style: P.escolhidas[b.id] === v.n ? 'color:#ffd36b' : '', title: 'Usar esta na exportação', onclick: () => { escolher(b.id, v.n); desenharFila(); } }, P.escolhidas[b.id] === v.n ? '★' : '☆'))
        : el('span'),
      el('div', { class: 'fila-acoes' },
        it.status !== 'aguardando' && it.status !== 'gerando' && el('button', { class: 'mini', title: 'Gerar de novo (volta para a fila)', onclick: () => { it.status = 'aguardando'; it.n = null; it.erro = ''; salvarDepois(); desenharFila(); atualizarBotaoFila(); } }, '↻'),
        it.status !== 'gerando' && el('button', { class: 'mini', title: 'Tirar da fila', onclick: () => { P.fila = P.fila.filter((x) => x !== it); salvarDepois(); desenharFila(); atualizarBotaoFila(); } }, '✕')));
  }) : [el('p', { class: 'hist-vazio' }, 'Fila vazia. Use ⊕ nos blocos, "⊕ Criativo na fila" ou "⊕ Projeto inteiro".')]));
}

async function rodarFila() {
  if (filaRodando) { filaPausar = true; desenharFila(); return; }
  await garantirSalvo();
  filaRodando = true; filaPausar = false; atualizarBotaoFila(); desenharFila();
  let ultimoMM = 0;
  try {
    for (const it of P.fila) {
      if (filaPausar) break;
      if (it.status !== 'aguardando') continue;
      const [r, b] = achar(it); if (!r || !b) continue;
      if (it.cfg.motor === 'minimax') { const espera = 6500 - (Date.now() - ultimoMM); if (espera > 0) await new Promise((ok) => setTimeout(ok, espera)); ultimoMM = Date.now(); }
      it.status = 'gerando'; desenharFila();
      try { const v = await gerarBloco(r, b, it.cfg); it.status = 'pronto'; it.n = v.n; it.erro = ''; }
      catch (e) { it.status = 'erro'; it.erro = e.message; }
      salvarDepois(); desenharFila(); atualizarBotaoFila();
    }
  } finally { filaRodando = false; filaPausar = false; atualizarBotaoFila(); desenharFila(); }
  const erros = P.fila.filter((x) => x.status === 'erro').length;
  toast(erros ? `Fila terminou com ${erros} erro(s)` : 'Fila concluída ✓', !!erros);
}

async function gerarTodos() {
  const pendentes = falados().filter((b) => !(P.versoes[b.id] || []).some((v) => v.texto === b.formatado));
  if (!pendentes.length) return toast('Todos os blocos já têm áudio com o texto atual');
  const chars = pendentes.reduce((s, b) => s + b.formatado.length, 0);
  const custo = ehMM()
    ? `${chars} caracteres (≈ US$ ${(chars / 1000 * (MM_USD[P.mmModelo] ?? 0.1)).toFixed(2)} no pagamento por uso; no pacote, sai dos pontos)`
    : `${chars} caracteres ≈ ${Math.round(chars * (CUSTO[P.modelo] ?? 1))} créditos`;
  if (!confirm(`Gerar ${pendentes.length} blocos com "${nomeVozAtual()}" (${ehMM() ? 'MiniMax' : 'ElevenLabs'})?\n${custo}.`)) return;
  for (const b of pendentes) { try { await gerar(b); } catch { break; } }
}

async function conectar(b) {
  conectando.add(b.id); redesenhar(b);
  try {
    const { sugestao } = await api('/api/conectar', { method: 'POST', body: { texto: b.formatado } });
    propostas[b.id] = { texto: sugestao, val: validarConexao(b.formatado, sugestao) };
  } catch (e) { toast(e.message, true); }
  finally { conectando.delete(b.id); redesenhar(b); }
}

function redesenhar(b) { const c = document.getElementById('b-' + b.id); if (c) c.replaceWith(cartaoBloco(b)); }

async function escolher(id, n) {
  P.escolhidas[id] = n;
  redesenhar(P.blocos.find((b) => b.id === id));
  await api('/api/escolher', { method: 'POST', body: { slug: P.slug, blocoId: id, n } }).catch((e) => toast(e.message, true));
}

async function exportar() {
  if (!P.slug) return toast('Nada gerado ainda', true);
  try {
    await salvarAgora();
    const r = await api('/api/exportar', { method: 'POST', body: { slug: P.slug } });
    toast(`${r.arquivos} áudios ★ copiados para audios/escolhidos`);
    await api('/api/abrir', { method: 'POST', body: { pasta: r.pasta } });
  } catch (e) { toast(e.message, true); }
}

// ---------------------------------------------------------------- salvar / abrir
let tSalvar;
function salvarDepois() {
  $('#salvo').textContent = 'alterado…'; clearTimeout(tSalvar);
  // roteiro colado num projeto sem nome: cria o projeto sozinho para não perder nada
  tSalvar = setTimeout(() => (P.slug ? salvarAgora() : P.texto.trim() && garantirSalvo()), 900);
}
async function salvarAgora() {
  clearTimeout(tSalvar);
  if (!P.slug) return;
  sincronizar();
  const { versoes, texto, blocos, ...resto } = P;
  const r = await api('/api/projeto?slug=' + P.slug, { method: 'PUT', body: resto });
  const nova = !P.pasta && r.pasta;
  P.pasta = r.pasta;
  for (const ro of P.roteiros) if (r.arquivosTexto?.[ro.id]) ro.arquivoTexto = r.arquivosTexto[ro.id];
  if (nova) toast('Pasta criada: entrada/Feital Voz/' + r.pasta.split(/[\\/]/).pop());
  $('#salvo').textContent = 'salvo ✓';
  localStorage.setItem('fv-ultimo', P.slug);
  carregarLista();
}

async function carregarLista() {
  const lista = await api('/api/projetos');
  const s = $('#listaProj');
  s.replaceChildren(el('option', { value: '' }, lista.length ? 'Abrir projeto…' : 'Nenhum projeto salvo'),
    ...lista.map((p) => el('option', { value: p.slug, selected: p.slug === P.slug }, p.nome || p.slug)));
}

async function abrir(slug) {
  const p = await api('/api/projeto?slug=' + encodeURIComponent(slug));
  P = { ...novoProjeto(), ...p, slug };
  if (!p.roteiros?.length) {   // projeto antigo (um roteiro só): vira o Roteiro 1, sem mudar os ids dos blocos
    const grupos = [...new Set((p.blocos || []).map((b) => b.grupo).filter(Boolean))];
    P.roteiros = [{ id: 'r1', n: 1, nome: grupos[0] || 'Roteiro 1', nomeAuto: true, texto: p.texto || '', modo: p.modo || 'criativo',
      blocos: p.blocos || [], criado: p.atualizado || new Date().toISOString(), riscado: false, prefixo: '' }];
    P.atual = 'r1';
  }
  const r = roteiroAtual(); P.atual = r.id;
  P.texto = r.texto; P.blocos = r.blocos; P.modo = r.modo || P.modo;
  for (const it of P.fila || []) if (it.status === 'gerando') it.status = 'aguardando';   // app fechado no meio da fila
  atualizarBotaoFila();
  aplicarNaTela();
  desenharBlocos(); desenharRoteiros();
  localStorage.setItem('fv-ultimo', slug);
}

function aplicarNaTela() {
  $('#nomeProj').value = P.nome;
  $('#texto').value = P.texto;
  $('#protegidos').value = P.protegidos;
  for (const b of $('#modo').children) b.classList.toggle('sel', b.dataset.v === P.modo);
  for (const b of $('#perfil').children) b.classList.toggle('sel', b.dataset.v === P.perfil);
  for (const m of ['minimax', 'elevenlabs', 'local']) $('#motor-' + m).hidden = m !== P.perfil;
  $('#modelo').value = P.modelo; $('#stability').value = P.stability; $('#similarity').value = P.similarity;
  $('#vStab').textContent = P.stability; $('#vSim').textContent = P.similarity;
  if (vozes.length) $('#voz').value = P.voz;
  $('#mmApi').hidden = !mm.ok;
  if (mm.ok) $('#mmVoz').value = P.mmVoz || '';
  $('#mmIdioma').value = P.mmIdioma || 'pt'; $('#mmModelo').value = P.mmModelo || 'speech-2.6-hd'; $('#mmSpeed').value = P.mmSpeed || 1; $('#vMmSpeed').textContent = P.mmSpeed || 1;
  $('#mmEmocao').value = P.mmEmocao || 'auto';
  desenharAjustes();
}

// ---------------------------------------------------------------- regras do perfil (ajustes)
function desenharAjustes() {
  const o = { ...PERFIS[P.perfil], ...P.ajustes };
  const set = (k, v) => { P.ajustes = { ...P.ajustes, [k]: v }; reformatar(); };
  const chk = (k, rot) => el('label', { class: 'chk' }, el('input', { type: 'checkbox', checked: !!o[k], onchange: (e) => set(k, e.target.checked) }), rot);
  const ret = el('select', { onchange: (e) => set('reticencias', e.target.value) },
    ...[['ponto', 'viram ponto'], ['virgula', 'viram vírgula'], ['manter', 'ficam como estão']].map(([v, r]) => el('option', { value: v, selected: o.reticencias === v }, r)));
  const max = el('input', { type: 'number', min: 1, max: 8, value: o.maxPalavrasFragmento, style: 'width:56px', onchange: (e) => set('maxPalavrasFragmento', +e.target.value) });
  $('#ajustes').replaceChildren(
    el('label', { class: 'chk' }, 'Reticências ', ret),
    chk('numerosPorExtenso', 'Números, preços e % por extenso'),
    el('label', { class: 'chk' }, 'Frases curtas ', el('select', { onchange: (e) => set('juntarFragmentos', e.target.value === 'nao' ? false : e.target.value) },
      ...[['nao', 'nunca grudar'], ['conservador', 'grudar só se óbvio'], ['sempre', 'grudar sempre']].map(([v, r]) =>
        el('option', { value: v, selected: (o.juntarFragmentos === true ? 'conservador' : o.juntarFragmentos || 'nao') === v }, r)))),
    el('label', { class: 'chk' }, 'Frase curta = até ', max, ' palavras'),
    chk('fecharComPonto', 'Toda frase fecha com ponto'),
    el('button', { class: 'mini', style: 'margin-top:10px', onclick: () => { P.ajustes = {}; desenharAjustes(); reformatar(); } }, `Voltar ao padrão ${PERFIS[P.perfil].nome}`));
}

// ---------------------------------------------------------------- ElevenLabs
async function carregarVozes() {
  try { vozes = await api('/api/vozes'); } catch { vozes = []; }
  const s = $('#voz');
  const rot = { cloned: 'Suas clonadas', professional: 'Biblioteca', generated: 'Criadas', premade: 'Padrão ElevenLabs' };
  const grupos = {};
  for (const v of vozes) (grupos[v.categoria] ||= []).push(v);
  s.replaceChildren(el('option', { value: '' }, vozes.length ? 'Escolha a voz…' : 'Sem acesso à ElevenLabs'),
    ...Object.entries(grupos).map(([c, vs]) => el('optgroup', { label: rot[c] || c }, ...vs.map((v) => el('option', { value: v.id }, v.nome)))));
  s.value = P.voz || '';
}
async function atualizarCreditos() {
  const e = await api('/api/estado').catch(() => ({}));
  $('#creditos').replaceChildren(e.eleven
    ? el('span', {}, 'ElevenLabs: ', el('b', {}, (e.creditosLimite - e.creditosUsados).toLocaleString('pt-BR')), ' créditos')
    : 'ElevenLabs desconectada');
}
function atualizarEstimativa() {
  const chars = falados().reduce((s, b) => s + b.formatado.length, 0);
  $('#estimativa').textContent = chars ? `Roteiro todo: ${chars} caracteres ≈ ${Math.round(chars * (CUSTO[P.modelo] ?? 1))} créditos no ${$('#modelo').selectedOptions[0]?.text.split(' (')[0]}.` : '';
  $('#mmEstimativa').textContent = chars ? `Roteiro todo: ${chars} caracteres (≈ US$ ${(chars / 1000 * (MM_USD[P.mmModelo] ?? 0.1)).toFixed(2)} no pagamento por uso; no pacote, sai dos pontos).` : '';
}

// ---------------------------------------------------------------- MiniMax (API)
let mm = { ok: false, clones: [], sistema: [] };
const rotuloClone = (v) => v.nome || `Clone de ${new Date(v.data).toLocaleDateString('pt-BR')} (${v.id.slice(11, 19)})`;
async function carregarVozesMM() {
  mm = await api('/api/minimax/vozes').catch(() => ({ ok: false, clones: [], sistema: [] }));
  const s = $('#mmVoz');
  const comNome = mm.clones.filter((v) => v.nome), semNome = mm.clones.filter((v) => !v.nome);
  const favs = (mm.catalogo || []).filter((v) => v.id in (mm.favoritas || {}));
  s.replaceChildren(el('option', { value: '' }, mm.ok ? 'Escolha a voz…' : 'MiniMax sem chave'),
    comNome.length && el('optgroup', { label: 'Suas vozes' }, ...comNome.map((v) => el('option', { value: v.id }, v.nome))),
    favs.length && el('optgroup', { label: '★ Favoritas' }, ...favs.map((v) => el('option', { value: v.id }, v.nome))),
    mm.extras?.length && el('optgroup', { label: 'Da biblioteca do site' }, ...mm.extras.map((v) => el('option', { value: v.id }, v.nome))),
    mm.ok && el('option', { value: '__add' }, '＋ Adicionar voz da biblioteca (pelo ID)…'),
    semNome.length && el('optgroup', { label: 'Clonadas sem nome (✏ para nomear)' }, ...semNome.map((v) => el('option', { value: v.id }, rotuloClone(v)))),
    mm.sistema.length && el('optgroup', { label: 'Prontas em português' }, ...mm.sistema.map((v) => el('option', { value: v.id }, v.nome))),
    (mm.catalogo || []).some((v) => v.idioma === 'Spanish') && el('optgroup', { label: 'Prontas em espanhol' },
      ...mm.catalogo.filter((v) => v.idioma === 'Spanish').map((v) => el('option', { value: v.id }, v.nome))),
    (mm.catalogo || []).some((v) => v.idioma !== 'Portuguese' && v.idioma !== 'Spanish') && el('optgroup', { label: 'Prontas em inglês / outras (falam português)' },
      ...mm.catalogo.filter((v) => v.idioma !== 'Portuguese' && v.idioma !== 'Spanish').map((v) => el('option', { value: v.id }, v.nome))));
  s.value = P.mmVoz || '';
  $('#mmApi').hidden = !mm.ok;
}
async function atualizarPontosMM() {
  const u = await api('/api/minimax/uso').catch(() => null);
  const b = $('#mmPontos'); b.hidden = !u?.ok; if (!u?.ok) return;
  const pct = u.cota ? Math.min(100, (u.usados / u.cota) * 100) : 0;
  b.replaceChildren('MiniMax: ', el('b', {}, u.restam.toLocaleString('pt-BR')), ` de ${u.cota.toLocaleString('pt-BR')} pontos`,
    el('span', { class: 'barra-pts' }, el('span', { style: `width:${pct.toFixed(1)}%` })));
  b.classList.toggle('alerta', u.restam < u.cota * 0.1);
  b.title = `Usados pelo app desde ${new Date(u.inicio).toLocaleDateString('pt-BR')}: ${u.usados.toLocaleString('pt-BR')} pontos em ${u.geracoes} gerações.\n` +
    (u.ultimos.length ? 'Últimas: ' + u.ultimos.map((r) => `${r.pontos} (${r.voz})`).join(', ') + '\n' : '') +
    'Conta só o que foi gerado pelo Feital Voz (não o que você gerar no site). Clique para ajustar a cota e o dia de renovação.';
}
$('#mmPontos').addEventListener('click', async () => {
  const u = await api('/api/minimax/uso');
  const cota = prompt('Quantos pontos o seu pacote dá por mês? (Starter = 100000, Standard = 300000…)', u.cota);
  if (cota == null) return;
  const dia = prompt('Em que dia do mês o pacote renova? (o dia em que você assinou)', u.diaRenovacao);
  if (dia == null) return;
  await api('/api/minimax/uso', { method: 'PUT', body: { cota: +String(cota).replace(/\D/g, ''), diaRenovacao: +dia } });
  atualizarPontosMM();
});

// ---------------------------------------------------------------- 🎧 catálogo de vozes (amostras de 8 s)
let cat = { idioma: '', genero: '', amostras: new Set() };
const generoDe = (v) => {
  const t = `${v.nome} ${v.descricao || ''}`.toLowerCase();
  if (/\b(female|woman|girl|lady|queen|mother|grandma|heroine|actress|hostess|girlfriend|wife|sister|mom)\b/.test(t)) return 'f';
  if (/\b(male|man|boy|gentleman|guy|husband|father|grandpa|king|lord|santa|soldier|warrior|dude|youth|hero)\b/.test(t)) return 'm';
  return '';
};
async function abrirCatalogo() {
  cat.amostras = new Set(await api('/api/minimax/amostras').catch(() => []));
  $('#catalogo').hidden = false; desenharCatalogo();
}
function desenharCatalogo() {
  const busca = $('#catBusca').value.toLowerCase(), soFav = $('#catFav').checked;
  const fav = mm.favoritas || {};
  const todas = [...mm.clones.filter((v) => v.nome).map((v) => ({ ...v, idioma: 'Clone', descricao: 'Sua voz clonada' })),
    ...(mm.extras || []).map((v) => ({ ...v, idioma: 'Biblioteca', descricao: 'Da biblioteca do site' })), ...(mm.catalogo || [])];
  const lista = todas.filter((v) => (!cat.idioma || v.idioma === cat.idioma) && (!cat.genero || generoDe(v) === cat.genero)
    && (!soFav || v.id in fav) && (!busca || `${v.nome} ${v.descricao} ${v.id}`.toLowerCase().includes(busca)))
    .sort((a, b) => (b.id in fav) - (a.id in fav));
  const arqAmostra = (id) => id.replace(/[^\w.-]/g, '_');
  $('#catLista').replaceChildren(...(lista.length ? lista.map((v) => {
    const tem = cat.amostras.has(arqAmostra(v.id)), eFav = v.id in fav;
    return el('div', { class: 'hist-item' + (v.id === P.mmVoz ? ' sel-voz' : '') },
      el('button', { class: 'estrela', style: eFav ? 'color:#ffd36b' : '', title: eFav ? 'Tirar das favoritas' : 'Marcar como favorita',
        onclick: async () => { await api('/api/minimax/apelido', { method: 'PUT', body: { id: v.id, favorita: !eFav } }); await carregarVozesMM(); desenharCatalogo(); } }, eFav ? '★' : '☆'),
      el('div', { class: 'hist-txt' },
        el('div', { class: 'hist-titulo' }, v.nome, el('small', {}, `${v.idioma}${generoDe(v) ? ' · ' + (generoDe(v) === 'f' ? 'feminina' : 'masculina') : ''}`)),
        el('div', { class: 'hist-previa', title: v.descricao }, v.descricao || v.id)),
      el('div', { class: 'hist-acoes' },
        tem ? miniPlayer(`/amostra-mm/${arqAmostra(v.id)}.mp3`)
            : el('button', { class: 'mini', title: 'Gera a amostra de 8 s desta voz (~70 pontos)', onclick: async (e) => {
                e.target.disabled = true; e.target.textContent = 'Gerando…';
                try { await api('/api/minimax/amostra', { method: 'POST', body: { id: v.id, nome: v.nome } }); cat.amostras.add(arqAmostra(v.id)); atualizarPontosMM(); desenharCatalogo(); }
                catch (err) { toast(err.message, true); e.target.textContent = 'Gerar amostra'; e.target.disabled = false; } } }, 'Gerar amostra'),
        el('button', { class: 'mini gota', onclick: () => { escolherVozMM(v.id); $('#mmVoz').value = v.id; $('#catalogo').hidden = true; toast(`Voz: ${v.nome}`); } }, 'Usar')));
  }) : [el('p', { class: 'hist-vazio' }, 'Nenhuma voz com esse filtro.')]));
}

async function adicionarVozBiblioteca() {
  const id = prompt('Cole o ID da voz (o ícone de copiar ao lado do nome, na biblioteca do site):');
  if (!id?.trim()) { $('#mmVoz').value = P.mmVoz || ''; return; }
  const nome = prompt('Nome para essa voz no app:', 'Energetic Speaker');
  if (!nome?.trim()) { $('#mmVoz').value = P.mmVoz || ''; return; }
  await api('/api/minimax/apelido', { method: 'PUT', body: { id: id.trim(), nome, extra: true } });
  await carregarVozesMM(); escolherVozMM(id.trim());
  toast('Voz adicionada. Gere um bloco curto para confirmar que a API aceita esse ID.');
}

function escolherVozMM(id) {
  if (id === '__add') return adicionarVozBiblioteca();
  const v = mm.clones.find((x) => x.id === id) || mm.sistema.find((x) => x.id === id) || mm.extras?.find((x) => x.id === id) || mm.catalogo?.find((x) => x.id === id);
  P.mmVoz = id; P.mmVozNome = v ? (v.nome || rotuloClone(v)) : '';
  const idi = idiomaDaVoz(id); if (idi) { P.mmIdioma = idi; $('#mmIdioma').value = idi; }   // voz em espanhol já muda o idioma da fala
  localStorage.setItem('fv-mmVoz', P.mmVoz); localStorage.setItem('fv-mmVozNome', P.mmVozNome);   // vale para os próximos projetos
  desenharBlocos(); salvarDepois();
}

// ---------------------------------------------------------------- histórico (estilo ElevenLabs)
let filtroHist = 'tudo';
function itensHistorico() {
  sincronizar();
  const itens = [];
  const donoDoBloco = {};
  for (const r of P.roteiros) {
    for (const b of r.blocos || []) donoDoBloco[b.id] = [r, b];
    if (!r.texto?.trim()) continue;
    const falado = (r.blocos || []).filter((b) => !b.link);
    itens.push({ tipo: 'texto', data: r.atualizado || r.criado, r, titulo: `${nn(r.n)} · ${r.nome}`,
      sub: `${falado.length} blocos · ${falado.reduce((s, b) => s + b.formatado.length, 0)} caracteres`,
      previa: falado.map((b) => b.formatado).join(' ').slice(0, 220) });
  }
  for (const [blocoId, vs] of Object.entries(P.versoes || {})) {
    const [r, b] = donoDoBloco[blocoId] || [];
    for (const v of vs) itens.push({ tipo: 'audio', data: v.data, r, b, v, blocoId,
      titulo: v.rotulo || (b ? `${r ? nn(r.n) + ' · ' + r.nome + ' · ' : ''}${b.parte}` : blocoId),
      sub: `${v.vozNome} · v${v.n}${v.duracao ? ' · ' + v.duracao.toFixed(1) + 's' : ''}`, previa: v.texto });
  }
  return itens.sort((a, b) => (b.data || '').localeCompare(a.data || ''));
}

function desenharHistorico() {
  const box = $('#listaHist');
  const riscados = $('#mostrarRiscados').checked;
  const itens = itensHistorico().filter((i) => (filtroHist === 'tudo' || (filtroHist === 'textos') === (i.tipo === 'texto')) && (riscados || !i.r?.riscado));
  if (!itens.length) return box.replaceChildren(el('p', { class: 'hist-vazio' }, 'Nada por aqui ainda.'));
  const out = []; let dia = '';
  for (const i of itens) {
    const d = new Date(i.data || Date.now()).toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' });
    if (d !== dia) { dia = d; out.push(el('div', { class: 'hist-dia' }, d)); }
    const hora = new Date(i.data || Date.now()).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    const abrirRot = i.r && el('button', { class: 'mini', onclick: () => { $('#historico').hidden = true; if (i.r.id !== P.atual) carregarRoteiro(i.r.id); } }, 'Abrir');
    const acoes = i.tipo === 'texto'
      ? [el('button', { class: 'mini', onclick: () => copiar((i.r.blocos || []).filter((b) => !b.link).map((b) => b.formatado).join('\n\n')) }, 'Copiar'),
        el('button', { class: 'mini', title: i.r.riscado ? 'Volta a valer' : 'Marca como descartado, sem apagar', onclick: () => { alternarRisco(i.r); desenharHistorico(); } }, i.r.riscado ? '↺ Desriscar' : '✗ Riscar'),
        abrirRot]
      : [miniPlayer(`/audio/${P.slug}/${i.v.arquivo}`, i.v.duracao),
        P.escolhidas[i.blocoId] === i.v.n && el('span', { class: 'estrela', title: 'Escolhida para a exportação', style: 'color:#ffd36b' }, '★'),
        abrirRot];
    out.push(el('div', { class: 'hist-item' + (i.r?.riscado ? ' riscado' : '') },
      el('div', { class: 'hist-ico' }, i.tipo === 'texto' ? '📝' : '🔊'),
      el('div', { class: 'hist-txt' },
        el('div', { class: 'hist-titulo' }, i.titulo, el('small', {}, `${hora} · ${i.sub}`)),
        el('div', { class: 'hist-previa', title: i.previa }, i.previa)),
      el('div', { class: 'hist-acoes' }, ...acoes)));
  }
  box.replaceChildren(...out);
}

function alternarRisco(r) {
  r.riscado = !r.riscado;
  desenharRoteiros(); salvarDepois();
  toast(r.riscado ? `"${r.nome}" riscado (continua no histórico)` : `"${r.nome}" voltou a valer`);
}

async function novoProjetoComPasta() {
  const nome = prompt('Nome do novo projeto (ex.: C175_C179 Cravo).\nVou criar a pasta com textos, audios e avatar.');
  if (!nome?.trim()) return;
  sincronizar();
  if (P.slug) await salvarAgora().catch(() => {});
  P = novoProjeto(nome.trim());
  aplicarNaTela(); desenharBlocos(); desenharRoteiros();
  await garantirSalvo();
  $('#texto').focus();
}

const abrirPastaProjeto = async () => {
  if (!P.slug) return toast('Crie ou abra um projeto primeiro', true);
  await salvarAgora();
  api('/api/abrir', { method: 'POST', body: { pasta: P.pasta } }).catch((e) => toast(e.message, true));
};

// ---------------------------------------------------------------- eventos
let tFmt;
$('#texto').addEventListener('input', (e) => { P.texto = e.target.value; clearTimeout(tFmt); tFmt = setTimeout(reformatar, 250); });
$('#protegidos').addEventListener('input', (e) => { P.protegidos = e.target.value; clearTimeout(tFmt); tFmt = setTimeout(reformatar, 400); });
$('#nomeProj').addEventListener('change', async (e) => { P.nome = e.target.value.trim(); if (P.nome) await garantirSalvo(); });
$('#modo').addEventListener('click', (e) => { const v = e.target.dataset.v; if (!v) return; P.modo = v; aplicarNaTela(); reformatar(); });
$('#perfil').addEventListener('click', (e) => {
  const v = e.target.dataset.v; if (!v || v === P.perfil) return;
  if (P.blocos.some((b) => b.editado) && !confirm('Trocar o motor refaz a formatação e descarta suas edições manuais. Continuar?')) return;
  P.perfil = v; P.ajustes = {}; P.blocos.forEach((b) => (b.editado = false));
  aplicarNaTela(); reformatar();
});
$('#voz').addEventListener('change', (e) => { P.voz = e.target.value; P.vozNome = e.target.selectedOptions[0]?.text || ''; desenharBlocos(); salvarDepois(); });
$('#ouvirVoz').addEventListener('click', () => {
  const v = vozes.find((x) => x.id === P.voz); const a = $('#amostra');
  if (!v?.preview) return toast('Essa voz não tem amostra', true);
  if (!a.paused && a.src === v.preview) return a.pause();
  a.src = v.preview; a.play();
});
$('#modelo').addEventListener('change', (e) => { P.modelo = e.target.value; atualizarEstimativa(); salvarDepois(); });
for (const [id, out, k] of [['#stability', '#vStab', 'stability'], ['#similarity', '#vSim', 'similarity']])
  $(id).addEventListener('input', (e) => { P[k] = +e.target.value; $(out).textContent = P[k]; salvarDepois(); });
$('#gerarTodos').addEventListener('click', gerarTodos);
$('#mmGerarTodos').addEventListener('click', gerarTodos);
$('#mmCatalogo').addEventListener('click', abrirCatalogo);
$('#fecharCat').addEventListener('click', () => ($('#catalogo').hidden = true));
$('#catalogo').addEventListener('click', (e) => { if (e.target.id === 'catalogo') e.target.hidden = true; });
$('#catBusca').addEventListener('input', desenharCatalogo);
$('#catFav').addEventListener('change', desenharCatalogo);
for (const [id, k] of [['#catIdioma', 'idioma'], ['#catGenero', 'genero']]) $(id).addEventListener('click', (e) => {
  if (e.target.dataset.v == null) return; cat[k] = e.target.dataset.v;
  for (const b of $(id).children) b.classList.toggle('sel', b === e.target); desenharCatalogo();
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') $('#catalogo').hidden = true; });
// tocar uma amostra pausa as outras
document.addEventListener('play', (e) => { for (const a of document.querySelectorAll('audio')) if (a !== e.target) a.pause(); }, true);
$('#mmVoz').addEventListener('change', (e) => escolherVozMM(e.target.value));
$('#mmModelo').addEventListener('change', (e) => { P.mmModelo = e.target.value; atualizarEstimativa(); salvarDepois(); });
$('#mmSpeed').addEventListener('input', (e) => { P.mmSpeed = +e.target.value; $('#vMmSpeed').textContent = P.mmSpeed; salvarDepois(); });
$('#mmEmocao').addEventListener('change', (e) => { P.mmEmocao = e.target.value; salvarDepois(); });
$('#mmRenomear').addEventListener('click', async () => {
  const v = mm.clones.find((x) => x.id === P.mmVoz);
  if (!v) return toast('Escolha uma voz clonada primeiro (as prontas já têm nome)', true);
  const nome = prompt(`Nome para esta voz clonada (criada em ${new Date(v.data).toLocaleDateString('pt-BR')}):`, v.nome || '');
  if (nome == null) return;
  await api('/api/minimax/apelido', { method: 'PUT', body: { id: v.id, nome } });
  await carregarVozesMM(); escolherVozMM(v.id); toast('Nome salvo');
});
$('#copiarTudo').addEventListener('click', copiarTudo);
$('#copiarTudoLocal').addEventListener('click', copiarTudo);
$('#exportar').addEventListener('click', exportar);
$('#abrirPasta').addEventListener('click', abrirPastaProjeto);
$('#btnPasta').addEventListener('click', abrirPastaProjeto);
$('#listaProj').addEventListener('change', async (e) => { if (!e.target.value) return; sincronizar(); if (P.slug) await salvarAgora().catch(() => {}); abrir(e.target.value); });
$('#novoProj').addEventListener('click', novoProjetoComPasta);
$('#nomeRoteiro').addEventListener('input', (e) => { const r = roteiroAtual(); r.nome = e.target.value; r.nomeAuto = false; desenharRoteiros(); salvarDepois(); });
$('#riscar').addEventListener('click', () => alternarRisco(roteiroAtual()));
$('#btnHistorico').addEventListener('click', () => { desenharHistorico(); $('#historico').hidden = false; });
$('#fecharHist').addEventListener('click', () => ($('#historico').hidden = true));
$('#historico').addEventListener('click', (e) => { if (e.target.id === 'historico') e.target.hidden = true; });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') $('#historico').hidden = true; });
$('#mostrarRiscados').addEventListener('change', desenharHistorico);
$('#filtroHist').addEventListener('click', (e) => {
  const v = e.target.dataset.v; if (!v) return; filtroHist = v;
  for (const b of $('#filtroHist').children) b.classList.toggle('sel', b.dataset.v === v);
  desenharHistorico();
});
// fila
$('#btnFila').addEventListener('click', () => { $('#fila').hidden = false; desenharFila(); });
$('#fecharFila').addEventListener('click', () => ($('#fila').hidden = true));
$('#fila').addEventListener('click', (e) => { if (e.target.id === 'fila') e.target.hidden = true; });
$('#criativoNaFila').addEventListener('click', () => { sincronizar(); adicionarNaFila(paresDoRoteiro(roteiroAtual())); });
$('#filaProjeto').addEventListener('click', () => { sincronizar(); adicionarNaFila(P.roteiros.filter((r) => !r.riscado).flatMap(paresDoRoteiro)); });
$('#filaLimpar').addEventListener('click', () => { P.fila = (P.fila || []).filter((x) => x.status !== 'pronto'); salvarDepois(); desenharFila(); });
$('#filaGerar').addEventListener('click', rodarFila);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') $('#fila').hidden = true; });

// modo bloco
$('#btnBloco').addEventListener('click', () => {
  if (!avataresDoBloco().length) return toast('Nenhum avatar neste projeto ainda (importe o documento ou cole prints)', true);
  sincronizar(); avatarAtivo = avataresDoBloco()[0]; $('#bloco').hidden = false; desenharBloco();
});
$('#fecharBloco').addEventListener('click', () => { $('#bloco').hidden = true; desenharOrientacoes(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#bloco').hidden) { $('#bloco').hidden = true; desenharOrientacoes(); } });

// importar documento
$('#btnImportar').addEventListener('click', () => {
  $('#impPasso1').hidden = false; $('#impPasso2').hidden = true; $('#impLivre').hidden = true; $('#arqDoc').value = ''; $('#importar').hidden = false;
});
$('#fecharImp').addEventListener('click', () => ($('#importar').hidden = true));
$('#importar').addEventListener('click', (e) => { if (e.target.id === 'importar') e.target.hidden = true; });
$('#arqDoc').addEventListener('change', (e) => { const f = e.target.files[0]; if (f) lerDocumento(f, f.name); });
const zona = $('#soltar');
zona.addEventListener('dragover', (e) => { e.preventDefault(); zona.classList.add('sobre'); });
zona.addEventListener('dragleave', () => zona.classList.remove('sobre'));
zona.addEventListener('drop', (e) => { e.preventDefault(); zona.classList.remove('sobre'); const f = e.dataTransfer.files[0]; if (f) lerDocumento(f, f.name); });
$('#lerTexto').addEventListener('click', () => { const t = $('#textoDoc').value; if (t.trim()) lerDocumento(t, 'texto colado.txt'); });
$('#faixa').addEventListener('input', (e) => {
  const nums = lerFaixa(e.target.value); selImp.clear();
  IMP.criativos.forEach((c, i) => { if (nums.includes(c.num)) selImp.add(i); });
  desenharListaImp();
  $('#listaCriativos .cr.sel')?.scrollIntoView({ block: 'nearest' });
});
for (const id of ['#cMes', '#cSemana', '#cBloco', '#cProduto', '#cTema', '#cMarca', '#cFormato']) $(id).addEventListener('input', atualizarNomeImp);
$('#criarDoDoc').addEventListener('click', criarDoDocumento);
$('#criarDoLivre').addEventListener('click', criarDoLivre);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { $('#importar').hidden = true; $('#presets').hidden = true; } });

$('#histTxt').addEventListener('click', async () => {
  if (!P.slug) return toast('Nada salvo ainda', true);
  try { await salvarAgora(); const r = await api('/api/historico-txt', { method: 'POST', body: { slug: P.slug } });
    await api('/api/abrir', { method: 'POST', body: { pasta: r.arquivo } }); toast('Histórico salvo em textos/Histórico.txt');
  } catch (e) { toast(e.message, true); }
});

// ---------------------------------------------------------------- ⚙ configurações (chaves de cada pessoa, salvas só neste PC)
const RECURSO_TXT = {
  ffmpeg: ['FFmpeg', 'clonar voz e refazer frase', 'winget install Gyan.FFmpeg'],
  whisper: ['whisper', 'separar e refazer frases de um áudio', 'opcional; só no PC de edição'],
  ollama: ['Ollama (IA local)', 'ligar frases picotadas e analisar avatar', 'opcional; ollama.com'],
};
async function carregarConfig() {
  CFG = await api('/api/config').catch(() => CFG);
  const origem = (x) => x.tem ? `Salva agora: ${x.mascara}${x.origem === 'env' ? ' (do arquivo .env)' : ''}.` : 'Nenhuma chave salva.';
  $('#cfgMmAtual').textContent = origem(CFG.minimax || {});
  $('#cfgElAtual').textContent = origem(CFG.eleven || {});
  $('#cfgMmGrupo').value = CFG.minimax?.grupo || '';
  $('#cfgArquivo').textContent = CFG.arquivo || '';
  $('#cfgPastaBox').hidden = !CFG.instalado;
  $('#cfgPastaPadrao').textContent = CFG.pastaPadrao || '';
  $('#cfgPasta').value = CFG.instalado && CFG.pasta !== CFG.pastaPadrao ? CFG.pasta : '';
  const rec = { ...CFG.recursos, ollama: !!ia.ok };
  $('#cfgRecursos').replaceChildren(...Object.entries(RECURSO_TXT).map(([k, [nome, serve, como]]) =>
    el('li', {}, rec[k] ? '✓ ' : '✗ ', el('b', {}, nome), ` — ${serve}. `, rec[k] ? 'Ativo.' : `Desligado (${como}).`)));
  const semFf = !CFG.recursos?.ffmpeg;
  $('#mmClonar').disabled = semFf;
  $('#mmClonar').title = semFf ? 'Precisa do FFmpeg instalado neste PC' : '';
}
function abrirConfig(boasVindas = false) {
  $('#cfgBoasVindas').hidden = !boasVindas;
  for (const id of ['#cfgMm', '#cfgEl']) $(id).value = '';
  for (const id of ['#cfgMmRes', '#cfgElRes']) { $(id).textContent = ''; $(id).className = 'cfg-res'; }
  carregarConfig(); $('#config').hidden = false; setTimeout(() => $('#cfgMm').focus(), 50);
}
async function depoisDeMudarChaves() {
  await carregarConfig();
  await Promise.all([carregarVozes(), carregarVozesMM(), atualizarCreditos(), atualizarPontosMM()]);
}
$('#btnConfig').addEventListener('click', () => abrirConfig());
$('#fecharConfig').addEventListener('click', () => ($('#config').hidden = true));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') $('#config').hidden = true; });
for (const b of document.querySelectorAll('[data-testar]')) b.addEventListener('click', async () => {
  const mmx = b.dataset.testar === 'minimax', out = $(mmx ? '#cfgMmRes' : '#cfgElRes');
  out.className = 'cfg-res'; out.textContent = 'Testando…'; b.disabled = true;
  try {
    const r = await api('/api/config/testar', { method: 'POST', body: { servico: b.dataset.testar, chave: $(mmx ? '#cfgMm' : '#cfgEl').value, ...(mmx ? { grupo: $('#cfgMmGrupo').value } : {}) } });
    out.textContent = (r.ok ? '✓ ' : '✗ ') + r.msg; out.className = 'cfg-res ' + (r.ok ? 'ok' : 'erro');
  } catch (e) { out.textContent = '✗ ' + e.message; out.className = 'cfg-res erro'; } finally { b.disabled = false; }
});
for (const b of document.querySelectorAll('[data-limpar]')) b.addEventListener('click', async () => {
  if (!confirm('Apagar a chave salva neste PC?')) return;
  await api('/api/config', { method: 'PUT', body: { limpar: b.dataset.limpar } }).catch((e) => toast(e.message, true));
  await depoisDeMudarChaves(); toast('Chave apagada');
});
$('#cfgSalvar').addEventListener('click', async (e) => {
  e.target.disabled = true;
  try {
    await api('/api/config', { method: 'PUT', body: { minimax: $('#cfgMm').value, minimaxGrupo: $('#cfgMmGrupo').value, eleven: $('#cfgEl').value,
      ...(CFG.instalado ? { pasta: $('#cfgPasta').value } : {}) } });
    await depoisDeMudarChaves();
    for (const id of ['#cfgMm', '#cfgEl']) $(id).value = '';
    $('#config').hidden = true; toast('Configurações salvas');
  } catch (err) { toast(err.message, true); } finally { e.target.disabled = false; }
});
// lista de vozes: exportar para mandar a outra pessoa da mesma conta, importar a lista recebida
$('#cfgListaExportar').addEventListener('click', async () => {
  try {
    const lista = await api('/api/minimax/lista');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(lista, null, 2)], { type: 'application/json' }));
    a.download = 'Lista de vozes - Feital Voz.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  } catch (e) { toast(e.message, true); }
});
$('#cfgListaImportar').addEventListener('click', () => $('#cfgListaArq').click());
$('#cfgListaArq').addEventListener('change', async (e) => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  const out = $('#cfgListaRes'); out.className = 'cfg-res';
  try {
    const r = await api('/api/minimax/lista', { method: 'POST', body: JSON.parse(await f.text()) });
    await carregarVozesMM();
    out.textContent = r.novos ? `✓ ${r.novos} itens novos na lista` : '✓ Nada novo: a lista já estava aqui'; out.className = 'cfg-res ok';
  } catch (err) { out.textContent = '✗ ' + (err instanceof SyntaxError ? 'Esse arquivo não é uma lista de vozes' : err.message); out.className = 'cfg-res erro'; }
});
$('#cfgAbrirPasta').addEventListener('click', () => api('/api/abrir', { method: 'POST', body: { pasta: CFG.pasta } }).catch((e) => toast(e.message, true)));

// ---------------------------------------------------------------- início
aplicarNaTela(); desenharRoteiros();
await Promise.all([carregarVozes(), carregarVozesMM(), atualizarCreditos(), atualizarPontosMM(), carregarLista(),
  api('/api/ia').then((r) => (ia = r)).catch(() => {}),
  api('/api/presets').then((p) => { PRESETS = juntarPresets(p); }).catch(() => {})]);
await carregarConfig();
// primeira vez no PC instalado: abre as configurações para colar as chaves
if (CFG.instalado && !CFG.minimax?.tem && !CFG.eleven?.tem) abrirConfig(true);
// reabre o último projeto — só se você ainda não começou outra coisa enquanto o app carregava
const ultimo = localStorage.getItem('fv-ultimo');
if (ultimo && !P.slug && !P.texto.trim()) await abrir(ultimo).catch(() => localStorage.removeItem('fv-ultimo'));

// ---------------------------------------------------------------- atualização automática (versão instalada)
// o servidor baixa a versão nova do Drive e reinicia sozinho quando o app fica parado; a tela só avisa e recarrega
let versaoDaTela = null;
async function olharAtualizacao() {
  const a = await api('/api/atualizacao').catch(() => null); if (!a || !a.ligado) return;
  versaoDaTela ||= a.versao;
  $('#cfgVersao') && ($('#cfgVersao').textContent = `Versão ${a.versao}${a.pronta ? ` · ${a.pronta} baixada, entra quando o app ficar parado` : ''}`);
  if (a.versao !== versaoDaTela && !document.querySelector('#avisoAtualizado')) {
    document.body.append(el('div', { id: 'avisoAtualizado', class: 'aviso-atualizado' },
      `Feital Voz atualizado para a versão ${a.versao}.`,
      el('button', { class: 'mini', onclick: () => location.reload() }, 'Recarregar agora')));
  }
}
olharAtualizacao(); setInterval(olharAtualizacao, 60000);

// ---------------------------------------------------------------- idioma da fala + 🎙 clonar voz pela API
function idiomaDaVoz(id) {
  if (/^Spanish_/i.test(id)) return 'es';
  const c = mm.clones?.find((x) => x.id === id); if (c) return c.idioma || 'pt';
  if (/^Portuguese_/i.test(id)) return 'pt';
  return '';
}
$('#mmIdioma').addEventListener('change', (e) => { P.mmIdioma = e.target.value; salvarDepois(); });
let clToken = null;
$('#mmClonar').addEventListener('click', () => { $('#clonar').hidden = false; });
$('#fecharClonar').addEventListener('click', () => ($('#clonar').hidden = true));
$('#clApelido').addEventListener('input', (e) => {
  if ($('#clId').dataset.mexido) return;
  const base = e.target.value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'voz';
  $('#clId').value = `fv_${base}_${new Date().toISOString().slice(2, 10).replace(/-/g, '')}`;
});
$('#clId').addEventListener('input', (e) => (e.target.dataset.mexido = '1'));
$('#clPreparar').addEventListener('click', async (e) => {
  const arq = $('#clArquivo').files[0]; if (!arq) return toast('Escolha um arquivo', true);
  const out = $('#clResultado'); e.target.disabled = true; out.textContent = 'Preparando…'; $('#clPasso2').hidden = true;
  try {
    const q = new URLSearchParams({ nome: arq.name, ini: $('#clIni').value || 0, fim: $('#clFim').value || 0 });
    const resp = await fetch('/api/minimax/clone/preparar?' + q, { method: 'POST', body: arq });
    if (resp.status === 404) throw new Error('O servidor do app está numa versão antiga: feche o Feital Voz pelo atalho e abra de novo.');
    const r = await resp.json();
    if (r.erro) throw new Error(r.erro);
    clToken = r.token;
    out.replaceChildren(el('div', {}, `Fala aproveitada: ${r.duracao} s (arquivo original: ${r.duracaoOriginal} s, ${r.mb} MB). Ouça antes de clonar:`),
      miniPlayer(r.previa + '&t=' + Date.now()), ...r.avisos.map((a) => el('div', { style: 'color:#ffb35c' }, '⚠ ' + a)));
    $('#clPasso2').hidden = !r.ok;
    $('#clIdioma').value = P.mmIdioma || 'pt';
  } catch (err) { out.textContent = '✗ ' + err.message; } finally { e.target.disabled = false; }
});
$('#clEnviar').addEventListener('click', async (e) => {
  if (!clToken) return;
  const apelido = $('#clApelido').value.trim(), voiceId = $('#clId').value.trim();
  if (!apelido) return toast('Dê um nome para a voz', true);
  if (!confirm(`Clonar "${apelido}" na MiniMax?\nA MiniMax cobra a taxa da voz clonada, e o app gera uma amostra curta logo em seguida (~70 pontos).`)) return;
  e.target.disabled = true; e.target.textContent = 'Clonando…';
  try {
    const r = await api('/api/minimax/clone/enviar', { method: 'POST', body: { token: clToken, voiceId, apelido, idioma: $('#clIdioma').value } });
    await carregarVozesMM(); escolherVozMM(r.id); $('#mmVoz').value = r.id; atualizarPontosMM();
    $('#clResultado').replaceChildren(el('div', {}, `✓ Voz "${apelido}" clonada e escolhida.`), r.amostra ? miniPlayer(r.amostra) : el('div', { style: 'color:#ffb35c' }, '⚠ ' + r.aviso));
    $('#clPasso2').hidden = true; clToken = null; toast('Voz clonada');
  } catch (err) { toast(err.message, true); } finally { e.target.disabled = false; e.target.textContent = 'Clonar agora'; }
});