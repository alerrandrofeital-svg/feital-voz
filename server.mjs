// Feital Voz — servidor local (sem dependências). node server.mjs  →  http://localhost:3910
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { dividirFrases, aplicarLigacoes, candidatosLigacao, LIGACOES } from './public/formatador.mjs';
import { lerCriativos, lerDocumentoLivre } from './public/importador.mjs';
import { lerDocx } from './docx.mjs';
import { criarAtualizador } from './atualizador.mjs';

// documentos importados ficam na memória até virarem projeto (as imagens só são gravadas quando você confirma)
const IMPORTS = new Map();
const corpoBruto = (req) => new Promise((ok, erro) => {
  const partes = []; let tam = 0;
  req.on('data', (c) => { tam += c.length; if (tam > 150e6) { erro(new Error('Arquivo grande demais')); req.destroy(); } else partes.push(c); });
  req.on('end', () => ok(Buffer.concat(partes)));
});

const RAIZ = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(RAIZ, 'public');
const SUBPASTAS = ['textos', 'audios', 'avatar'];
// INSTALADO = versão do instalador (outro PC): tudo fica em Documentos\Feital Voz e as chaves em %APPDATA%\Feital Voz.
// Aqui no PC do Editor de Video (sem o arquivo "instalado.txt") continua tudo como sempre foi.
const INSTALADO = fs.existsSync(path.join(RAIZ, 'instalado.txt')) || process.env.FV_PORTATIL === '1';
const PORTA = +process.env.PORT || (INSTALADO ? 3911 : 3910);
const PASTA_EDITOR = path.resolve(RAIZ, '..', '..', '..');       // pasta "Editor de Video" (só no PC original)

// ---------------------------------------------------------------- configurações (chaves coladas na tela ⚙)
const ARQ_CONFIG = INSTALADO
  ? path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'Feital Voz', 'config.json')
  : path.join(RAIZ, 'dados', 'config.json');
let configOk = true;    // false = o arquivo existe mas não deu para ler (tenta de novo no próximo pedido)
const lerConfig = () => {
  try { const c = JSON.parse(fs.readFileSync(ARQ_CONFIG, 'utf8').replace(/^﻿/, '')); configOk = true; return c; }
  catch (e) {
    configOk = e.code === 'ENOENT';
    if (!configOk) try { fs.appendFileSync(path.join(path.dirname(ARQ_CONFIG), 'log.txt'), `${new Date().toISOString()} não li o config.json: ${e.code || ''} ${e.message}\n`); } catch {}
    return {};
  }
};
// relê as configurações se o arquivo mudou ou se a última leitura falhou (ex.: PC acabou de ligar)
let configVisto = null;
// arquivo "sumido" (-1): tenta de novo a cada 5 s, senão o servidor ficaria sem as chaves até ser reiniciado
let configTentativa = 0;
function recarregarSeMudou() {
  let m = -1; try { m = fs.statSync(ARQ_CONFIG).mtimeMs; } catch {}
  const sumido = m === -1 && Date.now() - configTentativa > 5000;
  if (m === configVisto && configOk && !sumido) return;
  configTentativa = Date.now();
  carregarChaves(); aplicarPastas(); configVisto = m;
}
function gravarConfig(c) { fs.mkdirSync(path.dirname(ARQ_CONFIG), { recursive: true }); fs.writeFileSync(ARQ_CONFIG, JSON.stringify(c, null, 2)); }
function pastaDocumentos() {
  try {
    const r = spawnSync('powershell', ['-NoProfile', '-Command', "[Environment]::GetFolderPath('MyDocuments')"], { windowsHide: true, encoding: 'utf8' });
    const p = String(r.stdout || '').trim(); if (p && fs.existsSync(p)) return p;
  } catch {}
  return path.join(os.homedir(), 'Documents');
}
const PASTA_PADRAO = INSTALADO ? path.join(pastaDocumentos(), 'Feital Voz') : path.join(PASTA_EDITOR, 'entrada', 'Feital Voz');

// pastas (let: mudam se você escolher outra pasta nas configurações)
let PROJ, EXPORT_BASE, INTERNO, DADOS, ARQ_PRESETS, ARQ_APELIDOS, ARQ_USO_MM, DIR_AMOSTRAS, DIR_CLONES;
function aplicarPastas() {
  if (INSTALADO) {
    const c = lerConfig();
    EXPORT_BASE = c.pasta || PASTA_PADRAO;                         // uma pasta por projeto: textos/ audios/ avatar/
    PROJ = EXPORT_BASE;                                            // o botão "abrir pasta" só abre coisas daqui de dentro
    // versões, amostras, nomes das vozes, uso de pontos. "dados" no config.json aponta para outra pasta
    // (ex.: a pasta dados/ do app antigo, para a versão instalada usar os mesmos saves)
    INTERNO = c.dados && fs.existsSync(c.dados) ? c.dados : path.join(EXPORT_BASE, '_dados do app');
  } else {
    PROJ = PASTA_EDITOR; EXPORT_BASE = PASTA_PADRAO; INTERNO = path.join(RAIZ, 'dados');
  }
  DADOS = path.join(INTERNO, 'projetos');
  ARQ_PRESETS = path.join(INTERNO, 'presets-avatar.json');
  ARQ_APELIDOS = path.join(INTERNO, 'vozes-minimax.json');
  ARQ_USO_MM = path.join(INTERNO, 'uso-minimax.json');             // pontos da MiniMax por geração (usage_characters)
  DIR_AMOSTRAS = path.join(INTERNO, 'amostras-mm');
  DIR_CLONES = path.join(INTERNO, 'clones-preparo');               // áudios limpos antes de clonar
  fs.mkdirSync(DADOS, { recursive: true });
  semearListaVozes();
}

// ---------------------------------------------------------------- lista de vozes (nomes dos clones, extras, favoritas, idiomas)
// Junta outra lista na deste PC sem apagar nada: só entra o que ainda não tem nome aqui. Devolve quantos itens entraram.
function juntarListaVozes(nova) {
  let ap = {}; try { ap = JSON.parse(fs.readFileSync(ARQ_APELIDOS, 'utf8')); } catch {}
  let n = 0;
  for (const [k, v] of Object.entries(nova || {})) {
    if (k === '_padraoVisto') continue;
    if (k.startsWith('_')) {
      if (!v || typeof v !== 'object') continue;
      ap[k] ||= {};
      for (const [id, x] of Object.entries(v)) if (!(id in ap[k])) { ap[k][id] = x; n++; }
    } else if (typeof v === 'string' && v.trim() && !ap[k]) { ap[k] = v.trim(); n++; }
  }
  fs.mkdirSync(path.dirname(ARQ_APELIDOS), { recursive: true });
  fs.writeFileSync(ARQ_APELIDOS, JSON.stringify(ap, null, 2));
  return n;
}
// Versão instalada: o instalador traz vozes-padrao.json (a lista do Feital). Entra uma vez por versão da lista.
function semearListaVozes() {
  const arq = path.join(RAIZ, 'vozes-padrao.json');
  try {
    const st = fs.statSync(arq), marca = `${st.size}-${Math.round(st.mtimeMs)}`;
    let ap = {}; try { ap = JSON.parse(fs.readFileSync(ARQ_APELIDOS, 'utf8')); } catch {}
    if (ap._padraoVisto === marca) return;
    juntarListaVozes(JSON.parse(fs.readFileSync(arq, 'utf8').replace(/^\uFEFF/, '')));
    ap = JSON.parse(fs.readFileSync(ARQ_APELIDOS, 'utf8')); ap._padraoVisto = marca;
    fs.writeFileSync(ARQ_APELIDOS, JSON.stringify(ap, null, 2));
  } catch {}
}
aplicarPastas();

// ---------------------------------------------------------------- chaves (nunca saem daqui): primeiro a tela ⚙, depois o .env
const lerEnv = (f, k) => { try { return ((fs.readFileSync(f, 'utf8').replace(/^﻿/, '').match(new RegExp(`^${k}=(.*)$`, 'm')) || [])[1] || '').trim(); } catch { return ''; } };
// os mesmos .env de sempre neste PC: ElevenLabs no do app ou no do short-sapinho, MiniMax no do Editor de Video
const ENVS = INSTALADO ? { eleven: [path.join(RAIZ, '.env')], minimax: [path.join(RAIZ, '.env')] }
  : { eleven: [path.join(RAIZ, '.env'), path.join(PASTA_EDITOR, 'projetos', 'short-sapinho', '.env')], minimax: [path.join(PASTA_EDITOR, '.env')] };
const doEnv = (k) => { for (const f of ENVS[/^ELEVEN/.test(k) ? 'eleven' : 'minimax']) { const v = lerEnv(f, k); if (v) return v.split(/\s/)[0]; } return ''; };
let CHAVE = null, MM = { chave: '', grupo: '' }, ORIGEM = { eleven: '', minimax: '' };
function carregarChaves() {
  const c = lerConfig();
  const eEnv = doEnv('ELEVENLABS_API_KEY'), mEnv = doEnv('MINIMAX_API_KEY'), gEnv = doEnv('MINIMAX_GROUP_ID');
  CHAVE = c.elevenlabs || eEnv || null;
  const mm = c.minimax || (mEnv.length > 40 ? mEnv : '');
  const grupo = c.minimax ? (c.minimaxGrupo || '') : gEnv;
  MM = { chave: mm, grupo: /^\d+$/.test(grupo) ? grupo : '' };
  ORIGEM = { eleven: c.elevenlabs ? 'config' : eEnv ? 'env' : '', minimax: c.minimax ? 'config' : mm ? 'env' : '' };
  cacheVozes = null;
}
const mascarar = (k) => (k ? `${k.slice(0, 4)}••••••••${k.slice(-4)}` : '');

