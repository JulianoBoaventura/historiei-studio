// Perguntas que o chat faz antes de escrever o roteiro, e como as respostas viram ajustes do projeto.
import type { Movimento, Pergunta, Projeto, TipoVideo, Transicao } from './types';
import { PRESETS_LEGENDA } from './estilo';
import { ESTILOS_IMAGEM, estiloPorNome } from './estilos-animacao';

export const ENTONACOES: Array<{ nome: string; velocidade: number; tom: number; guia: string }> = [
  { nome: 'Amigo contando a fofoca', velocidade: 6, tom: 0, guia: 'amigo contando a novidade para outro, informal, empolgado na medida, falando com a pessoa' },
  { nome: 'Narrador de futebol empolgado', velocidade: 14, tom: 2, guia: 'empolgação de resenha de futebol, ritmo rápido, sobe o tom nos números e na virada' },
  { nome: 'Fofoqueiro de bastidor (meio cochichado)', velocidade: 2, tom: -2, guia: 'tom de segredo, "olha o que eu descobri", pausas curtas antes da revelação' },
  { nome: 'Grave e misteriosa', velocidade: -10, tom: -6, guia: 'tom de mistério, frases curtas, suspense crescente' },
  { nome: 'Suspense lento, quase sussurrado', velocidade: -16, tom: -4, guia: 'muito suspense, pausas longas antes das revelações' },
  { nome: 'Documentário calmo', velocidade: -6, tom: -2, guia: 'narrador de documentário, sério e claro' },
  { nome: 'Épica e dramática', velocidade: -8, tom: -8, guia: 'tom épico, frases de impacto, crescendo até a virada' },
  { nome: 'Energética e rápida', velocidade: 8, tom: 2, guia: 'ritmo rápido, empolgado, poucas pausas' },
];


export const ANIMACOES: Array<{ nome: string; movimentos: Movimento[]; guia: string }> = [
  { nome: 'Lenta e cinematográfica', movimentos: ['zoom-in', 'pan-dir', 'zoom-out', 'pan-esq'], guia: 'zoom e panorâmica suaves' },
  { nome: 'Dinâmica, variando bastante', movimentos: ['zoom-in', 'pan-dir', 'sobe', 'zoom-out', 'pan-esq', 'tremor'], guia: 'variar o movimento a cada cena' },
  { nome: 'Tensa, câmera na mão nos momentos fortes', movimentos: ['zoom-in', 'tremor', 'pan-dir', 'tremor'], guia: 'usar "tremor" nas revelações e viradas' },
];

export const RITMOS: Array<{ nome: string; padrao: Transicao; guia: string }> = [
  { nome: 'Fluido (dissolver entre as cenas)', padrao: 'dissolver', guia: 'transicao "dissolver" na maioria das cenas' },
  { nome: 'Misto (corte na ação, dissolver na emoção)', padrao: 'dissolver', guia: 'corte seco em ação e revelação rápida, dissolver em emoção e passagem de tempo, flash numa virada' },
  { nome: 'Rápido (cortes secos)', padrao: 'corte', guia: 'corte seco quase sempre, flash só na virada' },
];

export const DURACOES = ['20 a 30 s', '30 a 45 s', '60 a 75 s', '90 s a 2 min'];
export const palavrasPorDuracao = (d: string): string => (d.startsWith('20') ? '55 a 80' : d.startsWith('30') ? '80 a 110' : d.startsWith('90') ? '220 a 300' : '150 a 175');

/** Respostas já marcadas no cartão de perguntas, conforme o tipo de vídeo. */
export function respostasPadrao(tipo: TipoVideo = 'auto'): Record<string, string> {
  const cortes = tipo === 'cortes';
  return {
    entonacao: cortes ? 'Narrador de futebol empolgado' : tipo === 'historia' ? 'Grave e misteriosa' : 'Amigo contando a fofoca',
    voz: 'Masculina (Antonio)',
    imagens: 'Documentário realista',
    animacao: 'Dinâmica, variando bastante',
    ritmo: cortes || tipo === 'fofoca' ? 'Rápido (cortes secos)' : 'Misto (corte na ação, dissolver na emoção)',
    legenda: 'Viral amarelo',
    duracao: cortes || tipo === 'fofoca' ? '30 a 45 s' : '60 a 75 s',
  };
}

