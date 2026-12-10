// Feital Voz — formatador de roteiro para TTS (regras fixas, pt-BR).
// Roda no navegador e no Node (sem dependências).

// ---------------------------------------------------------------- números por extenso
const UN = ['zero', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze',
  'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove'];
const DEZ = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
const CEN = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos'];

const gen = (w, fem) => (!fem ? w : w === 'um' ? 'uma' : w === 'dois' ? 'duas' : w.replace(/entos$/, 'entas'));

function ate999(n, fem) {
  if (n === 100) return 'cem';
  const c = Math.floor(n / 100), r = n % 100, p = [];
  if (c) p.push(gen(CEN[c], fem));
  if (r) {
    if (r < 20) p.push(gen(UN[r], fem));
    else { const u = r % 10; p.push(DEZ[Math.floor(r / 10)] + (u ? ' e ' + gen(UN[u], fem) : '')); }
  }
  return p.join(' e ');
}

export function extenso(n, fem = false) {
  if (!Number.isFinite(n) || n < 0 || n >= 1e12) return String(n);
  if (n === 0) return 'zero';
  const bi = Math.floor(n / 1e9), mi = Math.floor((n % 1e9) / 1e6), mil = Math.floor((n % 1e6) / 1e3), r = n % 1e3;
  const g = [];
  if (bi) g.push([bi, bi === 1 ? 'um bilhão' : ate999(bi) + ' bilhões']);
  if (mi) g.push([mi, mi === 1 ? 'um milhão' : ate999(mi) + ' milhões']);
  if (mil) g.push([mil, mil === 1 ? 'mil' : ate999(mil, fem) + ' mil']);
  if (r) g.push([r, ate999(r, fem)]);
  let s = g[0][1];
  for (let i = 1; i < g.length; i++) {
    const [v, txt] = g[i];
    s += (i === g.length - 1 && (v < 100 || v % 100 === 0)) ? ' e ' + txt : ' ' + txt;
  }
  return s;
}

const ORD = { 1: 'primeir', 2: 'segund', 3: 'terceir', 4: 'quart', 5: 'quint', 6: 'sext', 7: 'sétim', 8: 'oitav', 9: 'non', 10: 'décim' };

// palavras femininas comuns em copy (decide "uma/duas/duzentas")
const FEM_EXCECOES = /^(dias|problemas|sistemas|programas|mapas|temas|planetas|idiomas|cl(i|í)mas|esquemas)$/i;
const FEM_LISTA = /^(vezes|horas|pessoas|semanas|gotas|colheres|c[aá]psulas|doses|noites|mulheres|unidades|calorias|x[ií]caras|folhas|fatias|garrafas|caixas|latas|vagas|parcelas|aulas|etapas|receitas|pílulas|pilulas|mil)$/i;
function ehFeminino(prox) {
  if (!prox) return false;
  const w = prox.toLowerCase().replace(/[^\p{L}]/gu, '');
  if (!w || FEM_EXCECOES.test(w)) return false;
  if (FEM_LISTA.test(w)) return true;
  return /(ções|dades|gens|as)$/.test(w) && !/(mas)$/.test(w);
}

const num = (s) => parseInt(s.replace(/\./g, ''), 10);
const proxPalavra = (str, idx) => (str.slice(idx).match(/^\s*([\p{L}]+)/u) || [])[1];

// ---------------------------------------------------------------- links e abreviações
export const RE_LINK = /\bhttps?:\/\/\S+|\bwww\.\S+|\b[\w.+-]+@[\w-]+\.[\w.]+/gi;
const ABREV = { dr: 'Doutor', dra: 'Doutora', sr: 'Senhor', sra: 'Senhora', srta: 'Senhorita', prof: 'Professor', profa: 'Professora', dona: 'Dona' };
// "Dr." e também "Dr Ricardo" (sem ponto, antes de nome com maiúscula)
const RE_ABREV = /\b(Dra|Dr|Sra|Srta|Sr|Profa|Prof)(?:\.(?=\s|$)|(?=\s+\p{Lu}))/gu;