// recursos opcionais: se faltarem, a interface esconde o que depende deles
const temPrograma = (cmd) => { try { return spawnSync(cmd, ['-version'], { windowsHide: true }).status === 0; } catch { return false; } };
let RECURSOS = {};
const checarRecursos = () => (RECURSOS = { ffmpeg: temPrograma('ffmpeg') && temPrograma('ffprobe'), whisper: fs.existsSync(WHISPER) && fs.existsSync(WHISPER_MODELO) });
const lerApelidos = () => { try { return JSON.parse(fs.readFileSync(ARQ_APELIDOS, 'utf8')); } catch { return {}; } };
const TEXTO_AMOSTRA_ES = 'Hola, ¿qué tal? Presta atención, porque lo que te voy a contar ahora puede cambiar tu rutina. Y es más simple de lo que parece.';
const ehEs = (id) => /^Spanish_/i.test(id) || lerApelidos()._idiomas?.[id] === 'es';
const TEXTO_AMOSTRA = 'Oi, tudo bem? Presta atenção, porque o que eu vou te contar agora pode mudar a sua rotina. E é mais simples do que parece.';
const lerUsoMM = () => { try { return JSON.parse(fs.readFileSync(ARQ_USO_MM, 'utf8')); } catch { return { cota: 100000, diaRenovacao: new Date().getDate(), registros: [] }; } };
function registrarUsoMM(r) {
  const u = lerUsoMM(); u.registros.push({ data: new Date().toISOString(), ...r });
  fs.writeFileSync(ARQ_USO_MM, JSON.stringify(u, null, 2));
}
// início do ciclo atual: o último "dia de renovação" que já passou
function inicioCiclo(dia) {
  const h = new Date(); let ini = new Date(h.getFullYear(), h.getMonth(), Math.min(dia, 28));
  if (ini > h) ini = new Date(h.getFullYear(), h.getMonth() - 1, Math.min(dia, 28));
  return ini;
}
const eleven = (rota, opts = {}) => fetch('https://api.elevenlabs.io' + rota, {
  ...opts, headers: { 'xi-api-key': CHAVE, 'Content-Type': 'application/json', ...(opts.headers || {}) } });

// ---------------------------------------------------------------- utilidades
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp' };
const json = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(obj)); };
const corpo = (req) => new Promise((ok, erro) => { let d = ''; req.on('data', (c) => (d += c)); req.on('end', () => { try { ok(d ? JSON.parse(d) : {}); } catch (e) { erro(e); } }); });
const seguro = (s) => String(s || '').replace(/[^a-z0-9-]/gi, '').slice(0, 80);
const nomeArq = (s) => String(s).replace(/[<>:"/\\|?*\x00-\x1f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 120);
const pastaProj = (slug) => path.join(DADOS, seguro(slug));
const arqProj = (slug) => path.join(pastaProj(slug), 'projeto.json');
const lerProj = (slug) => { try { return JSON.parse(fs.readFileSync(arqProj(slug), 'utf8')); } catch { return null; } };
const salvarProj = (slug, p) => { fs.mkdirSync(pastaProj(slug), { recursive: true }); p.atualizado = new Date().toISOString(); fs.writeFileSync(arqProj(slug), JSON.stringify(p, null, 2)); };
function semSobrescrever(alvo) {
  if (!fs.existsSync(alvo)) return alvo;
  const { dir, name, ext } = path.parse(alvo);
  for (let i = 2; ; i++) { const a = path.join(dir, `${name} (${i})${ext}`); if (!fs.existsSync(a)) return a; }
}

let cacheVozes = null, cacheVozesEm = 0;

// ---------------------------------------------------------------- síntese (MiniMax ou ElevenLabs) e versões
async function sintetizar(b, texto, nomeProjeto = '') {
  if (b.motor === 'minimax') {
    if (!MM.chave) throw new Error('Falta a chave da MiniMax: cole em ⚙ Configurações');
    const modelo = b.modelo || 'speech-2.6-hd';
    const params = { speed: +b.speed || 1, vol: 1, pitch: +b.pitch || 0 };
    const idioma = b.idioma || (/^Spanish_/i.test(b.voz) || lerApelidos()._idiomas?.[b.voz] === 'es' ? 'es' : 'pt');
    if (b.emotion && b.emotion !== 'auto') params.emotion = b.emotion;
    const r = await fetch(`https://api.minimax.io/v1/t2a_v2${MM.grupo ? '?GroupId=' + MM.grupo : ''}`, {
      method: 'POST', headers: { Authorization: 'Bearer ' + MM.chave, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: modelo, text: texto, stream: false, language_boost: idioma === 'es' ? 'Spanish' : 'Portuguese', output_format: 'hex',
        voice_setting: { voice_id: b.voz, ...params }, audio_setting: { sample_rate: 44100, bitrate: 128000, format: 'mp3', channel: 1 } }) });
    const j = await r.json().catch(() => ({}));
    if (j.base_resp?.status_code !== 0 || !j.data?.audio) throw new Error(`MiniMax: ${j.base_resp?.status_msg || r.status}`);
    // pontos do pacote = caracteres × 1 no HD, × 0,6 no Turbo (conferido com o painel)
    const chars = j.extra_info?.usage_characters ?? texto.length;
    const pontos = Math.round(chars * (/turbo/i.test(modelo) ? 0.6 : 1));
    registrarUsoMM({ pontos, caracteres: chars, modelo, voz: b.vozNome || b.voz, projeto: nomeProjeto });
    return { motor: 'minimax', modelo, params, audio: Buffer.from(j.data.audio, 'hex'), ali: null, pontos,
      duracao: j.extra_info?.audio_length ? j.extra_info.audio_length / 1000 : null };
  }
  if (!CHAVE) throw new Error('Falta a chave da ElevenLabs: cole em ⚙ Configurações');
  const modelo = b.modelo || 'eleven_v4';
  const params = { stability: +b.stability || 0.5, similarity_boost: +b.similarity || 0.75 };
  if (b.style != null) params.style = +b.style;
  const r = await eleven(`/v1/text-to-speech/${encodeURIComponent(b.voz)}/with-timestamps?output_format=mp3_44100_128`, {
    method: 'POST', body: JSON.stringify({ text: texto, model_id: modelo, voice_settings: params }) });
  if (!r.ok) throw new Error(`ElevenLabs ${r.status}: ${(await r.text()).slice(0, 300)}`);
  const j = await r.json();
  const ali = j.normalized_alignment || j.alignment;
  return { motor: 'elevenlabs', modelo, params, audio: Buffer.from(j.audio_base64, 'base64'), ali, pontos: null,
    duracao: ali?.character_end_times_seconds?.at(-1) || null };
}

function salvarVersao(slug, proj, bloco, s, meta) {
  const lista = (proj.versoes ||= {})[bloco] ||= [];
  const n = (lista.at(-1)?.n || 0) + 1;
  const dir = path.join(pastaProj(slug), 'audio'); fs.mkdirSync(dir, { recursive: true });
  const arquivo = `${bloco}_v${n}.mp3`;
  fs.writeFileSync(path.join(dir, arquivo), s.audio);
  if (s.ali) fs.writeFileSync(path.join(dir, `${bloco}_v${n}.alinhamento.json`), JSON.stringify(s.ali));
  // cópia com nome legível na pasta do projeto (audios/), pra achar fácil depois
  let arquivoPasta = null;
  try {
    garantirPasta(proj);
    const alvo = semSobrescrever(path.join(proj.pasta, 'audios', nomeArq(`${meta.rotulo || bloco} - ${meta.vozNome || 'voz'} - v${n}${meta.sufixo || ''}`) + '.mp3'));
    fs.copyFileSync(path.join(dir, arquivo), alvo);
    arquivoPasta = path.basename(alvo);
  } catch (e) { console.error('cópia em audios/:', e.message); }
  const versao = {
    n, arquivo, arquivoPasta, rotulo: meta.rotulo || '', roteiroId: meta.roteiroId || '',
    data: new Date().toISOString(), motor: s.motor, modelo: s.modelo, pontos: s.pontos ?? null,
    voz: meta.voz, vozNome: meta.vozNome || '', params: s.params, texto: meta.texto, caracteres: meta.texto.length, duracao: s.duracao,
    ...(meta.base ? { base: meta.base } : {}),
  };
  lista.push(versao);
  escreverRoteiroAudio(proj, versao, bloco);
  if (!proj.escolhidas?.[bloco]) (proj.escolhidas ||= {})[bloco] = n;
  salvarProj(slug, proj);
  return versao;
}

// ---------------------------------------------------------------- frases: whisper (local) + emenda com ffmpeg
const WHISPER = 'C:\\Users\\conde\\whisper.cpp\\whisper-cli.exe';
const WHISPER_MODELO = 'C:\\Users\\conde\\whisper.cpp\\models\\ggml-small.bin';
const normPal = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const rodar = (cmd, args) => new Promise((ok, erro) => {
  const p = spawn(cmd, args, { windowsHide: true }); let out = '', err = '';
  p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (err += d));
  p.on('close', (c) => (c === 0 ? ok(out + err) : erro(new Error(`${path.basename(cmd)} saiu com ${c}: ${err.slice(-300)}`))));
});
const rodarSync = (cmd, args) => { const r = spawnSync(cmd, args, { windowsHide: true, maxBuffer: 1 << 28 }); if (r.status !== 0) throw new Error(`${cmd}: ${String(r.stderr).slice(-300)}`); return r; };
const duracaoMp3 = (buf) => {
  const tmp = path.join(os.tmpdir(), `fv-dur-${Date.now()}.mp3`); fs.writeFileSync(tmp, buf);
  try { return +String(rodarSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', tmp]).stdout).trim() || null; }
  finally { fs.rmSync(tmp, { force: true }); }
};

async function frasesDaVersao(slug, bloco, v) {
  const dir = path.join(pastaProj(slug), 'audio');
  const cache = path.join(dir, `${bloco}_v${v.n}.frases.json`);
  if (fs.existsSync(cache)) return JSON.parse(fs.readFileSync(cache, 'utf8'));
  const frases = dividirFrases(v.texto.replace(/\s*\n+\s*/g, ' ')).map((texto) => ({ texto, palavras: texto.split(/\s+/).map(normPal).filter(Boolean) }));
  // whisper com tempo por palavra
  const base = path.join(os.tmpdir(), `fv-wh-${Date.now()}`);
  rodarSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', path.join(dir, v.arquivo), '-ar', '16000', '-ac', '1', base + '.wav']);
  await rodar(WHISPER, ['-m', WHISPER_MODELO, '-l', 'pt', '-ml', '1', '-sow', '-oj', '-of', base, '-np', '-f', base + '.wav']);
  const ws = JSON.parse(fs.readFileSync(base + '.json', 'utf8')).transcription
    .map((s) => ({ p: normPal(s.text), ini: s.offsets.from / 1000, fim: s.offsets.to / 1000 })).filter((w) => w.p);
  for (const ext of ['.wav', '.json']) fs.rmSync(base + ext, { force: true });
  // casa as palavras do texto com as do whisper (LCS) e marca início/fim de cada frase
  const alvo = frases.flatMap((f, i) => f.palavras.map((p) => ({ p, i })));
  const n = alvo.length, m = ws.length;
  const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  const igual = (a, b) => a === b || (a.length > 3 && b.length > 3 && (a.startsWith(b) || b.startsWith(a)));
  for (let x = n - 1; x >= 0; x--) for (let y = m - 1; y >= 0; y--) L[x][y] = igual(alvo[x].p, ws[y].p) ? L[x + 1][y + 1] + 1 : Math.max(L[x + 1][y], L[x][y + 1]);
  const tempos = frases.map(() => ({ ini: null, fim: null }));
  for (let x = 0, y = 0; x < n && y < m;) {
    if (igual(alvo[x].p, ws[y].p)) { const t = tempos[alvo[x].i]; t.ini ??= ws[y].ini; t.fim = ws[y].fim; x++; y++; }
    else if (L[x + 1][y] >= L[x][y + 1]) x++; else y++;
  }
  const total = v.duracao || ws.at(-1)?.fim || 0;
  // frase sem nenhuma palavra reconhecida: fica entre as vizinhas
  tempos.forEach((t, i) => { t.ini ??= i ? (tempos[i - 1].fim ?? 0) : 0; t.fim ??= tempos[i + 1]?.ini ?? total; });
  // o whisper cola uma palavra na outra; a pausa de verdade vem do silencedetect
  const sil = [...String(rodarSync('ffmpeg', ['-hide_banner', '-i', path.join(dir, v.arquivo), '-af', 'silencedetect=n=-38dB:d=0.1', '-f', 'null', '-']).stderr)
    .matchAll(/silence_start: ([\d.]+)[\s\S]*?silence_end: ([\d.]+)/g)].map((m) => ({ a: +m[1], b: +m[2] }));
  for (let i = 0; i + 1 < tempos.length; i++) {
    const fronteira = (tempos[i].fim + tempos[i + 1].ini) / 2;
    const s = sil.filter((x) => x.b >= fronteira - 0.7 && x.a <= fronteira + 0.7)
      .sort((x, y) => Math.abs((x.a + x.b) / 2 - fronteira) - Math.abs((y.a + y.b) / 2 - fronteira))[0];
    if (s) { tempos[i].fim = s.a; tempos[i + 1].ini = s.b; }
  }
  const out = frases.map((f, i) => ({
    i, texto: f.texto, ini: tempos[i].ini, fim: tempos[i].fim,
    corteIni: i === 0 ? 0 : (tempos[i - 1].fim + tempos[i].ini) / 2,       // corte no meio da pausa
    corteFim: i === frases.length - 1 ? total : (tempos[i].fim + tempos[i + 1].ini) / 2,
  }));
  fs.writeFileSync(cache, JSON.stringify(out, null, 2));
  return out;
}

// troca o trecho [corteIni, corteFim] da frase i pelo áudio novo (sem silêncio nas pontas), mantendo as pausas e o volume
function emendarFrase(arqOriginal, frases, i, novoBuf) {
  const f = frases[i]; const tmp = path.join(os.tmpdir(), `fv-em-${Date.now()}`);
  fs.writeFileSync(tmp + '-novo.mp3', novoBuf);
  const vol = (args) => +((String(rodarSync('ffmpeg', ['-hide_banner', ...args, '-af', 'volumedetect', '-f', 'null', '-']).stderr).match(/mean_volume: (-?[\d.]+)/) || [])[1] ?? -20);
  const volOrig = vol(['-ss', String(f.ini), '-to', String(f.fim), '-i', arqOriginal]);
  const volNovo = vol(['-i', tmp + '-novo.mp3']);
  const antes = Math.max(0, f.ini - f.corteIni), depois = Math.max(0, f.corteFim - f.fim);
  const aparar = 'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.02,areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.02,areverse';
  rodarSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', arqOriginal, '-i', tmp + '-novo.mp3', '-filter_complex',
    `[0:a]aresample=44100,aformat=channel_layouts=mono[o];[o]asplit=2[o1][o2];` +
    `[o1]atrim=0:${f.corteIni},asetpts=N/SR/TB[a];` +
    `[1:a]aresample=44100,aformat=channel_layouts=mono,${aparar},volume=${(volOrig - volNovo).toFixed(2)}dB,adelay=${Math.round(antes * 1000)},apad=pad_dur=${depois.toFixed(3)}[b];` +
    `[o2]atrim=start=${f.corteFim},asetpts=N/SR/TB[c];[a][b][c]concat=n=3:v=0:a=1[s]`,
    '-map', '[s]', '-c:a', 'libmp3lame', '-b:a', '128k', tmp + '-saida.mp3']);
  const saida = fs.readFileSync(tmp + '-saida.mp3');
  for (const ext of ['-novo.mp3', '-saida.mp3']) fs.rmSync(tmp + ext, { force: true });
  return saida;
}

