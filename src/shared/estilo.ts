// Padrões e presets de legenda e transições, usados pela prévia e pelo render.
import type { EstiloLegenda, Palavra, Projeto, Transicao } from './types';

export type EstiloCompleto = Required<EstiloLegenda>;

const PADRAO_NOVO: Omit<EstiloCompleto, keyof Pick<EstiloLegenda, 'ativa' | 'fonte' | 'tamanho' | 'cor' | 'destaque' | 'contorno' | 'espessura' | 'posicao' | 'palavrasPorLinha' | 'maiusculas'>> = {
  altura: 50,
  fundo: 'nenhum',
  corFundo: '#000000',
  opacidadeFundo: 0.6,
  sombra: 2,
  animacao: 'pop',
  escalaDestaque: 112,
  espacoLetras: 0,
  revelar: false,
  corChave: '#FF3B30',
};

const ALTURA_POSICAO = { cima: 18, meio: 50, baixo: 80 } as const;

/** Preenche as opções que projetos antigos não têm. */
export function estiloLegenda(e: EstiloLegenda): EstiloCompleto {
  return { ...PADRAO_NOVO, altura: ALTURA_POSICAO[e.posicao] ?? 50, ...stripUndef(e) } as EstiloCompleto;
}

function stripUndef<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
}

export const PRESETS_LEGENDA: Array<{ nome: string; estilo: Partial<EstiloLegenda> }> = [
  { nome: 'Viral amarelo', estilo: { fonte: 'Arial Black', tamanho: 80, cor: '#FFFFFF', destaque: '#FFD400', contorno: '#000000', espessura: 5, fundo: 'nenhum', sombra: 2, animacao: 'pop', escalaDestaque: 112, palavrasPorLinha: 3, maiusculas: true, revelar: false, altura: 50, corChave: '#FF3B30' } },
  { nome: 'Caixa na palavra', estilo: { fonte: 'Segoe UI Black', tamanho: 76, cor: '#FFFFFF', destaque: '#FFFFFF', contorno: '#000000', espessura: 4, fundo: 'caixaPalavra', corFundo: '#7C3AED', opacidadeFundo: 1, sombra: 0, animacao: 'pop', escalaDestaque: 108, palavrasPorLinha: 3, maiusculas: true, revelar: false, altura: 62 } },
  { nome: 'Documentário', estilo: { fonte: 'Georgia', tamanho: 62, cor: '#F2F2F2', destaque: '#F5B942', contorno: '#000000', espessura: 2, fundo: 'nenhum', sombra: 5, animacao: 'nenhuma', escalaDestaque: 100, palavrasPorLinha: 5, maiusculas: false, revelar: true, altura: 78, corChave: '#F5B942' } },
  { nome: 'Faixa preta', estilo: { fonte: 'Bahnschrift', tamanho: 60, cor: '#FFFFFF', destaque: '#FFD400', contorno: '#000000', espessura: 0, fundo: 'caixa', corFundo: '#000000', opacidadeFundo: 0.65, sombra: 0, animacao: 'nenhuma', escalaDestaque: 100, palavrasPorLinha: 6, maiusculas: false, revelar: false, altura: 80 } },
  { nome: 'Impacto vermelho', estilo: { fonte: 'Impact', tamanho: 96, cor: '#FFFFFF', destaque: '#FF2D2D', contorno: '#000000', espessura: 6, fundo: 'nenhum', sombra: 4, animacao: 'pulo', escalaDestaque: 125, palavrasPorLinha: 1, maiusculas: true, revelar: false, altura: 50, corChave: '#FFD400' } },
  { nome: 'Neon', estilo: { fonte: 'Segoe UI Black', tamanho: 74, cor: '#E8FFFF', destaque: '#22E3FF', contorno: '#0B3B8C', espessura: 4, fundo: 'nenhum', sombra: 8, animacao: 'pop', escalaDestaque: 115, palavrasPorLinha: 2, maiusculas: true, revelar: false, altura: 55, corChave: '#FF4FD8' } },
  { nome: 'Minimal', estilo: { fonte: 'Segoe UI', tamanho: 58, cor: '#FFFFFF', destaque: '#FFFFFF', contorno: '#000000', espessura: 2, fundo: 'nenhum', sombra: 3, animacao: 'nenhuma', escalaDestaque: 100, palavrasPorLinha: 4, maiusculas: false, revelar: true, altura: 82 } },
];

