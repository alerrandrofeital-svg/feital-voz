// Feital Voz — leitor de documento de criativos (roda no navegador e no Node).
// Entrada: linhas de texto. Do .docx, o servidor já põe cada rótulo em negrito (Avatar:, H1:, Corpo:...) no começo
// de uma linha e marca imagens ⟦IMG:nome⟧ e comentários ⟦c5⟧trecho⟦/c5⟧.
// Saída: um objeto por criativo, com fala (H1/H2/Corpo) separada das orientações.

const MESES = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];

export const RE_CABECALHO = /^\s*C?Criativo\s+(\d+)\s*[-–—]\s*(\d{1,2})\/(\d{1,2})\/(\d{2,4})/i;
const RE_CABECALHO_CURTO = /^\s*(?:criativo\s*|c)(\d+)\s*:?\s*$/i;
export const RE_CAMPO = /^\s*(avatar|formato|instru[çc][õo]es(?:\s+de)?\s+edi[çc][ãa]o|edi[çc][ãa]o|h\s*(\d)|hook\s*(\d)|corpo|cta)\s*(?::|$)\s*(.*)$/i;
const RE_MARCA = /⟦\/?(?:c\d+|HL)⟧/g;
const RE_IMG = /⟦IMG:([^⟧]+)⟧/g;
const RE_URL = /https?:\/\/\S+/i;
const RE_REF_HOOK = /^\s*usar\s+(o\s+)?(mesmo\s+)?hook/i;
const PALAVROES = /\b(porra|caralho|puta|merda|foda|fodido|cacete|desgraça|cu)\b/gi;

const limpa = (s) => s.replace(RE_MARCA, '').replace(RE_IMG, '').replace(/[ \t]+/g, ' ').trim();

function campoDe(m) {
  const r = m[1].toLowerCase();
  if (m[2] || m[3]) return 'h' + (m[2] || m[3]);
  if (r.startsWith('avatar')) return 'avatar';
  if (r.startsWith('formato')) return 'formato';
  if (r.startsWith('corpo')) return 'corpo';
  if (r.startsWith('cta')) return 'corpo';
  return 'edicao';
}

export function lerCriativos(linhas, textosComentarios = {}) {
  const criativos = [];
  let at = null, campo = null;
  const abertos = new Map();                 // comentário aberto -> { criativo, campo }
  const novo = (num, data) => {
    at = { num: +num, data, campos: { avatar: [], formato: [], edicao: [], corpo: [], soltas: [] }, imagens: [], comentarios: [], _raw: [] };
    criativos.push(at); campo = null;
  };

  for (const bruta of linhas) {
    const linha = bruta.replace(/\r/g, '');
    const txt = limpa(linha);
    const cab = txt.match(RE_CABECALHO);
    if (cab) { novo(cab[1], `${cab[2].padStart(2, '0')}/${cab[3].padStart(2, '0')}/${cab[4]}`); continue; }
    // "C90" sozinho numa linha só abre criativo novo se o anterior já tem corpo (senão é referência, tipo "Criativo 50")
    const curto = txt.match(RE_CABECALHO_CURTO);
    if (curto && (!at || at.campos.corpo.length)) { novo(curto[1], ''); continue; }
    if (!at) continue;

    at._raw.push(linha);
    const semMarca = linha.replace(RE_MARCA, '').replace(RE_IMG, '');
    const m = semMarca.match(RE_CAMPO);
    if (m) campo = campoDe(m);
    const resto = m ? m[4] : semMarca;

    // imagens e comentários desta linha
    for (const im of linha.matchAll(RE_IMG)) at.imagens.push({ nome: im[1], campo: campo || 'avatar' });
    for (const c of linha.matchAll(/⟦(\/?)c(\d+)⟧/g)) {
      if (!c[1]) abertos.set(c[2], { cr: at, campo: campo || 'soltas', trecho: [] });
    }
    for (const [id, a] of abertos) a.trecho.push(linha);
    for (const c of linha.matchAll(/⟦\/c(\d+)⟧/g)) {
      const a = abertos.get(c[1]); if (!a) continue;
      abertos.delete(c[1]);
      const junto = a.trecho.join('\n');
      const dentro = (junto.match(new RegExp(`⟦c${c[1]}⟧([\\s\\S]*?)⟦\\/c${c[1]}⟧`)) || [, junto])[1];
      const trecho = limpa(dentro).replace(RE_CAMPO, (s, ...g) => g[3] || '').trim();
      const tc = textosComentarios[c[1]] || '';
      for (const im of tc.matchAll(RE_IMG)) a.cr.imagens.push({ nome: im[1], campo: 'comentario' });   // print anexado no comentário
      a.cr.comentarios.push({ id: +c[1], parte: nomeParte(a.campo), trecho, texto: limpa(tc) || (RE_IMG.test(tc) ? '(imagem)' : '') });
      RE_IMG.lastIndex = 0;
    }

    const valor = limpa(resto);
    if (!valor) continue;
    const alvo = /^h\d$/.test(campo) ? (at.campos[campo] ||= []) : at.campos[campo || 'soltas'];
    alvo.push(valor);
  }
  const vistos = {};
  return criativos.map(fechar).map((c) => {
    vistos[c.num] = (vistos[c.num] || 0) + 1;
    if (vistos[c.num] > 1) { c.codigo += ` (${vistos[c.num]})`; c.avisos.unshift(`O documento tem mais de um "Criativo ${c.num}"`); }
    return c;
  });
}