// ---------------------------------------------------------------- pasta visível do projeto (entrada/Feital Voz/<nome>)
function garantirPasta(p) {
  if (p.pasta && fs.existsSync(p.pasta)) { for (const s of SUBPASTAS) fs.mkdirSync(path.join(p.pasta, s), { recursive: true }); return p.pasta; }
  let alvo = path.join(EXPORT_BASE, nomeArq(p.nome || 'Projeto'));
  if (fs.existsSync(alvo) && !p.pasta) { for (let i = 2; ; i++) { const a = `${alvo} (${i})`; if (!fs.existsSync(a)) { alvo = a; break; } } }
  for (const s of SUBPASTAS) fs.mkdirSync(path.join(alvo, s), { recursive: true });
  p.pasta = alvo;
  return alvo;
}
const nn = (n) => String(n).padStart(2, '0');
const nomeRoteiro = (r) => nomeArq(`${nn(r.n)} - ${r.nome || 'Roteiro ' + r.n}`);

function textoOrientacoes(o, imagens = []) {
  const l = [];
  if (o.avatar) l.push(`Avatar: ${o.avatar}`);
  for (const u of o.avatarLinks || []) l.push(`Avatar (link): ${u}`);
  for (const im of imagens || []) l.push(`Imagem: ${im}`);
  if (o.formato) l.push(`Formato: ${o.formato}`);
  if (o.edicao?.length) l.push('Edição:', ...o.edicao.map((e) => `  - ${e}`));
  for (const h of o.hooksNaoFalados || []) l.push(`${h.parte} (${h.tipo === 'link' ? 'vídeo de referência' : 'referência'}): ${h.texto}`);
  for (const f of o.foras || []) l.push('', `FORA DA NARRAÇÃO — ${f.rotulo} (em ${f.parte}):`, `  ${f.texto}`);
  if (o.comentarios?.length) {
    l.push('', 'Comentários do documento:');
    for (const c of o.comentarios) l.push(`  [${c.parte}]${c.trecho ? ` "${c.trecho}"` : ''}\n     → ${c.texto}`);
  }
  return l.join('\n');
}

// audios/<nome>.roteiro.json ao lado de cada mp3: o texto EXATO que virou essa voz.
// O painel do Premiere usa na transcrição (o whisper só dá o tempo de cada palavra; o texto vem daqui)
function escreverRoteiroAudio(proj, v, bloco) {
  if (!proj.pasta || !v.arquivoPasta || !v.texto) return;
  // texto do documento (com 14, Dr., R$ 3) pra legenda; o falado (quatorze, Doutor) serve pra achar o tempo
  let original = '';
  for (const r of proj.roteiros || []) for (const b of r.blocos || []) if (b.id === bloco && b.original) original = b.original;
  const arq = path.join(proj.pasta, 'audios', v.arquivoPasta.replace(/\.mp3$/i, '') + '.roteiro.json');
  try {
    fs.writeFileSync(arq, JSON.stringify({ app: 'Feital Voz', projeto: proj.nome || '', rotulo: v.rotulo || '', versao: v.n, voz: v.vozNome || '',
      data: v.data, texto: v.texto, ...(original && original !== v.texto ? { original } : {}), ...(v.base ? { refeitaDe: v.base } : {}) }, null, 1));
  } catch (e) { console.error('roteiro do áudio:', e.message); }
}
// áudios gerados antes desta versão: escreve o .roteiro.json que falta (uma vez, ao ligar)
function completarRoteirosAudio() {
  let n = 0;
  for (const slug of fs.existsSync(DADOS) ? fs.readdirSync(DADOS) : []) {
    const p = lerProj(slug); if (!p?.pasta || !fs.existsSync(path.join(p.pasta, 'audios'))) continue;
    for (const [bloco, lista] of Object.entries(p.versoes || {})) for (const v of lista || []) {
      if (!v.arquivoPasta || !fs.existsSync(path.join(p.pasta, 'audios', v.arquivoPasta))) continue;
      if (fs.existsSync(path.join(p.pasta, 'audios', v.arquivoPasta.replace(/\.mp3$/i, '') + '.roteiro.json'))) continue;
      escreverRoteiroAudio(p, v, bloco); n++;
    }
  }
  if (n) console.log(`Escrevi o texto de ${n} áudio(s) antigo(s) (audios/*.roteiro.json)`);
}