// ---------- transições ----------
/** Nome do efeito no filtro xfade do FFmpeg. */
export const XFADE: Record<Exclude<Transicao, 'corte'>, string> = {
  dissolver: 'fade',
  preto: 'fadeblack',
  fade: 'fadeblack',
  flash: 'fadewhite',
  deslizar: 'slideleft',
  zoom: 'zoomin',
};

export const TRANSICAO_PADRAO = 0.3;

/**
 * Duração (s) da transição que ENTRA na cena i (a cena anterior fica um pouco mais
 * e as duas se misturam). A cena 0 não tem transição de entrada.
 */
export function duracaoTransicao(p: Pick<Projeto, 'transicaoSeg'>, cenas: Array<{ transicao: Transicao; duracao: number }>, i: number, fps = 30): number {
  if (i <= 0 || i >= cenas.length) return 0;
  const t = cenas[i].transicao;
  if (t === 'corte') return 0;
  const base = Math.max(0.1, Math.min(1.5, p.transicaoSeg ?? TRANSICAO_PADRAO));
  const d = Math.min(t === 'flash' ? Math.min(base, 0.25) : base, cenas[i - 1].duracao / 2, cenas[i].duracao / 2);
  return Math.max(0, Math.floor(d * fps + 1e-6) / fps);
}

// ---------- pausas dramáticas e palavras-chave no texto da fala ----------
const PAUSA = String.raw`\[\s*pausa(?:\s+(curta|longa|[\d.,]+\s*s?))?\s*\]`;

/** Divide a fala nos marcadores [pausa], [pausa curta], [pausa longa] ou [pausa 1.5s]. */
export function partesDaFala(texto: string): Array<{ texto: string; pausa: number }> {
  const out: Array<{ texto: string; pausa: number }> = [];
  let ultimo = 0;
  let m: RegExpExecArray | null;
  const re = new RegExp(PAUSA, 'gi');
  while ((m = re.exec(texto))) {
    const arg = (m[1] ?? '').toLowerCase();
    const pausa = arg === 'curta' ? 0.35 : arg === 'longa' ? 1.2 : arg ? Math.max(0.1, Math.min(3, parseFloat(arg.replace(',', '.')) || 0.7)) : 0.7;
    const t = limparFala(texto.slice(ultimo, m.index));
    if (t) out.push({ texto: t, pausa });
    else if (out.length) out[out.length - 1].pausa += pausa;
    else out.push({ texto: '', pausa });
    ultimo = m.index + m[0].length;
  }
  const resto = limparFala(texto.slice(ultimo));
  if (resto) out.push({ texto: resto, pausa: 0 });
  return out;
}

/** Texto que o locutor lê: sem marcadores e sem os asteriscos das palavras-chave. */
export function limparFala(t: string): string {
  return t.replace(new RegExp(PAUSA, 'gi'), ' ').replace(/\*/g, '').replace(/\s+/g, ' ').trim();
}

const norm = (w: string): string => w.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();

/** Palavras marcadas com *asteriscos* (pode ser *mais de uma palavra*). */
export function palavrasChave(texto: string): Set<string> {
  const s = new Set<string>();
  for (const m of texto.matchAll(/\*([^*]+)\*/g)) for (const w of m[1].split(/\s+/)) if (norm(w)) s.add(norm(w));
  return s;
}

export const ehChave = (chaves: Set<string>, palavra: string): boolean => chaves.has(norm(palavra));

/**
 * As vozes (Edge, ElevenLabs) devolvem as palavras sem pontuação ("concreta" em vez de "concreta?").
 * Aqui cada palavra falada pega a forma escrita no texto da cena, com ? ! , . e aspas.
 */
export function comPontuacao(texto: string | undefined, palavras: Palavra[] | undefined): Palavra[] | undefined {
  if (!texto || !palavras?.length) return palavras;
  // pedaços só de pontuação ("?", "—") grudam na palavra de antes
  const tokens: string[] = [];
  for (const t of limparFala(texto).split(' ')) {
    if (!t) continue;
    if (!norm(t) && tokens.length) tokens[tokens.length - 1] += t;
    else tokens.push(t);
  }
  let j = 0;
  return palavras.map((w) => {
    const n = norm(w.t);
    if (!n) return w;
    for (let k = j; k < Math.min(tokens.length, j + 6); k++) {
      if (norm(tokens[k]) === n) {
        j = k + 1;
        return tokens[k] === w.t ? w : { ...w, t: tokens[k] };
      }
    }
    return w;
  });
}