/** Perguntas fixas (viram ajustes do app). As da IA, sobre o tema, vêm antes delas. */
export function perguntasFixas(p: Pick<Projeto, 'voz'>, tipo: TipoVideo = 'auto'): Pergunta[] {
  void p;
  const todas: Pergunta[] = [
    { id: 'entonacao', pergunta: 'Qual a entonação do locutor?', opcoes: ENTONACOES.map((e) => e.nome) },
    { id: 'voz', pergunta: 'Voz masculina ou feminina?', opcoes: ['Masculina (Antonio)', 'Masculina grave (Andrew)', 'Feminina (Francisca)', 'Feminina (Thalita)'] },
    { id: 'imagens', pergunta: 'Que tipo de imagem vamos usar?', opcoes: ESTILOS_IMAGEM.map((e) => e.nome) },
    { id: 'animacao', pergunta: 'Como as imagens se mexem?', opcoes: ANIMACOES.map((a) => a.nome) },
    { id: 'ritmo', pergunta: 'Como é a troca entre as cenas?', opcoes: RITMOS.map((r) => r.nome) },
    { id: 'legenda', pergunta: 'Qual estilo de legenda?', opcoes: PRESETS_LEGENDA.map((x) => x.nome) },
    { id: 'duracao', pergunta: 'Duração do vídeo?', opcoes: DURACOES },
  ];
  // em cortes as cenas são lances de jogo e cards: estilo de imagem e movimento não fazem diferença
  return tipo === 'cortes' ? todas.filter((q) => q.id !== 'imagens' && q.id !== 'animacao') : todas;
}

const VOZ_ID: Record<string, string> = {
  'Masculina (Antonio)': 'pt-BR-AntonioNeural',
  'Masculina grave (Andrew)': 'en-US-AndrewMultilingualNeural',
  'Feminina (Francisca)': 'pt-BR-FranciscaNeural',
  'Feminina (Thalita)': 'pt-BR-ThalitaMultilingualNeural',
};

/** Aplica no projeto as respostas que o app entende (voz, imagens, legenda, ritmo). */
export function aplicarBriefing(p: Projeto, r: Record<string, string>): Projeto {
  const ent = ENTONACOES.find((e) => e.nome === r.entonacao);
  const est = estiloPorNome(r.imagens);
  const leg = PRESETS_LEGENDA.find((x) => x.nome === r.legenda);
  return {
    ...p,
    briefing: r,
    ...(ent ? { velocidade: ent.velocidade, tom: ent.tom } : {}),
    ...(VOZ_ID[r.voz] ? { voz: VOZ_ID[r.voz] } : {}),
    ...(est ? { estiloVisual: est.prompt } : {}),
    ...(leg ? { legenda: { ...p.legenda, ...leg.estilo } } : {}),
    ...(r.ritmo?.startsWith('Rápido') ? { transicaoSeg: 0.2 } : r.ritmo ? { transicaoSeg: 0.3 } : {}),
  };
}

/** Texto do briefing mandado para a IA escrever o roteiro. */
export function textoBriefing(perguntas: Pergunta[], r: Record<string, string>): string {
  const linhas = perguntas.filter((q) => r[q.id]?.trim()).map((q) => `- ${q.pergunta} → ${r[q.id].trim()}`);
  const extras: string[] = [];
  const ent = ENTONACOES.find((e) => e.nome === r.entonacao);
  if (ent) extras.push(`Entonação: ${ent.guia}.`);
  const an = ANIMACOES.find((a) => a.nome === r.animacao);
  if (an) extras.push(`Movimento das imagens: ${an.guia}.`);
  const ri = RITMOS.find((x) => x.nome === r.ritmo);
  if (ri) extras.push(`Transições: ${ri.guia}.`);
  if (r.duracao) extras.push(`Tamanho: ${palavrasPorDuracao(r.duracao)} palavras faladas no total.`);
  if (r.imagens) extras.push(`Estilo das imagens: ${r.imagens} (${estiloPorNome(r.imagens)?.dica ?? 'como pedido'}); o app soma esse estilo sozinho, não repita nos prompts. Se houver personagem fixo, descreva roupa, cabelo e idade e repita igual em todas as cenas.`);
  return `BRIEFING (minhas respostas):\n${linhas.join('\n')}\n\n${extras.join(' ')}\n\nAgora escreva o roteiro completo.`;
}

/** Tira o bloco ```perguntas [...]``` da resposta da IA e devolve as perguntas encontradas. */
export function extrairPerguntas(texto: string): { texto: string; perguntas: Pergunta[] } {
  const re = /```\s*(?:perguntas|json)?\s*(\[[\s\S]*?\])\s*```/i;
  const m = re.exec(texto);
  if (!m) return { texto, perguntas: [] };
  try {
    const bruto = JSON.parse(m[1]) as Array<{ id?: string; pergunta?: string; opcoes?: unknown[] }>;
    const perguntas = bruto
      .filter((q) => q && typeof q.pergunta === 'string' && Array.isArray(q.opcoes))
      .slice(0, 5)
      .map((q, i) => ({ id: `ia${i + 1}`, pergunta: String(q.pergunta), opcoes: (q.opcoes ?? []).map(String).filter(Boolean).slice(0, 6) }));
    return { texto: texto.replace(m[0], '').trim(), perguntas };
  } catch {
    return { texto, perguntas: [] };
  }
}