// textos/NN - nome.txt de cada roteiro: original + pronto pra voz (o "log" dos textos)
function escreverTextos(p) {
  const dir = path.join(p.pasta, 'textos');
  for (const r of p.roteiros || []) {
    if (!r.texto?.trim()) continue;
    const arq = nomeRoteiro(r) + '.txt';
    if (r.arquivoTexto && r.arquivoTexto !== arq) { fs.rmSync(path.join(dir, r.arquivoTexto), { force: true }); fs.rmSync(path.join(dir, r.arquivoTexto.replace(/\.txt$/i, '') + '.blocos.json'), { force: true }); }   // renomeou
    r.arquivoTexto = arq;
    const blocos = (r.blocos || []).filter((b) => !b.link).map((b) => `[${[b.grupo, b.parte].filter(Boolean).join(' · ')}]\n${b.formatado}`).join('\n\n');
    fs.writeFileSync(path.join(dir, arq), [
      `${r.nome || 'Roteiro ' + r.n}${r.riscado ? '   (RISCADO)' : ''}`,
      `Criado: ${new Date(r.criado || Date.now()).toLocaleString('pt-BR')} · Atualizado: ${new Date().toLocaleString('pt-BR')}`,
      '', '=============== PRONTO PRA VOZ ===============', '', blocos,
      ...(r.orientacoes ? ['', '', '=============== ORIENTAÇÕES ===============', '', textoOrientacoes(r.orientacoes, r.imagens)] : []),
      '', '', '=============== ROTEIRO ORIGINAL ===============', '', r.texto.trim(), '',
    ].join('\n'));
    // o mesmo texto pro painel do Premiere (botão 📄 "Usar um texto"): áudio feito fora daqui (Fish Audio, gravação) ganha a legenda certa
    try {
      fs.writeFileSync(path.join(dir, arq.replace(/\.txt$/i, '') + '.blocos.json'), JSON.stringify({ app: 'Feital Voz', projeto: p.nome || '', roteiro: r.nome || '',
        blocos: (r.blocos || []).filter((b) => !b.link && b.formatado).map((b) => ({ rotulo: [b.grupo, b.parte].filter(Boolean).join(' · '), texto: b.formatado, ...(b.original && b.original !== b.formatado ? { original: b.original } : {}) })) }, null, 1));
    } catch (e) { console.error('blocos do roteiro:', e.message); }
  }
}

// ---------------------------------------------------------------- IA local
const OLLAMA = 'http://127.0.0.1:11434';
const MODELO_IA = process.env.FV_MODELO || 'qwen3:8b';
const MODELO_VISAO = process.env.FV_MODELO_VISAO || 'qwen3-vl:8b';
const ESQUEMA_VISAO = { type: 'object', required: ['genero', 'idade', 'aparencia', 'cenario', 'local', 'enquadramento', 'maos', 'objetos', 'problemas', 'presetSugerido', 'pedidoExtra'],
  properties: {
    genero: { type: 'string', enum: ['homem', 'mulher', 'indefinido'] }, idade: { type: 'string' }, aparencia: { type: 'string' },
    cenario: { type: 'string' }, local: { type: 'string', enum: ['consultório', 'hospital', 'cozinha', 'sala', 'quarto', 'carro', 'escritório', 'rua', 'outro'] },
    enquadramento: { type: 'string', enum: ['muito perto', 'peito para cima', 'meio corpo', 'longe'] },
    maos: { type: 'string' }, objetos: { type: 'array', items: { type: 'string' } }, problemas: { type: 'array', items: { type: 'string' } },
    presetSugerido: { type: 'string' }, pedidoExtra: { type: 'string' },
  } };
const PROMPT_CONECTAR = `Você prepara roteiros de anúncio em português do Brasil para uma voz sintética.
Você recebe as frases numeradas e uma lista de pares candidatos ("3" = frase 3 com a frase 4).
Para CADA candidato, decida se as duas frases devem virar uma frase só quando faladas.

Responda ligar = true só se a segunda frase claramente continua, completa ou conclui a primeira (ou é um item da mesma lista).
Responda ligar = false se elas são ideias separadas, ou se ligar deixaria a frase longa e confusa. Na dúvida, false.

Conectivo (só quando ligar = true): "" (só vírgula), "e", "mas", "porque", "então", "só que", "já que", "e é por isso que", "que", "até".
Use o que deixa a relação clara: causa/consequência → "e é por isso que" ou "porque"; contraste → "mas"; continuação ou lista → "".
Se a segunda frase já começa com "E", "Mas" ou "Até", use "" (ela já tem o conectivo) — exceto quando "e é por isso que" deixar a causa mais clara.`;
const EXEMPLO_ENTRADA = `1: A inflamação trava a defesa do corpo, foi o que disse o urologista, Doutor Carlos.
2: E o remédio não consegue combater essa inflamação.
3: Mas o chá sim.
4: Eu também tomava remédio.
5: Até descobrir esse truque simples.
6: O truque leva dois minutos por dia.
7: Pouca gente sabe disso.

Candidatos: 1, 2, 4, 5, 6`;
const EXEMPLO_SAIDA = JSON.stringify({ decisoes: [
  { depois: 1, ligar: true, conectivo: 'e é por isso que' }, { depois: 2, ligar: true, conectivo: '' },
  { depois: 4, ligar: true, conectivo: '' }, { depois: 5, ligar: false, conectivo: '' }, { depois: 6, ligar: false, conectivo: '' }] });
const ESQUEMA = { type: 'object', required: ['decisoes'], properties: { decisoes: { type: 'array', items: {
  type: 'object', required: ['depois', 'ligar', 'conectivo'],
  properties: { depois: { type: 'integer' }, ligar: { type: 'boolean' }, conectivo: { type: 'string', enum: LIGACOES } } } } } };

// ---------------------------------------------------------------- rotas
// testa uma chave sem gastar crédito (lista de vozes / assinatura)
async function testarChave(servico, chave, grupo) {
  try {
    if (servico === 'minimax') {
      const r = await fetch(`https://api.minimax.io/v1/get_voice${grupo ? '?GroupId=' + grupo : ''}`, {
        method: 'POST', headers: { Authorization: 'Bearer ' + chave, 'Content-Type': 'application/json' }, body: JSON.stringify({ voice_type: 'system' }),
        signal: AbortSignal.timeout(15000) });
      const j = await r.json().catch(() => ({}));
      if (j.base_resp?.status_code === 0) return { ok: true, msg: `Chave da MiniMax funcionando (${(j.system_voice || []).length} vozes prontas na conta).` };
      return { ok: false, msg: `A MiniMax recusou a chave: ${j.base_resp?.status_msg || 'HTTP ' + r.status}` };
    }
    const h = { 'xi-api-key': chave };
    let r = await fetch('https://api.elevenlabs.io/v1/user/subscription', { headers: h, signal: AbortSignal.timeout(15000) });
    if (r.ok) { const s = await r.json(); return { ok: true, msg: `Chave da ElevenLabs funcionando (plano ${s.tier}, ${(s.character_limit - s.character_count).toLocaleString('pt-BR')} créditos).` }; }
    r = await fetch('https://api.elevenlabs.io/v1/voices', { headers: h, signal: AbortSignal.timeout(15000) });   // chave com permissão limitada
    if (r.ok) return { ok: true, msg: 'Chave da ElevenLabs funcionando (sem permissão para ver os créditos, mas gera áudio).' };
    return { ok: false, msg: `A ElevenLabs recusou a chave (HTTP ${r.status}).` };
  } catch (e) { return { ok: false, msg: 'Não consegui falar com o serviço: ' + e.message }; }
}

