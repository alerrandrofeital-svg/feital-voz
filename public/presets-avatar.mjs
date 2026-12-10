// Presets de avatar para o Nano Banana (Google Flow / Gemini).
// Base = o que fazer com a imagem; modificadores = ajustes que se somam. Variáveis entre {chaves}.
// Os prompts ficam em inglês (o modelo segue melhor); as orientações do documento vão junto em português.

export const PRESETS_PADRAO = {
  bases: [
    {
      id: 'neutro', emoji: '🧑', nome: 'Avatar novo (neutro)',
      descricao: 'Pessoa diferente com o mesmo perfil, mesmo cenário, sem legenda. Etapa 1 do seu fluxo.',
      palavras: ['base para criar', 'não deixe igual', 'nao deixe igual', 'parecido', 'novo avatar'],
      prompt: `Use this image only as a reference for the location, lighting and camera angle. Recreate the same place with the same main elements.
Replace the person with a completely different, new person with a similar profile ({perfil}): same age range, gender and style of clothes, but a clearly different face. The new person must not look like the original person.
Framing: medium close-up from the chest up, centered, head in the upper third with some space above it.
Pose: facing the camera directly, shoulders relaxed. Expression: neutral and friendly, mouth closed, eyes looking into the lens.`,
    },
    {
      id: 'afastar', emoji: '🔭', nome: 'Só afastar (preservar a cena)',
      descricao: 'Mantém pessoa, rosto, roupa e cenário idênticos. Só abre o enquadramento.',
      palavras: ['afastar', 'enquadramento', 'mais aberto', 'zoom out', 'manter a cena', 'mesma pessoa'],
      prompt: `Keep everything in this image exactly the same: the same person, face, hair, clothes, pose, expression, objects, room and lighting.
Only zoom out the camera a little: widen the framing so the person is seen from the chest up, centered, with some space above the head. Extend the scene naturally around the edges, matching the original place perfectly.
Do not change the person's identity or any detail of the scene.`,
    },
    {
      id: 'rosto', emoji: '🎭', nome: 'Trocar só o rosto',
      descricao: 'Preserva cena, roupa e pose; troca o rosto por outra pessoa do mesmo perfil.',
      palavras: ['mudar o rosto', 'trocar o rosto', 'outro rosto', 'rosto diferente'],
      prompt: `Keep the same scene, clothes, pose, hands, objects, framing and lighting as in this image.
Change only the face and hair to a completely different person with the same profile ({perfil}). The new face must clearly not look like the original person, but keep the same age range and a natural, real look.`,
    },
    {
      id: 'carro', emoji: '🚗', nome: 'Dentro do carro',
      descricao: 'Pessoa no banco do carro, câmera perto: o carro preenche o fundo, nada de plano aberto.',
      palavras: ['carro', 'dirigindo', 'volante', 'banco do motorista'],
      prompt: `The person is sitting inside a car, in the driver's or passenger seat, recording a selfie-style video with the phone held at arm's length.
Keep the camera close: frame from the chest up, the car interior (seat, window, headrest) fills the whole background. Do not widen into a wide shot and do not show the full car.
Natural daylight from the side window, realistic car interior with no brand logos on the steering wheel.
Keep the same person, face, hair and clothes as in this image.`,
    },
    {
      id: 'objeto', emoji: '🍵', nome: 'Segurando o produto/ingrediente',
      descricao: 'Mesma pessoa e cenário; nas mãos, {ingrediente} abaixo do queixo (bom para o HeyGen).',
      palavras: ['mostrando', 'segurando', 'pegando no copo', 'receita sendo feita', 'tomando o chá', 'xícara', 'copo'],
      prompt: `Keep exactly the same person, face, hair, clothes, room, lighting and camera framing as in this image.
Only change the hands and pose: the person holds {objeto} at chest height, showing it to the camera.
Hold it below the chin, so the mouth and the whole face stay completely visible. Natural, relaxed hands with five fingers each, realistic grip.
Expression: slight confident smile, mouth closed.`,
    },
    {
      id: 'lote', emoji: '🧺', nome: 'Variações em lote (agente)',
      descricao: 'Um prompt só pedindo várias imagens a partir desta: uma para cada item da lista (ex.: segurando cada ingrediente).',
      palavras: ['varias versoes', 'várias versões', 'cada ingrediente', 'variações'],
      prompt: `Using this image as the base, create {quantidade} separate images, one for each item in the list below.
In every image keep exactly the same person, face, hair, clothes, room, lighting and camera framing. Only change what the person is holding or doing, as described in each item:
{lista}
In every image, any object stays below the chin, so the mouth and the whole face stay completely visible. Natural, relaxed hands with five fingers each, realistic grip.
Deliver each one as a separate image.`,
    },
    {
      id: 'mesa', emoji: '🌿', nome: 'Ingrediente na mesa',
      descricao: 'Mesma cena; acrescenta {ingrediente} na mesa/bancada à frente, visível na imagem.',
      palavras: ['na mesa', 'bancada', 'cozinha', 'ingrediente', 'ingredientes'],
      prompt: `Keep exactly the same person, face, hair, clothes, pose, room, lighting and camera framing as in this image.
Add {ingrediente} on the table or kitchen counter in front of the person, clearly visible in the lower part of the image, arranged naturally as if they were just used to prepare a home recipe.
Do not cover the person's face or mouth.`,
    },
  ],
  modificadores: [
    { id: 'semTexto', nome: 'Sem legenda/logo', padrao: true, prompt: 'Remove all subtitles, captions, on-screen text, watermarks and brand logos.' },
    { id: 'real', nome: 'Cara de vídeo de celular', padrao: true, prompt: 'Photorealistic smartphone video still, natural skin texture with pores, slightly imperfect natural lighting, no glow, no smoothing, sharp focus on the face.' },
    { id: 'vertical', nome: 'Vertical 9:16', padrao: true, prompt: 'Vertical 9:16 image, leave some free space on the left and right sides (it will be cropped to 3:4).' },
    { id: 'aproximar', nome: 'Aproximar', padrao: false, prompt: 'Move the camera closer: frame from mid-chest up, the face fills about one third of the image height.' },
    { id: 'afastarMais', nome: 'Afastar um pouco', padrao: false, prompt: 'Zoom out a little more, but keep the person as the clear main subject.' },
    { id: 'rostoDiferente', nome: 'Rosto bem diferente', padrao: false, prompt: 'Make the face clearly different from the reference (different face shape, nose and hairline). Keep everything else.' },
    { id: 'sorriso', nome: 'Sorriso leve', padrao: false, prompt: 'Expression: slight warm smile, mouth closed.' },
  ],
  // ingrediente em português → inglês (o que não estiver aqui vai como está)
  ingredientes: {
    alecrim: 'fresh rosemary sprigs', mel: 'a glass jar of honey', cravo: 'whole dried cloves', 'cravo-da-índia': 'whole dried cloves',
    canela: 'cinnamon sticks', gengibre: 'fresh ginger root', 'cúrcuma': 'turmeric root and powder', curcuma: 'turmeric root and powder',
    tomate: 'ripe red tomatoes', alho: 'garlic cloves', limão: 'cut lemons', limao: 'cut lemons', 'chá': 'a cup of herbal tea', cha: 'a cup of herbal tea',
    'açafrão': 'turmeric powder', boldo: 'fresh boldo leaves', hortelã: 'fresh mint leaves', camomila: 'dried chamomile flowers',
  },
};