function nomeParte(c) {
  return { h1: 'H1', h2: 'H2', h3: 'H3', corpo: 'Corpo', avatar: 'Avatar', formato: 'Formato', edicao: 'Edição', soltas: 'Solto' }[c] || c;
}

function fechar(cr) {
  const c = cr.campos;
  const avisos = [];
  const hooks = [];
  for (const k of Object.keys(c).filter((k) => /^h\d$/.test(k)).sort()) {
    if (!c[k]?.length) continue;
    const t = c[k].join(' ').trim();
    if (RE_URL.test(t) && t.replace(RE_URL, '').replace(/[\s\p{P}]/gu, '').length < 4) hooks.push({ parte: k.toUpperCase(), tipo: 'link', texto: t });
    else if (RE_REF_HOOK.test(t)) hooks.push({ parte: k.toUpperCase(), tipo: 'referencia', texto: t });
    else hooks.push({ parte: k.toUpperCase(), tipo: 'fala', texto: t });
  }
  if (!c.h1?.length) avisos.push('Sem H1 no documento');
  if (!c.h2?.length) avisos.push('Sem H2 no documento');
  if (!c.corpo.length) avisos.push('Sem Corpo no documento');
  const soltas = c.soltas.filter((s) => s.replace(/[\s\p{P}]/gu, '').length);
  if (soltas.length) avisos.push(`Linha solta fora dos campos: "${soltas.join('" / "').slice(0, 120)}"`);
  const fala = [...hooks.filter((h) => h.tipo === 'fala').map((h) => h.texto), ...c.corpo].join(' ');
  const pal = [...new Set((fala.match(PALAVROES) || []).map((p) => p.toLowerCase()))];
  if (pal.length) avisos.push(`Palavrão na fala: ${pal.join(', ')}`);

  // itens de edição: quebra em "- Item" (traço + espaço + maiúscula); "B-roll" fica inteiro
  const itensEd = c.edicao.join('\n').split(/\n|•|\s*[-–]\s+(?=\p{Lu})/u).map((s) => s.replace(/^[-–•\s]+/, '').trim()).filter(Boolean);
  const edicao = itensEd.filter((s) => s.replace(/[^\p{L}]/gu, '').length > 2);
  const lixo = itensEd.filter((s) => !edicao.includes(s));
  if (lixo.length) avisos.push(`Linha solta ignorada: "${lixo.join('", "')}"`);
  const avatarTxt = c.avatar.join(' ').trim();
  const links = (avatarTxt.match(/https?:\/\/\S+/g) || []);

  const mes = cr.data ? MESES[+cr.data.split('/')[1] - 1] : '';
  const codigo = 'C' + cr.num;
  // texto que vai para o editor (só a fala), no formato que o formatador entende
  const texto = [
    ...hooks.filter((h) => h.tipo === 'fala').map((h) => `${h.parte}: ${h.texto}`),
    c.corpo.length ? 'Corpo:\n' + c.corpo.join('\n') : '',
  ].filter(Boolean).join('\n\n');

  return {
    num: cr.num, codigo, data: cr.data, mes,
    texto,
    orientacoes: {
      avatar: avatarTxt.replace(/https?:\/\/\S+/g, '').trim(),
      avatarLinks: links,
      formato: c.formato.join(' ').trim(),
      edicao,
      hooksNaoFalados: hooks.filter((h) => h.tipo !== 'fala'),
      comentarios: cr.comentarios,
      soltas,
    },
    imagens: cr.imagens,
    avisos,
    previa: (hooks.find((h) => h.tipo === 'fala')?.texto || c.corpo[0] || '').slice(0, 140),
  };
}