const rotas = {
  // ⚙ configurações: mostra as chaves só mascaradas
  'GET /api/config': (req, res) => {
    checarRecursos();
    // configData: -1 = este servidor não enxerga o config.json (ex.: foi ligado num ambiente isolado);
    // o abrir.vbs compara com o arquivo de verdade e, se ele existir, liga um servidor novo
    let configData = -1; try { configData = fs.statSync(ARQ_CONFIG).mtimeMs; } catch {}
    json(res, 200, { instalado: INSTALADO, arquivo: ARQ_CONFIG, configData, pasta: EXPORT_BASE, pastaPadrao: PASTA_PADRAO,
      minimax: { tem: !!MM.chave, mascara: mascarar(MM.chave), grupo: MM.grupo, origem: ORIGEM.minimax },
      eleven: { tem: !!CHAVE, mascara: mascarar(CHAVE), origem: ORIGEM.eleven },
      recursos: RECURSOS });
  },
  // salva: chave vazia não mexe; "limpar" apaga a chave colada (volta a valer o .env, se houver)
  'PUT /api/config': async (req, res) => {
    const b = await corpo(req); const c = lerConfig();
    const limpa = (s) => String(s || '').trim().replace(/^Bearer\s+/i, '').replace(/^["']|["']$/g, '');
    if (b.limpar === 'minimax') { delete c.minimax; delete c.minimaxGrupo; }
    if (b.limpar === 'eleven') delete c.elevenlabs;
    if (limpa(b.minimax)) c.minimax = limpa(b.minimax);
    if (b.minimaxGrupo != null) { const g = String(b.minimaxGrupo).trim(); if (g && !/^\d+$/.test(g)) return json(res, 400, { erro: 'O Group ID tem só números' }); c.minimaxGrupo = g; }
    if (limpa(b.eleven)) c.elevenlabs = limpa(b.eleven);
    if (INSTALADO && b.pasta != null) {
      const p = String(b.pasta).trim();
      if (p && !path.isAbsolute(p)) return json(res, 400, { erro: 'Use o caminho completo da pasta (ex.: D:\\Vozes)' });
      if (p) { try { fs.mkdirSync(p, { recursive: true }); } catch (e) { return json(res, 400, { erro: 'Não consegui usar essa pasta: ' + e.message }); } c.pasta = path.resolve(p); }
      else delete c.pasta;
    }
    gravarConfig(c); carregarChaves(); aplicarPastas();
    json(res, 200, { ok: true });
  },
  'POST /api/config/testar': async (req, res) => {
    const b = await corpo(req); const servico = b.servico === 'eleven' ? 'eleven' : 'minimax';
    const chave = String(b.chave || '').trim().replace(/^Bearer\s+/i, '') || (servico === 'eleven' ? CHAVE : MM.chave);
    if (!chave) return json(res, 200, { ok: false, msg: 'Cole a chave primeiro.' });
    const grupo = String(b.grupo ?? MM.grupo ?? '').trim();
    json(res, 200, await testarChave(servico, chave, /^\d+$/.test(grupo) ? grupo : ''));
  },

  'GET /api/estado': async (req, res) => {
    if (!CHAVE) return json(res, 200, { eleven: false });
    try {
      const s = await (await eleven('/v1/user/subscription')).json();
      json(res, 200, { eleven: true, creditosUsados: s.character_count, creditosLimite: s.character_limit, plano: s.tier });
    } catch (e) { json(res, 200, { eleven: false, erro: e.message }); }
  },

  'GET /api/vozes': async (req, res) => {
    if (!CHAVE) return json(res, 200, []);
    if (!cacheVozes || Date.now() - cacheVozesEm > 10 * 60e3) {
      const v = await (await eleven('/v1/voices')).json();
      cacheVozes = (v.voices || []).map((x) => ({ id: x.voice_id, nome: x.name.trim(), categoria: x.category, preview: x.preview_url }));
      const ordem = { cloned: 0, professional: 1, generated: 2, premade: 3 };
      cacheVozes.sort((a, b) => (ordem[a.categoria] ?? 9) - (ordem[b.categoria] ?? 9) || a.nome.localeCompare(b.nome));
      cacheVozesEm = Date.now();
    }
    json(res, 200, cacheVozes);
  },

  // vozes da MiniMax: suas clonadas (com o apelido que você deu no app) + as prontas em português
  'GET /api/minimax/vozes': async (req, res) => {
    if (!MM.chave) return json(res, 200, { ok: false, clones: [], sistema: [] });
    try {
      const r = await fetch(`https://api.minimax.io/v1/get_voice${MM.grupo ? '?GroupId=' + MM.grupo : ''}`, {
        method: 'POST', headers: { Authorization: 'Bearer ' + MM.chave, 'Content-Type': 'application/json' }, body: JSON.stringify({ voice_type: 'all' }) });
      const j = await r.json();
      if (j.base_resp?.status_code !== 0) return json(res, 200, { ok: false, erro: j.base_resp?.status_msg, clones: [], sistema: [] });
      const ap = lerApelidos();
      json(res, 200, {
        ok: true,
        // vozes da biblioteca do site, adicionadas por ID (não vêm na lista da API)
        extras: Object.entries(ap._extras || {}).map(([id, nome]) => ({ id, nome })),
        clones: (j.voice_cloning || []).map((v) => ({ id: v.voice_id, data: v.created_time, nome: ap[v.voice_id] || '', idioma: ap._idiomas?.[v.voice_id] || 'pt' }))
          .sort((a, b) => (b.data || '').localeCompare(a.data || '')),
        sistema: (j.system_voice || []).filter((v) => /^Portuguese_/.test(v.voice_id)).map((v) => ({ id: v.voice_id, nome: v.voice_name || v.voice_id })),
        // catálogo: português + inglês + a "Trustworthy Advisor" (hindi), com a descrição oficial
        catalogo: (j.system_voice || []).filter((v) => /^(Portuguese|English|Spanish)_/.test(v.voice_id) || v.voice_id === 'hindi_male_1_v2')
          .map((v) => ({ id: v.voice_id, nome: v.voice_name || v.voice_id, idioma: v.voice_id.split('_')[0], descricao: (v.description || []).join(' ') })),
        favoritas: ap._favoritas || {},
      });
    } catch (e) { json(res, 200, { ok: false, erro: e.message, clones: [], sistema: [] }); }
  },
  'GET /api/minimax/uso': (req, res) => {
    const u = lerUsoMM(); const ini = inicioCiclo(u.diaRenovacao || 1);
    const doCiclo = u.registros.filter((r) => new Date(r.data) >= ini);
    const usados = doCiclo.reduce((s, r) => s + (+r.pontos || 0), 0);
    json(res, 200, { ok: !!MM.chave, cota: u.cota, diaRenovacao: u.diaRenovacao, inicio: ini.toISOString(), usados,
      restam: Math.max(0, u.cota - usados), geracoes: doCiclo.length, ultimos: doCiclo.slice(-8).reverse() });
  },
  'PUT /api/minimax/uso': async (req, res) => {
    const b = await corpo(req); const u = lerUsoMM();
    if (+b.cota > 0) u.cota = Math.round(+b.cota);
    if (+b.diaRenovacao >= 1 && +b.diaRenovacao <= 31) u.diaRenovacao = Math.round(+b.diaRenovacao);
    fs.writeFileSync(ARQ_USO_MM, JSON.stringify(u, null, 2)); json(res, 200, { ok: true });
  },

  // amostra de ~8 s de uma voz (2.8 Turbo), guardada em dados/amostras-mm/<id>.mp3 — só gera se ainda não existe
  'POST /api/minimax/amostra': async (req, res) => {
    if (!MM.chave) return json(res, 400, { erro: 'Falta a chave da MiniMax: cole em ⚙ Configurações' });
    const b = await corpo(req); const id = String(b.id || '').trim();
    if (!/^[\w() .,-]+$/.test(id)) return json(res, 400, { erro: 'ID inválido' });
    const arq = path.join(DIR_AMOSTRAS, id.replace(/[^\w.-]/g, '_') + '.mp3');
    if (fs.existsSync(arq) && !b.refazer) return json(res, 200, { ok: true, jaExistia: true });
    const modelo = 'speech-2.8-turbo';
    const r = await fetch(`https://api.minimax.io/v1/t2a_v2${MM.grupo ? '?GroupId=' + MM.grupo : ''}`, {
      method: 'POST', headers: { Authorization: 'Bearer ' + MM.chave, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: modelo, text: ehEs(id) ? TEXTO_AMOSTRA_ES : TEXTO_AMOSTRA, stream: false, language_boost: ehEs(id) ? 'Spanish' : 'Portuguese', output_format: 'hex',
        voice_setting: { voice_id: id, speed: 1, vol: 1, pitch: 0 }, audio_setting: { sample_rate: 32000, bitrate: 128000, format: 'mp3', channel: 1 } }) });
    const j = await r.json().catch(() => ({}));
    if (j.base_resp?.status_code !== 0 || !j.data?.audio) return json(res, 502, { erro: j.base_resp?.status_msg || `HTTP ${r.status}`, codigo: j.base_resp?.status_code });
    fs.mkdirSync(DIR_AMOSTRAS, { recursive: true });
    fs.writeFileSync(arq, Buffer.from(j.data.audio, 'hex'));
    const chars = j.extra_info?.usage_characters ?? TEXTO_AMOSTRA.length;
    registrarUsoMM({ pontos: Math.round(chars * 0.6), caracteres: chars, modelo, voz: b.nome || id, projeto: 'amostras' });
    json(res, 200, { ok: true, duracao: (j.extra_info?.audio_length || 0) / 1000 });
  },
  'GET /api/minimax/amostras': (req, res) => {
    let l = []; try { l = fs.readdirSync(DIR_AMOSTRAS).filter((f) => f.endsWith('.mp3')).map((f) => f.slice(0, -4)); } catch {}
    json(res, 200, l);
  },

  // ---------------- clonar voz pela API (3 passos: preparar o áudio → ouvir → enviar e clonar)
  // 1) preparar: recebe o arquivo, corta início/fim pedidos, tira silêncio das pontas, iguala o volume (mono 44,1 kHz)
  'POST /api/minimax/clone/preparar': async (req, res, q) => {
    if (!RECURSOS.ffmpeg) return json(res, 400, { erro: 'Preparar o áudio para clonar precisa do FFmpeg instalado neste PC (veja o guia).' });
    const buf = await corpoBruto(req);
    if (!buf.length) return json(res, 400, { erro: 'Arquivo vazio' });
    const token = `c${Date.now().toString(36)}`, dir = path.join(DIR_CLONES, token); fs.mkdirSync(dir, { recursive: true });
    const ext = (path.extname(q.get('nome') || '') || '.bin').toLowerCase().replace(/[^.\w]/g, '');
    const orig = path.join(dir, 'original' + ext); fs.writeFileSync(orig, buf);
    const ini = Math.max(0, +q.get('ini') || 0), fim = Math.max(0, +q.get('fim') || 0);
    const durOrig = +String(rodarSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', orig]).stdout).trim() || 0;
    const corte = [...(ini ? ['-ss', String(ini)] : []), ...(fim && fim > ini ? ['-to', String(fim)] : [])];
    const limpo = path.join(dir, 'limpo.mp3');
    const pontas = 'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.25';
    try {
      await rodar('ffmpeg', ['-v', 'error', '-y', ...corte, '-i', orig, '-vn', '-af', `${pontas},areverse,${pontas},areverse,highpass=f=70,loudnorm=I=-18:TP=-2,aresample=44100`,
        '-ac', '1', '-t', '300', '-c:a', 'libmp3lame', '-b:a', '192k', limpo]);
    } catch (e) { return json(res, 400, { erro: 'Não consegui ler esse arquivo de áudio/vídeo: ' + e.message }); }
    const dur = +String(rodarSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', limpo]).stdout).trim() || 0;
    const mb = fs.statSync(limpo).size / 1048576, avisos = [];
    if (dur < 10) avisos.push('Ficou com menos de 10 s de fala: a MiniMax não aceita. Use um trecho maior.');
    else if (dur < 30) avisos.push('Funciona, mas com menos de 30 s a voz costuma ficar menos parecida. O ideal é 1 a 2 min.');
    if (durOrig - (fim || durOrig) + ini > 0 || dur >= 299.5) { if (dur >= 299.5) avisos.push('Passou de 5 min: usei só os primeiros 5 min.'); }
    json(res, 200, { ok: dur >= 10, token, duracao: +dur.toFixed(1), duracaoOriginal: +durOrig.toFixed(1), mb: +mb.toFixed(2), avisos, previa: `/api/minimax/clone/previa?token=${token}` });
  },
  'GET /api/minimax/clone/previa': (req, res, q) => {
    const f = path.join(DIR_CLONES, seguro(q.get('token')), 'limpo.mp3');
    if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'no-store' }); fs.createReadStream(f).pipe(res);
  },
  // 2) enviar: sobe o arquivo (purpose voice_clone), clona com o ID escolhido, guarda o apelido/idioma
  //    e já gera a amostra curta, que é o primeiro uso (voz clonada sem uso some depois de uns dias)
  'POST /api/minimax/clone/enviar': async (req, res) => {
    if (!MM.chave) return json(res, 400, { erro: 'Falta a chave da MiniMax: cole em ⚙ Configurações' });
    const b = await corpo(req); const limpo = path.join(DIR_CLONES, seguro(b.token), 'limpo.mp3');
    if (!fs.existsSync(limpo)) return json(res, 400, { erro: 'Prepare o áudio de novo (o arquivo temporário sumiu)' });
    const id = String(b.voiceId || '').trim(), apelido = String(b.apelido || '').trim(), idioma = b.idioma === 'es' ? 'es' : 'pt';
    if (!/^[A-Za-z][A-Za-z0-9_-]{6,254}[A-Za-z0-9]$/.test(id)) return json(res, 400, { erro: 'ID inválido: comece com letra, use letras/números/-/_, mínimo 8 caracteres, sem terminar em - ou _' });
    if (!apelido) return json(res, 400, { erro: 'Dê um nome para a voz' });
    const G = MM.grupo ? '?GroupId=' + MM.grupo : '';
    try {
      const fd = new FormData(); fd.append('purpose', 'voice_clone');
      fd.append('file', new Blob([fs.readFileSync(limpo)], { type: 'audio/mpeg' }), `${id}.mp3`);
      const up = await (await fetch(`https://api.minimax.io/v1/files/upload${G}`, { method: 'POST', headers: { Authorization: 'Bearer ' + MM.chave }, body: fd })).json();
      const fileId = up.file?.file_id;
      if (up.base_resp?.status_code !== 0 || !fileId) throw new Error(`envio do arquivo: ${up.base_resp?.status_msg || 'sem file_id'}`);
      const cl = await (await fetch(`https://api.minimax.io/v1/voice_clone${G}`, { method: 'POST', headers: { Authorization: 'Bearer ' + MM.chave, 'Content-Type': 'application/json' },
        body: JSON.stringify({ file_id: fileId, voice_id: id, need_noise_reduction: true, need_volume_normalization: true }) })).json();
      if (cl.base_resp?.status_code !== 0) throw new Error(`clonagem: ${cl.base_resp?.status_msg || 'erro'} (código ${cl.base_resp?.status_code})`);
      const ap = lerApelidos(); ap[id] = apelido; ap._idiomas ||= {}; ap._idiomas[id] = idioma; fs.writeFileSync(ARQ_APELIDOS, JSON.stringify(ap, null, 2));
      // primeiro uso: amostra curta no idioma da voz
      const modelo = 'speech-2.8-turbo', texto = idioma === 'es' ? TEXTO_AMOSTRA_ES : TEXTO_AMOSTRA;
      const j = await (await fetch(`https://api.minimax.io/v1/t2a_v2${G}`, { method: 'POST', headers: { Authorization: 'Bearer ' + MM.chave, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: modelo, text: texto, stream: false, language_boost: idioma === 'es' ? 'Spanish' : 'Portuguese', output_format: 'hex',
          voice_setting: { voice_id: id, speed: 1, vol: 1, pitch: 0 }, audio_setting: { sample_rate: 32000, bitrate: 128000, format: 'mp3', channel: 1 } }) })).json().catch(() => ({}));
      let amostra = null;
      if (j.base_resp?.status_code === 0 && j.data?.audio) {
        fs.mkdirSync(DIR_AMOSTRAS, { recursive: true }); fs.writeFileSync(path.join(DIR_AMOSTRAS, id.replace(/[^\w.-]/g, '_') + '.mp3'), Buffer.from(j.data.audio, 'hex'));
        const chars = j.extra_info?.usage_characters ?? texto.length;
        registrarUsoMM({ pontos: Math.round(chars * 0.6), caracteres: chars, modelo, voz: apelido, projeto: 'clonagem (amostra)' });
        amostra = `/amostra-mm/${id.replace(/[^\w.-]/g, '_')}.mp3`;
      }
      json(res, 200, { ok: true, id, amostra, aviso: amostra ? '' : 'A voz foi clonada, mas a amostra falhou: gere um bloco curto com ela hoje para ela não expirar.' });
    } catch (e) { json(res, 502, { erro: e.message }); }
  },

  'PUT /api/minimax/apelido': async (req, res) => {
    const b = await corpo(req); const ap = lerApelidos();
    if (b.favorita != null) { ap._favoritas ||= {}; if (b.favorita) ap._favoritas[b.id] = b.nota || ''; else delete ap._favoritas[b.id]; }
    else if (b.extra) { ap._extras ||= {}; if (b.nome?.trim()) ap._extras[b.id.trim()] = b.nome.trim(); else delete ap._extras[b.id]; }
    else if (b.nome?.trim()) ap[b.id] = b.nome.trim(); else delete ap[b.id];
    fs.writeFileSync(ARQ_APELIDOS, JSON.stringify(ap, null, 2)); json(res, 200, { ok: true });
  },

  // lista de vozes: exportar (para mandar a outra pessoa da mesma conta) e importar (junta, não apaga nada)
  'GET /api/minimax/lista': (req, res) => { const ap = lerApelidos(); delete ap._padraoVisto; json(res, 200, ap); },
  'POST /api/minimax/lista': async (req, res) => {
    const b = await corpo(req);
    if (!b || typeof b !== 'object' || Array.isArray(b)) return json(res, 400, { erro: 'Esse arquivo não é uma lista de vozes do Feital Voz' });
    json(res, 200, { ok: true, novos: juntarListaVozes(b) });
  },

  'GET /api/projetos': (req, res) => {
    const lista = fs.readdirSync(DADOS).map((s) => { const p = lerProj(s); return p && { slug: s, nome: p.nome, atualizado: p.atualizado }; })
      .filter(Boolean).sort((a, b) => (b.atualizado || '').localeCompare(a.atualizado || ''));
    json(res, 200, lista);
  },

  'GET /api/projeto': (req, res, q) => {
    const p = lerProj(q.get('slug'));
    p ? json(res, 200, p) : json(res, 404, { erro: 'Projeto não encontrado' });
  },

  // salva o que a interface manda; as versões de áudio são do servidor e nunca são apagadas por aqui
  'PUT /api/projeto': async (req, res, q) => {
    const slug = seguro(q.get('slug'));
    const novo = await corpo(req);
    const antigo = lerProj(slug) || {};
    const p = { ...novo, versoes: antigo.versoes || {}, pasta: antigo.pasta || novo.pasta };
    garantirPasta(p);
    try { escreverTextos(p); } catch (e) { console.error('textos:', e.message); }
    salvarProj(slug, p);
    json(res, 200, { ok: true, pasta: p.pasta, arquivosTexto: Object.fromEntries((p.roteiros || []).map((r) => [r.id, r.arquivoTexto])) });
  },

  'POST /api/gerar': async (req, res) => {
    const b = await corpo(req);
    const motor = b.motor === 'minimax' ? 'minimax' : 'elevenlabs';
    if (motor === 'elevenlabs' && !CHAVE) return json(res, 400, { erro: 'Falta a chave da ElevenLabs: cole em ⚙ Configurações' });
    if (motor === 'minimax' && !MM.chave) return json(res, 400, { erro: 'Falta a chave da MiniMax: cole em ⚙ Configurações' });
    const slug = seguro(b.slug), bloco = seguro(b.blocoId);
    const proj = lerProj(slug);
    if (!proj) return json(res, 404, { erro: 'Salve o projeto antes de gerar' });
    const texto = String(b.texto || '').trim();
    if (!texto) return json(res, 400, { erro: 'Bloco vazio' });
    try {
      const s = await sintetizar({ ...b, motor }, texto, proj.nome);
      json(res, 200, salvarVersao(slug, proj, bloco, s, { rotulo: b.rotulo, roteiroId: b.roteiroId, voz: b.voz, vozNome: b.vozNome, texto }));
    } catch (e) { json(res, 502, { erro: e.message }); }
  },

  // ≡ frases de uma versão: o whisper marca onde cada frase começa e termina no áudio
  'POST /api/frases': async (req, res) => {
    const b = await corpo(req); const slug = seguro(b.slug), bloco = seguro(b.blocoId);
    const proj = lerProj(slug); const v = proj?.versoes?.[bloco]?.find((x) => x.n === +b.n);
    if (!v) return json(res, 404, { erro: 'Versão não encontrada' });
    if (!RECURSOS.whisper || !RECURSOS.ffmpeg) return json(res, 400, { erro: 'Separar frases precisa do whisper e do FFmpeg instalados neste PC.' });
    try { json(res, 200, { frases: await frasesDaVersao(slug, bloco, v) }); }
    catch (e) { json(res, 500, { erro: 'Não consegui separar as frases: ' + e.message }); }
  },

  // ↻ refaz só a frase i e cola no lugar, gerando uma versão nova (a antiga continua lá)
  'POST /api/refazer-frase': async (req, res) => {
    const b = await corpo(req); const slug = seguro(b.slug), bloco = seguro(b.blocoId);
    const proj = lerProj(slug); const v = proj?.versoes?.[bloco]?.find((x) => x.n === +b.n);
    if (!v) return json(res, 404, { erro: 'Versão não encontrada' });
    if (!RECURSOS.whisper || !RECURSOS.ffmpeg) return json(res, 400, { erro: 'Refazer uma frase precisa do whisper e do FFmpeg instalados neste PC.' });
    try {
      const frases = await frasesDaVersao(slug, bloco, v);
      const i = +b.i; const f = frases[i]; if (!f) throw new Error('Frase não encontrada');
      const novoTexto = String(b.texto || f.texto).trim();
      const cfg = { motor: v.motor, voz: v.voz, vozNome: v.vozNome, modelo: v.modelo, ...(v.params || {}),
        similarity: v.params?.similarity_boost, emotion: v.params?.emotion };
      const s = await sintetizar(cfg, novoTexto, proj.nome);
      const dir = path.join(pastaProj(slug), 'audio');
      const unido = emendarFrase(path.join(dir, v.arquivo), frases, i, s.audio);
      const textoFinal = frases.map((x, k) => (k === i ? novoTexto : x.texto)).join(' ');
      const nova = salvarVersao(slug, proj, bloco, { ...s, audio: unido, duracao: duracaoMp3(unido), ali: null },
        { rotulo: v.rotulo, roteiroId: v.roteiroId, voz: v.voz, vozNome: v.vozNome, texto: textoFinal, base: { de: v.n, frase: i + 1 }, sufixo: ` (frase ${i + 1} refeita)` });
      json(res, 200, nova);
    } catch (e) { json(res, 502, { erro: e.message }); }
  },

  // marca a versão que vai para a exportação
  'POST /api/escolher': async (req, res) => {
    const b = await corpo(req); const slug = seguro(b.slug); const p = lerProj(slug);
    if (!p) return json(res, 404, {});
    (p.escolhidas ||= {})[seguro(b.blocoId)] = +b.n; salvarProj(slug, p); json(res, 200, { ok: true });
  },

  'POST /api/exportar': async (req, res) => {
    const b = await corpo(req); const slug = seguro(b.slug); const p = lerProj(slug);
    if (!p) return json(res, 404, { erro: 'Projeto não encontrado' });
    garantirPasta(p);
    const pasta = path.join(p.pasta, 'audios', 'escolhidos');
    fs.mkdirSync(pasta, { recursive: true });
    const manifesto = { projeto: p.nome, exportado: new Date().toISOString(), segmentos: [] };
    let ordem = 0;
    const roteiros = (p.roteiros?.length ? p.roteiros : [{ n: 1, nome: '', blocos: p.blocos }]).filter((r) => !r.riscado);
    for (const r of roteiros) for (const bl of r.blocos || []) {
      const n = p.escolhidas?.[bl.id]; const v = (p.versoes?.[bl.id] || []).find((x) => x.n === n);
      if (!v) continue;
      ordem++;
      const base = nomeArq([nn(ordem), r.nome, bl.grupo, bl.parte].filter(Boolean).join(' - '));
      const destino = semSobrescrever(path.join(pasta, base + '.mp3'));
      fs.copyFileSync(path.join(pastaProj(slug), 'audio', v.arquivo), destino);
      // o texto vai junto, com o mesmo nome: o painel do Premiere acha a legenda certa pelo nome do áudio
      try {
        fs.writeFileSync(destino.replace(/\.mp3$/i, '') + '.roteiro.json', JSON.stringify({ app: 'Feital Voz', projeto: p.nome || '', rotulo: [r.nome, bl.grupo, bl.parte].filter(Boolean).join(' - '),
          versao: v.n, voz: v.vozNome || '', data: v.data, texto: v.texto, ...(bl.original && bl.original !== v.texto ? { original: bl.original } : {}) }, null, 1));
      } catch (e) { console.error('roteiro do escolhido:', e.message); }
      manifesto.segmentos.push({ ordem, roteiro: r.nome, grupo: bl.grupo, parte: bl.parte, audio: path.basename(destino), versao: v.n,
        voz: v.vozNome, motor: v.motor, modelo: v.modelo, duracao: v.duracao, textoOriginal: bl.original, textoFalado: v.texto });
    }
    if (!ordem) return json(res, 400, { erro: 'Nenhum bloco tem áudio gerado ainda' });
    fs.writeFileSync(semSobrescrever(path.join(pasta, 'manifesto.json')), JSON.stringify(manifesto, null, 2));
    json(res, 200, { pasta, arquivos: ordem });
  },

  // importar documento de criativos (.docx ou texto): devolve os criativos encontrados
  'POST /api/importar': async (req, res, q) => {
    const buf = await corpoBruto(req);
    const nome = decodeURIComponent(q.get('nome') || 'documento');
    let linhas, comentarios = {}, midias = {};
    if (/\.docx$/i.test(nome) || buf.readUInt32LE(0) === 0x04034b50) ({ linhas, comentarios, midias } = lerDocx(buf));
    else linhas = buf.toString('utf8').replace(/\r/g, '').split('\n');
    const criativos = lerCriativos(linhas, comentarios);
    const id = Date.now().toString(36);
    for (const [k, v] of IMPORTS) if (Date.now() - v.em > 3 * 3600e3) IMPORTS.delete(k);   // limpa os velhos
    IMPORTS.set(id, { midias, em: Date.now(), nome });
    const comum = { id, arquivo: nome, comentarios: Object.keys(comentarios).length, imagens: Object.keys(midias).length };
    // sem "Criativo N - data": é um documento livre (VSL, roteiro longo)
    if (!criativos.length) {
      const documento = lerDocumentoLivre(linhas, comentarios);
      if (!documento.texto.trim()) return json(res, 400, { erro: 'Não achei texto falado no documento' });
      return json(res, 200, { ...comum, tipo: 'livre', documento });
    }
    json(res, 200, { ...comum, tipo: 'criativos', criativos });
  },

  'GET /api/importar-img': (req, res, q) => {
    const imp = IMPORTS.get(q.get('id')); const f = imp?.midias[path.basename(q.get('nome') || '')];
    if (!f) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(q.get('nome')).toLowerCase()] || 'image/png', 'Cache-Control': 'max-age=3600' });
    res.end(f());
  },

  // grava as imagens escolhidas em <pasta do projeto>/avatar
  'POST /api/importar-imagens': async (req, res) => {
    const b = await corpo(req); const slug = seguro(b.slug); const p = lerProj(slug); const imp = IMPORTS.get(b.id);
    if (!p) return json(res, 404, { erro: 'Projeto não encontrado' });
    if (!imp) return json(res, 410, { erro: 'O documento importado expirou; importe de novo' });
    garantirPasta(p);
    const salvos = [];
    for (const [i, it] of (b.itens || []).entries()) {
      const f = imp.midias[path.basename(it.nome)]; if (!f) continue;
      const alvo = semSobrescrever(path.join(p.pasta, 'avatar', nomeArq(it.destino) + path.extname(it.nome).toLowerCase()));
      fs.writeFileSync(alvo, f());
      salvos.push({ i, nome: it.nome, arquivo: 'avatar/' + path.basename(alvo) });
    }
    json(res, 200, { salvos });
  },

  // presets de avatar (editáveis); sem arquivo, a interface usa os padrões
  'GET /api/presets': (req, res) => {
    try { json(res, 200, JSON.parse(fs.readFileSync(ARQ_PRESETS, 'utf8'))); } catch { json(res, 200, null); }
  },
  'PUT /api/presets': async (req, res) => {
    const p = await corpo(req);
    if (!Array.isArray(p?.bases) || !Array.isArray(p?.modificadores)) return json(res, 400, { erro: 'Presets inválidos' });
    fs.writeFileSync(ARQ_PRESETS, JSON.stringify(p, null, 2)); json(res, 200, { ok: true });
  },

  // imagem colada (Ctrl+V) → <pasta>/avatar/<nome>.png
  'POST /api/avatar-colar': async (req, res, q) => {
    const p = lerProj(q.get('slug'));
    if (!p) return json(res, 404, { erro: 'Salve o projeto antes' });
    garantirPasta(p);
    const buf = await corpoBruto(req);
    const ext = buf[0] === 0xff && buf[1] === 0xd8 ? '.jpg' : buf.toString('ascii', 8, 12) === 'WEBP' ? '.webp' : '.png';
    const alvo = semSobrescrever(path.join(p.pasta, 'avatar', nomeArq(q.get('nome') || 'avatar') + ext));
    fs.writeFileSync(alvo, buf);
    json(res, 200, { arquivo: 'avatar/' + path.basename(alvo) });
  },

  // 👁 IA local com visão: descreve o avatar e sugere preset + pedido extra (só sugere; você confirma)
  'POST /api/analisar-imagem': async (req, res) => {
    const b = await corpo(req); const p = lerProj(b.slug);
    if (!p?.pasta) return json(res, 404, { erro: 'Projeto sem pasta' });
    const f = path.resolve(p.pasta, b.rel || '');
    if (!f.startsWith(path.resolve(p.pasta)) || !fs.existsSync(f)) return json(res, 404, { erro: 'Imagem não encontrada' });
    const presets = (b.presets || []).map((x) => `- ${x.id}: ${x.nome} — ${x.descricao || ''}`).join('\n');
    const r = await fetch(OLLAMA + '/api/chat', {
      method: 'POST',
      body: JSON.stringify({
        model: MODELO_VISAO, stream: false, think: false, keep_alive: '5m',
        // o preset sugerido só pode ser um dos ids existentes
        format: { ...ESQUEMA_VISAO, properties: { ...ESQUEMA_VISAO.properties, presetSugerido: { type: 'string', enum: (b.presets || []).map((x) => x.id).concat(['neutro']).filter((v, i, a) => a.indexOf(v) === i) } } },
        options: { temperature: 0.1, num_ctx: 6144 },
        messages: [{ role: 'user', images: [fs.readFileSync(f).toString('base64')], content:
`Esta imagem é o print de um vídeo que vai virar avatar de um anúncio (a pessoa fala para a câmera).
Descreva em português, curto e objetivo:
- a pessoa (gênero, idade aproximada, aparência: cabelo, óculos, roupa);
- o cenário e onde ela está;
- o enquadramento;
- o que as mãos estão fazendo;
- objetos visíveis;
- problemas para usar como avatar (legenda ou texto na tela, logos, objeto atrapalhando na frente, mãos cortadas, rosto cortado, enquadramento ruim).
Depois escolha qual destes presets combina melhor com o que precisa ser feito:
${presets}
E escreva um "pedidoExtra": uma instrução curta, em português, para corrigir os problemas que você viu (ex.: "tirar o laptop da mesa; mãos soltas apoiadas na mesa").
${b.contexto ? 'Orientações do roteiro (levar em conta):\n' + b.contexto : ''}` }],
      }),
    });
    if (!r.ok) return json(res, 502, { erro: `IA de visão: ${r.status} ${(await r.text()).slice(0, 200)}` });
    try { json(res, 200, JSON.parse((await r.json()).message?.content || '{}')); }
    catch { json(res, 502, { erro: 'A IA de visão respondeu fora do formato' }); }
  },

  // copia as imagens da etapa atual de todos os avatares para avatar/etapa N/ (01 - C90.png…), na ordem do prompt
  'POST /api/avatar-etapa': async (req, res) => {
    const b = await corpo(req); const p = lerProj(b.slug);
    if (!p?.pasta) return json(res, 404, { erro: 'Projeto sem pasta' });
    const dir = path.join(p.pasta, 'avatar', nomeArq(b.pasta || 'etapa'));
    fs.mkdirSync(dir, { recursive: true });
    const feitos = [];
    for (const [i, it] of (b.itens || []).entries()) {
      const de = path.resolve(p.pasta, it.rel);
      if (!de.startsWith(path.resolve(p.pasta)) || !fs.existsSync(de)) continue;
      const alvo = semSobrescrever(path.join(dir, nomeArq(`${nn(i + 1)} - ${it.nome}`) + path.extname(de)));
      fs.copyFileSync(de, alvo); feitos.push(path.basename(alvo));
    }
    json(res, 200, { pasta: dir, arquivos: feitos });
  },

  // arquivo da pasta do projeto (miniaturas dos avatares)
  'GET /api/arquivo': (req, res, q) => {
    const p = lerProj(q.get('slug'));
    if (!p?.pasta) { res.writeHead(404); return res.end(); }
    const f = path.resolve(p.pasta, q.get('rel') || '');
    if (!f.startsWith(path.resolve(p.pasta)) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  },

  // histórico completo num .txt (textos/Histórico.txt), riscados marcados
  'POST /api/historico-txt': async (req, res) => {
    const b = await corpo(req); const slug = seguro(b.slug); const p = lerProj(slug);
    if (!p) return json(res, 404, { erro: 'Projeto não encontrado' });
    garantirPasta(p);
    const linhas = [`HISTÓRICO — ${p.nome}`, `Gerado em ${new Date().toLocaleString('pt-BR')}`, `Pasta: ${p.pasta}`, ''];
    for (const r of p.roteiros || []) {
      linhas.push('', '────────────────────────────────────────────',
        `${nn(r.n)} · ${r.nome || 'Roteiro ' + r.n}${r.riscado ? '   ✗ RISCADO' : ''}`,
        `Criado em ${new Date(r.criado || Date.now()).toLocaleString('pt-BR')}`, '');
      for (const bl of r.blocos || []) {
        linhas.push(`[${[bl.grupo, bl.parte].filter(Boolean).join(' · ')}]${bl.link ? ' (link)' : ''}`, bl.formatado);
        for (const v of p.versoes?.[bl.id] || []) {
          linhas.push(`   ♪ v${v.n} · ${v.vozNome} · ${new Date(v.data).toLocaleString('pt-BR')}${p.escolhidas?.[bl.id] === v.n ? ' · ★ escolhida' : ''}${v.arquivoPasta ? ' · audios/' + v.arquivoPasta : ''}`);
        }
        linhas.push('');
      }
    }
    const arq = path.join(p.pasta, 'textos', 'Histórico.txt');
    fs.writeFileSync(arq, linhas.join('\n'));
    json(res, 200, { arquivo: arq });
  },

  // IA local (Ollama): liga frases picotadas. A interface valida a resposta antes de mostrar.
  'GET /api/ia': async (req, res) => {
    try {
      const t = await (await fetch(OLLAMA + '/api/tags', { signal: AbortSignal.timeout(1500) })).json();
      json(res, 200, { ok: true, modelo: MODELO_IA, instalado: (t.models || []).some((m) => m.name.startsWith(MODELO_IA)),
        visao: (t.models || []).some((m) => m.name.startsWith(MODELO_VISAO)) });
    } catch { json(res, 200, { ok: false }); }
  },

  'POST /api/conectar': async (req, res) => {
    const { texto } = await corpo(req);
    const pars = String(texto || '').split(/\n{2,}/);
    const saida = [], ligacoes = [];
    for (const p of pars) {
      const frases = dividirFrases(p);
      const cand = candidatosLigacao(frases);
      if (!cand.length) { saida.push(p); continue; }             // nenhum ponto onde faça sentido ligar
      const r = await fetch(OLLAMA + '/api/chat', {
        method: 'POST',
        body: JSON.stringify({
          model: MODELO_IA, stream: false, think: false, keep_alive: '5m', format: ESQUEMA,
          options: { temperature: 0.1, num_ctx: 4096 },
          messages: [
            { role: 'system', content: PROMPT_CONECTAR },
            { role: 'user', content: EXEMPLO_ENTRADA }, { role: 'assistant', content: EXEMPLO_SAIDA },
            { role: 'user', content: frases.map((f, i) => `${i + 1}: ${f}`).join('\n') + `\n\nCandidatos: ${cand.join(', ')}` },
          ],
        }),
      });
      if (!r.ok) return json(res, 502, { erro: `IA local: ${r.status} ${(await r.text()).slice(0, 200)}` });
      let escolha = [];
      try { escolha = JSON.parse((await r.json()).message?.content || '{}').decisoes || []; } catch {}
      escolha = escolha.filter((d) => d.ligar && cand.includes(d.depois));   // só candidatos, só os "sim"
      const { texto: novo, usadas } = aplicarLigacoes(frases, escolha);
      saida.push(novo); ligacoes.push(...usadas);
    }
    json(res, 200, { sugestao: saida.join('\n\n'), ligacoes });
  },

  'POST /api/abrir': async (req, res) => {
    const b = await corpo(req); const alvo = path.resolve(b.pasta || EXPORT_BASE);
    if (!alvo.startsWith(PROJ)) return json(res, 400, { erro: 'Pasta fora do projeto' });
    if (!fs.existsSync(alvo)) fs.mkdirSync(alvo, { recursive: true });
    spawn('explorer.exe', [alvo], { detached: true }).unref(); json(res, 200, { ok: true });
  },
};