const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function ingredienteEmIngles(pt, tabela = PRESETS_PADRAO.ingredientes) {
  const partes = String(pt || '').split(/\s*(?:,|\be\b|\+|\/)\s*/i).map((s) => s.trim()).filter(Boolean);
  const t = Object.fromEntries(Object.entries(tabela).map(([k, v]) => [norm(k), v]));
  return partes.map((p) => t[norm(p)] || p).join(' and ');
}

// sem ingrediente no código do bloco: procura os ingredientes conhecidos no próprio texto/orientações
export function ingredientesNoTexto(texto, tabela = PRESETS_PADRAO.ingredientes) {
  const t = norm(texto);
  const achados = Object.keys(tabela).filter((k) => new RegExp(`\\b${norm(k)}\\b`).test(t));
  const ingles = [...new Set(achados.map((k) => tabela[k]))];
  return ingles.join(' and ');
}

// "varredura": olha as orientações do criativo e sugere base + modificadores
export function sugerirPreset(orient = {}, presets = PRESETS_PADRAO) {
  const texto = norm([orient.avatar, orient.formato, ...(orient.edicao || []), ...(orient.comentarios || []).map((c) => c.texto)].join(' '));
  let melhor = null, pontos = 0;
  for (const b of presets.bases) {
    const p = (b.palavras || []).filter((w) => texto.includes(norm(w))).length;
    if (p > pontos) { melhor = b.id; pontos = p; }
  }
  return melhor || 'neutro';
}

