// Gera todos os blocos de um projeto pela API do app (mesmo caminho da 🧾 Fila), um por vez.
// node ferramentas/gerar-projeto.mjs <slug> <voz_id> "<nome da voz>" [modelo]
const [, , slug, voz, vozNome, modelo = 'speech-2.8-hd'] = process.argv;
const H = 'http://localhost:3910';
const p = await (await fetch(`${H}/api/projeto?slug=${slug}`)).json();
const nn = (n) => String(n).padStart(2, '0');
let feitos = 0, pontos = 0;
for (const r of p.roteiros.filter((x) => !x.riscado)) {
  for (const b of (r.blocos || []).filter((x) => !x.link)) {
    const t0 = Date.now();
    const rotulo = [nn(r.n), r.nome, b.grupo !== r.nome && b.grupo, b.parte].filter(Boolean).join(' - ');
    const res = await fetch(`${H}/api/gerar`, { method: 'POST', body: JSON.stringify({
      slug, blocoId: b.id, texto: b.formatado, rotulo, roteiroId: r.id, motor: 'minimax', voz, vozNome, modelo, speed: 1, emotion: 'auto' }) });
    const v = await res.json();
    if (!res.ok) { console.log(`  ✗ ${b.grupo}: ${v.erro}`); continue; }
    feitos++; pontos += v.pontos || 0;
    console.log(`  ✓ ${b.grupo}: v${v.n} ${v.duracao?.toFixed(1)}s ${v.pontos} pts`);
    await new Promise((ok) => setTimeout(ok, Math.max(0, 6500 - (Date.now() - t0))));
  }
}
console.log(`FIM: ${feitos} blocos, ${pontos} pontos`);
