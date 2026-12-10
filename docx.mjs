// Leitor de .docx sem dependências: abre o zip, tira o texto (com rótulos em negrito no começo da linha),
// as imagens e os comentários. Usado só pelo servidor.
import zlib from 'node:zlib';

// ---------------------------------------------------------------- zip
export function abrirZip(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('Arquivo não é um .docx válido');
  const total = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const arquivos = {};
  for (let k = 0; k < total; k++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const metodo = buf.readUInt16LE(p + 10), tam = buf.readUInt32LE(p + 20);
    const nLen = buf.readUInt16LE(p + 28), xLen = buf.readUInt16LE(p + 30), cLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const nome = buf.toString('utf8', p + 46, p + 46 + nLen);
    p += 46 + nLen + xLen + cLen;
    arquivos[nome] = () => {
      const ini = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
      const dados = buf.subarray(ini, ini + tam);
      return metodo === 8 ? zlib.inflateRawSync(dados) : Buffer.from(dados);
    };
  }
  return arquivos;
}

// ---------------------------------------------------------------- docx
const dec = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const RE_ROTULO_NEGRITO = /^\s*(C?Criativo\s+\d|Avatar|Formato|Instru[çc]|Edi[çc][ãa]o|H\s*\d|Hook\s*\d|Corpo|CTA)\b/i;
const relsDe = (xml) => Object.fromEntries([...(xml || '').matchAll(/Id="([^"]+)"[^>]*Target="([^"]+)"/g)].map((m) => [m[1], m[2]]));

function paragrafo(p, rels) {
  let out = '';
  for (const tok of p.matchAll(/<w:r[ >][\s\S]*?<\/w:r>|<w:commentRangeStart w:id="(\d+)"\/>|<w:commentRangeEnd w:id="(\d+)"\/>/g)) {
    if (tok[1]) { out += `⟦c${tok[1]}⟧`; continue; }
    if (tok[2]) { out += `⟦/c${tok[2]}⟧`; continue; }
    const r = tok[0];
    let txt = [...r.matchAll(/<w:t[^>]*>([\s\S]*?)<\/w:t>|<w:tab\/>|<w:br\/>/g)].map((m) => (m[1] != null ? dec(m[1]) : m[0].includes('tab') ? ' ' : '\n')).join('');
    for (const im of r.matchAll(/r:embed="([^"]+)"/g)) if (rels[im[1]]) txt += `⟦IMG:${rels[im[1]].split('/').pop()}⟧`;
    if (!txt) continue;
    // grifo (marca-texto ou fundo colorido) → ⟦HL⟧…⟦/HL⟧: nas VSLs, é o que NÃO é fala (títulos de seção, orientações)
    const hl = (r.match(/<w:highlight w:val="([^"]+)"/) || [])[1];
    const fundo = (r.match(/<w:shd [^>]*w:fill="([0-9A-Fa-f]{6})"/) || [])[1];
    if ((hl && hl !== 'none') || (fundo && !/^(FFFFFF|auto)$/i.test(fundo))) txt = `⟦HL⟧${txt}⟦/HL⟧`;
    const negrito = /<w:b\/>|<w:b w:val="(1|true)"/.test(r);
    // rótulo em negrito no meio do parágrafo ("Formato: UGC Instruções de edição: ...") vira linha nova
    if (negrito && RE_ROTULO_NEGRITO.test(txt) && out.replace(/⟦[^⟧]*⟧/g, '').trim()) out += '\n';
    out += txt;
  }
  return out;
}

export function lerDocx(buf) {
  const z = abrirZip(buf);
  const ler = (n) => (z[n] ? z[n]().toString('utf8') : '');
  const doc = ler('word/document.xml');
  if (!doc) throw new Error('Não achei o texto dentro do .docx');
  const rels = relsDe(ler('word/_rels/document.xml.rels'));
  const crels = relsDe(ler('word/_rels/comments.xml.rels'));

  const corpo = doc.split('<w:body>')[1] || doc;
  const linhas = [];
  for (const m of corpo.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)) linhas.push(...paragrafo(m[0], rels).replace(/⟦\/HL⟧(\s*)⟦HL⟧/g, '$1').split('\n'));

  const comentarios = {};
  for (const c of ler('word/comments.xml').matchAll(/<w:comment ([^>]*)>([\s\S]*?)<\/w:comment>/g)) {
    const id = (c[1].match(/w:id="(\d+)"/) || [])[1];
    comentarios[id] = [...c[2].matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)].map((p) => paragrafo(p[0], crels).trim()).filter(Boolean).join(' / ');
  }

  const midias = {};
  for (const nome of Object.keys(z)) if (nome.startsWith('word/media/')) midias[nome.split('/').pop()] = z[nome];
  return { linhas, comentarios, midias };
}