// ---------------------------------------------------------------- servidor
recarregarSeMudou(); checarRecursos();
// atualização automática (só na versão instalada que tem atualizacao.json)
const ATUALIZADOR = criarAtualizador(RAIZ, { log: (m) => { try { fs.appendFileSync(path.join(path.dirname(ARQ_CONFIG), 'log.txt'), `${new Date().toISOString()} ${m}\n`); } catch {} } });
rotas['GET /api/atualizacao'] = (req, res) => json(res, 200, ATUALIZADOR.estado);
rotas['POST /api/atualizacao'] = async (req, res) => json(res, 200, await ATUALIZADOR.verificar());
http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  // o pedido de status da atualização não conta como "app em uso"
  if (url.pathname !== '/api/atualizacao') { ATUALIZADOR.entrou(); res.on('close', () => ATUALIZADOR.saiu()); }
  try {
    recarregarSeMudou();
    const rota = rotas[`${req.method} ${url.pathname}`];
    if (rota) return await rota(req, res, url.searchParams);

    if (req.method === 'GET' && url.pathname.startsWith('/amostra-mm/')) {     // /amostra-mm/<id>.mp3
      const f = path.join(DIR_AMOSTRAS, path.basename(decodeURIComponent(url.pathname)));
      if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'Content-Type': 'audio/mpeg' }); return fs.createReadStream(f).pipe(res);
    }
    if (req.method === 'GET' && url.pathname.startsWith('/audio/')) {           // /audio/<slug>/<arquivo>
      const [, , slug, arq] = url.pathname.split('/');
      const f = path.join(pastaProj(slug), 'audio', path.basename(decodeURIComponent(arq || '')));
      if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Accept-Ranges': 'bytes' });
      return fs.createReadStream(f).pipe(res);
    }
    if (req.method === 'GET') {
      const f = path.join(PUBLIC, path.normalize(url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname)).replace(/^([\\/]|\.\.)+/, ''));
      if (f.startsWith(PUBLIC) && fs.existsSync(f) && fs.statSync(f).isFile()) {
        res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
        return fs.createReadStream(f).pipe(res);
      }
    }
    res.writeHead(404); res.end('não encontrado');
  } catch (e) { console.error(e); json(res, 500, { erro: e.message }); }
}).listen(PORTA, '127.0.0.1', () => { console.log(`Feital Voz em http://localhost:${PORTA}`); ATUALIZADOR.iniciar(); try { completarRoteirosAudio(); } catch (e) { console.error(e.message); } });
