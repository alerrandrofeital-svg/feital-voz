// node testes/formatador.test.mjs
import assert from 'node:assert/strict';
import { extenso, formatarTexto, formatarRoteiro, PERFIS, validarConexao, dividirFrases, aplicarLigacoes, candidatosLigacao } from '../public/formatador.mjs';

const mm = (s) => formatarTexto(s, PERFIS.minimax).texto;
const el = (s) => formatarTexto(s, PERFIS.elevenlabs).texto;
let ok = 0;
const eq = (a, b) => { assert.equal(a, b); ok++; };

eq(extenso(1500), 'mil e quinhentos');
eq(extenso(1500, true), 'mil e quinhentas');
eq(extenso(1299), 'mil duzentos e noventa e nove');
eq(extenso(2026), 'dois mil e vinte e seis');
eq(extenso(100), 'cem');
eq(extenso(101), 'cento e um');
eq(extenso(1000000), 'um milhão');
eq(extenso(2300000), 'dois milhões e trezentos mil');

eq(el('Custa R$ 97,90 hoje.'), 'Custa noventa e sete reais e noventa centavos hoje.');
eq(el('Por R$1.299,00 apenas.'), 'Por mil duzentos e noventa e nove reais apenas.');
eq(el('Menos de R$20 reais.'), 'Menos de vinte reais.');
eq(el('Tem 50% de desconto.'), 'Tem cinquenta por cento de desconto.');
eq(el('Tome 3x ao dia.'), 'Tome três vezes ao dia.');
eq(el('Mais de 1.500 pessoas.'), 'Mais de mil e quinhentas pessoas.');
eq(el('Em 2 dias e 2 semanas.'), 'Em dois dias e duas semanas.');
eq(el('Use o G4 Nature e vitamina B12 no formato 3x4.'), 'Use o G4 Nature e vitamina B12 no formato 3x4.');
eq(el('Às 10h30 da manhã.'), 'Às dez horas e trinta minutos da manhã.');
eq(el('O 1º passo.'), 'O primeiro passo.');
eq(el('3 ingredientes naturais. 2 doses bastam.'), 'Três ingredientes naturais. Duas doses bastam.');
eq(el('Os pacientes do Dr Ricardo e da Dra. Ana.'), 'Os pacientes do Doutor Ricardo e da Doutora Ana.');
eq(el('O PSA que estava em 4.7 caiu para 1.3 em 2.847 homens.'), 'O PSA que estava em quatro vírgula sete caiu para um vírgula três em dois mil oitocentos e quarenta e sete homens.');
eq(el('Pesava 52 gramas.'), 'Pesava cinquenta e dois gramas.');
eq(el('Termina em vírgula,'), 'Termina em vírgula.');
eq(el('Mas eu levanto... Truque do Tomate.'), 'Mas eu levanto... Truque do Tomate.');

// MiniMax conservador: não gruda frase curta qualquer; "sempre" gruda
eq(mm('Eu também tomava. Até descobrir esse truque simples que funciona.'), 'Eu também tomava. Até descobrir esse truque simples que funciona.');
eq(formatarTexto('Eu também tomava. Até descobrir esse truque simples que funciona.', { ...PERFIS.minimax, juntarFragmentos: 'sempre' }).texto,
  'Eu também tomava, até descobrir esse truque simples que funciona.');
// conectivo curto completa a frase de trás
eq(mm('O remédio não resolve. Mas o chá sim.'), 'O remédio não resolve, mas o chá sim.');
// abreviação não é fim de frase (bug do "Dr. Carlos")
eq(mm('Foi o que disse o urologista do meu marido, Dr. Carlos. E a finasterida não consegue combater essa inflamação.'),
  'Foi o que disse o urologista do meu marido, Doutor Carlos. E a finasterida não consegue combater essa inflamação.');
// links ficam intactos
eq(mm('Veja em https://www.tiktok.com/@black.head/video/721?q=a%20b agora'), 'Veja em https://www.tiktok.com/@black.head/video/721?q=a%20b agora.');
eq(mm('Ah, mas eu já tomo tansulosina... Truque do Tomate.'), 'Ah, mas eu já tomo tansulosina, Truque do Tomate.');
eq(mm('Você sabia disso? Pois é.'), 'Você sabia disso? Pois é.');
// nunca perde a frase final sem ponto
eq(mm('Mas eu levanto... Truque do Tomate. Custa só R$ 97,90 e 90% melhoram,'),
  'Mas eu levanto, Truque do Tomate. Custa só noventa e sete reais e noventa centavos e noventa por cento melhoram.');
