// Atualização automática da versão instalada, a partir das releases do repositório do Feital no GitHub.
// Na pasta do app: versao.txt (versão instalada) e atualizacao.json ({ "repo": "dono/repositorio" }).
// Em cada release (tag v1.2.3): versao.json = { versao, sha256, notas } e atualizacao.zip com o código do app.
// O app confere ao abrir e a cada 6 h; se houver versão nova, baixa, confere o sha256, troca os arquivos
// e reinicia sozinho quando estiver parado (nenhum pedido no último minuto). Chaves e projetos não são tocados.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';

// só estes itens do pacote substituem os da pasta do app (o node.exe e o instalado.txt nunca)
const TROCAR = ['server.mjs', 'atualizador.mjs', 'docx.mjs', 'public', 'abrir.vbs', 'parar.ps1', 'versao.txt', 'atualizacao.json'];

export const comparar = (a, b) => {
  const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
  return 0;
};

export function criarAtualizador(RAIZ, { log = () => {} } = {}) {
  const ler = (f) => { try { return fs.readFileSync(path.join(RAIZ, f), 'utf8').replace(/^﻿/, '').trim(); } catch { return ''; } };
  const versao = ler('versao.txt') || '0.0.0';
  let cfg = null; try { cfg = JSON.parse(ler('atualizacao.json')); } catch {}
  const estado = { versao, ligado: /^[\w.-]+\/[\w.-]+$/.test(cfg?.repo || ''), ultima: null, nova: null, pronta: null, erro: null, notas: '' };
  let ultimoPedido = Date.now(), emAndamento = 0, ocupado = false;

  // sem tag = a última release publicada; com tag = arquivo daquela versão
  const baixar = async (arquivo, tag) => {
    const url = `https://github.com/${cfg.repo}/releases/${tag ? 'download/' + tag : 'latest/download'}/${arquivo}`;
    const r = await fetch(url, { signal: AbortSignal.timeout(120000), headers: { 'User-Agent': 'feital-voz' } });
    if (!r.ok) throw new Error(`GitHub respondeu ${r.status}`);
    return Buffer.from(await r.arrayBuffer());
  };

  async function verificar() {
    if (!estado.ligado || ocupado || estado.pronta) return estado;
    ocupado = true; estado.ultima = new Date().toISOString(); estado.erro = null;
    try {
      const txt = (await baixar('versao.json')).toString('utf8');
      let m; try { m = JSON.parse(txt.replace(/^﻿/, '')); } catch { throw new Error('o versao.json da última versão não abriu'); }
      if (!m.versao || !m.sha256) throw new Error('versao.json incompleto');
      if (comparar(m.versao, versao) <= 0) return estado;
      estado.nova = m.versao; estado.notas = m.notas || '';
      const zip = await baixar('atualizacao.zip', 'v' + m.versao);
      const hash = crypto.createHash('sha256').update(zip).digest('hex');
      if (hash !== String(m.sha256).toLowerCase()) throw new Error('o pacote baixado não confere (sha256); tento de novo mais tarde');
      // descompacta numa pasta temporária e só troca se o pacote estiver completo
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fv-atualizacao-'));
      const arqZip = path.join(tmp, 'pacote.zip'), dest = path.join(tmp, 'pacote');
      fs.writeFileSync(arqZip, zip);
      const r = spawnSync('powershell', ['-NoProfile', '-Command', `Expand-Archive -LiteralPath '${arqZip.replace(/'/g, "''")}' -DestinationPath '${dest.replace(/'/g, "''")}' -Force`], { windowsHide: true });
      if (r.status !== 0 || !fs.existsSync(path.join(dest, 'server.mjs')) || !fs.existsSync(path.join(dest, 'public', 'app.js')))
        throw new Error('não consegui abrir o pacote da atualização');
      for (const item of TROCAR) {
        const de = path.join(dest, item); if (!fs.existsSync(de)) continue;
        fs.cpSync(de, path.join(RAIZ, item), { recursive: true, force: true });
      }
      fs.rmSync(tmp, { recursive: true, force: true });
      estado.pronta = m.versao;
      log(`atualização ${m.versao} instalada; reinicia quando o app estiver parado`);
    } catch (e) { estado.erro = e.message; log('atualização: ' + e.message); }
    finally { ocupado = false; }
    return estado;
  }

  // reinicia num processo novo (o atual sai); espera a porta ficar livre
  function reiniciar() {
    const filho = spawn(process.execPath, ['-e', `setTimeout(()=>require('child_process').spawn(process.execPath,['server.mjs'],{cwd:${JSON.stringify(RAIZ)},detached:true,stdio:'ignore',windowsHide:true}).unref(),1500)`],
      { cwd: RAIZ, detached: true, stdio: 'ignore', windowsHide: true });
    filho.unref();
    setTimeout(() => process.exit(0), 200);
  }

  return {
    estado,
    verificar,
    // chamado em todo pedido: guarda quando o app foi usado por último
    entrou() { emAndamento++; ultimoPedido = Date.now(); },
    saiu() { emAndamento = Math.max(0, emAndamento - 1); ultimoPedido = Date.now(); },
    iniciar() {
      if (!estado.ligado) return;
      setTimeout(verificar, 8000);
      setInterval(verificar, 6 * 3600 * 1000).unref();
      setInterval(() => { if (estado.pronta && emAndamento === 0 && Date.now() - ultimoPedido > 60000) reiniciar(); }, 15000).unref();
    },
  };
}
