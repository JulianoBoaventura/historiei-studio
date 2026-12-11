// Regras puras dos cortes de jogador (usadas no processo principal e nos testes).

/** Trecho mínimo e máximo de um lance (s). Curto de propósito: só o necessário para a cena. */
export const LANCE_MIN = 2.5;
export const LANCE_MAX = 6;

/**
 * Transforma as trocas de câmera de um vídeo em trechos bons para lances.
 * Pula o começo e o fim (vinheta, inscreva-se) e trechos curtos demais.
 * Sem trocas detectadas, corta trechos fixos a cada ~7 s.
 */
export function momentosDasTrocas(trocas: number[], duracao: number, pretos: Array<[number, number]> = []): Array<{ t: number; d: number }> {
  if (!(duracao > 0)) return [];
  const ini = Math.min(12, duracao * 0.06);
  const fim = duracao - Math.min(15, duracao * 0.08);
  // tela preta também corta o plano (começo e fim dela viram marcas)
  const bordas = pretos.flat();
  const marcas = [ini, ...[...trocas, ...bordas].filter((t) => t > ini && t < fim).sort((a, b) => a - b), fim];
  const preto = (a: number, b: number): boolean => pretos.some(([x, y]) => a < y && b > x);
  const out: Array<{ t: number; d: number }> = [];
  for (let i = 0; i < marcas.length - 1; i++) {
    const a = marcas[i] + 0.25; // não começa colado no corte
    const len = marcas[i + 1] - a - 0.1;
    if (len < LANCE_MIN) continue;
    // plano longo: rende mais de um trecho
    for (let t = a; t + LANCE_MIN <= marcas[i + 1] - 0.1 && out.length < 80; t += LANCE_MAX + 1.5) {
      const d = Math.min(LANCE_MAX, marcas[i + 1] - 0.1 - t);
      if (!preto(t, t + d)) out.push({ t: arred(t), d: arred(d) });
    }
  }
  if (out.length >= 3) return out;
  // vídeo sem cortes detectados: trechos fixos
  const fixos: Array<{ t: number; d: number }> = [];
  for (let t = ini; t + LANCE_MIN < fim && fixos.length < 60; t += 7) if (!preto(t, t + Math.min(5, fim - t))) fixos.push({ t: arred(t), d: arred(Math.min(5, fim - t)) });
  return fixos;
}

const arred = (n: number): number => Math.round(n * 100) / 100;

export interface QuadroCandidato {
  /** número mostrado ao Claude */
  n: number;
  /** índice do vídeo de lances */
  lance: number;
  /** índice do trecho dentro do vídeo */
  momento: number;
}

/**
 * Decide o trecho de cada cena: usa a escolha do Claude ({cena: quadro}) quando ela é válida e não repete,
 * e completa o resto espalhando pelos vídeos (um vídeo diferente a cada cena, sem repetir trecho).
 */
export function escolherMomentos(cenas: number[], cand: QuadroCandidato[], escolha: Record<number, number> | null): Record<number, QuadroCandidato> {
  const out: Record<number, QuadroCandidato> = {};
  const usados = new Set<number>();
  if (escolha) {
    for (const c of cenas) {
      const q = cand.find((x) => x.n === escolha[c]);
      if (q && !usados.has(q.n)) {
        out[c] = q;
        usados.add(q.n);
      }
    }
  }
  // espalha: alterna os vídeos e anda pelos trechos de cada um
  const porVideo = new Map<number, QuadroCandidato[]>();
  cand.forEach((q) => porVideo.set(q.lance, [...(porVideo.get(q.lance) ?? []), q]));
  // dentro de cada vídeo, pula pelo vídeo todo (meio, quartos, oitavos...) em vez de pegar os trechos seguidos
  for (const [k, fila] of porVideo) porVideo.set(k, espalhar(fila));
  const videos = [...porVideo.keys()];
  let v = 0;
  for (const c of cenas) {
    if (out[c]) continue;
    for (let tent = 0; tent < videos.length; tent++) {
      const fila = porVideo.get(videos[(v + tent) % videos.length]) ?? [];
      const livre = fila.find((q) => !usados.has(q.n));
      if (livre) {
        out[c] = livre;
        usados.add(livre.n);
        v = (v + tent + 1) % videos.length;
        break;
      }
    }
  }
  return out;
}

/** Reordena para cobrir a lista toda: 1/2, 1/4, 3/4, 1/8, 3/8... (sequência de van der Corput). */
export function espalhar<T>(lista: T[]): T[] {
  const n = lista.length;
  const chave = (i: number): number => {
    let x = 0;
    let f = 0.5;
    for (let k = i + 1; k > 0; k >>= 1, f /= 2) if (k & 1) x += f;
    return x;
  };
  // a i-ésima posição da sequência vira um índice espalhado, sem repetir
  const usados = new Set<number>();
  const out: T[] = [];
  for (let i = 0; i < n; i++) {
    let j = Math.min(n - 1, Math.floor(chave(i) * n));
    while (usados.has(j)) j = (j + 1) % n;
    usados.add(j);
    out.push(lista[j]);
  }
  return out;
}