// nenhuma palavra some em nenhum perfil
for (const perfil of ['minimax', 'elevenlabs', 'local']) {
  const ent = 'Um dois. Três quatro cinco seis sete oito. Nove dez onze, doze treze. Quatorze quinze';
  const sai = formatarTexto(ent, PERFIS[perfil]).texto;
  const pal = (s) => s.toLowerCase().match(/\p{L}+/gu).join(' ');
  eq(pal(sai), pal(ent));
}

// roteiro em blocos
const r = formatarRoteiro(`=== CRIATIVO 40 ===

Hook um aqui.

Hook dois aqui.

Corpo parte um.

Corpo parte dois.

=== CRIATIVO 41 ===

Hook 1: Outro hook.
Hook 2: Segundo hook.
Corpo: Texto do corpo.`, 'minimax');
eq(r.map((b) => `${b.grupo}/${b.parte}`).join(' '), 'CRIATIVO 40/H1 CRIATIVO 40/H2 CRIATIVO 40/Corpo CRIATIVO 41/H1 CRIATIVO 41/H2 CRIATIVO 41/Corpo');
eq(r[2].formatado, 'Corpo parte um.\n\nCorpo parte dois.');
eq(r[3].formatado, 'Outro hook.');

// roteiro do print (25/11): links nos hooks + lista em linhas sem pontuação
const p = formatarRoteiro(`H1:  https://drive.google.com/file/d/1MvnPZy/view?usp=sharing

H2: https://www.tiktok.com/@black.head.removal/video/72183?q=trque%20do%20cravo&t=17761

Corpo:
Existe uma inflamação silenciosa que se espalha na próstata, foi o que disse o urologista do meu marido, Dr. Carlos.
E a finasterida não consegue combater essa inflamação.
Mas o chá do cravo sim.
Quando preparado do jeito certo, esse chá é capaz de acabar com o...
Jato fraco e gotejamento
Noites mal dormidas
Meu marido Roberto, de 62 anos, usou esse chá por uma semana.
E melhorar nossas noites de amor
Se eu fosse te dar um único conselho seria esse aqui.`, 'minimax');
eq(p[0].link && p[1].link, true);
eq(p[0].formatado, 'https://drive.google.com/file/d/1MvnPZy/view?usp=sharing');
eq(p[2].formatado, 'Existe uma inflamação silenciosa que se espalha na próstata, foi o que disse o urologista do meu marido, Doutor Carlos. ' +
  'E a finasterida não consegue combater essa inflamação. Mas o chá do cravo sim. ' +
  'Quando preparado do jeito certo, esse chá é capaz de acabar com o jato fraco e gotejamento. Noites mal dormidas. ' +
  'Meu marido Roberto, de sessenta e dois anos, usou esse chá por uma semana. E melhorar nossas noites de amor. ' +
  'Se eu fosse te dar um único conselho seria esse aqui.');

// trava da IA
const orig = 'Foi o que disse o urologista do meu marido, Doutor Carlos. E a finasterida não consegue combater essa inflamação.';
eq(validarConexao(orig, 'Foi o que disse o urologista do meu marido, Doutor Carlos, e é por isso que a finasterida não consegue combater essa inflamação.').ok, true);
eq(validarConexao(orig, 'Foi o que disse o urologista, Doutor Carlos, e a finasterida não combate essa inflamação.').ok, false);   // tirou palavras
eq(validarConexao(orig, 'Foi o que disse o famoso urologista do meu marido, Doutor Carlos. E a finasterida não consegue combater essa inflamação.').ok, false); // inventou adjetivo

// ligações escolhidas pela IA
const fr = dividirFrases('Foi o que disse o Doutor Carlos. E a finasterida não combate isso. Mas o chá sim. Eu também tomava. Até descobrir o truque.');
eq(aplicarLigacoes(fr, [{ depois: 1, conectivo: 'e é por isso que' }, { depois: 4, conectivo: '' }]).texto,
  'Foi o que disse o Doutor Carlos, e é por isso que a finasterida não combate isso. Mas o chá sim. Eu também tomava, até descobrir o truque.');
eq(aplicarLigacoes(fr, [{ depois: 2, conectivo: 'inventado' }]).texto, fr.join(' '));   // conectivo fora da lista é ignorado
eq(aplicarLigacoes(fr, [{ depois: 2, conectivo: 'e' }]).texto.includes('isso, mas o chá sim'), true); // nada de "e mas"
eq(candidatosLigacao(dividirFrases('Foi o Doutor Carlos. E o remédio falha. Clica no botão abaixo agora mesmo. Você sabia? Sim.')).join(','), '1');

console.log(`${ok} testes ok`);