// ---------------------------------------------------------------- perfis
export const PERFIS = {
  minimax: {
    nome: 'MiniMax',
    reticencias: 'ponto',      // "..." vira "."
    juntarFragmentos: 'conservador', // só gruda quando a ligação é óbvia
    maxPalavrasFragmento: 3,
    numerosPorExtenso: true,
    fecharComPonto: true,
  },
  elevenlabs: {
    nome: 'ElevenLabs',
    reticencias: 'manter',
    juntarFragmentos: false,
    maxPalavrasFragmento: 4,
    numerosPorExtenso: true,
    fecharComPonto: true,
  },
  local: {
    nome: 'Local (em teste)',
    reticencias: 'virgula',
    juntarFragmentos: 'conservador',
    maxPalavrasFragmento: 3,
    numerosPorExtenso: true,
    fecharComPonto: true,
  },
};

// ---------------------------------------------------------------- normalização de um texto
export function formatarTexto(texto, opcoes, termosProtegidos = []) {
  const mud = [], av = [];
  const reg = (tipo, de, para) => { if (de !== para) mud.push({ tipo, de: de.trim(), para: para.trim() }); };
  let t = texto;

  // protege links e termos que não podem mudar (marcas, siglas com número etc.)
  const guard = [];
  const proteger = (re) => { t = t.replace(re, (m) => { guard.push(m); return `\u0000${guard.length - 1}\u0000`; }); };
  proteger(RE_LINK);
  for (const termo of termosProtegidos.filter(Boolean)) proteger(new RegExp(termo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'));

  // abreviações: o ponto delas não é fim de frase (e a voz lê melhor por extenso)
  t = t.replace(RE_ABREV, (m, ab) => { const s = ABREV[ab.toLowerCase()]; reg('abreviação', m, s); return s; });
  t = t.replace(/\bn[º°]\s?(?=\d)/gi, (m) => { reg('abreviação', m, 'número '); return 'número '; });

  // espaços e aspas
  t = t.replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/ /g, ' ');
  t = t.replace(/[ \t]+/g, ' ').replace(/ +([,.!?;:])/g, '$1').trim();

  // reticências
  if (opcoes.reticencias !== 'manter') {
    t = t.replace(/\s*(\.{2,}|…)\s*([\p{L}"]?)/gu, (m, _r, prox, idx, s) => {
      const fim = !prox;
      let para;
      if (opcoes.reticencias === 'virgula' && !fim) para = ', ' + prox.toLowerCase();
      else para = fim ? '.' : '\u0001. ' + prox.toUpperCase();   // \u0001 marca "era reticência"
      reg('reticências', m, para);
      return para;
    });
  }

  if (opcoes.numerosPorExtenso) t = numeros(t, reg, av);

  // fragmentos curtos ('conservador' = só quando a ligação é óbvia; 'sempre' = qualquer frase curta)
  const modoJuntar = opcoes.juntarFragmentos === true ? 'conservador' : opcoes.juntarFragmentos;
  if (modoJuntar) t = juntarFragmentos(t, opcoes.maxPalavrasFragmento, reg, modoJuntar);

  // toda frase/parágrafo fecha com pontuação
  if (opcoes.fecharComPonto) {
    t = t.split(/\n/).map((linha) => {
      const l = linha.trimEnd();
      if (!l || /[.!?]["')]*$/.test(l)) return l;
      const nova = l.replace(/[\s,;:–—-]+$/, '') + '.';
      reg('fechar frase', l.slice(-12), nova.slice(-12));
      return nova;
    }).join('\n');
  }

  // devolve links e termos protegidos
  t = t.replace(/\u0000(\d+)\u0000/g, (_, i) => guard[+i]);
  t = t.replace(/\u0001/g, '').replace(/ {2,}/g, ' ').replace(/ +([,.!?])/g, '$1');
  for (const m of mud) { m.de = m.de.replace(/\u0001/g, ''); m.para = m.para.replace(/\u0001/g, ''); }
  return { texto: t, mudancas: mud, avisos: av };
}

function numeros(t, reg, av) {
  // avisos: datas e telefones/códigos ficam como estão
  for (const m of t.matchAll(/\b\d{1,2}\/\d{1,2}(\/\d{2,4})?\b/g)) av.push(`Data ou fração "${m[0]}" ficou como está. Escreva por extenso se precisar.`);
  for (const m of t.matchAll(/\b\d[\d\s.-]{7,}\d\b/g)) if (/[\s-]/.test(m[0])) av.push(`"${m[0]}" parece telefone/código; ficou como está.`);

  const SEM_LETRA_ANTES = '(?<![\\p{L}\\d/\\u0000])';
  const SEM_LETRA_DEPOIS = '(?![\\p{L}\\d/\\u0000])';

  // dinheiro: R$ 1.299,90 (com ou sem "reais" depois)
  t = t.replace(/R\$\s?(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?(\s+reais\b)?/giu, (m, inteiro, cent) => {
    const r = num(inteiro), c = cent ? parseInt(cent.padEnd(2, '0'), 10) : 0;
    let s = '';
    if (r) s = extenso(r) + (r === 1 ? ' real' : (r % 1e6 === 0 ? ' de reais' : ' reais'));
    if (c) s += (s ? ' e ' : '') + extenso(c) + (c === 1 ? ' centavo' : ' centavos');
    if (!s) s = 'zero reais';
    reg('dinheiro', m, s);
    return s;
  });

  // porcentagem
  t = t.replace(new RegExp(SEM_LETRA_ANTES + '(\\d+)(?:,(\\d+))?\\s?%', 'gu'), (m, a, b) => {
    const s = extenso(+a) + (b ? ' vírgula ' + extenso(+b) : '') + ' por cento';
    reg('porcentagem', m, s); return s;
  });

  // horário 10h / 10h30
  t = t.replace(new RegExp(SEM_LETRA_ANTES + '(\\d{1,2})h(\\d{2})?' + SEM_LETRA_DEPOIS, 'gu'), (m, h, mi) => {
    const s = extenso(+h, true) + (+h === 1 ? ' hora' : ' horas') + (mi && +mi ? ' e ' + extenso(+mi) + ' minutos' : '');
    reg('horário', m, s); return s;
  });

  // multiplicador 3x ao dia (não mexe em 3x4)
  t = t.replace(new RegExp(SEM_LETRA_ANTES + '(\\d+)\\s?[xX](?![\\p{L}\\d])', 'gu'), (m, n) => {
    const s = extenso(+n, true) + (+n === 1 ? ' vez' : ' vezes');
    reg('vezes', m, s); return s;
  });

  // ordinais 1º 2ª
  t = t.replace(/\b(10|[1-9])\s?([ºª°])/g, (m, n, g) => {
    const s = ORD[n] + (g === 'ª' ? 'a' : 'o');
    reg('ordinal', m, s); return s;
  });

  // decimal com ponto (PSA 4.7, 1.25): 1 ou 2 casas depois do ponto — 3 casas é milhar (2.847)
  t = t.replace(new RegExp(SEM_LETRA_ANTES + '(\\d+)\\.(\\d{1,2})' + SEM_LETRA_DEPOIS, 'gu'), (m, a, b) => `${a},${b}`);

  // decimais 1,5
  t = t.replace(new RegExp(SEM_LETRA_ANTES + '(\\d+),(\\d+)' + SEM_LETRA_DEPOIS, 'gu'), (m, a, b, idx, str) => {
    const fem = ehFeminino(proxPalavra(str, idx + m.length));
    const s = extenso(+a, fem) + ' vírgula ' + (b.startsWith('0') ? b.split('').map((d) => UN[+d]).join(' ') : extenso(+b));
    reg('decimal', m, s); return s;
  });

  // inteiros (1.500 / 48 / 2026) — não mexe em G4, B12, 3D
  t = t.replace(new RegExp(SEM_LETRA_ANTES + '(\\d{1,3}(?:\\.\\d{3})+|\\d+)' + SEM_LETRA_DEPOIS, 'gu'), (m, n, idx, str) => {
    if (n.replace(/\./g, '').length > 12) return m;
    const fem = ehFeminino(proxPalavra(str, idx + m.length));
    let s = extenso(num(n), fem);
    if (/(^|[.!?]\s+)$/.test(str.slice(0, idx))) s = s.charAt(0).toUpperCase() + s.slice(1);   // "3 ingredientes" no começo da frase
    reg('número', m, s); return s;
  });
  return t;
}

// junta frases curtas terminadas em ponto com a vizinha
const RE_CONECTIVO = /^(e|mas|porque|pois|então|nem|ou|só que|que)\s/i;
function juntarFragmentos(t, max, reg, modo = 'conservador') {
  const nomesProprios = new Set();
  for (const m of t.matchAll(/[^.!?\n]\s+(\p{Lu}\p{Ll}+)/gu)) nomesProprios.add(m[1]);
  const minus = (s) => {
    const w = (s.match(/^\p{L}+/u) || [''])[0];
    if (nomesProprios.has(w) || /^\p{Lu}{2,}/u.test(w)) return s;
    if (/^\p{Lu}\p{Ll}+\s+(?:(?:de|do|da|dos|das|e)\s+)?\p{Lu}/u.test(s)) return s; // "Truque do Tomate"
    return s.charAt(0).toLowerCase() + s.slice(1);
  };
  return t.split('\n').map((par) => {
    // frases completas + o resto sem pontuação no fim (nunca perder texto)
    const frases = par.match(/[^.!?]+(?:[.!?]+["')]*|$)\s*/g)?.filter((f) => f.trim());
    if (!frases || frases.length < 2) return par;
    const fs = frases.map((f) => f.trim());
    const palavras = (f) => f.split(/\s+/).filter((w) => /\p{L}/u.test(w)).length;
    for (let i = 0; i < fs.length; i++) {
      const f = fs[i];
      if (!f || !f.endsWith('.')) continue;
      let k = i - 1; while (k >= 0 && !fs[k]) k--;
      const n = palavras(f);
      if (k >= 0 && fs[k].endsWith('\u0001.') && n <= max) { // veio depois de reticências: continua a ideia de trás
        const novo = fs[k].replace(/\u0001\.$/, ',') + ' ' + minus(f);
        reg('frase curta', fs[k].slice(-20) + '... ' + f, novo.slice(-(f.length + 21)));
        fs[k] = novo; fs[i] = '';
      } else if (k >= 0 && /[.]$/.test(fs[k]) && n <= max + 2 && RE_CONECTIVO.test(f)) { // "Mas sim." / "E rápido." completam a de trás
        const novo = fs[k].replace(/\u0001?\.$/, ',') + ' ' + minus(f);
        reg('frase curta', fs[k].slice(-20) + ' ' + f, novo.slice(-(f.length + 21)));
        fs[k] = novo; fs[i] = '';
      } else if (modo !== 'sempre' || n > max) {
        continue;                            // conservador: na dúvida, não mexe
      } else if (i + 1 < fs.length) {       // gruda na próxima
        const novo = f.replace(/\.$/, ',') + ' ' + minus(fs[i + 1]);
        reg('frase curta', f + ' ' + fs[i + 1].slice(0, 20), novo.slice(0, f.length + 21));
        fs[i + 1] = novo; fs[i] = '';
      } else if (i > 0) {                    // última: gruda na anterior
        let j = i - 1; while (j >= 0 && !fs[j]) j--;
        if (j >= 0 && fs[j].endsWith('.')) {
          const novo = fs[j].replace(/\.$/, ',') + ' ' + minus(f);
          reg('frase curta', fs[j].slice(-20) + ' ' + f, novo.slice(-(f.length + 21)));
          fs[j] = novo; fs[i] = '';
        }
      }
    }
    return fs.filter(Boolean).join(' ');
  }).join('\n');
}

// ---------------------------------------------------------------- trava da IA ("Conectar frases")
// A IA só pode mexer em pontuação e acrescentar conectivos curtos. Tudo o resto é recusado.
export const CONECTIVOS_PERMITIDOS = new Set(('e é por isso que porque pois então só mas já como assim aí daí inclusive também ' +
  'ou quando se logo porém ainda até afinal sendo foi o a os as isso essa esse disso dessa desse com que tanto quanto além do da de').split(' '));

const palavrasDe = (s) => (s.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []);

export function validarConexao(original, sugerido) {
  const A = palavrasDe(original), B = palavrasDe(sugerido);
  const n = A.length, m = B.length;
  const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--)
    L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const removidas = [], adicionadas = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (A[i] === B[j]) { i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) removidas.push(A[i++]); else adicionadas.push(B[j++]);
  }
  while (i < n) removidas.push(A[i++]);
  while (j < m) adicionadas.push(B[j++]);

  const problemas = [];
  if (removidas.length) problemas.push(`Tirou ou trocou palavras: ${[...new Set(removidas)].slice(0, 8).join(', ')}`);
  const proibidas = adicionadas.filter((w) => !CONECTIVOS_PERMITIDOS.has(w));
  if (proibidas.length) problemas.push(`Acrescentou palavras que não são conectivos: ${[...new Set(proibidas)].slice(0, 8).join(', ')}`);
  const limite = Math.max(5, Math.round(n * 0.06));
  if (adicionadas.length > limite) problemas.push(`Acrescentou palavras demais (${adicionadas.length}; limite ${limite})`);
  if (/[0-9]/.test(sugerido.replace(RE_LINK, '')) !== /[0-9]/.test(original.replace(RE_LINK, ''))) problemas.push('Mexeu em números');
  RE_LINK.lastIndex = 0;
  return { ok: !problemas.length, problemas, adicionadas, igual: original.trim() === sugerido.trim() };
}

// ---------------------------------------------------------------- ligações escolhidas pela IA
// A IA só escolhe ONDE ligar e com QUAL conectivo (lista fechada); quem escreve o texto é o app.
export const LIGACOES = ['', 'e', 'mas', 'porque', 'então', 'só que', 'já que', 'e é por isso que', 'que', 'até'];

export function dividirFrases(par) {
  return (par.match(/[^.!?]+(?:[.!?]+["')]*|$)\s*/g) || []).map((f) => f.trim()).filter(Boolean);
}

// onde FAZ SENTIDO perguntar à IA: a próxima frase começa com conectivo, ou uma das duas é curtinha.
// Nunca: depois de pergunta/exclamação, nem antes de chamada para ação.
const RE_INICIO_CONECTIVO = /^(e|mas|porque|pois|então|até|que|só que|já que|nem|ou)\b/i;
const RE_CTA = /^(clica|clique|basta|faz|faça|toma|tome|aprenda|acesse|assista|veja|compre|garanta|corre|corra|aproveita|aproveite)\b/i;
const nPalavras = (f) => f.split(/\s+/).filter((w) => /\p{L}/u.test(w)).length;
export function candidatosLigacao(frases) {
  const c = [];
  for (let i = 0; i + 1 < frases.length; i++) {
    const a = frases[i], b = frases[i + 1];
    if (!/\.$/.test(a) || RE_CTA.test(b) || RE_CTA.test(a)) continue;
    if (RE_INICIO_CONECTIVO.test(b) || nPalavras(b) <= 5 || nPalavras(a) <= 4) c.push(i + 1);
  }
  return c;
}

// ligacoes: [{ depois: n (1 = entre a frase 1 e a 2), conectivo }]
export function aplicarLigacoes(frases, ligacoes) {
  const fs = [...frases];
  const usadas = [];
  for (const l of [...ligacoes].sort((a, b) => b.depois - a.depois)) {   // de trás pra frente
    const i = l.depois - 1;
    let con = LIGACOES.includes(l.conectivo) ? l.conectivo : null;
    // a próxima já começa com conectivo próprio ("Mas o chá"): não empilha outro ("e mas") — só vírgula
    const ini = (fs[i + 1]?.match(RE_INICIO_CONECTIVO) || [])[0]?.toLowerCase();
    if (con && ini && con.split(' ')[0] !== ini) con = '';
    if (con === null || i < 0 || i + 1 >= fs.length || !/\.$/.test(fs[i])) continue;   // só liga frase que termina em ponto
    let prox = fs[i + 1];
    const w = (prox.match(/^\p{L}+/u) || [''])[0];
    // "E a finasterida" + "e é por isso que" → aproveita o "E" que já existe
    const repete = con && w && con.split(' ')[0] === w.toLowerCase();
    if (!/^\p{Lu}{2,}/u.test(w) && !/^\p{Lu}\p{Ll}+\s+(?:(?:de|do|da|dos|das|e)\s+)?\p{Lu}/u.test(prox)) prox = prox.charAt(0).toLowerCase() + prox.slice(1);
    const resto = repete ? prox.slice(w.length).trimStart() : prox;
    fs[i] = fs[i].replace(/\.$/, ',') + ' ' + (con ? con + ' ' : '') + resto;
    fs.splice(i + 1, 1);
    usadas.push(l);
  }
  return { texto: fs.join(' ').replace(/ {2,}/g, ' '), usadas };
}

// ---------------------------------------------------------------- roteiro em blocos
const RE_TITULO = /^\s*(?:={2,}\s*(.+?)\s*={2,}|#+\s*(.+)|((?:criativo|cr|c)\s*\d+[\w-]*)\s*:?)\s*$/i;
const RE_ROTULO = /^\s*(hook\s*(\d+)|h(\d+)|corpo|body|cta|gancho\s*(\d+))\s*[:\-–—]\s*/i;

function parteDoRotulo(m) {
  const r = m[1].toLowerCase();
  const n = m[2] || m[3] || m[4];
  if (n) return 'H' + n;
  if (/cta/.test(r)) return 'CTA';
  return 'Corpo';
}

// modo: 'criativo' (H1/H2/Corpo por grupo) ou 'paragrafos' (um bloco por parágrafo)
export function dividirRoteiro(texto, modo = 'criativo') {
  const linhas = texto.replace(/\r/g, '').split('\n');
  const grupos = [];
  let g = { titulo: '', pars: [] }, buf = [];
  const fechaPar = () => { if (buf.length) { g.pars.push(buf.join('\n')); buf = []; } };
  for (const l of linhas) {
    const tm = l.match(RE_TITULO);
    if (tm && l.trim().length < 60) {
      fechaPar(); if (g.pars.length || g.titulo) grupos.push(g);
      g = { titulo: (tm[1] || tm[2] || tm[3]).trim(), pars: [] };
    } else if (!l.trim()) fechaPar();
    else { if (RE_ROTULO.test(l)) fechaPar(); buf.push(l.trim()); }
  }
  fechaPar(); if (g.pars.length) grupos.push(g);

  const blocos = [];
  grupos.forEach((gr, gi) => {
    const titulo = gr.titulo || (grupos.length > 1 ? `Bloco ${gi + 1}` : '');
    if (modo === 'paragrafos') {
      gr.pars.forEach((p, i) => blocos.push({ grupo: titulo, parte: `P${i + 1}`, original: p.replace(RE_ROTULO, '') }));
      return;
    }
    const rotulados = gr.pars.some((p) => RE_ROTULO.test(p));
    const partes = [];
    if (rotulados) {
      for (const p of gr.pars) {
        const m = p.match(RE_ROTULO);
        if (m) partes.push({ parte: parteDoRotulo(m), textos: [p.replace(RE_ROTULO, '')] });
        else if (partes.length) partes[partes.length - 1].textos.push(p);
        else partes.push({ parte: 'Texto', textos: [p] });
      }
    } else if (gr.pars.length >= 3) {
      partes.push({ parte: 'H1', textos: [gr.pars[0]] }, { parte: 'H2', textos: [gr.pars[1]] }, { parte: 'Corpo', textos: gr.pars.slice(2) });
    } else {
      gr.pars.forEach((p, i) => partes.push({ parte: gr.pars.length === 1 ? 'Texto' : `P${i + 1}`, textos: [p] }));
    }
    partes.forEach((p) => blocos.push({ grupo: titulo, parte: p.parte, original: p.textos.join('\n\n') }));
  });
  return blocos.map((b, i) => ({ ...b, id: slug(`${b.grupo || 'roteiro'}-${b.parte}`) + (blocos.filter((x, j) => j < i && x.grupo === b.grupo && x.parte === b.parte).length ? `-${i}` : '') }));
}

export function slug(s) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'x';
}

// cada linha de um parágrafo vira frase; "acabar com o..." + quebra de linha continua na linha de baixo
const RE_FIM_FUNCAO = /\b(o|a|os|as|de|do|da|dos|das|com|em|no|na|nos|nas|um|uma|pra|para|por|pelo|pela|e|que|seu|sua)$/i;
export function juntarLinhas(par) {
  const ls = par.split('\n').map((l) => l.trim()).filter(Boolean);
  const out = [];
  for (let i = 0; i < ls.length; i++) {
    let l = ls[i];
    const semRet = l.replace(/\s*(\.{2,}|…)$/, '');
    if (semRet !== l && i + 1 < ls.length && RE_FIM_FUNCAO.test(semRet)) {
      const prox = ls[i + 1];
      ls[i + 1] = semRet + ' ' + (/^\p{Lu}\p{Ll}/u.test(prox) ? prox.charAt(0).toLowerCase() + prox.slice(1) : prox);
      continue;
    }
    if (i + 1 < ls.length && !/[.!?…:;,]["')]*$/.test(l) && !RE_LINK.test(l)) l += '.';
    RE_LINK.lastIndex = 0;
    out.push(l);
  }
  return out.join(' ');
}

const soLink = (s) => { const sem = s.replace(RE_LINK, '').replace(/[\s\p{P}]/gu, ''); RE_LINK.lastIndex = 0; return RE_LINK.test(s) && !sem; };

export function formatarRoteiro(texto, perfil = 'minimax', { modo = 'criativo', protegidos = [], ajustes = {} } = {}) {
  const opcoes = { ...PERFIS[perfil], ...ajustes };
  return dividirRoteiro(texto, modo).map((b) => {
    RE_LINK.lastIndex = 0;
    if (soLink(b.original)) {   // hook que é só um link de referência: não vai pra voz
      return { ...b, link: true, formatado: b.original.trim(), mudancas: [], avisos: ['É só um link (referência). Não entra na voz nem no "Copiar tudo".'] };
    }
    const pars = b.original.split(/\n{2,}/).map((p) => formatarTexto(juntarLinhas(p), opcoes, protegidos));
    return {
      ...b,
      formatado: pars.map((p) => p.texto).join('\n\n'),
      mudancas: pars.flatMap((p) => p.mudancas),
      avisos: [...new Set(pars.flatMap((p) => p.avisos))],
    };
  });
}