// ---------------------------------------------------------------- documento livre (VSL, roteiro longo)
// Grifado em CAIXA ALTA = título de seção · grifado/entre [ ] ou ( ) = orientação (sai da fala)
// (Início …) … (Fim …) = trecho fora da narração (depoimento, áudio de WhatsApp…) · comentários = orientação presa à frase
const RE_HL = /⟦HL⟧([\s\S]*?)⟦\/HL⟧/g;
const ehTituloSecao = (t) => {
  const letras = t.replace(/[^\p{L}]/gu, '');
  return letras.length >= 3 && letras === letras.toUpperCase() && t.split(/\s+/).length <= 8 && !/^[[(]/.test(t.trim());
};
const semParenteses = (t) => t.trim().replace(/^[[(]\s*/, '').replace(/\s*[\])]$/, '').trim();

export function lerDocumentoLivre(linhas, textosComentarios = {}) {
  const o = { gerais: [], diretivas: [], foras: [], comentarios: [] };
  const imagens = [];
  let titulo = '', algumFalado = false, pendentes = [], fora = null;
  let secao = { titulo: '', linhas: [] }; const secoes = [secao];
  const abertos = new Map();            // comentário aberto -> { secao, trecho[] }

  for (const bruta of linhas) {
    const linha = bruta.replace(/\r/g, '');
    for (const im of linha.matchAll(RE_IMG)) imagens.push({ nome: im[1], campo: 'imagem' });
    for (const c of linha.matchAll(/⟦c(\d+)⟧/g)) abertos.set(c[1], { secao: secao.titulo, trecho: [] });

    const semCom = linha.replace(/⟦\/?c\d+⟧/g, '').replace(RE_IMG, '');
    const grifos = [...semCom.matchAll(RE_HL)].map((m) => m[1].trim()).filter(Boolean);
    const falado = semCom.replace(RE_HL, ' ').replace(/⟦[^⟧]*⟧/g, '').replace(/\s+/g, ' ').trim();
    const soGrifo = grifos.length && !falado.replace(/[\s\p{P}]/gu, '');
    const inteiro = (soGrifo ? grifos.join(' ') : falado).trim();
    const fecharComentarios = () => {
      for (const c of linha.matchAll(/⟦\/c(\d+)⟧/g)) {
        const a = abertos.get(c[1]); if (!a) continue; abertos.delete(c[1]);
        o.comentarios.push({ id: +c[1], parte: a.secao || 'ABERTURA', trecho: a.trecho.join(' ').trim() || inteiro, texto: limpa(textosComentarios[c[1]] || '') });
      }
    };

    // (Início Depoimento) … (Fim do Depoimento)
    if (/^[([]?\s*in[íi]cio\b/i.test(inteiro)) { fora = { parte: secao.titulo || 'ABERTURA', rotulo: semParenteses(inteiro).replace(/^in[íi]cio\s+(?:d[oe]a?s?\s+)?/i, '') || 'Trecho', texto: [] }; for (const a of abertos.values()) a.trecho.push(inteiro); fecharComentarios(); continue; }
    if (/^[([]?\s*fim\b/i.test(inteiro)) { if (fora) o.foras.push({ ...fora, texto: fora.texto.join(' ') }); fora = null; fecharComentarios(); continue; }
    if (fora) { if (inteiro) fora.texto.push(inteiro); fecharComentarios(); continue; }

    if (soGrifo) {
      const t = grifos.join(' ');
      if (ehTituloSecao(t)) { secao = { titulo: t.trim(), linhas: [] }; secoes.push(secao); }
      else pendentes.push(semParenteses(t));                  // [Imagens de …] / [Narrador Médico:]
      for (const a of abertos.values()) a.trecho.push(t); fecharComentarios(); continue;
    }
    if (/^\[[^\]]+\]$/.test(falado) || /^\([^)]+\)$/.test(falado)) { pendentes.push(semParenteses(falado)); fecharComentarios(); continue; }
    if (!falado) { fecharComentarios(); continue; }

    // topo do documento: título e "Avatar: …", antes da primeira fala
    if (!algumFalado && /^(avatar|formato|narrador|voz|edi[cç][aã]o|produto|obs)\s*:/i.test(falado)) { o.gerais.push(falado); fecharComentarios(); continue; }
    if (!algumFalado && !titulo && falado.split(/\s+/).length <= 6 && !/[.?!]$/.test(falado)) { titulo = falado; fecharComentarios(); continue; }

    for (const g of grifos) o.diretivas.push({ parte: secao.titulo || 'ABERTURA', trecho: falado, texto: semParenteses(g) });   // grifo no meio da frase
    for (const p of pendentes) o.diretivas.push({ parte: secao.titulo || 'ABERTURA', trecho: falado, texto: p });               // orientação vale p/ a próxima fala
    pendentes = [];
    for (const a of abertos.values()) a.trecho.push(falado);
    secao.linhas.push(falado); algumFalado = true;
    fecharComentarios();
  }
  if (fora) o.foras.push({ ...fora, texto: fora.texto.join(' ') });
  for (const p of pendentes) o.diretivas.push({ parte: secao.titulo || 'Fim', trecho: '', texto: p });

  const comFala = secoes.filter((s) => s.linhas.length);
  comFala.forEach((s, i) => { if (!s.titulo) s.titulo = i === 0 ? 'ABERTURA' : `PARTE ${i + 1}`; });
  const texto = comFala.map((s) => `=== ${s.titulo} ===\n\n${s.linhas.join('\n')}`).join('\n\n');
  const falaToda = comFala.flatMap((s) => s.linhas).join(' ');
  const avisos = [];
  const pal = [...new Set((falaToda.match(PALAVROES) || []).map((p) => p.toLowerCase()))];
  if (pal.length) avisos.push(`Palavrão na fala: ${pal.join(', ')}`);
  if (o.foras.length) avisos.push(`${o.foras.length} trecho(s) fora da narração (ex.: depoimento) — estão nas orientações, não na voz do avatar`);
  return {
    titulo: titulo || comFala[0]?.titulo || 'Documento', texto, imagens, avisos,
    secoes: comFala.map((s) => ({ titulo: s.titulo, caracteres: s.linhas.join(' ').length, linhas: s.linhas.length })),
    orientacoes: {
      avatar: o.gerais.filter((g) => /^avatar/i.test(g)).map((g) => g.replace(/^avatar\s*:\s*/i, '')).join(' · '),
      formato: o.gerais.filter((g) => /^formato/i.test(g)).map((g) => g.replace(/^formato\s*:\s*/i, '')).join(' · '),
      edicao: o.gerais.filter((g) => !/^(avatar|formato)/i.test(g)),
      comentarios: [...o.diretivas.map((d) => ({ ...d, tipo: 'diretiva' })), ...o.comentarios],
      foras: o.foras,
      hooksNaoFalados: [], soltas: [],
    },
  };
}

// "90 a 94", "90-94", "90, 92, 95-97", "C90 a C94"
export function lerFaixa(s) {
  const nums = new Set();
  for (const parte of String(s).toUpperCase().replace(/C/g, '').split(/[,;]/)) {
    const m = parte.match(/(\d+)\s*(?:A|-|–|ATÉ|ATE)\s*(\d+)/);
    if (m) { for (let i = Math.min(+m[1], +m[2]); i <= Math.max(+m[1], +m[2]); i++) nums.add(i); continue; }
    const n = parte.match(/\d+/); if (n) nums.add(+n[0]);
  }
  return [...nums].sort((a, b) => a - b);
}

// C90_C94_NOV_3_D_NEU - ALECRIM - NEUROSÉRIE - FACEBOOK (partes vazias somem; nada é inventado)
export function nomeDoBloco({ nums = [], mes = '', semana = '', bloco = '', produto = '', tema = '', marca = '', formato = '' }) {
  const faixa = nums.length ? (nums.length > 1 ? `C${nums[0]}_C${nums.at(-1)}` : `C${nums[0]}`) : '';
  const codigo = [faixa, mes, semana, bloco, produto].map((s) => String(s).trim().toUpperCase()).filter(Boolean).join('_');
  return [codigo, ...[tema, marca, formato].map((s) => String(s).trim().toUpperCase()).filter(Boolean)].join(' - ');
}
