// Gera a amostra de ~8 s de cada voz do catálogo (português + inglês + Trustworthy Advisor), pelo servidor do app.
// Respeita o limite do pacote Starter (10 pedidos por minuto). Pula as que já existem.
// node ferramentas/gerar-amostras.mjs
const H = 'http://localhost:3910';
const { catalogo = [], extras = [] } = await (await fetch(H + '/api/minimax/vozes')).json();
const lista = [...catalogo, ...extras];
console.log(`${lista.length} vozes`);
let feitas = 0, puladas = 0, erros = 0;
for (const [i, v] of lista.entries()) {
  const t0 = Date.now();
  let r = await (await fetch(H + '/api/minimax/amostra', { method: 'POST', body: JSON.stringify({ id: v.id, nome: v.nome }) })).json();
  if (r.erro && /rate|limit|rpm|1002/i.test(r.erro + r.codigo)) {           // passou do limite: espera e tenta de novo
    await new Promise((ok) => setTimeout(ok, 30000));
    r = await (await fetch(H + '/api/minimax/amostra', { method: 'POST', body: JSON.stringify({ id: v.id, nome: v.nome }) })).json();
  }
  if (r.jaExistia) { puladas++; continue; }
  if (r.erro) { erros++; console.log(`  ✗ ${v.id}: ${r.erro}`); } else { feitas++; }
  if ((i + 1) % 10 === 0) console.log(`  ${i + 1}/${lista.length}…`);
  await new Promise((ok) => setTimeout(ok, Math.max(0, 6500 - (Date.now() - t0))));   // ~9 por minuto
}
console.log(`FIM: ${feitas} geradas, ${puladas} já existiam, ${erros} erros`);