// perfil a partir do formato ("UGC Mulher 65+", "UGC H 60+", "Médico ...")
export function perfilDe(orient = {}) {
  const f = norm(`${orient.formato} ${orient.avatar}`);
  const idade = (f.match(/(\d{2})\s*\+/) || [])[1];
  const genero = /mulher|\bf\d{2}|feminin|senhora|idosa/.test(f) ? 'woman' : /homem|\bh\s*\d{2}|\bm\d{2}|masculin|senhor|idoso|medico|doutor/.test(f) ? 'man' : '';
  const prof = /medic|doutor|neurolog/.test(f) ? 'a doctor' : '';
  return [idade && `${idade}+ years old`, genero, prof && `looking like ${prof}`].filter(Boolean).join(', ') || 'same age range and gender as the reference';
}

// presets salvos por ele + os padrões novos que ainda não existiam no arquivo dele
export function juntarPresets(salvos) {
  if (!salvos) return PRESETS_PADRAO;
  const p = JSON.parse(JSON.stringify(salvos));
  for (const k of ['bases', 'modificadores']) for (const d of PRESETS_PADRAO[k]) if (!p[k].some((x) => x.id === d.id)) p[k].push(d);
  p.ingredientes = { ...PRESETS_PADRAO.ingredientes, ...(p.ingredientes || {}) };
  return p;
}

export function montarPrompt({ base, mods = [], vars = {}, orient = {}, extra = '' }, presets = PRESETS_PADRAO) {
  const b = presets.bases.find((x) => x.id === base) || presets.bases[0];
  // lote: uma linha por item → lista numerada
  const itens = String(vars.itens || '').split('\n').map((s) => s.trim()).filter(Boolean);
  vars = { ...vars, quantidade: String(itens.length || 1), lista: itens.map((s, i) => `${i + 1}) ${s}`).join('\n') };
  const sub = (s) => s.replace(/\{(\w+)\}/g, (m, k) => vars[k] || m);
  const partes = [sub(b.prompt)];
  for (const id of mods) { const m = presets.modificadores.find((x) => x.id === id); if (m) partes.push(sub(m.prompt)); }
  // orientações do documento vão junto, em português (o modelo entende)
  const notas = [
    ...(orient.comentarios || []).filter((c) => c.parte === 'Avatar' || /avatar|pessoa|rosto|cen[aá]/i.test(c.texto)).map((c) => c.texto),
    orient.formato && `Formato do vídeo: ${orient.formato}`,
  ].filter(Boolean);
  if (extra.trim()) notas.push(extra.trim());
  // o pedido extra manda: se ele contradiz o preset ("manter tudo igual" x "tirar o laptop"), vale o pedido extra
  if (notas.length) partes.push('Extra instructions from the editor (in Portuguese). Follow them; if they conflict with anything above, these instructions win:\n- ' + notas.join('\n- '));
  return partes.join('\n\n');
}
